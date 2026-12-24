using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Text.RegularExpressions;

static class Covers {
 const int MaxBytes=4*1024*1024;
 static readonly Semaphore slots=new Semaphore(6,6);
 // Match the shared adapters' image-only routes. Keep the referer and redirect scope site-local.
 static string Referer(Uri u){
  if(u==null||!u.IsAbsoluteUri||u.Scheme!="https"||!u.IsDefaultPort||u.UserInfo!=""||u.AbsoluteUri.Length>4096)return null;
  if(Regex.IsMatch(u.Host,@"\A(?:[a-z0-9-]+\.)*(?:phncdn|phprcdn)\.com\z")||
   ((u.Host=="www.pornhub.com"||u.Host=="pornhub.com")&&u.AbsolutePath.StartsWith("/pics/",StringComparison.Ordinal)))return "https://www.pornhub.com/";
  string path=u.AbsolutePath;
  if(Regex.IsMatch(path,@"%(?:2f|5c|2e|25)",RegexOptions.IgnoreCase))return null;
  if(u.Host.EndsWith(".eporner.com",StringComparison.Ordinal)&&path.StartsWith("/thumbs/",StringComparison.Ordinal))return "https://www.eporner.com/";
  if(u.Host.EndsWith(".xvideos-cdn.com",StringComparison.Ordinal)&&
     (path.StartsWith("/videos/thumbs",StringComparison.Ordinal)||
      Regex.IsMatch(path,@"\A/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}/[0-9]{1,3}/xv_[0-9]{1,3}_t\.jpg\z")))
   return "https://www.xvideos.com/";
  if(Regex.IsMatch(u.Host,@"\A(?:[a-z0-9-]+\.)*(?:jable\.tv|mushroomtrack\.com|saawsedge\.com)\z",RegexOptions.IgnoreCase))
   return "https://jable.tv/";
  if(Regex.IsMatch(u.Host,@"\A(?:[a-z0-9-]+\.)*(?:fourhoi\.com|fivetiu\.com|sixyik\.com|surrit\.com|b-cdn\.net|missav[a-z0-9-]*\.[a-z]{2,6}|cloudfront\.net)\z",RegexOptions.IgnoreCase)||
     JavFeed.IsAllowedCoverHost(u.Host))
   return "https://missav.ws/";
  return null;
 }
 static bool Allowed(Uri u){return Referer(u)!=null;}
 static byte[] Read(Uri url,out string type){
  string referer=Referer(url);
  for(int i=0;i<3&&referer!=null;i++){
   var req=(HttpWebRequest)WebRequest.Create(url);
   req.Timeout=5500;req.ReadWriteTimeout=5000;req.AllowAutoRedirect=false;
   req.Accept="image/webp,image/jpeg,image/png,image/*;q=0.8";
   req.Referer=referer;
   bool jav=referer=="https://jable.tv/"||referer=="https://missav.ws/";
   req.UserAgent=jav?JavFeed.UserAgent():"PGo/0.61.3";
   if(jav){string ck=JavFeed.CookieFor(url);if(!String.IsNullOrEmpty(ck))req.Headers["Cookie"]=ck;}
   using(var res=(HttpWebResponse)req.GetResponse()){
    if((int)res.StatusCode>=300&&(int)res.StatusCode<400){
     Uri next;
     if(!Uri.TryCreate(url,res.Headers["Location"],out next)||Referer(next)!=referer)throw new InvalidDataException();
     url=next;continue;
    }
    type=res.ContentType.Split(';')[0].Trim().ToLowerInvariant();
    if(res.StatusCode!=HttpStatusCode.OK||res.ContentLength>MaxBytes||
       !Regex.IsMatch(type,@"\Aimage/(jpeg|png|gif|webp|avif)\z"))throw new InvalidDataException();
    using(var input=res.GetResponseStream())using(var buffer=new MemoryStream()){
     byte[] block=new byte[16384];int n;
     while((n=input.Read(block,0,block.Length))>0){
      if(buffer.Length+n>MaxBytes)throw new InvalidDataException();
      buffer.Write(block,0,n);
     }
     if(buffer.Length==0)throw new InvalidDataException();
     return buffer.ToArray();
    }
   }
  }
  throw new InvalidDataException();
 }
 public static string AsJson(string address,bool disk){
  string type,code;var data=Fetch(address,out type,out code,disk);
  return data==null?"{\"error\":\""+code+"\"}":"{\"type\":\""+type+"\",\"data\":\""+Convert.ToBase64String(data)+"\"}";
 }
 static readonly System.Collections.Generic.Dictionary<string,Tuple<byte[],string>> cache=new System.Collections.Generic.Dictionary<string,Tuple<byte[],string>>();
 static readonly System.Collections.Generic.Queue<string> keys=new System.Collections.Generic.Queue<string>();
 static int used;
 static int epoch;
 public static string Clear(){
  lock(cache){
   epoch++;cache.Clear();keys.Clear();used=0;
   return CoverDisk.Clear()?"{\"ok\":true}":"{\"ok\":false}";
  }
 }
 static byte[] Fetch(string address,out string type,out string code,bool disk){
  int stamp=Volatile.Read(ref epoch);
  Uri url;type="text/plain";code="invalid";byte[] data=null;
  if(Uri.TryCreate(address,UriKind.Absolute,out url)&&Allowed(url)){
   lock(cache){
    Tuple<byte[],string> item;
    if(cache.TryGetValue(address,out item)){type=item.Item2;code="cache";return item.Item1;}
   }
   if(!slots.WaitOne(2000))code="busy";
   else try{
    if(disk)data=CoverDisk.Read(address,out type);
    if(data==null){data=Read(url,out type);code="ok";}else code="disk";
    lock(cache){
     if(stamp==epoch&&!cache.ContainsKey(address)){
      if(disk&&code=="ok")CoverDisk.Save(address,type,data);
      while(used+data.Length>16*1024*1024||keys.Count>=512){
       var key=keys.Dequeue();used-=cache[key].Item1.Length;cache.Remove(key);
      }
      keys.Enqueue(address);cache[address]=Tuple.Create(data,type);used+=data.Length;
     }
    }
   }
   catch(WebException e){
    using(var res=e.Response as HttpWebResponse)code=res==null?e.Status.ToString():"HTTP"+(int)res.StatusCode;
   }catch(InvalidDataException){code="format";}
   catch(Exception){code="network";}
   finally{slots.Release();}
  }
  return data;
 }
 public static void Send(string address,Stream output,bool disk){
  string type,code;var data=Fetch(address,out type,out code,disk);
  var header=Encoding.ASCII.GetBytes("HTTP/1.1 "+(data==null?"502 Bad Gateway":"200 OK")+
    "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-PGo-Cover: "+code+
    "\r\nContent-Type: "+(data==null?"text/plain":type)+"\r\nContent-Length: "+(data==null?0:data.Length)+"\r\n\r\n");
  output.Write(header,0,header.Length);
  if(data!=null)output.Write(data,0,data.Length);
 }
 public static bool Test(){
  return Referer(new Uri("https://thumbs.example.eporner.com/thumbs/a.jpg"))=="https://www.eporner.com/"&&
   Referer(new Uri("https://thumb-cdn77.xvideos-cdn.com/videos/thumbs169/a.jpg"))=="https://www.xvideos.com/"&&
   Allowed(new Uri("https://thumb.xvideos-cdn.com/aaaaaaaa-1234-5678-abcd-1234567890ab/3/xv_13_t.jpg"))&&
   !Allowed(new Uri("https://example.eporner.com/video-abc/a/"))&&!Allowed(new Uri("https://www.eporner.com/thumbs/../api/v2/"))&&
   !Allowed(new Uri("https://thumb.xvideos-cdn.com/videos/demo.mp4"))&&!Allowed(new Uri("https://untrustedxvideos-cdn.com/videos/thumbs/a.jpg"))&&
   !Allowed(new Uri("https://thumb.xvideos-cdn.com:80/videos/thumbs/1.jpg"))&&
   Allowed(new Uri("https://ei.phncdn.com/a.jpg?s=123"))&&!Allowed(new Uri("https://phncdn.com.example.com/a"))&&
   !Allowed(new Uri("https://www.pornhub.com/view_video.php"))&&!Allowed(new Uri("https://x@phncdn.com/"))&&
   !Allowed(new Uri("http://ei.phncdn.com/a"))&&!Allowed(new Uri("https://127.0.0.1/"));
 }
}
