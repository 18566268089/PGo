using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Web;
using System.Web.Script.Serialization;
using System.Collections.Generic;

interface IDownloadEngine {
 bool Available {get;}
 bool CanMerge {get;}
 string ToolsPath {get;}
 void Install(string tool,Action<string> progress,Action<string,string> finish);
 void Run(bool probe,Downloads.Job job,string folder,Action<string> parse,Action<string,string> finish);
 void Cancel();
}

sealed class WindowsDownloadEngine : IDownloadEngine {
 readonly object sync=new object();
 Process process;
 bool cancelled;
 readonly CancellationTokenSource portalCancel=new CancellationTokenSource();
 public bool Available {get{return ToolSetup.Usable("yt",Find("yt-dlp.exe"));}}
 public bool CanMerge {get{return FF()!=null;}}
 public string ToolsPath {get{return tools;}}
 public void Cancel(){
  lock(sync){
   cancelled=true;
   portalCancel.Cancel();
   var p=process;
   if(p!=null)ThreadPool.QueueUserWorkItem(o=>StopTree(p));
  }
 }
 static string tools=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","Tools");
 internal static string Find(string name){
  var dirs=new List<string>{tools,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Tools")};
  dirs.AddRange((Environment.GetEnvironmentVariable("PATH")??"").Split(';'));
  if(name=="ffmpeg.exe")dirs.Add(Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","VideoCult","Shotcut")));
  string fallback=null;
  foreach(var dir in dirs){
   try{
    if(String.IsNullOrWhiteSpace(dir)||!Path.IsPathRooted(dir)||dir.StartsWith(@"\\"))continue;
    var file=Path.Combine(dir,name);
    if(!File.Exists(file))continue;
    // Prefer a usable pair over a standalone ffmpeg earlier on PATH.
    if(name!="ffmpeg.exe"||File.Exists(Path.Combine(dir,"ffprobe.exe")))return file;
    if(fallback==null)fallback=file;
   }catch(ArgumentException){}
  }
  return fallback;
 }
 static string FF(){
  var file=Find("ffmpeg.exe");
  if(!ToolSetup.Usable("ffmpeg",file))return null;
  var dir=Path.GetDirectoryName(file);
  return ToolSetup.Usable("ffprobe",Path.Combine(dir,"ffprobe.exe"))?dir:null;
 }
 public void Install(string tool,Action<string> progress,Action<string,string> finish){
  ToolSetup.Install(tool,tools,"PGo/0.60.0",progress,finish);
 }
 static string ErrorText(string line){
  if(line.Contains("403")||line.Contains("401")||line.Contains("451"))return "站点拒绝访问，请确认访问及下载权限。";
  if(line.Contains("429"))return "站点限流，请稍后再试。";
  if(line.Contains("410")||line.Contains("404"))return "媒体链接已失效或不可用。";
  if(line.IndexOf("format",StringComparison.OrdinalIgnoreCase)>=0)return "没有匹配的格式，请换清晰度或检查 FFmpeg。";
  if(line.Contains("DRM"))return "不支持受保护的媒体。";
  if(line.Contains("timed out")||line.Contains("resolve"))return "网络超时或域名解析失败。";
  return "引擎未能完成任务，请检查来源、网络或更新引擎。";
 }
 internal static string Args(bool probe,string id,string limit,string ff){
  string args="--ignore-config --no-plugin-dirs --no-playlist --no-cache-dir --no-colors --encoding utf-8 --socket-timeout 20 --retries 2 --fragment-retries 2 --abort-on-unavailable-fragments ";
  if(ff!=null)args+="--ffmpeg-location \""+ff+"\" ";
  if(probe)args+="--simulate --print \"FORMATS:%(formats.:.height)j\" ";
  else{
   string h=limit=="best"?"":"[height<="+limit+"]";
   string selector=ff==null?"b"+h:"bv"+h+"[ext=mp4]+ba[ext=m4a]/b"+h+"[ext=mp4]/bv"+h+"+ba/b"+h;
   args+="-f \""+selector+"\" --merge-output-format mp4/webm/mkv --continue --no-overwrites --newline --progress --no-simulate --progress-template \"download:PROGRESS:%(progress._percent_str)s | %(progress._speed_str)s | ETA %(progress._eta_str)s\" --print \"after_move:FILE:%(filepath)s\" -o \"PGo-"+id+"-"+limit+".%(ext)s\" ";
  }
  return args+"-- https://www.pornhub.com/view_video.php?viewkey="+id;
 }
 public void Run(bool probe,Downloads.Job job,string folder,Action<string> Parse,Action<string,string> Finish){
  if(job.site!="ph"){
   PortalMedia.Transfer(job,probe,folder,portalCancel.Token,Parse,Finish);
   return;
  }
  string id=job.id,limit=job.limit;
  try{
   Directory.CreateDirectory(folder);
   var start=new ProcessStartInfo(Find("yt-dlp.exe"),Args(probe,id,limit,FF())){
    UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,
    StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8,WorkingDirectory=folder};
   string error=null;
   using(var p=new Process{StartInfo=start}){
    p.OutputDataReceived+=(o,e)=>{if(e.Data!=null)Parse(e.Data);};
    p.ErrorDataReceived+=(o,e)=>{if(e.Data!=null&&e.Data.Contains("ERROR"))error=ErrorText(e.Data);};
    lock(sync){
     if(!cancelled){p.Start();process=p;}
    }
    if(process==null){Finish("stopped","已取消");return;
    }
    p.BeginOutputReadLine();p.BeginErrorReadLine();
    bool timeout=!p.WaitForExit(probe?65000:21600000);
    if(timeout)StopTree(p);
    p.WaitForExit();
    lock(sync){process=null;}
    if(cancelled)Finish("stopped","已取消，未完成的分片可保留供重试");
    else if(timeout)Finish("error","请求超时");
    else if(p.ExitCode!=0)Finish("error",error??"引擎退出，代码 "+p.ExitCode);
    else {
     Finish(probe?"probed":"complete","");
    }
   }
  }catch(Exception){Finish("error","启动或写入失败，请检查引擎和视频文件夹权限。");}
 }
 internal static void StopTree(Process p){
  try{
   if(p==null||p.HasExited)return;
   using(var t=Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"taskkill.exe"),"/PID "+p.Id+" /T /F"){UseShellExecute=false,CreateNoWindow=true})){t.WaitForExit(3000);}
   if(!p.HasExited)p.Kill();
  }catch{try{if(p!=null&&!p.HasExited)p.Kill();}catch{}}
 }
}
