using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Text.RegularExpressions;

static class Covers {
 const int MaxBytes=4*1024*1024;
 static readonly Semaphore slots=new Semaphore(6,6);
 static bool Allowed(Uri u){
  if(u==null||!u.IsAbsoluteUri||u.Scheme!="https"||!u.IsDefaultPort||u.UserInfo!=""||u.AbsoluteUri.Length>4096)return false;
  return Regex.IsMatch(u.Host,@"\A(?:[a-z0-9-]+\.)*(?:phncdn|phprcdn)\.com\z")||
   ((u.Host=="www.pornhub.com"||u.Host=="pornhub.com")&&u.AbsolutePath.StartsWith("/pics/",StringComparison.Ordinal));
 }
 static byte[] Read(Uri url,out string type){
  for(int i=0;i<3&&Allowed(url);i++){
   var req=(HttpWebRequest)WebRequest.Create(url);
   req.Timeout=5500;req.ReadWriteTimeout=5000;req.AllowAutoRedirect=false;
   req.Accept="image/webp,image/jpeg,image/png,image/*;q=0.8";
   req.Referer="https://www.pornhub.com/";
   req.UserAgent="PGo/0.36.1";
   using(var res=(HttpWebResponse)req.GetResponse()){
    if((int)res.StatusCode>=300&&(int)res.StatusCode<400){
     Uri next;
     if(!Uri.TryCreate(url,res.Headers["Location"],out next)||!Allowed(next))throw new InvalidDataException();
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
  return Allowed(new Uri("https://ei.phncdn.com/a.jpg?s=123"))&&!Allowed(new Uri("https://phncdn.com.example.com/a"))&&
   !Allowed(new Uri("https://www.pornhub.com/view_video.php"))&&!Allowed(new Uri("https://x@phncdn.com/"))&&
   !Allowed(new Uri("http://ei.phncdn.com/a"))&&!Allowed(new Uri("https://127.0.0.1/"));
 }
}
