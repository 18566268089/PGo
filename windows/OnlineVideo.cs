using System;
using System.IO;
using System.Text;
using System.Net;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// The loopback endpoint accepts video IDs only. Never proxy a browser-supplied URL.
static class OnlineVideo {
 static readonly Semaphore slots=new Semaphore(4,4);
 static readonly object gate=new object();
 static readonly Dictionary<string,Tuple<Uri,DateTime>> urls=new Dictionary<string,Tuple<Uri,DateTime>>();
 internal static void NetworkChanged(){lock(gate)urls.Clear();}
 static bool Allowed(Uri u){
  return u!=null&&u.Scheme=="https"&&u.IsDefaultPort&&u.UserInfo==""&&
   Regex.IsMatch(u.Host,@"\A(?:[a-z0-9-]+\.)*(?:(?:phncdn|phprcdn|pornhub)\.com|pornhub\.org)\z",RegexOptions.IgnoreCase);
 }
 static HttpWebResponse Open(Uri u,string page,long start,long end){
  for(int i=0;i<5&&Allowed(u);i++){
   var req=(HttpWebRequest)WebRequest.Create(u);
   req.AllowAutoRedirect=false;req.Timeout=12000;req.ReadWriteTimeout=15000;
   req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   req.UserAgent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36";
   req.Referer=page;
   if(start>=0){if(end>=start)req.AddRange(start,end);else req.AddRange(start);}
   var res=(HttpWebResponse)req.GetResponse();
   if(res.StatusCode==HttpStatusCode.OK||res.StatusCode==HttpStatusCode.PartialContent)return res;
   using(res){
    if((int)res.StatusCode<300||(int)res.StatusCode>=400||!Uri.TryCreate(u,res.Headers["Location"],out u))break;
   }
  }
  throw new InvalidDataException();
 }
 static string Text(Uri u,string page){
  using(var res=Open(u,page,-1,-1))
  using(var r=new StreamReader(res.GetResponseStream())){
   var s=new StringBuilder();var chunk=new char[8192];int n;
   while((n=r.Read(chunk,0,chunk.Length))>0){
    if(s.Length+n>8000000)throw new InvalidDataException();
    s.Append(chunk,0,n);
   }
   return s.ToString();
  }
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
 static Uri Best(string json,string page,bool nested){
  if(json==null)return null;
  var rows=new JavaScriptSerializer{MaxJsonLength=8000000}.Deserialize<Dictionary<string,object>[]>(json);
  Uri best=null,more=null;int height=-1;
  foreach(var row in rows){
   object url,format,q;Uri u;
   if(row==null||!row.TryGetValue("videoUrl",out url)||!Uri.TryCreate(Convert.ToString(url).Replace("&amp;","&"),UriKind.Absolute,out u)||!Allowed(u))continue;
   row.TryGetValue("quality",out q);row.TryGetValue("format",out format);
   int h;int.TryParse(Convert.ToString(q).TrimEnd('p'),out h);
   if(u.AbsolutePath.EndsWith(".mp4",StringComparison.OrdinalIgnoreCase)||(nested&&Convert.ToString(format)=="mp4"&&h>0)){
    if(h>height){best=u;height=h;}
   }else if(!nested&&(u.Host.Equals("pornhub.com",StringComparison.OrdinalIgnoreCase)||u.Host.EndsWith(".pornhub.com",StringComparison.OrdinalIgnoreCase))&&Convert.ToString(format)=="mp4")more=u;
  }
  if(best==null&&more!=null)return Best(Text(more,page),page,true);
  return best;
 }
 static Uri Resolve(string id,string page){
  lock(gate){
   Tuple<Uri,DateTime> entry;
   if(urls.TryGetValue(id,out entry)&&entry.Item2>DateTime.UtcNow)return entry.Item1;
  }
  var url=Best(Definitions(Text(new Uri(page),page)),page,false);
  if(url==null)url=Best(Definitions(Text(new Uri("https://www.pornhub.com/embed/"+id),page)),page,false);
  if(url==null)throw new InvalidDataException();
  lock(gate){
   if(urls.Count>=8)urls.Clear();
   urls[id]=Tuple.Create(url,DateTime.UtcNow.AddMinutes(5));
  }
  return url;
 }
 static void Header(Stream s,string status,string metadata){
  var data=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nContent-Type: video/mp4\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n"+metadata+"\r\n");
  s.Write(data,0,data.Length);
 }
 static Process Start(string path,string args,bool input){
  var p=Process.Start(new ProcessStartInfo(path,args){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardInput=input,RedirectStandardError=true});
  p.BeginErrorReadLine();return p;
 }
 static void Stop(Process p){try{if(p!=null&&!p.HasExited)p.Kill();}catch{}}
 // For segmented sources, feed the existing download engine directly to the
 // local remuxer. No signed URLs in command arguments or files on disk.
 static void Remux(string id,Stream output){
  string engine=WindowsDownloadEngine.Find("yt-dlp.exe"),ff=WindowsDownloadEngine.Find("ffmpeg.exe");
  if(engine==null||ff==null)throw new FileNotFoundException();
  string ffDir=Path.GetDirectoryName(ff);
  string ytdlpArgs="--ignore-config --no-plugin-dirs --no-playlist --no-cache-dir --quiet --socket-timeout 15 --retries 2 --fragment-retries 2 --downloader native --ffmpeg-location \""+ffDir+"\" -f \"b[ext=mp4]/b/best\" -o - -- https://www.pornhub.com/view_video.php?viewkey="+id;
  string ffArgs="-hide_banner -loglevel error -fflags +genpts -protocol_whitelist pipe -i pipe:0 -map 0:v:0 -map 0:a:0? -c copy -bsf:a aac_adtstoasc -movflags frag_keyframe+empty_moov+default_base_moof -f mp4 pipe:1";
  using(var a=Start(engine,ytdlpArgs,false)){
   try{
    using(var b=Start(ff,ffArgs,true)){
     try{
      var pump=new Thread(()=>{try{using(var dest=b.StandardInput.BaseStream)a.StandardOutput.BaseStream.CopyTo(dest);}catch{}});
      pump.IsBackground=true;pump.Start();
      var src=b.StandardOutput.BaseStream;
      byte[] block=new byte[32768];int n;
      using(var timeout=new Timer(_=>{Stop(a);Stop(b);},null,45000,Timeout.Infinite))n=src.Read(block,0,block.Length);
      if(n==0)throw new InvalidDataException();
      Header(output,"200 OK","Accept-Ranges: none\r\n");
      do{output.Write(block,0,n);}while((n=src.Read(block,0,block.Length))>0);
     }finally{Stop(b);}
    }
   }finally{Stop(a);}
  }
 }
 internal static void Send(string path,string headers,Stream output){
  var m=Regex.Match(path,@"\A(mp4|retry|mux)/([A-Za-z0-9_-]{4,100})\z");
  if(!m.Success||!slots.WaitOne(2000))return;
  var id=m.Groups[2].Value;
  try{
   if(m.Groups[1].Value=="retry")lock(gate)urls.Remove(id);
   if(m.Groups[1].Value=="mux"){Remux(id,output);return;}
   string page="https://www.pornhub.com/view_video.php?viewkey="+id;
   long start=-1,end=-1;
   var range=Regex.Match(headers,@"(?im)^Range:\s*bytes=(\d+)-(\d*)\r?$");
   if(range.Success){
    start=long.Parse(range.Groups[1].Value);
    if(range.Groups[2].Length>0)end=long.Parse(range.Groups[2].Value);
   }
   using(var res=Open(Resolve(id,page),page,start,end)){
    if(!Regex.IsMatch(res.ContentType??"",@"(?i)^(video/mp4|application/octet-stream)(;|$)"))throw new InvalidDataException();
    string meta="Accept-Ranges: bytes\r\n";
    if(res.ContentLength>=0)meta+="Content-Length: "+res.ContentLength+"\r\n";
    bool partial=res.StatusCode==HttpStatusCode.PartialContent;
    if(partial){
     string value=res.Headers["Content-Range"];
     if(!Regex.IsMatch(value??"",@"\Abytes \d+-\d+/\d+\z"))throw new InvalidDataException();
     meta+="Content-Range: "+value+"\r\n";
    }
    Header(output,partial?"206 Partial Content":"200 OK",meta);
    res.GetResponseStream().CopyTo(output);
   }
  }catch(WebException e){if(e.Response!=null)e.Response.Dispose();lock(gate)urls.Remove(id);throw;}
  finally{slots.Release();}
 }
 internal static bool Test(){
  var d=Definitions("var x={\"mediaDefinitions\":[{\"videoUrl\":\"https://ci.phncdn.com/f.mp4\",\"quality\":\"720p\"},{\"videoUrl\":\"https://phncdn.com.invalid/a.mp4\",\"quality\":\"1080\"}]};");
  return Best(d,"",false).Host=="ci.phncdn.com"&&!Allowed(new Uri("https://127.0.0.1/a"))&&!Allowed(new Uri("https://x@phncdn.com/f"));
 }
}
