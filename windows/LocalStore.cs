using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
sealed class LocalStore {
 const string CollectionName="collection-v2.dat",WorkCacheName="work-cache-v1.dat";
 static readonly string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo");
 public static readonly LocalStore Collection=new LocalStore(folder,CollectionName);
 public static readonly LocalStore WorkCache=new LocalStore(folder,WorkCacheName);
 readonly string file;
 LocalStore(string dir,string name){file=Path.Combine(dir,name);}
 string Access(string updated,string expected){
  Directory.CreateDirectory(Path.GetDirectoryName(file));
  using(var gate=File.Open(file+".lock",FileMode.OpenOrCreate,FileAccess.Write,FileShare.None)){
   string version="0",json="{}";
   var source=file;
   if(!File.Exists(file)&&Path.GetFileName(file)==CollectionName)
    source=Path.Combine(Path.GetDirectoryName(file),"collection.dat");
   if(File.Exists(source)){
    var raw=ProtectedData.Unprotect(File.ReadAllBytes(source),null,DataProtectionScope.CurrentUser);
    string data=Encoding.UTF8.GetString(raw);
    version=data.Substring(0,32);json=data.Substring(32);
   }
   if(updated!=null){
    if(expected!=version)return "{\"error\":\"conflict\"}";
    version=Guid.NewGuid().ToString("N");
    var blob=ProtectedData.Protect(Encoding.UTF8.GetBytes(version+updated),null,DataProtectionScope.CurrentUser);
    var temp=file+".tmp";
    File.WriteAllBytes(temp,blob);
    if(File.Exists(file))File.Replace(temp,file,null);else File.Move(temp,file);
   }
   return "{\"revision\":\""+version+"\",\"data\":"+(updated==null?json:"null")+"}";
  }
 }
 public string Handle(Stream input,string headers,bool write){
  try{
   if(!write)return Access(null,null);
   var len=Regex.Match(headers,@"(?im)^Content-Length: (\d+)\r?$");
   var rev=Regex.Match(headers,@"(?im)^X-PGo-Version: ([a-f0-9]+)\r?$");
   int size;
   if(!rev.Success||!int.TryParse(len.Groups[1].Value,out size)||size<2||size>4194304)return "{\"error\":\"size\"}";
   byte[] buf=new byte[size];
   for(int pos=0;pos<size;){
    int n=input.Read(buf,pos,size-pos);if(n==0)throw new EndOfStreamException();pos+=n;
   }
   return Access(Encoding.UTF8.GetString(buf),rev.Groups[1].Value);
  }catch{return "{\"error\":\"storage\"}";}
 }
 public static bool Test(){
  var dir=Path.Combine(Environment.CurrentDirectory,Guid.NewGuid().ToString("N")+".test");
  var collection=new LocalStore(dir,CollectionName);
  var cache=new LocalStore(dir,WorkCacheName);
  var legacy=Path.Combine(dir,"collection.dat");
  Directory.CreateDirectory(dir);
  try{
   string value="{\"queue\":[\"sample\"],\"folders\":[],\"recent\":[]}";
   var bytes=Encoding.UTF8.GetBytes(value);
   var result=collection.Handle(new MemoryStream(bytes),"Content-Length: "+bytes.Length+"\r\nX-PGo-Version: 0\r\n",true);
   if(!result.Contains("revision")||!collection.Access(null,null).Contains(value)||!collection.Access("{}","0").Contains("conflict"))return false;
   File.Copy(collection.file,legacy);
   if(cache.Handle(Stream.Null,"",false)!="{\"revision\":\"0\",\"data\":{}}")return false;
   const string works="{\"works\":[\"verified\"]}";
   if(!cache.Access(works,"0").Contains("revision")||!cache.Access("{}","0").Contains("conflict"))return false;
   if(!cache.Handle(Stream.Null,"Content-Length: 4194305\r\nX-PGo-Version: 0\r\n",true).Contains("size"))return false;
   if(!collection.Access(null,null).Contains(value)||!collection.Access("{}",result.Split('"')[3]).Contains("revision"))return false;
   return !collection.Access(null,null).Contains("sample")&&new LocalStore(dir,WorkCacheName).Access(null,null).Contains(works);
  }finally{
   foreach(var path in new[]{collection.file,cache.file}){File.Delete(path);File.Delete(path+".lock");File.Delete(path+".tmp");}
   File.Delete(legacy);Directory.Delete(dir);
  }
 }
}
