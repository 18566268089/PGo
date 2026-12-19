using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
static class LocalStore {
 static string file=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","collection-v2.dat");
 static string Access(string updated,string expected){
  Directory.CreateDirectory(Path.GetDirectoryName(file));
  using(var gate=File.Open(file+".lock",FileMode.OpenOrCreate,FileAccess.Write,FileShare.None)){
   string version="0",json="{}";
   var source=file;
   if(!File.Exists(file)&&Path.GetFileName(file)=="collection-v2.dat")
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
 public static string Handle(Stream input,string headers,bool write){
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
  file=Path.Combine(Environment.CurrentDirectory,Guid.NewGuid().ToString("N")+".test");
  try{
   string value="{\"queue\":[\"sample\"],\"folders\":[],\"recent\":[]}";
   var bytes=Encoding.UTF8.GetBytes(value);
   var result=Handle(new MemoryStream(bytes),"Content-Length: "+bytes.Length+"\r\nX-PGo-Version: 0\r\n",true);
   if(!result.Contains("revision")||!Access(null,null).Contains(value)||!Access("{}","0").Contains("conflict"))return false;
   Access("{}",result.Split('"')[3]);
   return !Access(null,null).Contains("sample");
  }finally{File.Delete(file);File.Delete(file+".lock");File.Delete(file+".tmp");}
 }
}
