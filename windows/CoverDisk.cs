using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

static class CoverDisk {
 static readonly object gate=new object();
 static string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","CoverCache");
 static byte[] Hash(string url){using(var h=SHA256.Create())return h.ComputeHash(Encoding.UTF8.GetBytes(url));}
 static string Name(byte[] key){return Path.Combine(dir,BitConverter.ToString(key).Replace("-","")+".img");}
 public static byte[] Read(string url,out string type){
  type=null;
  lock(gate)try{
   var key=Hash(url);var f=new FileInfo(Name(key));
   if(!f.Exists)return null;
   if(f.Length>4300000||f.LastWriteTimeUtc<DateTime.UtcNow.AddDays(-7)){f.Delete();return null;}
   byte[] raw=ProtectedData.Unprotect(File.ReadAllBytes(f.FullName),key,DataProtectionScope.CurrentUser);
   int split=Array.IndexOf(raw,(byte)0);
   if(split<1||split>32)return null;
   var mime=Encoding.ASCII.GetString(raw,0,split);
   if(!Regex.IsMatch(mime,@"\Aimage/(jpeg|png|webp|gif|avif)\z"))return null;
   type=mime;
   var bytes=new byte[raw.Length-split-1];Buffer.BlockCopy(raw,split+1,bytes,0,bytes.Length);return bytes;
  }catch{return null;}
 }
 public static void Save(string url,string type,byte[] bytes){
  lock(gate)try{
   var key=Hash(url);
   var header=Encoding.ASCII.GetBytes(type+"\0");
   var raw=new byte[header.Length+bytes.Length];
   Buffer.BlockCopy(header,0,raw,0,header.Length);
   Buffer.BlockCopy(bytes,0,raw,header.Length,bytes.Length);
   var payload=ProtectedData.Protect(raw,key,DataProtectionScope.CurrentUser);
   var files=Directory.CreateDirectory(dir).GetFiles("*.img").OrderBy(f=>f.LastWriteTimeUtc).ToArray();
   long total=files.Sum(f=>f.Length)+payload.Length;
   for(int i=0;i<files.Length;i++){
    var f=files[i];
    if(total<=67108864&&files.Length-i<1500&&f.LastWriteTimeUtc>=DateTime.UtcNow.AddDays(-7))break;
    total-=f.Length;f.Delete();
   }
   File.WriteAllBytes(Name(key),payload);
  }catch(IOException){}catch(UnauthorizedAccessException){}catch(CryptographicException){}
 }
 internal static bool Test(){
  var original=dir;
  dir=Path.Combine(Path.GetTempPath(),"pgo-cover-"+Guid.NewGuid().ToString("N"));
  try{
   string type;
   byte[] sample=Encoding.UTF8.GetBytes("test-image");
   Save("one","image/png",sample);
   string file=Name(Hash("one"));
   if(!File.Exists(file)||Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains("test-image"))return false;
   if(!sample.SequenceEqual(Read("one",out type))||type!="image/png")return false;
   File.WriteAllBytes(file,new byte[]{1,2,3});
   if(Read("one",out type)!=null)return false;
   Save("one","image/png",sample);File.SetLastWriteTimeUtc(file,DateTime.UtcNow.AddDays(-8));
   if(Read("one",out type)!=null||File.Exists(file))return false;
   Save("two","image/jpeg",sample);
   return Clear()&&Directory.GetFiles(dir).Length==0;
  }finally{
   Clear();if(Directory.Exists(dir))Directory.Delete(dir);dir=original;
  }
 }
 public static bool Clear(){
  lock(gate)try{
   if(Directory.Exists(dir))foreach(var f in Directory.GetFiles(dir,"*.img"))File.Delete(f);
   return true;
  }catch{return false;}
 }
}
