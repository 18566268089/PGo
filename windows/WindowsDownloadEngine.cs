using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Web;
using System.Web.Script.Serialization;
using System.Collections.Generic;

interface IDownloadEngine {
 bool Available {get;}
 bool CanMerge {get;}
 string ToolsPath {get;}
 void Install(Action<string,string> finish);
 void Run(bool probe,string id,string limit,string folder,Action<string> parse,Action<string,string> finish);
 void Cancel();
}

sealed class WindowsDownloadEngine : IDownloadEngine {
 readonly object sync=new object();
 Process process;
 bool cancelled;
 public bool Available {get{return Find("yt-dlp.exe")!=null;}}
 public bool CanMerge {get{return FF()!=null;}}
 public string ToolsPath {get{return tools;}}
 public void Cancel(){
  lock(sync){
   cancelled=true;
   var p=process;
   if(p!=null)ThreadPool.QueueUserWorkItem(o=>StopTree(p));
  }
 }
 static string tools=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","Tools");
 internal static string Find(string name){
  var dirs=new List<string>{tools,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Tools")};
  dirs.AddRange((Environment.GetEnvironmentVariable("PATH")??"").Split(';'));
  if(name=="ffmpeg.exe")dirs.Add(Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","VideoCult","Shotcut")));
  foreach(var dir in dirs){
   if(String.IsNullOrWhiteSpace(dir)||!Path.IsPathRooted(dir)||dir.StartsWith(@"\\"))continue;
   var file=Path.Combine(dir,name);
   if(File.Exists(file))return file;
  }
  return null;
 }
 static string FF(){
  var file=Find("ffmpeg.exe");
  return file!=null&&File.Exists(Path.Combine(Path.GetDirectoryName(file),"ffprobe.exe"))?Path.GetDirectoryName(file):null;
 }
 public void Install(Action<string,string> Finish){
  string temp=null;
  try{
   Directory.CreateDirectory(tools);
   temp=Path.Combine(tools,Guid.NewGuid().ToString("N")+".tmp");
   const string url="https://github.com/yt-dlp/yt-dlp/releases/latest/download/";
   using(var wc=new WebClient()){
    wc.Headers["User-Agent"]="PGo/0.17.0";
    string sums=wc.DownloadString(url+"SHA2-256SUMS");
    var match=Regex.Match(sums,@"(?im)^([a-f0-9]{64})\s+\*?yt-dlp\.exe\s*$");
    if(!match.Success)throw new InvalidDataException();
    wc.DownloadFile(url+"yt-dlp.exe",temp);
    using(var sha=SHA256.Create())using(var fs=File.OpenRead(temp)){
     var actual=BitConverter.ToString(sha.ComputeHash(fs)).Replace("-","");
     if(!actual.Equals(match.Groups[1].Value,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
    }
    var dest=Path.Combine(tools,"yt-dlp.exe");
    if(File.Exists(dest))File.Replace(temp,dest,null);else File.Move(temp,dest);
   }
   Finish("ready","引擎校验通过，已安装");
  }catch(InvalidDataException){Finish("error","校验失败，未安装。请稍后重试。");}
  catch(Exception){Finish("error","安装失败，请检查 GitHub 连接或手动安装。");}
  finally{try{if(temp!=null)File.Delete(temp);}catch{}}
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
 public void Run(bool probe,string id,string limit,string folder,Action<string> Parse,Action<string,string> Finish){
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
 static void StopTree(Process p){
  try{
   if(p==null||p.HasExited)return;
   using(var t=Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"taskkill.exe"),"/PID "+p.Id+" /T /F"){UseShellExecute=false,CreateNoWindow=true})){t.WaitForExit(3000);}
   if(!p.HasExited)p.Kill();
  }catch{try{if(p!=null&&!p.HasExited)p.Kill();}catch{}}
 }
}
