using System;
using System.IO;
using System.Text;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Linq;
using System.Diagnostics;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// The loopback endpoint accepts video IDs only. Never proxy a browser-supplied URL.
static class OnlineVideo {
 static readonly Semaphore slots=new Semaphore(4,4);
 static readonly object gate=new object();
 static readonly Dictionary<string,Tuple<Uri,DateTime>> urls=new Dictionary<string,Tuple<Uri,DateTime>>();
 static readonly Dictionary<string,Tuple<List<Uri>,DateTime>> phLists=new Dictionary<string,Tuple<List<Uri>,DateTime>>();
 static readonly Dictionary<string,Tuple<PortalMedia.Sources,DateTime>> sources=new Dictionary<string,Tuple<PortalMedia.Sources,DateTime>>();
 static readonly Dictionary<string,CancellationTokenSource> sessions=new Dictionary<string,CancellationTokenSource>{{"ph",new CancellationTokenSource()}};
 internal static void NetworkChanged(){
  lock(gate){urls.Clear();sources.Clear();phLists.Clear();}
  ReleaseNative();
 }
 // The PH metadata request can yield both an HLS index and a progressive
 // file. Keep the latter available only to the current native player, even
 // in private mode. Subsequent byte requests must read the exact same file.
 internal sealed class PhIndex {
  internal readonly string path="ph-index/"+Guid.NewGuid().ToString("N")+".mp4";
  internal readonly string id;
  internal volatile PortalMedia.Sources media;
  internal volatile bool queried,rebuilt;
  volatile bool rejected;
  internal readonly bool priv;
  readonly CancellationTokenSource lifetime;
  readonly CancellationToken stop;
  internal PhIndex(string video,bool isPrivate,CancellationToken site){
   id=video;priv=isPrivate;
   lifetime=CancellationTokenSource.CreateLinkedTokenSource(site);
   stop=lifetime.Token;
  }
  internal void Close(){lifetime.Cancel();lifetime.Dispose();}
  internal bool HasAlternative {
   get{return !rejected&&(!queried||!rebuilt&&media!=null&&media.index!=null);}
  }
  PortalMedia.TimedIndex LocalIndex(){
   if(rebuilt||media==null||media.index==null)return null;
   rebuilt=true;
   return media.index;
  }
  internal string Open(Stream output){
   try{return NativeStream.Open("ph",id,stop,token=>PhHls(id,priv,token,this),output,LocalIndex,priv);}
   catch(WebException e){
    rejected=true;
    if(e.Response!=null)e.Response.Dispose();
    throw;
   }
  }
  string SeekableAlternative(){
   try{return Open(null);}
   catch(InvalidDataException){
    // Prefer the current decoder over an untested replacement. A second
    // progressive file is useful only if it actually honors byte ranges.
    var candidate=media==null?null:media.direct;
    if(candidate==null)return null;
    bool usable=false;
    PortalMedia.Read("ph",id,candidate,0,7,null,stop,res=>{
     if(res.StatusCode!=HttpStatusCode.PartialContent||
       !Regex.IsMatch(res.Headers["Content-Range"]??"",@"\Abytes 0-7/[1-9][0-9]{1,18}\z"))return;
     var bytes=new byte[8];
     var input=res.GetResponseStream();
     int read=0,n;
     while(read<8&&(n=input.Read(bytes,read,8-read))>0)read+=n;
     usable=read==8&&LooksLikeMedia(bytes,null);
    });
    return usable?path:null;
   }
  }
  // Keep the old decoder and its cache intact until we have a valid index.
  // Do not block a player poll (or a later seek/stop) on a network request.
  internal Task<string> Prepare(){
   return Task.Run(()=>{
    try{
     lifetime.CancelAfter(20000);
     var path=SeekableAlternative();
     lifetime.CancelAfter(Timeout.Infinite);
     stop.ThrowIfCancellationRequested();
     return path;
    }
    catch(WebException e){if(e.Response!=null)e.Response.Dispose();return null;}
    catch(Exception){return null;}
   });
  }
 }
 static PhIndex currentPh;
 internal static PhIndex BeginPh(string id,bool priv){
  lock(gate){
   CancellationTokenSource site;
   if(!sessions.TryGetValue("ph",out site))throw new OperationCanceledException();
   if(currentPh!=null)currentPh.Close();
   return currentPh=new PhIndex(id,priv,site.Token);
  }
 }
 internal static void ReleaseNative(){
  lock(gate){
   if(currentPh!=null)currentPh.Close();
   currentPh=null;
  }
  NativeStream.Release(null);
 }
 internal static void SetSites(HashSet<string> enabled){
  lock(gate){
   foreach(var site in new[]{"ph","eporner","xv","jable","missav"}){
    CancellationTokenSource source;
    if(enabled.Contains(site)){
     if(!sessions.ContainsKey(site))sessions[site]=new CancellationTokenSource();
    }else if(sessions.TryGetValue(site,out source)){
     sessions.Remove(site);source.Cancel();
     if(site=="ph"){
      urls.Clear();phLists.Clear();
      if(currentPh!=null)currentPh.Close();
      currentPh=null;
     }
     else sources.Clear();
     NativeStream.Release(site);
    }
   }
  }
 }
 static bool Allowed(Uri u){
  return u!=null&&u.Scheme=="https"&&u.IsDefaultPort&&u.UserInfo==""&&
   Regex.IsMatch(u.Host,@"\A(?:[a-z0-9-]+\.)*(?:(?:phncdn|phprcdn|pornhub)\.com|pornhub\.org)\z",RegexOptions.IgnoreCase);
 }
 static void Open(Uri u,string page,long start,long end,CancellationToken stop,Action<HttpWebResponse> consume){
  for(int i=0;i<5&&Allowed(u);i++){
   stop.ThrowIfCancellationRequested();
   var req=(HttpWebRequest)WebRequest.Create(u);
   req.AllowAutoRedirect=false;req.Timeout=12000;req.ReadWriteTimeout=15000;
   req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   req.UserAgent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36";
   req.Referer=page;
   if(start>=0){if(end>=start)req.AddRange(start,end);else req.AddRange(start);}
   using(stop.Register(req.Abort))
   using(var res=(HttpWebResponse)req.GetResponse()){
    stop.ThrowIfCancellationRequested();
    if(res.StatusCode==HttpStatusCode.OK||res.StatusCode==HttpStatusCode.PartialContent){consume(res);return;}
    if((int)res.StatusCode<300||(int)res.StatusCode>=400||!Uri.TryCreate(u,res.Headers["Location"],out u))break;
   }
  }
  throw new InvalidDataException();
 }
 static string Text(Uri u,string page,CancellationToken stop){
  var s=new StringBuilder();
  Open(u,page,-1,-1,stop,res=>{
   using(var r=new StreamReader(res.GetResponseStream())){
    var chunk=new char[8192];int n;
    while((n=r.Read(chunk,0,chunk.Length))>0){
     if(s.Length+n>8000000)throw new InvalidDataException();
     s.Append(chunk,0,n);
    }
   }
  });
  return s.ToString();
 }
 static string Definitions(string html){
  var m=Regex.Match(html,@"[""']mediaDefinitions[""']\s*:\s*(?=\[)");
  if(!m.Success)return null;
  int start=m.Index+m.Length,depth=0;bool quoted=false;
  for(int i=start;i<html.Length;i++){
   char c=html[i];
   if(quoted&&c=='\\'){i++;continue;}
   if(c=='"')quoted=!quoted;
   if(!quoted&&c=='[')depth++;
   if(!quoted&&c==']'&&--depth==0)return html.Substring(start,i-start+1);
  }
  return null;
 }
 static Uri Best(string json,string page,bool nested,CancellationToken stop,List<Uri> playlists=null){
  if(json==null)return null;
  var rows=new JavaScriptSerializer{MaxJsonLength=8000000}.Deserialize<Dictionary<string,object>[]>(json);
  Uri best=null,more=null;int height=-1;
  foreach(var row in rows){
   object url,format,q;Uri u;
   if(row==null||!row.TryGetValue("videoUrl",out url)||!Uri.TryCreate(Convert.ToString(url).Replace("&amp;","&"),UriKind.Absolute,out u)||!Allowed(u))continue;
   row.TryGetValue("quality",out q);row.TryGetValue("format",out format);
   int h;int.TryParse(Convert.ToString(q).TrimEnd('p'),out h);
   if(u.AbsolutePath.EndsWith(".m3u8",StringComparison.OrdinalIgnoreCase)||String.Equals(Convert.ToString(format),"hls",StringComparison.OrdinalIgnoreCase)){
    if(playlists!=null&&playlists.Count<12&&!playlists.Contains(u)&&PortalMedia.Allowed("ph",u)){
     if(h==0)playlists.Insert(0,u);else playlists.Add(u);
    }
    continue;
   }
   if(u.AbsolutePath.EndsWith(".mp4",StringComparison.OrdinalIgnoreCase)||(nested&&Convert.ToString(format)=="mp4"&&h>0)){
    if(h>height){best=u;height=h;}
   }else if(!nested&&(u.Host.Equals("pornhub.com",StringComparison.OrdinalIgnoreCase)||u.Host.EndsWith(".pornhub.com",StringComparison.OrdinalIgnoreCase))&&Convert.ToString(format)=="mp4")more=u;
  }
  if(best==null&&more!=null){
   try{return Best(Text(more,page,stop),page,true,stop,playlists);}
   catch(WebException e){
    if(e.Response!=null)e.Response.Dispose();
    stop.ThrowIfCancellationRequested();
    if(playlists==null||playlists.Count==0)throw;
   }
  }
  return best;
 }
 static Uri Resolve(string id,string page,bool cache,CancellationToken stop){
  if(cache)lock(gate){
   Tuple<Uri,DateTime> entry;
   if(urls.TryGetValue(id,out entry)&&entry.Item2>DateTime.UtcNow)return entry.Item1;
  }
  // Keep the VOD indexes already advertised by the page. A native HLS open
  // can then address individual segments without launching a second extractor.
  var playlists=cache?new List<Uri>():null;
  var url=Best(Definitions(Text(new Uri(page),page,stop)),page,false,stop,playlists);
  if(url==null&&(playlists==null||playlists.Count==0))
   url=Best(Definitions(Text(new Uri("https://www.pornhub.com/embed/"+id),page,stop)),page,false,stop,playlists);
  if(cache&&playlists.Count>0)lock(gate){
   stop.ThrowIfCancellationRequested();
   if(phLists.Count>=8)phLists.Clear();
   phLists[id]=Tuple.Create(playlists,DateTime.UtcNow.AddSeconds(60));
  }
  if(url==null)throw new InvalidDataException();
  if(cache)lock(gate){
   stop.ThrowIfCancellationRequested();
   if(urls.Count>=8)urls.Clear();
   urls[id]=Tuple.Create(url,DateTime.UtcNow.AddMinutes(5));
  }
  return url;
 }
 static IEnumerable<Uri> PhHls(string id,bool priv,CancellationToken stop,PhIndex index){
  stop.ThrowIfCancellationRequested();
  if(index!=null&&index.queried)yield break;
  List<Uri> cached=null;
  lock(gate){
   Tuple<List<Uri>,DateTime> found;
   if(!priv&&phLists.TryGetValue(id,out found)){
    phLists.Remove(id);
    if(found.Item2>DateTime.UtcNow)cached=found.Item1;
   }
  }
  // Stop at the first valid VOD. Only run the metadata tool if the page did
  // not provide a usable index. NativeStream bounds the total attempts.
  if(cached!=null)foreach(var uri in cached.Take(4))yield return uri;
  if(index!=null)index.queried=true;
  var sources=PortalMedia.Playback("ph",id,stop);
  stop.ThrowIfCancellationRequested();
  if(index!=null)index.media=sources;
  foreach(var uri in sources.playlists)yield return uri;
 }
 static void Header(Stream s,string status,string metadata,string type="video/mp4"){
  var data=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nContent-Type: "+type+"\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n"+metadata+"\r\n");
  s.Write(data,0,data.Length);
 }
 static Process Start(string path,string args,bool input){
  var p=Process.Start(new ProcessStartInfo(path,args){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardInput=input,RedirectStandardError=true});
  p.BeginErrorReadLine();return p;
 }
 static void Stop(Process p){try{if(p!=null&&!p.HasExited)p.Kill();}catch{}}
 // Last resort after addressable media has been exhausted. This stdout pipe
 // cannot open a future byte offset. No signed URLs in command arguments or files.
 static void Remux(string id,Stream output,CancellationToken stop){
  stop.ThrowIfCancellationRequested();
  string engine=WindowsDownloadEngine.Find("yt-dlp.exe"),ff=WindowsDownloadEngine.Find("ffmpeg.exe");
  if(engine==null||ff==null)throw new FileNotFoundException();
  string ffDir=Path.GetDirectoryName(ff);
  string ytdlpArgs="--ignore-config --no-plugin-dirs --no-playlist --no-cache-dir --quiet --socket-timeout 15 --retries 2 --fragment-retries 2 --downloader native --ffmpeg-location \""+ffDir+"\" -f \"b[ext=mp4]/b/best\" -o - -- https://www.pornhub.com/view_video.php?viewkey="+id;
  string ffArgs="-hide_banner -loglevel error -fflags +genpts -protocol_whitelist pipe -i pipe:0 -map 0:v:0 -map 0:a:0? -c copy -bsf:a aac_adtstoasc -movflags frag_keyframe+empty_moov+default_base_moof -f mp4 pipe:1";
  using(var a=Start(engine,ytdlpArgs,false)){
   try{
    using(var b=Start(ff,ffArgs,true))
    using(stop.Register(()=>{Stop(b);Stop(a);})){
     try{
      var pump=new Thread(()=>{try{using(var dest=b.StandardInput.BaseStream)a.StandardOutput.BaseStream.CopyTo(dest);}catch{}});
      pump.IsBackground=true;pump.Start();
      var src=b.StandardOutput.BaseStream;
      byte[] block=new byte[32768];int n;
      using(var timeout=new Timer(_=>{Stop(a);Stop(b);},null,45000,Timeout.Infinite))n=src.Read(block,0,block.Length);
      if(n==0)throw new InvalidDataException();
      Header(output,"200 OK","Accept-Ranges: none\r\n");
      do{stop.ThrowIfCancellationRequested();output.Write(block,0,n);}while((n=src.Read(block,0,block.Length))>0);
     }finally{Stop(b);}
    }
   }finally{Stop(a);}
  }
 }
 // libmpv probes the bytes, too. Do not forward a text playlist disguised as
 // application/octet-stream. Only the host-generated manifests may contain links.
 internal static bool LooksLikeMedia(byte[] data,string type){
  if(type=="video/mp2t"||type=="audio/aac")
   return data[0]==0x47||data[0]==0xff&&(data[1]&0xf0)==0xf0||Encoding.ASCII.GetString(data,0,3)=="ID3";
  switch(Encoding.ASCII.GetString(data,4,4)){
   case "ftyp":case "styp":case "sidx":case "moov":case "moof":case "mdat":case "emsg":
   case "free":case "skip":case "wide":case "prft":return data[0]<0x20;
   default:return false;
  }
 }
 internal static void StreamMedia(HttpWebResponse res,Stream output,long start,string type=null,bool encrypted=false){
  if(type==null&&!Regex.IsMatch(res.ContentType??"",@"(?i)^(video/mp4|application/octet-stream)(;|$)"))throw new InvalidDataException();
  bool partial=res.StatusCode==HttpStatusCode.PartialContent;
  if(!partial&&start>0)throw new InvalidDataException();
  bool ranges=partial||String.Equals(res.Headers["Accept-Ranges"],"bytes",StringComparison.OrdinalIgnoreCase);
  string meta="Accept-Ranges: "+(ranges?"bytes":"none")+"\r\n";
  if(res.ContentLength>=0)meta+="Content-Length: "+res.ContentLength+"\r\n";
  if(partial){
   string value=res.Headers["Content-Range"];
   if(!Regex.IsMatch(value??"",@"\Abytes \d+-\d+/\d+\z")||!value.StartsWith("bytes "+Math.Max(start,0)+"-"))throw new InvalidDataException();
   meta+="Content-Range: "+value+"\r\n";
  }
  var input=res.GetResponseStream();
  byte[] head=null;
  if(!encrypted&&(!partial||start<=0)&&(res.ContentLength<0||res.ContentLength>=8)){
   head=new byte[8];int read=0;
   while(read<head.Length){
    int n=input.Read(head,read,head.Length-read);
    if(n==0)throw new EndOfStreamException();
    read+=n;
   }
   if(!LooksLikeMedia(head,type))throw new InvalidDataException();
  }
  Header(output,partial?"206 Partial Content":"200 OK",meta,type??"video/mp4");
  if(head!=null)output.Write(head,0,head.Length);
  input.CopyTo(output);
 }
 static PortalMedia.Sources ResolvePortal(string mode,string site,string id,CancellationToken token){
  string key=site+":"+id;
  bool cache=mode!="private"&&mode!="private-mux";
  token.ThrowIfCancellationRequested();
  if(cache)lock(gate){
   Tuple<PortalMedia.Sources,DateTime> hit;
   if(mode=="retry")sources.Remove(key);
   else if(sources.TryGetValue(key,out hit)&&hit.Item2>DateTime.UtcNow)return hit.Item1;
  }
  var result=PortalMedia.Playback(site,id,token);
  if(cache)lock(gate){
   token.ThrowIfCancellationRequested();
   if(sources.Count>=12)sources.Clear();
   sources[key]=Tuple.Create(result,DateTime.UtcNow.AddSeconds(60));
  }
  return result;
 }
 static void SendPortal(string mode,string site,string id,Stream output,long start,long end){
  CancellationTokenSource session;
  lock(gate){
   if(!sessions.TryGetValue(site,out session))throw new InvalidOperationException();
  }
  try{
   if(mode=="mux"||mode=="private-mux"){
    NativeStream.Open(site,id,session.Token,stop=>ResolvePortal(mode,site,id,stop).playlists,output);
    return;
   }
   Uri url=ResolvePortal(mode,site,id,session.Token).direct;
   if(url==null)throw new InvalidDataException();
   PortalMedia.Read(site,id,url,start,end,null,session.Token,res=>StreamMedia(res,output,start));
  }catch(WebException ex){
   if(ex.Response!=null)ex.Response.Dispose();
   if(mode!="private"&&mode!="private-mux")lock(gate)sources.Remove(site+":"+id);
   throw;
  }
 }
 internal static void Send(string path,string headers,Stream output){
  var m=Regex.Match(path,@"\A(mp4|retry|mux|private|private-mux)/(?:(ph|eporner|xv|jable|missav)/)?([A-Za-z0-9_-]{1,100})(\.m3u8)?\z");
  PhIndex index=null;
  if(path.StartsWith("ph-index/",StringComparison.Ordinal))lock(gate){
   if(currentPh==null||currentPh.path!=path||currentPh.media==null||currentPh.media.direct==null)return;
   index=currentPh;
  }
  if(index==null&&!m.Success&&!NativeStream.IsResource(path))return;
  string mode=m.Groups[1].Value,site=m.Groups[2].Success?m.Groups[2].Value:"ph",id=m.Groups[3].Value;
  bool hls=m.Groups[2].Success&&(mode=="mux"||mode=="private-mux");
  if(m.Success&&(!PortalMedia.ValidId(site,id)||m.Groups[4].Success!=hls||
    mode=="private-mux"&&!hls||m.Groups[2].Value=="ph"&&!hls))return;
  if(!slots.WaitOne(2000))return;
  try{
   long start=-1,end=-1;
   var range=Regex.Match(headers,@"(?im)^Range:\s*bytes=(\d+)-(\d*)\r?$");
   if(range.Success){
    start=long.Parse(range.Groups[1].Value);
    if(range.Groups[2].Length>0)end=long.Parse(range.Groups[2].Value);
   }
   if(index!=null){
    CancellationTokenSource owner;
    lock(gate)if(index!=currentPh||!sessions.TryGetValue("ph",out owner))return;
    try{PortalMedia.Read("ph",index.id,index.media.direct,start,end,null,owner.Token,res=>StreamMedia(res,output,start));}
    catch(WebException e){if(e.Response!=null)e.Response.Dispose();throw;}
    return;
   }
   if(!m.Success){NativeStream.Send(path,output,start,end);return;}
   if(site!="ph"){SendPortal(mode,site,id,output,start,end);return;}
   CancellationTokenSource session;
   lock(gate)if(!sessions.TryGetValue(site,out session))return;
   if(hls){
    bool priv=mode=="private-mux";
    lock(gate)index=currentPh;
    if(index!=null&&index.id==id&&index.priv==priv)index.Open(output);
    else if(index==null)NativeStream.Open(site,id,session.Token,token=>PhHls(id,priv,token,null),output);
    return;
   }
   if(mode=="mux"){Remux(id,output,session.Token);return;}
   string page=PortalMedia.Page(site,id);
   if(mode=="retry")lock(gate)urls.Remove(id);
   try{Open(Resolve(id,page,mode!="private",session.Token),page,start,end,session.Token,res=>StreamMedia(res,output,start));}
   catch(WebException e){if(e.Response!=null)e.Response.Dispose();if(mode!="private")lock(gate)urls.Remove(id);throw;}
  }finally{slots.Release();}
 }
 static bool TestIndex(){
  const string id="timeddemo";
  foreach(bool priv in new[]{false,true}){
   var index=BeginPh(id,priv);
   try{
    index.queried=true;
    var timed=new PortalMedia.TimedIndex();
    timed.urls.Add(new Uri("https://cdn.phncdn.com/first.ts?hidden=1"));
    timed.urls.Add(new Uri("https://cdn.phncdn.com/last.ts?hidden=2"));
    timed.seconds.Add(4.25m);timed.seconds.Add(2.5m);
    index.media=new PortalMedia.Sources{index=timed};
    string prefix=(priv?"private-mux/":"mux/")+"ph/";
    using(var output=new MemoryStream()){
     Send(prefix+id+".m3u8","",output);
     var root=Encoding.ASCII.GetString(output.ToArray());
     var list=Regex.Match(root,@"stream/[0-9a-f]{32}/0\.m3u8");
     if(!index.rebuilt||index.HasAlternative||!list.Success||root.Contains("https")||NativeStream.Duration("ph",id)!=6.75)return false;
     output.SetLength(0);Send(prefix+list.Value,"",output);
     string body=Encoding.ASCII.GetString(output.ToArray());
     if(!body.Contains("#EXTINF:4.25,\n0.ts\n#EXTINF:2.5,\n1.ts\n#EXT-X-ENDLIST")||body.Contains("hidden")||body.Contains("https"))return false;
     ReleaseNative();output.SetLength(0);Send(prefix+list.Value,"",output);
     if(output.Length!=0)return false;
    }
   }finally{ReleaseNative();}
  }
  return true;
 }
 internal static bool Test(){
  if(!sessions.ContainsKey("ph"))return false;
  var initial=sessions["ph"];
  SetSites(new HashSet<string>{"eporner","xv"});
  if(!initial.IsCancellationRequested||sessions.ContainsKey("ph")||sessions.Count!=2)return false;
  var xv=sessions["xv"];
  SetSites(new HashSet<string>{"ph"});
  if(!xv.IsCancellationRequested||sessions.Count!=1||sessions["ph"].IsCancellationRequested)return false;
  if(LooksLikeMedia(Encoding.ASCII.GetBytes("#EXTM3U\n"),null)||LooksLikeMedia(Encoding.ASCII.GetBytes("#EXTM3U\n"),"video/mp2t"))return false;
  if(!LooksLikeMedia(Encoding.ASCII.GetBytes("\0\0\0\u0020ftyp"),null))return false;
  var hls=new List<Uri>();
  Best(@"[{""format"":""hls"",""videoUrl"":""https://cdn.phncdn.com/video/hd.m3u8"",""quality"":720},{""videoUrl"":""https://cdn.phncdn.com/master.m3u8""},{""videoUrl"":""https://example.org/foreign.m3u8""}]","",false,CancellationToken.None,hls);
  if(hls.Count!=2||hls[0].AbsolutePath!="/master.m3u8")return false;
  var d=Definitions("var x={\"mediaDefinitions\":[{\"videoUrl\":\"https://ci.phncdn.com/f.mp4\",\"quality\":\"720p\"},{\"videoUrl\":\"https://phncdn.com.invalid/a.mp4\",\"quality\":\"1080\"}]};");
  return PortalMedia.Test()&&NativeStream.Test()&&TestIndex()&&Best(d,"",false,CancellationToken.None).Host=="ci.phncdn.com"&&!Allowed(new Uri("https://127.0.0.1/a"))&&!Allowed(new Uri("https://x@phncdn.com/f"));
 }
}
