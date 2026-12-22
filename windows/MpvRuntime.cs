using System;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

// Only the exact runtime packaged with this release is loaded. Do not search
// PATH, the working directory or the downloads folder for media libraries.
internal static class MpvRuntime {
 const string Dll="libmpv-2.dll";
 const string Digest="94FB87247732C59915CD59808BC582E843A71C22214B7B6C1E5563AA8149CEF4";
 const string Loader="WebView2Loader.dll";
 const string LoaderDigest="A8A6CD8D6DF1F913671BCD96B6298B6F53FD066A84AE891E4D865BC1B8E8E9E4";
 static readonly object gate=new object();
 static IntPtr library;
 internal static bool TestMode;
 static string DirectoryPath {
  get {
   var root=TestMode?Environment.GetEnvironmentVariable("PGO_TEST_RUNTIME"):null;
   return String.IsNullOrEmpty(root)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
     "PGo","Runtime","mpv-0.42.0-x64"):root;
  }
 }
 [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern IntPtr LoadLibraryEx(string path,IntPtr file,uint flags);
 [DllImport("kernel32",CharSet=CharSet.Ansi,ExactSpelling=true)]
 internal static extern IntPtr GetProcAddress(IntPtr lib,string name);
 static Stream Resource(string name){
  var s=typeof(MpvRuntime).Assembly.GetManifestResourceStream(name);
  if(s==null)throw new InvalidDataException(name);
  return s;
 }
 static bool Matches(string path,string digest){
  if(!File.Exists(path))return false;
  using(var data=File.OpenRead(path))
  using(var hash=SHA256.Create())return BitConverter.ToString(hash.ComputeHash(data)).Replace("-","")==digest;
 }
 static string Publish(string name,Stream source,string digest){
  string file=Path.Combine(DirectoryPath,name);
  if(Matches(file,digest))return file;
  Directory.CreateDirectory(DirectoryPath);
  var tmp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
  try{
   using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None))source.CopyTo(output);
   if(!Matches(tmp,digest))throw new InvalidDataException(name);
   try{
    if(File.Exists(file))File.Replace(tmp,file,null);
    else File.Move(tmp,file);
   }catch(IOException){if(!Matches(file,digest))throw;}
   return file;
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
 static IntPtr Load(string file,string digest){
  using(var locked=File.OpenRead(file)){
   if(!Matches(file,digest))throw new InvalidDataException();
   // LOAD_LIBRARY_SEARCH_SYSTEM32. Both upstream builds are self-contained.
   var lib=LoadLibraryEx(file,IntPtr.Zero,0x800);
   if(lib==IntPtr.Zero)throw new DllNotFoundException();
   return lib;
  }
 }
 internal static IntPtr WebViewLoader(){
  using(var license=Resource("WebView2-LICENSE.txt"))
   Publish("WebView2-LICENSE.txt",license,"0AF8F1B807512AAE39C2AC1AA4D0CAE65CABECB6FD554B8439A5162A0D6ECA55");
  using(var data=Resource(Loader))return GetProcAddress(Load(Publish(Loader,data,LoaderDigest),LoaderDigest),"CreateCoreWebView2EnvironmentWithOptions");
 }
 static void Install(){
  using(var zip=new ZipArchive(Resource("libmpv.zip"),ZipArchiveMode.Read)){
   using(var license=zip.GetEntry("LICENSE.LGPL").Open())
    Publish("LICENSE.LGPL",license,"72B672113D642CBB8EF5DCC76938DB801983C56E50B1400AB930F1A64D6DC8D9");
   using(var data=zip.GetEntry(Dll).Open()){
    var file=Publish(Dll,data,Digest);
    if(library==IntPtr.Zero)library=Load(file,Digest);
   }
  }
 }
 internal static IntPtr Library {
  get {lock(gate){if(library==IntPtr.Zero)Install();return library;}}
 }
 internal static void Repair(){lock(gate){Install();if(!MpvApi.Check())throw new InvalidDataException();}}
 internal static bool Available {
  get {try{lock(gate){if(library==IntPtr.Zero)Install();return Matches(Path.Combine(DirectoryPath,Dll),Digest)&&MpvApi.Check();}}catch{return false;}}
 }
 internal static string Status { get{return library==IntPtr.Zero?"未能加载，可使用随包副本修复":"0.42.0 · x64 · 随包安装";} }
}
