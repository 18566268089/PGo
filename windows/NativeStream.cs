using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

// A single native player owns a short-lived set of verified VOD resources.
// Only generated local paths and numeric durations reach the demuxer. The
// original manifests, request headers and remote addresses stay in this host.
sealed class NativeStream {
 const int MaxManifest=2*1024*1024,MaxResources=20000;
 static readonly Regex Resource=new Regex(@"\A(?:private-)?mux/(ph|eporner|xv|jable|missav)/stream/([a-f0-9]{32})/(\d{1,5}\.(?:m3u8|mp4|m4s|ts|aac|key))\z");
 static readonly object gate=new object();
 static NativeStream current;
 readonly string site,id,token=Guid.NewGuid().ToString("N");
 readonly CancellationTokenSource lifetime;
 readonly CancellationToken stop;
 readonly Dictionary<string,Segment> segments=new Dictionary<string,Segment>();
 readonly Dictionary<string,string> lists=new Dictionary<string,string>();
 readonly Dictionary<string,Uri> keys=new Dictionary<string,Uri>();
 Timer idle;
 bool ready,nested,encrypted;
 double duration;
 static readonly TimeSpan expiry=TimeSpan.FromMinutes(15);

 NativeStream(string site,string id,CancellationToken session){
  this.site=site;this.id=id;
  lifetime=CancellationTokenSource.CreateLinkedTokenSource(session);
  stop=lifetime.Token;
 }
 public static bool IsResource(string path){return Resource.IsMatch(path);}
 // The complete VOD playlist can arrive well before the first decoded frame.
 // Sum only the main track, never add the parallel audio rendition.
 internal static double Duration(string site,string id){
  lock(gate)return current!=null&&current.ready&&current.site==site&&current.id==id?current.duration:0;
 }
 public static void Release(string site){
  lock(gate)if(current!=null&&(site==null||current.site==site))current.Close();
 }
 void Close(){
  lock(gate){
   if(current!=this)return;
   current=null;
   if(idle!=null)idle.Dispose();
  }
  lifetime.Cancel();lifetime.Dispose();
 }
 // An optional preflight keeps the current MP4 decoder alive until an
 // addressable VOD is ready. Its result is another host-owned local path.
 public static string Open(string site,string id,CancellationToken session,Func<CancellationToken,IEnumerable<Uri>> resolve,Stream output,
     Func<PortalMedia.TimedIndex> fallback=null,bool priv=false){
  NativeStream stream;
  lock(gate){
   session.ThrowIfCancellationRequested();
   stream=new NativeStream(site,id,session);
   stream.nested=output==null;
   if(current!=null)current.Close();
   current=stream;
   stream.idle=new Timer(_=>stream.Close(),null,expiry,Timeout.InfiniteTimeSpan);
  }
  try{
   string body=null;
   foreach(var uri in resolve(stream.stop).Where(u=>PortalMedia.Allowed(site,u)).Distinct().Take(site=="ph"?8:4)){
    stream.stop.ThrowIfCancellationRequested();
    try{
     stream.segments.Clear();stream.lists.Clear();stream.keys.Clear();stream.encrypted=false;
     body=stream.Build(uri,stream.Load);
     break;
    }catch(InvalidDataException){continue;}
    catch(WebException e){
     // A listed rendition may have expired. Only try another on 404 or 410.
     var response=e.Response as HttpWebResponse;
     if(response==null||response.StatusCode!=HttpStatusCode.NotFound&&response.StatusCode!=HttpStatusCode.Gone)throw;
     response.Dispose();continue;
    }
   }
   if(body==null&&fallback!=null){
    stream.stop.ThrowIfCancellationRequested();
    var index=fallback();
    if(index!=null)body=stream.Rebuild(index);
   }
   if(body==null)throw new InvalidDataException();
   string master=stream.lists.Count.ToString(CultureInfo.InvariantCulture)+".m3u8";
   if(stream.nested)stream.lists[master]=body;
   lock(gate){
    stream.stop.ThrowIfCancellationRequested();
    if(stream!=current)throw new OperationCanceledException();
    stream.ready=true;
   }
   if(output!=null){WriteList(body,output);return null;}
   return (priv?"private-mux/":"mux/")+site+"/stream/"+stream.token+"/"+master;
  }catch{stream.Close();throw;}
 }
 static void WriteList(string body,Stream output){
  var data=Encoding.ASCII.GetBytes(body);
  var meta=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/vnd.apple.mpegurl\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\nContent-Length: "+data.Length+"\r\n\r\n");
  output.Write(meta,0,meta.Length);output.Write(data,0,data.Length);
 }
 public static void Send(string path,Stream output,long start,long end,Action<Uri> fixture=null){
  var m=Resource.Match(path);NativeStream stream;
  lock(gate){
   stream=current;
   if(!m.Success||stream==null||!stream.ready||stream.site!=m.Groups[1].Value||
      stream.token!=m.Groups[2].Value||stream.stop.IsCancellationRequested)return;
   stream.idle.Change(expiry,Timeout.InfiniteTimeSpan);
  }
  string name=m.Groups[3].Value,list;Segment part;Uri keyUri;
  if(stream.lists.TryGetValue(name,out list)){WriteList(list,output);return;}
  if(stream.keys.TryGetValue(name,out keyUri)){
   if(fixture!=null){fixture(keyUri);return;}
   try{
    PortalMedia.Read(stream.site,stream.id,keyUri,-1,-1,null,stream.stop,res=>{
     if(res.ContentLength>1024)throw new InvalidDataException();
     using(var raw=new MemoryStream()){
      var buf=new byte[1024];int n;
      var input=res.GetResponseStream();
      while((n=input.Read(buf,0,buf.Length))>0){
       if(raw.Length+n>1024)throw new InvalidDataException();
       raw.Write(buf,0,n);
      }
      if(raw.Length==0)throw new InvalidDataException();
      var data=raw.ToArray();
      var head=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\nContent-Length: "+data.Length+"\r\n\r\n");
      output.Write(head,0,head.Length);output.Write(data,0,data.Length);
     }
    },PortalMedia.Body.Key);
   }catch(WebException ex){if(ex.Response!=null)ex.Response.Dispose();throw;}
   return;
  }
  if(!stream.segments.TryGetValue(name,out part))return;
  if(fixture!=null){fixture(part.uri);return;}
  string mime=name.EndsWith(".ts")?"video/mp2t":name.EndsWith(".aac")?"audio/aac":"video/mp4";
  try{
   if(part.length>0){stream.SendRange(part,output,start,end,mime);return;}
   PortalMedia.Read(stream.site,stream.id,part.uri,start,end,null,stream.stop,
    res=>OnlineVideo.StreamMedia(res,output,start,mime,stream.encrypted),PortalMedia.Body.Segment);
  }catch(WebException ex){if(ex.Response!=null)ex.Response.Dispose();throw;}
 }

