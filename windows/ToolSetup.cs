using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

// Only probes requested by the desktop downloads panel run external commands.
// Queue status polling uses the last snapshot and never starts a new process.
static class ToolSetup {
 internal sealed class Check {
  public bool ok;
  public string text;
  internal string file;
 }
 internal sealed class Report {
  public Check yt,ffmpeg,ffprobe,mpv;
 }
 internal static volatile Report Last;
 internal static bool Usable(string name,string path){
  if(!File.Exists(path))return false;
  var report=Last;
  if(report==null)return true;
  var test=name=="yt"?report.yt:name=="ffmpeg"?report.ffmpeg:report.ffprobe;
  return !String.Equals(test.file,path,StringComparison.OrdinalIgnoreCase)||test.ok;
 }
 static Check Probe(string file,string name){
  var result=new Check{file=file,text="未安装"};
  if(!File.Exists(file))return result;
  result.text="无法启动";
  try{
   bool yt=name=="yt-dlp";
   var info=new ProcessStartInfo(file,yt?"--ignore-config --no-plugin-dirs --no-cache-dir --version":"-version"){
    UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,
    WorkingDirectory=Path.GetDirectoryName(file)
   };
   using(var p=new Process{StartInfo=info}){
    string first=null;
    p.OutputDataReceived+=(s,e)=>{if(first==null&&!String.IsNullOrWhiteSpace(e.Data))first=e.Data;};
    p.ErrorDataReceived+=(s,e)=>{};
    p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();
    if(!p.WaitForExit(12000)){WindowsDownloadEngine.StopTree(p);result.text="检测超时";return result;}
    p.WaitForExit();
    var match=Regex.Match(first??"",yt?@"^\s*(\d{4}\.\d{1,2}\.\d{1,2}[\w.-]*)\s*$":
     "^"+name+@" version ([A-Za-z0-9._+-]+)");
    if(p.ExitCode==0&&match.Success){
     result.ok=true;
     result.text=match.Groups[1].Value.Split('-')[0];
    }else result.text="版本检测失败";
   }
  }catch{}
  return result;
 }
 internal static void Inspect(){
  var report=new Report();
  report.yt=Probe(WindowsDownloadEngine.Find("yt-dlp.exe"),"yt-dlp");
  var ff=WindowsDownloadEngine.Find("ffmpeg.exe");
  report.ffmpeg=Probe(ff,"ffmpeg");
  report.ffprobe=Probe(ff==null?WindowsDownloadEngine.Find("ffprobe.exe"):Path.Combine(Path.GetDirectoryName(ff),"ffprobe.exe"),"ffprobe");
  try{
   bool ready=MpvRuntime.Available;
   report.mpv=new Check{ok=ready,text=ready?MpvRuntime.Status:"文件缺失或未通过验证"};
  }
  catch{report.mpv=new Check{text="无法加载"};}
  Last=report;
 }
 const string YtBase="https://github.com/yt-dlp/yt-dlp/releases/latest/download/";
 const string FfZip="https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
 static bool Trusted(Uri u){
  if(!u.IsAbsoluteUri||u.Scheme!="https"||!u.IsDefaultPort||u.UserInfo.Length!=0)return false;
  return u.Host=="www.gyan.dev"||u.Host=="gyan.dev"||u.Host=="github.com"||
   u.Host=="release-assets.githubusercontent.com"||u.Host=="objects.githubusercontent.com";
 }
 // The legacy .NET Framework HTTP stack can time out on the GitHub release
 // CDN even when the Windows system client connects. Use a single, verified
 // HTTPS hop. Never put the transient redirect URL on the command line.
 static bool ReadRelease(Uri url,Stream target,int limit,Action<string> progress){
  if(!Trusted(url)||url.Host!="release-assets.githubusercontent.com")return false;
  var client=Path.Combine(Environment.SystemDirectory,"curl.exe");
  if(!File.Exists(client))return false;
  var info=new ProcessStartInfo(client,"--disable --config - --proto =https --silent --fail --connect-timeout 15 --max-time 900 --max-filesize "+limit){
   UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
  };
  using(var p=new Process{StartInfo=info}){
   try{
    if(!p.Start())return false;
    p.BeginErrorReadLine();
    using(var input=p.StandardInput)input.WriteLine("url = \""+url.AbsoluteUri.Replace("\\","\\\\").Replace("\"","\\\"")+"\"");
    var clock=Stopwatch.StartNew();
    var buf=new byte[65536];int n;
    using(var source=p.StandardOutput.BaseStream)while((n=source.Read(buf,0,buf.Length))>0){
     if(target.Position+n>limit)throw new InvalidDataException();
     target.Write(buf,0,n);
     if(progress!=null&&clock.ElapsedMilliseconds>200){
      progress("正在下载 "+(target.Position/1048576.0).ToString("F1")+" MB");
      clock.Restart();
     }
    }
    p.WaitForExit();
    if(p.ExitCode==0&&target.Position>0)return true;
   }catch(System.ComponentModel.Win32Exception){return false;}
   finally{try{if(!p.HasExited)p.Kill();}catch(InvalidOperationException){}}
  }
  target.Position=0;target.SetLength(0);
  return false;
 }
 static void Fetch(string url,string agent,Stream target,int maxBytes,Action<string> progress){
  var next=new Uri(url);
  var clock=Stopwatch.StartNew();
  for(int hop=0;hop<6&&Trusted(next);hop++){
   if(ReadRelease(next,target,maxBytes,progress))return;
   var req=(HttpWebRequest)WebRequest.Create(next);
   req.UserAgent=agent;req.AllowAutoRedirect=false;req.Timeout=30000;req.ReadWriteTimeout=30000;
   using(var response=(HttpWebResponse)req.GetResponse()){
    int code=(int)response.StatusCode;
    if(code==301||code==302||code==303||code==307||code==308){
     Uri redirected;
     if(!Uri.TryCreate(next,response.Headers["Location"],out redirected))break;
     next=redirected;continue;
    }
    var length=response.ContentLength;
    if(code!=200||length==0||length>maxBytes)break;
    using(var body=response.GetResponseStream()){
     var buffer=new byte[65536];
     long copied=0,reported=0;
     int n;
     while((n=body.Read(buffer,0,buffer.Length))!=0){
      if(clock.Elapsed.TotalMinutes>=15)throw new WebException();
      copied+=n;if(copied>maxBytes)throw new InvalidDataException();
      target.Write(buffer,0,n);
      if(progress!=null&&clock.ElapsedMilliseconds-reported>180){
       reported=clock.ElapsedMilliseconds;
       progress("正在下载 "+(copied/1048576.0).ToString("F1")+" MB"+(length>0?" · "+(copied*100/length)+"%":""));
      }
     }
     if(copied==0||length>0&&length!=copied)throw new InvalidDataException();
    }
    return;
   }
  }
  throw new InvalidDataException();
 }
 static string Checksum(bool ff,string sums){
  var m=Regex.Match(sums.Trim(),ff?@"(?i)\A([a-f0-9]{64})(?:[ \t]+\*?[\w.-]+\.zip)?\z":
   @"(?im)^([a-f0-9]{64})[ \t]+\*?yt-dlp\.exe[ \t]*\r?$");
  if(!m.Success)throw new InvalidDataException();
  return m.Groups[1].Value;
 }
 static void Validate(Stream input,string expected){
  using(var sha=SHA256.Create()){
   var actual=BitConverter.ToString(sha.ComputeHash(input)).Replace("-","");
   if(!actual.Equals(expected,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
  }
 }
 static readonly string[] ffFiles={"ffmpeg.exe","ffprobe.exe"};
 // Extract exactly two fixed filenames. No archive path is used as a filesystem path.
 static void Extract(Stream source,string folder){
  using(var zip=new ZipArchive(source,ZipArchiveMode.Read,true)){
   var candidates=zip.Entries.Where(e=>Regex.IsMatch(e.FullName,@"\Affmpeg-[a-zA-Z0-9._-]+/bin/(?:ffmpeg|ffprobe)\.exe\z")).ToList();
   if(candidates.Count!=2||!ffFiles.All(f=>candidates.Any(e=>e.Name==f))||
      candidates.Select(e=>e.FullName.Split('/')[0]).Distinct().Count()!=1)throw new InvalidDataException();
   foreach(var e in candidates){
    if(e.Length<=0||e.Length>256*1024*1024)throw new InvalidDataException();
    using(var src=e.Open())using(var dest=new FileStream(Path.Combine(folder,e.Name),FileMode.CreateNew)){
     var buffer=new byte[65536];int n;
     while((n=src.Read(buffer,0,buffer.Length))>0){
      if(dest.Position+n>e.Length)throw new InvalidDataException();
      dest.Write(buffer,0,n);
     }
     if(dest.Position!=e.Length)throw new InvalidDataException();
    }
   }
  }
 }
 static void Publish(string stage,string tools,string[] names){
  var installed=new List<string>();
  try{
   foreach(var name in names){
    var file=Path.Combine(stage,name);var dest=Path.Combine(tools,name);
    if(File.Exists(dest))File.Replace(file,dest,file+".previous");
    else File.Move(file,dest);
    installed.Add(name);
   }
  }catch{
   // Restore the matching old pair if the second executable was locked.
   foreach(var name in installed){
    var old=Path.Combine(stage,name+".previous");var dest=Path.Combine(tools,name);
    if(File.Exists(old))File.Replace(old,dest,null);
    else File.Delete(dest);
   }
   throw;
  }
  foreach(var name in names)try{File.Delete(Path.Combine(stage,name+".previous"));}catch{}
 }
 static void Package(string tools,string agent,bool ff,Action<string> progress){
  var names=ff?ffFiles:new[]{"yt-dlp.exe"};
  var stage=Path.Combine(tools,"setup-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(stage);
  var pkg=Path.Combine(stage,ff?"ffmpeg.zip":"yt-dlp.exe");
  try{
   progress("正在读取 SHA-256 校验值…");
   string expected;
   using(var manifest=new MemoryStream()){
    Fetch(ff?FfZip+".sha256":YtBase+"SHA2-256SUMS",agent,manifest,1024*1024,null);
    expected=Checksum(ff,Encoding.UTF8.GetString(manifest.ToArray()));
   }
   progress("正在下载…");
   using(var file=new FileStream(pkg,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
    Fetch(ff?FfZip:YtBase+"yt-dlp.exe",agent,file,ff?240*1024*1024:64*1024*1024,progress);
    progress("正在校验 SHA-256…");file.Position=0;Validate(file,expected);
    if(ff){progress("正在提取 FFmpeg 和 ffprobe…");file.Position=0;Extract(file,stage);}
   }
   progress("正在验证新版本…");
   foreach(var name in names){
    if(!Probe(Path.Combine(stage,name),Path.GetFileNameWithoutExtension(name)).ok)throw new InvalidDataException();
   }
   Publish(stage,tools,names);
  }finally{
   foreach(var name in names)try{File.Delete(Path.Combine(stage,name));}catch{}
   try{File.Delete(pkg);Directory.Delete(stage);}catch{}
  }
 }
 internal static void Install(string tool,string tools,string agent,Action<string> progress,Action<string,string> finish){
  string state="error",text;
  try{
   if(tool=="mpv")MpvRuntime.Repair();
   else if(tool=="yt"||tool=="ffmpeg")Package(tools,agent,tool=="ffmpeg",progress);
   else throw new ArgumentException();
   progress("正在复查环境…");Inspect();
   bool ok=tool=="mpv"?Last.mpv.ok:tool=="yt"?Last.yt.ok:Last.ffmpeg.ok&&Last.ffprobe.ok;
   if(ok){state="ready";text=tool=="mpv"?"播放器已修复":"安装完成，检测通过";}
   else text="安装后检测未通过，请刷新检测或查看引擎目录。";
  }catch(InvalidDataException){text="文件校验或版本检测失败，未安装。请稍后重试。";}
  catch(WebException e){
   using(var response=e.Response as HttpWebResponse){
    string status=response==null?e.Status.ToString():"HTTP "+(int)response.StatusCode;
    text="下载失败（"+status+"），请检查网络或手动安装到引擎目录。";
   }
  }
  catch(IOException){text="无法写入工具文件，请检查磁盘空间或文件占用。";}
  catch(UnauthorizedAccessException){text="工具目录不可写，请检查权限。";}
  catch{text=tool=="mpv"?"播放器修复失败，请重新打开 PGo 或重新下载安装包。":"安装失败，请重试或手动安装到引擎目录。";}
  finish(state,text);
 }
 // No website requests and no dependency on user-installed tools in --test.
 internal static bool Test(){
  const string sum="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  if(!Trusted(new Uri(FfZip))||!Trusted(new Uri(YtBase))||Trusted(new Uri("http://github.com/"))||
     Trusted(new Uri("https://github.com.invalid/"))||Trusted(new Uri("https://example.com@github.com/")))return false;
  if(Checksum(true,sum+"\n")!=sum||Checksum(false,sum+"  yt-dlp.exe\r\n"+sum+"  yt-dlp_x86.exe\n")!=sum)return false;
  try{Checksum(false,sum+"  yt-dlp_x86.exe");return false;}catch(InvalidDataException){}
  Validate(new MemoryStream(Encoding.ASCII.GetBytes("abc")),sum);
  try{Validate(new MemoryStream(new byte[1]),sum);return false;}catch(InvalidDataException){}
  var dir=Path.Combine(Path.GetTempPath(),"pgo-tools-test-"+Guid.NewGuid().ToString("N"));
  var stage=Path.Combine(dir,"stage");
  Directory.CreateDirectory(stage);
  try{
   using(var zip=new MemoryStream()){
    using(var z=new ZipArchive(zip,ZipArchiveMode.Create,true)){
     foreach(var name in new[]{"ffmpeg-version/bin/ffmpeg.exe","ffmpeg-version/bin/ffprobe.exe","../extra.exe"}){
      using(var file=z.CreateEntry(name).Open())file.WriteByte(1);
     }
    }
    zip.Position=0;Extract(zip,stage);
    if(File.Exists(Path.Combine(dir,"extra.exe"))||Directory.GetFiles(stage).Length!=2)return false;
   }
   var target=Path.Combine(dir,"ffmpeg.exe");
   File.WriteAllText(target,"previous");
   try{Publish(stage,dir,new[]{"ffmpeg.exe","missing.exe"});return false;}catch(IOException){}
   return File.ReadAllText(target)=="previous"&&!File.Exists(Path.Combine(dir,"ffprobe.exe"));
  }finally{
   foreach(var name in ffFiles){File.Delete(Path.Combine(stage,name));File.Delete(Path.Combine(dir,name));}
   File.Delete(Path.Combine(dir,"extra.exe"));Directory.Delete(stage);Directory.Delete(dir);
  }
 }
}
