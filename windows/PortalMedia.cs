using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Row=System.Collections.Generic.Dictionary<string,object>;

// Only feed canonical public page IDs to the local metadata tool. Keep URLs and
// extractor output inside the host. Playback and transfers share the same checks.
static class PortalMedia {
 internal static bool ValidId(string site,string id){
  if(site=="jable"||site=="missav")return JavFeed.ValidId(site,id);
  return site=="ph"?Regex.IsMatch(id??"",@"\A[A-Za-z0-9_-]{4,100}\z"):
   site=="eporner"?Regex.IsMatch(id??"",@"\A[A-Za-z0-9]{1,80}\z"):
   site=="xv"&&Regex.IsMatch(id??"",@"\A[a-z0-9]{1,80}\z");
 }
 internal static string Page(string site,string id){
  if(!ValidId(site,id))throw new InvalidDataException();
  if(site=="jable"||site=="missav")return JavFeed.Page(site,id);
  if(site=="eporner")return "https://www.eporner.com/video-"+id+"/";
  if(site=="xv")return "https://www.xvideos.com/video"+(id.All(Char.IsDigit)?"":".")+id+"/_";
  return "https://www.pornhub.com/view_video.php?viewkey="+id;
 }
 internal static bool Allowed(string site,Uri u){
  if(site=="jable"||site=="missav")return JavFeed.AllowedMedia(site,u);
  if(u==null||u.Scheme!="https"||!u.IsDefaultPort||u.UserInfo!=""||u.Fragment!=""||
   u.OriginalString.Length>4096||Regex.IsMatch(u.OriginalString,@"[\s\\\x00-\x1f]"))return false;
  var host=u.Host;
  if(site=="ph")return Regex.IsMatch(host,@"\A(?:[a-z0-9-]+\.)*(?:(?:phncdn|phprcdn|pornhub)\.com|pornhub\.org)\z");
  if(site=="eporner")return Regex.IsMatch(host,@"\A(?:[a-z0-9-]+\.)*eporner\.com\z");
  if(site=="xv")return Regex.IsMatch(host,@"\A(?:[a-z0-9-]+\.)*(?:xvideos|xvideos2|xvideos-cdn)\.com\z");
  return false;
 }
 internal sealed class MP4 {
  public Uri url;
  public int height,quality;
  public string format;
 }
 static string Field(Row item,string name){
  object value;
  return item.TryGetValue(name,out value)?Convert.ToString(value):"";
 }
 static bool IsPublic(Row item){
  foreach(var flag in new[]{"has_drm","drm","is_live","is_private","is_encrypted"}){
   var state=Field(item,flag);
   if(state!=""&&state!="False"&&state!="0")return false;
  }
  var availability=Field(item,"availability");
  var live=Field(item,"live_status");
  return (availability==""||availability=="public")&&(live==""||live=="not_live"||live=="was_live");
 }
 const int MaxChars=8*1024*1024;
 internal sealed class TimedIndex {
  internal Uri init;
  internal readonly List<Uri> urls=new List<Uri>();
  internal readonly List<decimal> seconds=new List<decimal>();
 }
 static bool Muxed(Row format){
  return Regex.IsMatch(Field(format,"vcodec"),@"(?i)\A(?:avc[13]|h264|hevc|h265|hev1|hvc1|av01|av1|vp09|vp9|mpeg2video|mp4v)(?:\.[a-z0-9.-]+)?\z")&&
   Regex.IsMatch(Field(format,"acodec"),@"(?i)\A(?:aac|mp4a|opus|mp3|ac-?3|eac3|ec-3)(?:\.[a-z0-9.-]+)?\z");
 }
 // The extractor supplies ordinary browser headers by default. We ignore them;
 // a format requiring custom headers, request data, keys or a modified URL is
 // not a self-contained public index. Per-fragment fields are allowlisted below.
 static bool Standalone(Row row){
  object value;
  foreach(string name in new[]{"hls_aes","decrypt_info","key","key_url","aes_key","encryption","cookies","headers",
    "extra_param_to_key_url","extra_param_to_segment_url","request_data","hls_media_playlist_data","section_start","section_end"})
   if(row.TryGetValue(name,out value)&&value!=null)return false;
  if(!row.TryGetValue("http_headers",out value)||value==null)return true;
  var headers=value as Row;
  return headers!=null&&headers.All(h=>Regex.IsMatch(h.Key,@"(?i)\A(?:user-agent|accept|accept-language|accept-encoding|sec-fetch-mode)\z")&&
   h.Value is string&&((string)h.Value).Length<=1024&&!Regex.IsMatch((string)h.Value,@"[\x00-\x1f]"));
 }
 static bool PositiveSeconds(object value,out decimal seconds){
  seconds=0;
  if(!(value is int||value is long||value is double||value is decimal))return false;
  double n=Convert.ToDouble(value);
  if(!(n>0&&n<=31536000))return false;
  seconds=Convert.ToDecimal(value);
  return seconds>0;
 }
 static bool PhAddress(Row row,string key,out Uri uri){
  object raw;uri=null;
  return row.TryGetValue(key,out raw)&&raw is string&&Uri.TryCreate((string)raw,UriKind.Absolute,out uri)&&Allowed("ph",uri);
 }
 static TimedIndex Fragments(Row format,Row info){
  object raw;
  if(!format.TryGetValue("fragments",out raw)||!Muxed(format)||!Standalone(format)||
    !Regex.IsMatch(Field(format,"protocol"),@"\A(?:https|http_dash_segments|m3u8|m3u8_native)\z"))return null;
  var parts=raw as object[];
  if(parts==null||parts.Length<2||parts.Length>20000)return null;
  if(format.TryGetValue("fragment_count",out raw)&&(!(raw is int)||(int)raw!=parts.Length))return null;
  Uri root=null,uri;
  if(format.ContainsKey("fragment_base_url")&&!PhAddress(format,"fragment_base_url",out root)||
     format.ContainsKey("url")&&!PhAddress(format,"url",out uri)||
     format.ContainsKey("manifest_url")&&!PhAddress(format,"manifest_url",out uri))return null;
  var index=new TimedIndex();
  var seen=new HashSet<string>(StringComparer.Ordinal);
  decimal sum=0;
  int? sequence=null;
  for(int i=0;i<parts.Length;i++){
   var part=parts[i] as Row;
   if(part==null||part.Keys.Any(k=>k!="url"&&k!="path"&&k!="duration"&&k!="filesize"&&k!="index"))return null;
   if(part.ContainsKey("index")){
    object n=part["index"];
    if(!(n is int)||(int)n<0||i==0&&(int)n>1)return null;
    if(i==0)sequence=(int)n;
    if((int)n!=sequence+i)return null;
   }else if(sequence!=null)return null;
   if(part.ContainsKey("url")){
    if(part.ContainsKey("path")||!PhAddress(part,"url",out uri))return null;
   }else{
    string path=part.TryGetValue("path",out raw)?raw as string:null;
    if(root==null||String.IsNullOrEmpty(path)||path.Length>4096||Regex.IsMatch(path,@"\A(?:[a-zA-Z][\w+.-]*:|//)|[\\\s#\x00-\x1f]")||
       !Uri.TryCreate(root,path,out uri)||!Allowed("ph",uri))return null;
   }
   if(!seen.Add(uri.AbsoluteUri))return null;
   // DASH represents its initialization object as the first untimed row.
   // Require a named initialization file; do not reinterpret a missing media duration.
   if(!part.TryGetValue("duration",out raw)){
    if(i!=0||!Regex.IsMatch(uri.AbsolutePath,@"(?i)(?:/|[_.-])init(?:ialization|segment)?(?:[-_.][^/]*)?\.(?:mp4|m4s)\z"))return null;
    index.init=uri;continue;
   }
   decimal duration;
   if(!PositiveSeconds(raw,out duration)||duration>86400||
      !Regex.IsMatch(uri.AbsolutePath,index.init==null?@"(?i)\.ts\z":@"(?i)\.(?:mp4|m4s)\z"))return null;
   sum+=duration;if(sum>31536000)return null;
   index.urls.Add(uri);index.seconds.Add(duration);
  }
  if(index.urls.Count<2)return null;
  // An advertised whole-second duration may be rounded. Never stretch a
  // segment to reconcile a missing tail or a partial list.
  foreach(var row in new[]{info,format}){
   decimal duration;
   if(row.TryGetValue("duration",out raw)&&raw!=null&&(!PositiveSeconds(raw,out duration)||
     Math.Abs(sum-duration)>Math.Min(1m,index.seconds.Min()/2)))return null;
  }
  return index;
 }
 internal static List<MP4> Formats(string site,string id,string json,Sources playback=null){
  var info=new JavaScriptSerializer{MaxJsonLength=MaxChars}.DeserializeObject(json) as Row;
  object raw;
  if(info==null||Field(info,"id")!=id||!IsPublic(info)||
     Field(info,"_type")!=""&&Field(info,"_type")!="video"||
     !info.TryGetValue("formats",out raw)||!(raw is object[]))throw new InvalidDataException();
  object length;
  if(playback!=null&&info.TryGetValue("duration",out length)&&(length is int||length is double||length is decimal||length is long)){
   var seconds=Convert.ToDouble(length);
   if(seconds>0&&seconds<=31536000)playback.duration=seconds;
  }
  var playlists=playback==null?null:playback.playlists;
  var alternates=site=="ph"&&playback!=null&&Standalone(info)?new List<Uri>():null;
  var rows=new List<MP4>();
  var candidates=((object[])raw).OfType<Row>();
  // Some PH entries are separate fixed-resolution HLS manifests, lowest first.
  // Prefer the master of the highest video rendition, keeping paired audio.
  if(site=="ph")candidates=candidates.OrderByDescending(f=>{
   int h;return Int32.TryParse(Field(f,"height"),out h)&&h>0&&h<=8640?h:0;
  });
  foreach(var f in candidates){
   Uri url;
   if(!IsPublic(f))continue;
   if(alternates!=null&&playback.index==null)playback.index=Fragments(f,info);
   if(!Uri.TryCreate(Field(f,"url"),UriKind.Absolute,out url)||!Allowed(site,url))continue;
   var protocol=Field(f,"protocol");
   if(playlists!=null&&(protocol=="m3u8_native"||protocol=="m3u8"||
      site=="ph"&&protocol=="https"&&url.AbsolutePath.EndsWith(".m3u8",StringComparison.OrdinalIgnoreCase))){
    // Prefer master playlists, retaining explicit combined audio/video
    // renditions as lower-priority candidates when the master is unavailable.
    var master=Field(f,"manifest_url");
    if(master!=""){
     var media=url;
     if(!Uri.TryCreate(master,UriKind.Absolute,out url)||!Allowed(site,url))continue;
     if(alternates!=null&&media!=url&&Muxed(f)&&Standalone(f)&&alternates.Count<4&&!alternates.Contains(media))
      alternates.Add(media);
    }else if(Field(f,"acodec")=="none"||Field(f,"vcodec")=="none")continue;
    if(!playlists.Contains(url)&&playlists.Count<4)playlists.Add(url);
    continue;
   }
   if(protocol!="https"||Field(f,"ext")!="mp4"||Field(f,"acodec")=="none"||
      Field(f,"vcodec")=="none"||Field(f,"fragments")!="")continue;
   int height;
   if(!Int32.TryParse(Field(f,"height"),out height)||height<1||height>8640)height=0;
   int quality;Int32.TryParse(Field(f,"quality"),out quality);
   rows.Add(new MP4{url=url,height=height,quality=quality,format=Field(f,"format_id")});
  }
  if(alternates!=null)foreach(var media in alternates)if(playlists.Count<4&&!playlists.Contains(media))playlists.Add(media);
  // XV's high/low variants can both omit the exact height.
  return rows.OrderByDescending(f=>f.height).ThenByDescending(f=>f.quality).ThenByDescending(f=>f.format=="mp4-high").ToList();
 }
 static List<MP4> Resolve(string site,string id,CancellationToken stop,Sources playback=null){
  if(!ValidId(site,id)||site=="ph"&&playback==null)throw new InvalidDataException();
  stop.ThrowIfCancellationRequested();
  var executable=WindowsDownloadEngine.Find("yt-dlp.exe");
  if(executable==null)throw new FileNotFoundException();
  var args="--ignore-config --no-plugin-dirs --no-playlist --no-cache-dir --no-colors --encoding utf-8 --socket-timeout 12 --retries 0 --extractor-retries 0 --simulate --dump-single-json -- "+Page(site,id);
  var start=new ProcessStartInfo(executable,args){
   UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8};
  stop.ThrowIfCancellationRequested();
  using(var p=Process.Start(start)){
   p.BeginErrorReadLine();
   using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(stop)){
    timeout.CancelAfter(18000);
    using(timeout.Token.Register(()=>ThreadPool.QueueUserWorkItem(_=>WindowsDownloadEngine.StopTree(p)))){
     try{
      var data=new StringBuilder();var buffer=new char[16384];int count;
      while((count=p.StandardOutput.Read(buffer,0,buffer.Length))>0){
       if(data.Length+count>MaxChars)throw new InvalidDataException();
       data.Append(buffer,0,count);
      }
      p.WaitForExit();stop.ThrowIfCancellationRequested();
      if(timeout.IsCancellationRequested)throw new TimeoutException();
      if(p.ExitCode!=0)throw new InvalidDataException();
      return Formats(site,id,data.ToString(),playback);
     }finally{if(!p.HasExited)WindowsDownloadEngine.StopTree(p);}
    }
   }
  }
 }
 internal sealed class Sources {
  public Uri direct;
  public double duration;
  internal TimedIndex index;
  public readonly List<Uri> playlists=new List<Uri>();
 }
 // Metadata only. No extractor-provided headers, fragments or media bytes
 // are sent to the player. NativeStream checks each actual VOD resource.
 internal static Sources Playback(string site,string id,CancellationToken stop){
  var sources=new Sources();
  if(site=="jable"||site=="missav"){
   foreach(var u in JavFeed.ResolvePlaylists(site,id,stop))if(sources.playlists.Count<4)sources.playlists.Add(u);
   if(sources.playlists.Count==0)throw new InvalidDataException();
   return sources;
  }
  var best=Resolve(site,id,stop,sources).FirstOrDefault();
  if(best!=null)sources.direct=best.url;
  else if(sources.playlists.Count==0&&site!="ph")throw new InvalidDataException();
  return sources;
 }
 // Never use the automatic redirect handler for media. Each Location must
 // remain on that video's own site, including subsequent range requests.
 internal enum Body { Movie,Playlist,Segment,Key }
 static bool Expected(Body body,string contentType){
  var type=(contentType??"").Split(';')[0].Trim().ToLowerInvariant();
  if(body==Body.Key)return type!="text/html"&&type!="application/json";
  if(type=="application/octet-stream"||type=="binary/octet-stream")return true;
  if(body==Body.Playlist)return type=="application/vnd.apple.mpegurl"||type=="application/x-mpegurl"||
   type=="application/mpegurl"||type=="audio/mpegurl"||type=="audio/x-mpegurl"||type=="text/plain";
  if(type=="video/mp4")return true;
  return body==Body.Segment&&(type=="video/mp2t"||type=="audio/aac"||type=="audio/mp4"||
   type=="audio/mpeg"||type=="audio/x-aac"||type=="video/iso.segment"||type=="image/jpeg"||type=="image/png");
 }
 internal static void Read(string site,string id,Uri url,long offset,long last,string validator,CancellationToken stop,Action<HttpWebResponse> consume,Body body=Body.Movie){
  for(int i=0;i<5&&Allowed(site,url);i++){
   stop.ThrowIfCancellationRequested();
   var request=(HttpWebRequest)WebRequest.Create(url);
   request.AllowAutoRedirect=false;request.Timeout=12000;request.ReadWriteTimeout=15000;
   request.UserAgent=(site=="jable"||site=="missav")?JavFeed.UserAgent():"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36";
   string referer=Page(site,id);
   request.Referer=referer;
   if(site=="jable"||site=="missav"){
    var origin=new Uri(referer).GetLeftPart(UriPartial.Authority);
    request.Headers["Origin"]=origin;
    string ck=JavFeed.CookieFor(url);
    if(!String.IsNullOrEmpty(ck))request.Headers["Cookie"]=ck;
   }
   if(body==Body.Playlist)request.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   else request.Headers["Accept-Encoding"]="identity";
   if(offset>=0){
    if(last>=offset)request.AddRange(offset,last);else request.AddRange(offset);
    if(!String.IsNullOrEmpty(validator))request.Headers["If-Range"]=validator;
   }
   using(stop.Register(request.Abort))
   using(var response=(HttpWebResponse)request.GetResponse()){
    stop.ThrowIfCancellationRequested();
    int code=(int)response.StatusCode;
    if(code==200||code==206){
     if(!Expected(body,response.ContentType))break;
     consume(response);return;
    }
    Uri next;
    if(code<300||code>=400||!Uri.TryCreate(url,response.Headers["Location"],out next))break;
    url=next;
   }
  }
  throw new InvalidDataException();
 }
 static string Filename(Downloads.Job job){
  return "PGo-"+job.site+"."+(job.@private?"private."+job.token:job.id)+"-"+job.limit+".mp4";
 }
 static bool ValidTag(string tag){
  return tag!=null&&Regex.IsMatch(tag,@"\A""[!#-~]{1,192}""\z");
 }
 static bool SameRange(string contentRange,long start,long length,long remaining,string before,string after){
  return start>0&&length>start&&remaining==length-start&&ValidTag(before)&&before==after&&
   contentRange=="bytes "+start+"-"+(length-1)+"/"+length;
 }
 static void CheckFile(string path){
  if(File.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException();
 }
 static void SaveFile(Downloads.Job job,string folder,MP4 chosen,CancellationToken stop,Action<string> parse){
  Directory.CreateDirectory(folder);
  var name=Filename(job);var final=Path.Combine(folder,name);
  var part=final+".part";var state=part+".json";
  CheckFile(part);CheckFile(state);
  if(File.Exists(final))throw new IOException();
  string tag=null;long start=0,total=0;
  var identity=job.@private?job.token:job.id;
  var json=new JavaScriptSerializer();
  if(File.Exists(part)&&File.Exists(state)&&new FileInfo(state).Length<2048){
   try{
    var resume=json.Deserialize<Row>(File.ReadAllText(state));
    var size=new FileInfo(part).Length;
    if(resume!=null&&Field(resume,"format")==chosen.format&&Field(resume,"height")==chosen.height.ToString()&&
       Field(resume,"id")==identity&&ValidTag(Field(resume,"tag"))&&Int64.TryParse(Field(resume,"length"),out total)&&size>0&&size<total){
     tag=Field(resume,"tag");start=size;
    }
   }catch(ArgumentException){}catch(InvalidOperationException){}
  }
  Read(job.site,job.id,chosen.url,start>0?start:-1,-1,tag,stop,res=>{
   long length=res.ContentLength;
   var current=res.Headers["ETag"];
   if(res.StatusCode==HttpStatusCode.PartialContent){
    if(!SameRange(res.Headers["Content-Range"],start,total,length,tag,current)){
     File.Delete(state);throw new InvalidDataException();
    }
   }else{start=0;total=length;}
   if(total<12)throw new InvalidDataException();
   using(var output=new FileStream(part,start>0?FileMode.Open:FileMode.Create,FileAccess.ReadWrite,FileShare.None)){
    if(output.Length!=start)throw new IOException();
    output.Position=start;
    if(ValidTag(current))File.WriteAllText(state,json.Serialize(new{id=identity,chosen.height,chosen.format,tag=current,length=total}));
    else File.Delete(state);
    var input=res.GetResponseStream();
    var buffer=new byte[65536];int count;
    var clock=Stopwatch.StartNew();
    while((count=input.Read(buffer,0,buffer.Length))>0){
     stop.ThrowIfCancellationRequested();
     if(output.Position+count>total)throw new InvalidDataException();
     output.Write(buffer,0,count);
     if(clock.ElapsedMilliseconds>=500){
      parse("PROGRESS:"+(int)(100.0*output.Position/total)+"%");clock.Restart();
     }
    }
    if(output.Position!=total)throw new EndOfStreamException();
    output.Position=4;
    if(output.Read(buffer,0,4)!=4||Encoding.ASCII.GetString(buffer,0,4)!="ftyp")throw new InvalidDataException();
   }
  });
  stop.ThrowIfCancellationRequested();
  File.Delete(state);File.Move(part,final);parse("FILE:"+name);
 }
 static void TransferJav(Downloads.Job job,bool probe,string folder,CancellationToken stop,Action<string> parse,Action<string,string> finish){
  string error;
  try{
   var playlists=JavFeed.ResolvePlaylists(job.site,job.id,stop);
   if(playlists==null||playlists.Count==0)throw new InvalidDataException();
   var target=playlists[0];
   string referer=job.site=="jable"?"https://jable.tv/":"https://missav.ws/";
   string ua=JavFeed.UserAgent();
   var variantHeights=new List<Tuple<int,Uri>>();
   try{
    var req=(HttpWebRequest)WebRequest.Create(target);
    req.Timeout=12000;req.ReadWriteTimeout=15000;req.UserAgent=ua;req.Referer=referer;
    using(stop.Register(req.Abort))
    using(var res=(HttpWebResponse)req.GetResponse())
    using(var sr=new StreamReader(res.GetResponseStream(),Encoding.UTF8)){
     string text=sr.ReadToEnd();
     var lines=text.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries);
     int pendingH=0;
     foreach(var rawLine in lines){
      var line=rawLine.Trim();
      if(line.StartsWith("#EXT-X-STREAM-INF:",StringComparison.OrdinalIgnoreCase)){
       var rm=Regex.Match(line,@"RESOLUTION=\d+x(\d+)",RegexOptions.IgnoreCase);
       pendingH=rm.Success?Int32.Parse(rm.Groups[1].Value):0;
      }else if(!line.StartsWith("#")){
       Uri child;
       if(pendingH>0&&Uri.TryCreate(target,line,out child)&&Allowed(job.site,child))variantHeights.Add(Tuple.Create(pendingH,child));
       pendingH=0;
      }
     }
    }
   }catch{}
   if(probe){
    parse("FORMATS:"+String.Join(",",variantHeights.Select(v=>v.Item1).Distinct().OrderByDescending(h=>h)));
    finish("probed","");return;
   }
   if(variantHeights.Count>0){
    int cap=job.limit=="best"?Int32.MaxValue:Int32.Parse(job.limit);
    var pick=variantHeights.OrderByDescending(v=>v.Item1).FirstOrDefault(v=>v.Item1<=cap)??variantHeights.OrderBy(v=>v.Item1).First();
    target=pick.Item2;
   }
   string ff=WindowsDownloadEngine.Find("ffmpeg.exe");
   if(String.IsNullOrEmpty(ff)){finish("error","请先安装 FFmpeg 再下载此站点视频");return;}
   Directory.CreateDirectory(folder);
   string name=Filename(job),final=Path.Combine(folder,name),part=final+".part.mp4";
   CheckFile(final);CheckFile(part);
   if(File.Exists(final))throw new IOException();
   if(File.Exists(part))try{File.Delete(part);}catch{}
   string args="-hide_banner -loglevel info -stats -y -user_agent \""+ua.Replace("\"","")+"\" -headers \"Referer: "+referer+"\\r\\n\" -protocol_whitelist \"file,http,https,tcp,tls,crypto\" -allowed_extensions ALL -i \""+target.AbsoluteUri+"\" -c copy -bsf:a aac_adtstoasc -movflags +faststart \""+part+"\"";
   var start=new ProcessStartInfo(ff,args){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true,StandardErrorEncoding=Encoding.UTF8};
   using(var p=new Process{StartInfo=start}){
    double totalSec=0;
    p.ErrorDataReceived+=(o,e)=>{
     if(String.IsNullOrEmpty(e.Data))return;
     var dm=Regex.Match(e.Data,@"Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)");
     if(dm.Success)totalSec=Int32.Parse(dm.Groups[1].Value)*3600+Int32.Parse(dm.Groups[2].Value)*60+Double.Parse(dm.Groups[3].Value,System.Globalization.CultureInfo.InvariantCulture);
     var tm=Regex.Match(e.Data,@"time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)");
     if(tm.Success){
      double cur=Int32.Parse(tm.Groups[1].Value)*3600+Int32.Parse(tm.Groups[2].Value)*60+Double.Parse(tm.Groups[3].Value,System.Globalization.CultureInfo.InvariantCulture);
      if(totalSec>1)parse("PROGRESS:"+Math.Min(99,(int)(100.0*cur/totalSec))+"%");
      else parse("PROGRESS:已下载 "+tm.Groups[1].Value+":"+tm.Groups[2].Value+":"+tm.Groups[3].Value.Split('.')[0]);
     }
    };
    p.Start();
    using(stop.Register(()=>WindowsDownloadEngine.StopTree(p))){
     p.BeginErrorReadLine();
     bool ok=p.WaitForExit(21600000);
     if(!ok)WindowsDownloadEngine.StopTree(p);
     p.WaitForExit();
    }
    if(stop.IsCancellationRequested){try{File.Delete(part);}catch{} finish("stopped","已停止");return;}
    if(p.ExitCode!=0||!File.Exists(part)||new FileInfo(part).Length<1024){try{File.Delete(part);}catch{} finish("error","HLS 下载未完成，请检查网络或重试");return;}
   }
   File.Move(part,final);parse("FILE:"+name);
   finish("complete","");return;
  }catch(InvalidDataException){error="无法解析视频流，请先完成站点验证或稍后重试。";}
  catch(IOException){error="写入未完成，请检查已有文件、磁盘空间和目录权限。";}
  catch(Exception){error="媒体解析失败，请检查网络与 FFmpeg。";}
  if(stop.IsCancellationRequested)finish("stopped","已停止");else finish("error",error);
 }
 internal static void Transfer(Downloads.Job job,bool probe,string folder,CancellationToken stop,Action<string> parse,Action<string,string> finish){
  if(job.site=="jable"||job.site=="missav"){TransferJav(job,probe,folder,stop,parse,finish);return;}
  string error;
  try{
   var formats=Resolve(job.site,job.id,stop);
   if(formats.Count==0)throw new InvalidDataException();
   if(probe)parse("FORMATS:"+String.Join(",",formats.Where(f=>f.height>0).Select(f=>f.height).Distinct()));
   else{
    var selected=formats.FirstOrDefault(f=>job.limit=="best"||f.height>0&&f.height<=Int32.Parse(job.limit));
    if(selected==null)throw new InvalidDataException();
    SaveFile(job,folder,selected,stop,parse);
   }
   finish(probe?"probed":"complete","");return;
  }catch(WebException ex){
   var response=ex.Response as HttpWebResponse;
   var stale=response!=null&&(int)response.StatusCode==416;
   if(response!=null)response.Dispose();
   error="站点未返回可用的媒体数据，请检查访问权限或稍后重试。";
   if(stale&&!probe){
    // The server no longer recognizes our offset. Do not replay it on retry.
    try{
     File.Delete(Path.Combine(folder,Filename(job)+".part.json"));
     error="下载断点已失效，重试将从头开始。";
    }catch(IOException){}catch(UnauthorizedAccessException){}
   }
  }catch(FileNotFoundException){error="请先安装 yt-dlp";}
  catch(InvalidDataException){error="没有可用的公开 MP4，请检查来源、访问权限或清晰度。";}
  catch(IOException){error="写入未完成，请检查已有文件、磁盘空间和目录权限。";}
  catch(TimeoutException){error="获取媒体信息超时";}
  catch(Exception){error="媒体解析失败，请检查引擎和来源。";}
  if(stop.IsCancellationRequested)finish("stopped","已停止");else finish("error",error);
 }
 static bool TestPhIndex(){
  Func<string,Sources> read=json=>{var data=new Sources();Formats("ph","demo01",json,data);return data;};
  const string meta="{\"id\":\"demo01\",\"duration\":9,\"formats\":[{\"url\":\"https://v.phncdn.com/media.mpd\","+
   "\"protocol\":\"http_dash_segments\",\"vcodec\":\"avc1.640028\",\"acodec\":\"mp4a.40.2\","+
   "\"fragment_base_url\":\"https://v.phncdn.com/clips/\",\"fragment_count\":2,\"fragments\":["+
   "{\"index\":1,\"path\":\"a.ts\",\"duration\":3.25},{\"index\":2,\"url\":\"https://v.phncdn.com/clips/b.ts\",\"duration\":5.75}]}]}";
  var ts=read(meta).index;
  if(ts==null||ts.init!=null||ts.urls.Count!=2||ts.urls[0].AbsolutePath!="/clips/a.ts"||ts.seconds[0]!=3.25m||ts.seconds[1]!=5.75m)return false;
  string mp4=meta.Replace("\"fragment_count\":2","\"fragment_count\":3").Replace("\"fragments\":[","\"fragments\":[{\"path\":\"init.mp4\"},")
   .Replace("\"index\":1,","").Replace("\"index\":2,","").Replace(".ts",".m4s");
  var timed=read(mp4).index;
  if(timed==null||timed.init==null||timed.init.AbsolutePath!="/clips/init.mp4"||timed.seconds.Count!=2||timed.seconds.Sum()!=9m)return false;
  foreach(var invalid in new[]{meta.Replace("mp4a.40.2","none"),meta.Replace("avc1.640028","none"),meta.Replace("b.ts","a.ts"),
   meta.Replace("a.ts","//foreign.test/a.ts"),meta.Replace("v.phncdn.com/clips/b","eporner.com/b"),
   meta.Replace("https://v.phncdn.com/clips/","http://v.phncdn.com/clips/"),meta.Replace("b.ts","b.m4s"),
   meta.Replace("3.25","0"),meta.Replace("3.25","\"3\""),meta.Replace(",\"duration\":5.75",""),
   meta.Replace("\"duration\":9","\"duration\":30"),meta.Replace("\"fragment_count\":2","\"fragment_count\":3"),
   meta.Replace("\"index\":2","\"index\":3"),meta.Replace("\"path\":","\"decrypt_info\":{},\"path\":"),
   meta.Replace("\"path\":","\"byte_range\":{},\"path\":"),meta.Replace("\"protocol\":","\"is_encrypted\":true,\"protocol\":"),
   meta.Replace("\"protocol\":","\"is_live\":true,\"protocol\":"),meta.Replace("\"fragments\":","\"hls_aes\":{},\"fragments\":"),
   meta.Replace("\"formats\":","\"http_headers\":{\"X-Extra\":\"x\"},\"formats\":"),mp4.Replace("init.mp4","a.ts")})
   if(read(invalid).index!=null)return false;
  const string alt="{\"id\":\"demo01\",\"formats\":[{\"protocol\":\"m3u8_native\",\"vcodec\":\"h264\",\"acodec\":\"aac\","+
   "\"manifest_url\":\"https://v.phncdn.com/main.m3u8\",\"url\":\"https://v.phncdn.com/720.m3u8\"},"+
   "{\"protocol\":\"m3u8_native\",\"url\":\"https://v.phncdn.com/second.m3u8\"}]}";
  var options=read(alt).playlists;
  if(String.Join(",",options.Select(p=>p.AbsolutePath))!="/main.m3u8,/second.m3u8,/720.m3u8")return false;
  return read(alt.Replace("aac","none")).playlists.Count==2&&read(alt.Replace("main.m3u8","720.m3u8")).playlists.Count==2&&
   read(alt.Replace("\"acodec\":","\"is_encrypted\":true,\"acodec\":")).playlists.Count==1&&
   read(alt.Replace("v.phncdn.com/main","invalid.test/main")).playlists.Count==1;
 }
 internal static bool Test(){
  if(!TestPhIndex())return false;
  var valid="https://m.eporner.com/test.mp4";
  var info="{\"id\":\"A123\",\"formats\":[{\"protocol\":\"https\",\"ext\":\"mp4\",\"height\":720,\"url\":\""+valid+"\"},{\"protocol\":\"https\",\"ext\":\"mp4\",\"height\":1080,\"url\":\"https://cdn.xvideos-cdn.com/test.mp4\"}]}";
  var rows=Formats("eporner","A123",info);
  if(rows.Count!=1||rows[0].height!=720||Formats("eporner","A123",info.Replace("\"height\":720","\"has_drm\":true")).Count!=0)return false;
  var xv="{\"id\":\"abc123\",\"formats\":[{\"format_id\":\"mp4-low\",\"quality\":-2,\"protocol\":\"https\",\"ext\":\"mp4\",\"url\":\"https://cdn.xvideos-cdn.com/low.mp4\"},{\"format_id\":\"mp4-high\",\"protocol\":\"https\",\"ext\":\"mp4\",\"url\":\"https://cdn.xvideos-cdn.com/high.mp4\"}]}";
  var best=Formats("xv","abc123",xv).First();
  if(best.height!=0||best.format!="mp4-high")return false;
  var hls="{\"id\":\"A123\",\"formats\":[{\"protocol\":\"m3u8_native\",\"manifest_url\":\"https://m.eporner.com/main.m3u8\",\"url\":\"https://m.eporner.com/720.m3u8\"}]}";
  var sample=new Sources();
  var lists=sample.playlists;
  if(Formats("eporner","A123",hls,sample).Count!=0||lists.Count!=1||lists[0].AbsolutePath!="/main.m3u8")return false;
  lists.Clear();
  Formats("eporner","A123",hls.Replace("m.eporner.com/main","xvideos.com/main"),sample);
  Formats("eporner","A123",hls.Replace("\"protocol\":","\"is_encrypted\":true,\"protocol\":"),sample);
  if(lists.Count!=0||Expected(Body.Movie,"video/mp2t")||Expected(Body.Segment,"text/html")||!Expected(Body.Playlist,"application/vnd.apple.mpegurl"))return false;
  var ph="{\"id\":\"demo01\",\"formats\":["+
   "{\"protocol\":\"m3u8_native\",\"height\":240,\"url\":\"https://a.phncdn.com/240.m3u8\"},"+
   "{\"protocol\":\"m3u8_native\",\"height\":1080,\"url\":\"https://a.phprcdn.com/1080.m3u8\",\"acodec\":\"none\",\"manifest_url\":\"https://a.phncdn.com/master.m3u8\"},"+
   "{\"protocol\":\"m3u8\",\"url\":\"https://a.phncdn.com/extra.m3u8\",\"has_drm\":true},"+
   "{\"protocol\":\"m3u8\",\"url\":\"https://a.phncdn.com.invalid/other.m3u8\"}]}";
  if(Formats("ph","demo01",ph,sample).Count!=0||lists.Count!=2||lists[0].AbsolutePath!="/master.m3u8")return false;
  if(Allowed("ph",new Uri("https://xvideos.com/a.ts"))||Allowed("ph",new Uri("http://cdn.phncdn.com/a.ts")))return false;
  sample=new Sources();
  var phFile=info.Replace("m.eporner.com","a.phncdn.com").Replace("\"formats\"","\"duration\":321.5,\"formats\"");
  var mp4=Formats("ph","A123",phFile,sample);
  if(mp4.Count!=1||mp4[0].height!=720||sample.duration!=321.5||sample.playlists.Count!=0)return false;
  if(Formats("ph","A123",phFile.Replace("\"height\":720","\"acodec\":\"none\"")).Count!=0)return false;
  try{Playback("ph","bad/id",CancellationToken.None);return false;}catch(InvalidDataException){}
  try{Playback("ph","demo01",new CancellationToken(true));return false;}catch(OperationCanceledException){}
  try{Formats("eporner","A123",info.Replace("\"id\":","\"availability\":\"private\",\"id\":"));return false;}catch(InvalidDataException){}
  return Page("xv","12345").EndsWith("/video12345/_")&&Page("xv","a1").EndsWith("/video.a1/_")&&
   !ValidId("xv","A1")&&!ValidId("eporner","A/123")&&!ValidId("xv","../test")&&
   !Allowed("eporner",new Uri("https://eporner.com.invalid/a"))&&!Allowed("xv",new Uri("https://x@xvideos.com/a"))&&
   !Allowed("xv",new Uri("http://www.xvideos.com/a"))&&Allowed("xv",new Uri("https://cdn.xvideos-cdn.com/a"))&&
   SameRange("bytes 20-99/100",20,100,80,"\"a\"","\"a\"")&&!SameRange("bytes 20-99/100",20,100,80,"\"a\"","\"b\"")&&
   !SameRange("bytes 0-99/100",20,100,80,"\"a\"","\"a\"")&&!ValidTag("W/\"v1\"")&&
   Filename(new Downloads.Job("a1","720"){site="xv"})=="PGo-xv.a1-720.mp4";
 }
}