 // A VOD byte range becomes a separate local file. No client request may
 // address bytes before this slice or after it, including open-ended seeks.
 sealed class Segment {
  internal readonly Uri uri;
  internal readonly long offset,length;
  internal Segment(Uri uri,string range,Segment previous){
   this.uri=uri;
   if(range==null)return;
   var m=Regex.Match(range,@"\A([0-9]{1,19})(?:@([0-9]{1,19}))?\z");
   if(!m.Success||!long.TryParse(m.Groups[1].Value,out length)||length<1)throw new InvalidDataException();
   if(m.Groups[2].Success){
    if(!long.TryParse(m.Groups[2].Value,out offset))throw new InvalidDataException();
   }else{
    if(previous==null||previous.length==0||previous.uri!=uri)throw new InvalidDataException();
    offset=previous.offset+previous.length;
   }
   if(offset>long.MaxValue-length)throw new InvalidDataException();
  }
  internal bool Matches(HttpStatusCode code,string header,long size,long first,long last){
   if(first<0||first>last||last>=length||code!=HttpStatusCode.PartialContent||size>=0&&size!=last-first+1)return false;
   string prefix="bytes "+(offset+first)+"-"+(offset+last)+"/";
   long total;
   return header!=null&&header.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)&&
    long.TryParse(header.Substring(prefix.Length),NumberStyles.None,CultureInfo.InvariantCulture,out total)&&total>=offset+length;
  }
 }
 void SendRange(Segment part,Stream output,long start,long end,string mime){
  long first=Math.Max(0,start),last=end<0?part.length-1:Math.Min(end,part.length-1);
  if(first>last){
   var bad=Encoding.ASCII.GetBytes("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */"+part.length+"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
   output.Write(bad,0,bad.Length);return;
  }
  PortalMedia.Read(site,id,part.uri,part.offset+first,part.offset+last,null,stop,res=>{
   if(!part.Matches(res.StatusCode,res.Headers["Content-Range"],res.ContentLength,first,last)||
     !String.IsNullOrEmpty(res.ContentEncoding)&&!res.ContentEncoding.Equals("identity",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
   WriteRange(res.GetResponseStream(),output,mime,start,last,part.length,stop);
  },PortalMedia.Body.Segment);
 }
 static void WriteRange(Stream input,Stream output,string mime,long start,long last,long length,CancellationToken stop){
  long first=Math.Max(0,start),remaining=last-first+1;
  string status=start<0?"200 OK":"206 Partial Content\r\nContent-Range: bytes "+first+"-"+last+"/"+length;
  var head=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nContent-Type: "+mime+"\r\nAccept-Ranges: bytes\r\nContent-Length: "+remaining+
   "\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
  var buffer=new byte[32768];
  while(remaining>0){
   stop.ThrowIfCancellationRequested();
   int n=input.Read(buffer,0,(int)Math.Min(remaining,buffer.Length));
   if(n==0)throw new EndOfStreamException();
   if(head!=null){
    if(first==0&&remaining>=8){
     while(n<8){int read=input.Read(buffer,n,8-n);if(read==0)throw new EndOfStreamException();n+=read;}
     if(!OnlineVideo.LooksLikeMedia(buffer,mime))throw new InvalidDataException();
    }
    output.Write(head,0,head.Length);head=null;
   }
   output.Write(buffer,0,n);remaining-=n;
  }
 }

 sealed class Playlist {
  public Uri origin;
  public string[] lines;
  public Playlist(Uri url,string text,bool allowAes128=false){
   origin=url;
   lines=text.TrimStart('\uFEFF').Split('\n').Select(s=>s.Trim()).Where(s=>s!="").ToArray();
   if(lines.Length<2||lines[0]!="#EXTM3U"||lines.Length>100000)throw new InvalidDataException();
   foreach(string line in lines){
    bool keyAllowed=allowAes128&&line.StartsWith("#EXT-X-KEY:")&&line.IndexOf("METHOD=AES-128",StringComparison.Ordinal)>=0;
    if(line.Length>8192||line.IndexOf('\0')>=0||line.IndexOf('\r')>=0||
       line.StartsWith("#EXT-X-SESSION-KEY")||line.StartsWith("#EXT-X-KEY")&&line!="#EXT-X-KEY:METHOD=NONE"&&!keyAllowed||
       line.StartsWith("#EXT-X-GAP")||
       line.StartsWith("#EXT-X-PART:")||line.StartsWith("#EXT-X-I-FRAMES-ONLY"))throw new InvalidDataException();
   }
  }
 }
 Playlist Load(Uri uri){
  Playlist result=null;
  PortalMedia.Read(site,id,uri,-1,-1,null,stop,res=>{
   if(res.ContentLength>MaxManifest||res.StatusCode!=HttpStatusCode.OK)throw new InvalidDataException();
   using(var raw=new MemoryStream()){
    var buffer=new byte[16384];int n;
    var input=res.GetResponseStream();
    while((n=input.Read(buffer,0,buffer.Length))>0){
     stop.ThrowIfCancellationRequested();
     if(raw.Length+n>MaxManifest)throw new InvalidDataException();
     raw.Write(buffer,0,n);
    }
    result=new Playlist(res.ResponseUri,Encoding.UTF8.GetString(raw.GetBuffer(),0,(int)raw.Length),site=="jable"||site=="missav");
   }
  },PortalMedia.Body.Playlist);
  return result;
 }
 Uri Address(Playlist list,string path){
  Uri value;
  if(String.IsNullOrWhiteSpace(path)||path.Contains("{$")||Regex.IsMatch(path,@"[\s\\#""\x00-\x1f]")||
    !Uri.TryCreate(list.origin,path,out value)||!PortalMedia.Allowed(site,value))throw new InvalidDataException();
  return value;
 }
 static Dictionary<string,string> Attributes(string line,bool strict=false){
  var fields=new Dictionary<string,string>();
  string body=line.Substring(line.IndexOf(':')+1);
  int parsed=0;
  foreach(Match m in Regex.Matches(body,@"(?:^|,)([A-Z0-9-]+)=(""[^""]*""|[^,""]*)")){
   if(strict&&parsed!=m.Index)throw new InvalidDataException();
   parsed=m.Index+m.Length;
   string key=m.Groups[1].Value;
   if(fields.ContainsKey(key))throw new InvalidDataException();
   fields[key]=m.Groups[2].Value.Trim('"');
  }
  if(strict&&parsed!=body.Length)throw new InvalidDataException();
  return fields;
 }
 static string Field(Dictionary<string,string> fields,string key){
  string value;return fields.TryGetValue(key,out value)?value:"";
 }
 string Add(Segment part,string ext){
  if(segments.Count>=MaxResources)throw new InvalidDataException();
  string name=segments.Count.ToString(CultureInfo.InvariantCulture)+ext;
  segments.Add(name,part);return name;
 }
 // No playlist survived. Reconstruct a VOD from verified, individually
 // addressable media objects. Only local names and times reach libmpv.
 string Rebuild(PortalMedia.TimedIndex index){
  segments.Clear();lists.Clear();
  if(index.urls.Count<2||index.urls.Count!=index.seconds.Count||
     index.init!=null&&!PortalMedia.Allowed(site,index.init))throw new InvalidDataException();
  var body=new StringBuilder();
  if(index.init!=null)body.Append("#EXT-X-MAP:URI=\"").Append(Add(new Segment(index.init,null,null),".mp4")).Append("\"\n");
  decimal total=0,longest=0;
  for(int i=0;i<index.urls.Count;i++){
   stop.ThrowIfCancellationRequested();
   var uri=index.urls[i];var seconds=index.seconds[i];
   if(!PortalMedia.Allowed(site,uri)||seconds<=0||seconds>86400)throw new InvalidDataException();
   total+=seconds;longest=Math.Max(longest,seconds);
   var name=Add(new Segment(uri,null,null),index.init==null?".ts":".m4s");
   body.Append("#EXTINF:").Append(seconds.ToString(CultureInfo.InvariantCulture)).Append(",\n").Append(name).Append('\n');
  }
  if(total>31536000)throw new InvalidDataException();
  return "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-STREAM-INF:BANDWIDTH=1\n"+StoreList(body,longest,total)+"\n";
 }
 string AddKey(Uri uri){
  if(keys.Count>=256)throw new InvalidDataException();
  string name=keys.Count.ToString(CultureInfo.InvariantCulture)+".key";
  keys.Add(name,uri);
  encrypted=true;
  return name;
 }
 string Media(Playlist list){
  var body=new StringBuilder();bool init=false,ended=false;
  decimal pending=0,longest=0,total=0;
  Segment previous=null;
  string range=null;
  foreach(string line in list.lines){
   if(line=="#EXT-X-ENDLIST"){ended=true;continue;}
   if(line.StartsWith("#EXT-X-KEY:")&&(site=="jable"||site=="missav")){
    var fields=Attributes(line);
    string method=Field(fields,"METHOD");
    if(method=="NONE"){body.Append("#EXT-X-KEY:METHOD=NONE\n");continue;}
    if(method!="AES-128")throw new InvalidDataException();
    string keyPath=Field(fields,"URI");
    if(String.IsNullOrEmpty(keyPath))throw new InvalidDataException();
    string localKey=AddKey(Address(list,keyPath));
    string iv=Field(fields,"IV");
    body.Append("#EXT-X-KEY:METHOD=AES-128,URI=\"").Append(localKey).Append('"');
    if(!String.IsNullOrEmpty(iv)&&Regex.IsMatch(iv,@"\A0[xX][0-9a-fA-F]{1,32}\z"))body.Append(",IV=").Append(iv);
    body.Append('\n');
    continue;
   }
   if(line.StartsWith("#EXTINF:")){
    if(pending!=0||!Decimal.TryParse(line.Substring(8).Split(',')[0],NumberStyles.AllowDecimalPoint,CultureInfo.InvariantCulture,out pending)||
       pending<=0||pending>86400)throw new InvalidDataException();
    longest=Math.Max(pending,longest);
   }else if(line.StartsWith("#EXT-X-BYTERANGE")){
    if(range!=null||ended||!line.StartsWith("#EXT-X-BYTERANGE:"))throw new InvalidDataException();
    range=line.Substring(line.IndexOf(':')+1);
   }else if(line.StartsWith("#EXT-X-MAP:")){
    var fields=Attributes(line,true);
    string mapRange;fields.TryGetValue("BYTERANGE",out mapRange);
    var map=new Segment(Address(list,Field(fields,"URI")),mapRange,previous);
    init=true;
    body.Append("#EXT-X-MAP:URI=\"").Append(Add(map,".mp4")).Append("\"\n");
   }else if(line=="#EXT-X-DISCONTINUITY")body.Append(line).Append('\n');
   else if(line.StartsWith("#EXT-X-STREAM-INF:"))throw new InvalidDataException();
   else if(!line.StartsWith("#")){
    if(pending==0||ended)throw new InvalidDataException();
    var uri=Address(list,line);
    var suffix=init?".m4s":uri.AbsolutePath.EndsWith(".aac",StringComparison.OrdinalIgnoreCase)?".aac":".ts";
    previous=new Segment(uri,range,previous);range=null;
    body.Append("#EXTINF:").Append(pending.ToString(CultureInfo.InvariantCulture)).Append(",\n").Append(Add(previous,suffix)).Append('\n');
    total+=pending;
    pending=0;
   }
  }
  if(longest==0||pending!=0||range!=null||!ended&&!list.lines.Contains("#EXT-X-PLAYLIST-TYPE:VOD"))throw new InvalidDataException();
  return StoreList(body,longest,total);
 }
 string StoreList(StringBuilder body,decimal longest,decimal total){
  if(lists.Count==0)duration=total<=31536000?(double)total:0;
  string name=lists.Count+".m3u8";
  lists[name]="#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-TARGETDURATION:"+Decimal.Ceiling(longest)+"\n"+body+"#EXT-X-ENDLIST\n";
  return nested?name:"stream/"+token+"/"+name;
 }
 string Build(Uri uri,Func<Uri,Playlist> load){
  var list=load(uri);
  var audio=new List<Dictionary<string,string>>();
  long bandwidth=0;string group="",variant=null;
  Dictionary<string,string> pending=null;
  foreach(string line in list.lines){
   if(line.StartsWith("#EXT-X-MEDIA:"))audio.Add(Attributes(line));
   else if(line.StartsWith("#EXT-X-STREAM-INF:"))pending=Attributes(line);
   else if(!line.StartsWith("#")&&pending!=null){
    long rate;
    if(!long.TryParse(Field(pending,"BANDWIDTH"),out rate)||rate<=0)throw new InvalidDataException();
    if(rate>bandwidth){variant=line;bandwidth=rate;group=Field(pending,"AUDIO");}
    pending=null;
   }
  }
  if(pending!=null)throw new InvalidDataException();
  var primary=variant==null?list:load(Address(list,variant));
  string video=Media(primary),root="#EXTM3U\n#EXT-X-VERSION:7\n",link="";
  if(group!=""){
   var picked=audio.Where(a=>Field(a,"TYPE")=="AUDIO"&&Field(a,"GROUP-ID")==group)
    .OrderByDescending(a=>Field(a,"DEFAULT")=="YES"?2:Field(a,"AUTOSELECT")=="YES"?1:0).FirstOrDefault();
   if(picked==null)throw new InvalidDataException();
   if(Field(picked,"URI")!=""){
    string sound=Media(load(Address(list,Field(picked,"URI"))));
    root+="#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"audio\",NAME=\"Default\",DEFAULT=YES,AUTOSELECT=YES,URI=\""+sound+"\"\n";
    link=",AUDIO=\"audio\"";
   }
  }
  return root+"#EXT-X-STREAM-INF:BANDWIDTH="+Math.Max(1,bandwidth)+link+"\n"+video+"\n";
 }
 static bool TestRanges(){
  const string text="#EXTM3U\n#EXT-X-MAP:URI=\"full.mp4\",BYTERANGE=\"100@0\"\n"+
   "#EXTINF:2,\n#EXT-X-BYTERANGE:12@100\nfull.mp4\n#EXTINF:3,\n#EXT-X-BYTERANGE:16\nfull.mp4\n#EXT-X-ENDLIST";
  var origin=new Uri("https://cdn.phncdn.com/index.m3u8");
  var stream=new NativeStream("ph","demo01",CancellationToken.None);
  try{
   stream.Build(origin,u=>new Playlist(u,text));
   var last=stream.segments["2.m4s"];
   if(stream.duration!=5||stream.segments["0.mp4"].length!=100||stream.segments["1.m4s"].offset!=100||last.length!=16||last.offset!=112||
      Regex.IsMatch(stream.lists["0.m3u8"],"BYTERANGE|full.mp4|https:"))return false;
   const string valid="bytes 114-117/128";
   const HttpStatusCode partial=HttpStatusCode.PartialContent;
   if(!last.Matches(partial,valid,4,2,5)||last.Matches(HttpStatusCode.OK,valid,4,2,5)||
      last.Matches(partial,valid,5,2,5)||last.Matches(partial,"bytes 114-118/128",4,2,5)||
      last.Matches(partial,"bytes 114-117/127",4,2,5)||last.Matches(partial,"bytes 114-117/*",4,2,5)||
      last.Matches(partial,"bytes 114-129/130",16,2,17))return false;
   using(var dest=new MemoryStream()){
    WriteRange(new MemoryStream(Encoding.ASCII.GetBytes("onlySECRET")),dest,"video/mp4",2,5,16,CancellationToken.None);
    string result=Encoding.ASCII.GetString(dest.ToArray());
    if(!result.Contains("206 Partial Content\r\nContent-Range: bytes 2-5/16\r\n")||!result.EndsWith("\r\n\r\nonly"))return false;
   }
   foreach(string bad in new[]{text.Replace("12@100","0@100"),text.Replace("100@0","abc"),text.Replace("12@100","12"),
    text.Replace("12@100","12@9223372036854775800"),text.Replace("16\nfull.mp4","16\nother.mp4"),
    text.Replace("16\nfull.mp4","16\nfull.mp4?different=1"),text.Replace("16\nfull","16\n#EXT-X-BYTERANGE:2\nfull"),
    text.Replace("#EXT-X-ENDLIST","#EXT-X-BYTERANGE:2\n#EXT-X-ENDLIST")}){
    try{stream.Build(origin,u=>new Playlist(u,bad));return false;}catch(InvalidDataException){}
   }
   return true;
  }finally{stream.lifetime.Dispose();}
 }
 public static bool Test(){
  if(!TestRanges())return false;
  var origin=new Uri("https://cdn.xvideos-cdn.com/demo/master.m3u8");
  var stream=new NativeStream("xv","clip01",CancellationToken.None);
  const string vod="#EXTM3U\n#EXTINF:4.25,original title\none.ts?secret=123\n#EXT-X-ENDLIST\n";
  const string master="#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"aud\",DEFAULT=YES,URI=\"audio/list.m3u8\"\n#EXT-X-STREAM-INF:BANDWIDTH=40\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=99,AUDIO=\"aud\"\nhi.m3u8\n";
  try{
   var output=stream.Build(origin,u=>{
    string body=u==origin?master:u.AbsolutePath.EndsWith("/hi.m3u8")?vod:
     vod.Replace("#EXTINF","#EXT-X-MAP:URI=\"init.mp4\"\n#EXTINF").Replace("one.ts","two.m4s");
    return new Playlist(u,body);
   });
   if(!output.Contains("BANDWIDTH=99,AUDIO=")||stream.duration!=4.25||stream.lists.Count!=2||stream.segments.Count!=3||
      !stream.lists["0.m3u8"].Contains("TARGETDURATION:5")||!stream.lists["1.m3u8"].Contains("2.m4s")||
      stream.segments["1.mp4"].uri.AbsolutePath!="/demo/audio/init.mp4")return false;
   if(Regex.IsMatch(output+String.Join("",stream.lists.Values),"https|original|secret|demo/|xvideos|one.ts|two.m4s"))return false;
   if(!IsResource("private-mux/xv/stream/"+stream.token+"/1.mp4")||IsResource("mux/xv/stream/"+stream.token+"/../1.ts"))return false;
   foreach(string invalid in new[]{vod.Replace("one.ts","https://eporner.com/file.ts"),vod.Replace("one.ts","http://cdn.xvideos-cdn.com/file.ts"),
    vod.Replace("one.ts","file:///clip.mp4"),vod.Replace("#EXT-X-ENDLIST",""),vod.Replace("#EXTINF","#EXT-X-KEY:METHOD=AES-128,URI=\"key\"\n#EXTINF"),
    vod.Replace("#EXTINF","#EXT-X-BYTERANGE:5\n#EXTINF"),vod.Replace("#EXTINF","#EXT-X-MAP:URI=\"https://invalid.test/init.mp4\"\n#EXTINF")}){
     try{stream.Build(origin,u=>new Playlist(u,invalid));return false;}catch(InvalidDataException){}
   }
   var phOrigin=new Uri("https://cdn.phncdn.com/demo/master.m3u8");
   var ph=new NativeStream("ph","demo01",CancellationToken.None);
   try{
    string phRoot=ph.Build(phOrigin,u=>new Playlist(u,u==phOrigin?master:
      u.AbsolutePath.EndsWith("hi.m3u8")?vod:vod.Replace("one.ts","https://audio.phprcdn.com/demo/one.aac")));
    if(!phRoot.Contains("AUDIO=\"audio\"")||ph.segments.Count!=2||!ph.segments.ContainsKey("1.aac")||
       !IsResource("mux/ph/stream/"+ph.token+"/0.m3u8")||!IsResource("private-mux/ph/stream/"+ph.token+"/1.aac"))return false;
    try{ph.Build(phOrigin,u=>new Playlist(u,vod.Replace("one.ts","https://eporner.com/file.ts")));return false;}
    catch(InvalidDataException){}
   }finally{ph.lifetime.Dispose();}
   return true;
  }finally{stream.lifetime.Dispose();}
 }
}
