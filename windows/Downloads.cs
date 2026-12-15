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

static class Downloads {
 static readonly object gate=new object();
 static string defaultFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyVideos,Environment.SpecialFolderOption.DoNotVerify),"PGo");
 static string locationFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","downloads.path");
 static string folder=ReadFolder();
 static string ReadFolder(){
  try{
   var value=File.ReadAllText(locationFile);
   if(Path.IsPathRooted(value)&&Path.GetFullPath(value)==value)return value;
  }catch{}
  return defaultFolder;
 }
 static string ChooseFolder(bool reset){
  string selected=reset?defaultFolder:null;
  if(!reset){
   var t=new Thread(()=>{
    try{
     using(var picker=new System.Windows.Forms.FolderBrowserDialog()){
      picker.Description="选择 PGo 下载目录";picker.SelectedPath=folder;
      if(picker.ShowDialog()==System.Windows.Forms.DialogResult.OK)selected=picker.SelectedPath;
     }
    }catch{selected="";}
   });
   t.SetApartmentState(ApartmentState.STA);t.Start();t.Join();
  }
  lock(gate){
   if(selected!=null){
    if(Busy)return "任务进行中，请等队列结束后再更改目录";
    if(selected=="")return "无法打开目录选择器";
    selected=Path.GetFullPath(selected);
    Directory.CreateDirectory(selected);
    using(new FileStream(Path.Combine(selected,Guid.NewGuid().ToString("N")+".tmp"),FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose)){}
    Directory.CreateDirectory(Path.GetDirectoryName(locationFile));
    File.WriteAllText(locationFile,selected);folder=selected;
   }
  }
  return null;
 }
 public class Job{
  public Job(){}
  public string id,limit,token,reason,title;
  public Job(string video,string cap){id=video;limit=cap;token=Guid.NewGuid().ToString("N");}
 }
 static List<Job> pending=new List<Job>(),failed=new List<Job>();
 static Job activeJob;
 static void Begin(Job job,bool probe){
  activeJob=job;
  if(key!=job.id||probe)heights.Clear();
  key=job.id;quality=job.limit;done="";Busy=true;engine=createEngine();phase=probe?"probe":"start";message=probe?"正在检测清晰度…":"正在连接媒体源…";
  var runner=engine;
  ThreadPool.QueueUserWorkItem(o=>runner.Run(probe,job.id,job.limit,folder,Parse,Finish));
 }
 static void Advance(bool finished=false){
  if((Busy&&!finished)||paused||pending.Count==0)return;
  var next=pending[0];pending.RemoveAt(0);
  Begin(next,false);
 }
 static string phase="idle", message="就绪", key="", quality="", done="";
 static SortedSet<int> heights=new SortedSet<int>();
 static Func<IDownloadEngine> createEngine=()=>new WindowsDownloadEngine();
 static IDownloadEngine engine;
 static bool paused,pauseRequested;
 static string queueFile=Path.Combine(Path.GetDirectoryName(locationFile),"download-queue.dat");
 static FileStream lease;
 static void Acquire(){
  if(lease!=null)return;
  Directory.CreateDirectory(Path.GetDirectoryName(queueFile));
  lease=File.Open(queueFile+".lock",FileMode.OpenOrCreate,FileAccess.Write,FileShare.None);
  try{
   folder=ReadFolder();
   var snapshot=QueueStore.Load(queueFile);
   pending=snapshot.pending;failed=snapshot.failed;
   paused=pending.Count>0;
  }catch{Release();throw new InvalidDataException("queue");}
 }
 static void Release(){
  if(lease!=null){lease.Dispose();lease=null;}
 }
 static void EditQueue(Action edit){
  var beforePending=new List<Job>(pending);
  var beforeFailed=new List<Job>(failed);
  try{edit();Save();}
  catch{pending=beforePending;failed=beforeFailed;throw;}
 }
 static void Save(){
  var jobs=new List<Job>(pending);
  if(phase=="start"&&activeJob!=null)jobs.Insert(0,activeJob);
  QueueStore.Save(queueFile,jobs,failed);
  if(pending.Count==0)paused=false;
 }
 static bool ValidInput(string id,string limit){
  return Key.IsMatch(id??"")&&Regex.IsMatch(limit??"",@"\A(best|[1-9][0-9]{1,4})\z");
 }
 internal static bool ValidJob(Job j){
  return j!=null&&ValidInput(j.id,j.limit)&&Regex.IsMatch(j.token??"",@"\A[a-f0-9]{32}\z");
 }
 public static volatile bool Busy;
 static readonly Regex Key=new Regex(@"\A[A-Za-z0-9_-]{4,100}\z");
 static readonly Regex Media=new Regex(@"\APGo-[A-Za-z0-9_-]{4,100}-(best|[0-9]{2,5})\.(mp4|webm|mkv|mov)\z",RegexOptions.IgnoreCase);
 static bool Valid(string name){
  if(String.IsNullOrEmpty(name)||!Media.IsMatch(name))return false;
  var f=new FileInfo(Path.Combine(folder,name));
  return f.Exists&&f.Length>0&&(f.Attributes&FileAttributes.ReparsePoint)==0;
 }
 static string Json(object value){return new JavaScriptSerializer().Serialize(value);}
 static void Finish(string state,string text){
  lock(gate){
   bool transfer=phase=="start";
   if(transfer&&pauseRequested){
    pauseRequested=false;
    if(state=="stopped"&&activeJob!=null){
     pending.Insert(0,activeJob);text="队列已暂停，恢复时将尝试续传。";
    }
   }
   if(state=="probed")text=heights.Count>0?"已读取可选清晰度":"未返回分辨率，可尝试最佳质量";
   if(state=="complete"){
    try{if(!Valid(done))state="error";}catch{state="error";}
    text=state=="complete"?"已保存到下载目录":"没有检测到完整的媒体文件";
   }
   if(phase=="start"&&state=="error"&&activeJob!=null){
    activeJob.reason=text;failed.Insert(0,activeJob);
    if(failed.Count>50)failed.RemoveAt(50);
   }
   activeJob=null;phase=state;message=text;engine=null;
   try{
    if(transfer)Save();
    if(!paused&&pending.Count>0)Advance(true);else Busy=false;
   }catch{Busy=false;phase="error";message="队列保存失败，已停止调度，请检查磁盘空间和目录权限。";}
   finally{if(!Busy)Release();}
  }
 }
 static void Parse(string line){
  lock(gate){
   if(line.StartsWith("FORMATS:")){
    foreach(Match m in Regex.Matches(line,@"\b\d{2,5}\b"))heights.Add(int.Parse(m.Value));
   }else if(line.StartsWith("PROGRESS:"))message=line.Substring(9).Trim();
   else if(line.StartsWith("FILE:"))done=Path.GetFileName(line.Substring(5).Trim());
  }
 }
 public static string Handle(string path){
  lock(gate){
   try{
    try{Acquire();}catch(InvalidDataException){return Json(new{error="下载队列无法解密或读取，原文件已保留。"});}
    catch(IOException){return Json(new{error="无法锁定下载队列，请检查是否有其他 PGo 窗口正在下载。"});}
    return Dispatch(path);
   }catch{return Json(new{error="无法保存或读取下载队列，请检查磁盘空间和权限。"});}
   finally{if(!Busy)Release();}
  }
 }
 static string Dispatch(string path){
  try{
   var q=HttpUtility.ParseQueryString(path.Substring(3));
   string op=q["op"],id=q["id"]??"",limit=q["quality"]??"best";
   if(op=="choose"||op=="resetFolder"){
    if(Busy)return Json(new{error="任务进行中，请等队列结束后再更改目录"});
    var problem=ChooseFolder(op=="resetFolder");if(problem!=null)return Json(new{error=problem});
   }
   lock(gate){
    var adapter=engine??createEngine();
    string token=q["token"]??"";
    if(op=="location"||op=="choose"||op=="resetFolder")return Json(new{folder,busy=Busy});
    if(op=="pause"){
     if(phase!="start"||!Busy||activeJob==null||token!=activeJob.token)return Json(new{error="任务已变化，请刷新"});
     paused=true;pauseRequested=true;engine.Cancel();
    }else if(op=="cancel"){
     if(Busy&&phase!="install"&&activeJob!=null&&token==activeJob.token){
      engine.Cancel();
     }
    }else if(op=="remove"){
     EditQueue(()=>{pending.RemoveAll(j=>j.token==token);failed.RemoveAll(j=>j.token==token);});
    }else if(op=="clear"){
     EditQueue(()=>pending.Clear());
    }else if(op=="resume"){
     if(Busy||!paused||pending.Count==0)return Json(new{error="当前没有可继续的队列"});
     if(!adapter.Available)return Json(new{error="请先安装 yt-dlp"});
     paused=false;Advance();
    }else if(op=="folder"||op=="tools"){
     string dir=op=="folder"?folder:adapter.ToolsPath;
     Directory.CreateDirectory(dir);Process.Start(new ProcessStartInfo(dir){UseShellExecute=true});
    }else if(op=="install"){
     if(Busy)return Json(new{error="已有任务进行中"});
     Busy=true;phase="install";message="正在从 GitHub 获取并校验引擎…";
     ThreadPool.QueueUserWorkItem(o=>adapter.Install(Finish));
    }else if(op!="status"){
     if((op!="probe"&&op!="start")||!ValidInput(id,limit))return Json(new{error="视频地址或清晰度无效"});
     if(!adapter.Available)return Json(new{error="请先安装 yt-dlp"});
     if(Busy&&(phase=="install"||op=="probe"))return Json(new{error="任务进行中，暂时无法检测清晰度"});
     var job=new Job(id,limit);
     if(!String.IsNullOrEmpty(q["title"])&&q["title"].Length<=180)job.title=q["title"];
     if(op=="probe")Begin(job,true);
     else{
      if((phase=="start"&&key==id&&quality==limit)||pending.Any(j=>j.id==id&&j.limit==limit))return Json(new{error="该视频和清晰度已在下载队列中"});
      if(pending.Count>=100)return Json(new{error="等待队列已满（100 条）"});
      EditQueue(()=>{failed.RemoveAll(j=>j.id==id&&j.limit==limit);pending.Add(job);});
      Advance();
     }
    }
    var files=Directory.Exists(folder)?new DirectoryInfo(folder).GetFiles("PGo-*").OrderByDescending(f=>f.LastWriteTimeUtc).Where(f=>Valid(f.Name)).Select(f=>new{name=f.Name,size=f.Length}).ToArray():null;
    long free=-1,total=-1;
    try{var drive=new DriveInfo(Path.GetPathRoot(folder));if(drive.DriveType==DriveType.Fixed){free=drive.AvailableFreeSpace;total=drive.TotalSize;}}catch{}
    return Json(new{free,total,phase,message,busy=Busy,active=activeJob,pending,failed,key,quality,heights=heights.Reverse().ToArray(),files,folder,paused=paused&&pending.Count>0,engine=adapter.Available,ffmpeg=adapter.CanMerge,canInstall=true});
   }
  }catch(IOException){
   return Json(new{error="读写下载队列或目录失败，请检查磁盘空间及权限。"});
  }
 }
 public static void StreamFile(string name,string headers,Stream output){
  if(!Valid(name))return;
  using(var file=File.OpenRead(Path.Combine(folder,name))){
   long offset=0,last=file.Length-1;
   var range=Regex.Match(headers,@"(?im)^Range: bytes=(\d+)-(\d*)\r?$");
   if(range.Success){
    if(!long.TryParse(range.Groups[1].Value,out offset)||offset>last)return;
    long end;if(long.TryParse(range.Groups[2].Value,out end))last=Math.Min(last,end);
    if(last<offset)return;
   }
   string mime=name.EndsWith(".webm")?"video/webm":name.EndsWith(".mkv")?"video/x-matroska":"video/mp4";
   long count=last-offset+1;
   string status=range.Success?"206 Partial Content\r\nContent-Range: bytes "+offset+"-"+last+"/"+file.Length:"200 OK";
   var bytes=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nContent-Type: "+mime+"\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: "+count+"\r\n\r\n");
   output.Write(bytes,0,bytes.Length);file.Position=offset;
   var buffer=new byte[65536];
   while(count>0){int n=file.Read(buffer,0,(int)Math.Min(count,buffer.Length));if(n<=0)break;output.Write(buffer,0,n);count-=n;}
  }
 }
 sealed class TestEngine : IDownloadEngine {
  public bool Available {get{return true;}}
  public bool CanMerge {get{return true;}}
  public string ToolsPath {get{return "";}}
  public void Install(Action<string,string> finish){throw new NotSupportedException();}
  public void Run(bool probe,string id,string limit,string dir,Action<string> parse,Action<string,string> finish){}
  public void Cancel(){Finish("stopped","cancelled");}
 }
 static bool TestRecovery(){
  createEngine=()=>new TestEngine();
  var first=new Job("sample01","720");
  var second=new Job("sample02","best");
  QueueStore.Save(queueFile,new List<Job>{first,second},new List<Job>());
  if(!Handle("dl?op=status").Contains("\"paused\":true")||Busy)return false;
  Handle("dl?op=resume");
  if(!Busy||activeJob.token!=first.token||pending.Count!=1)return false;
  if(!Handle("dl?op=start&id=sample01&quality=720").Contains("error"))return false;
  Handle("dl?op=start&id=sample03&quality=480");
  if(QueueStore.Load(queueFile).pending.Count!=3)return false;
  Finish("error","test");
  if(activeJob.token!=second.token||failed.Count!=1)return false;
  Handle("dl?op=start&id=sample01&quality=720");
  if(failed.Count!=0||pending.Count!=2)return false;
  Handle("dl?op=pause&token="+second.token);
  if(Busy||QueueStore.Load(queueFile).pending.First().token!=second.token)return false;
  Handle("dl?op=resume");
  if(!Busy||activeJob.token!=second.token)return false;
  Handle("dl?op=clear");
  Handle("dl?op=cancel&token="+second.token);
  return !Busy&&QueueStore.Load(queueFile).pending.Count==0;
 }
 public static bool Test(){
  queueFile=Path.Combine(Environment.CurrentDirectory,Guid.NewGuid().ToString("N")+".test");
  try{
  if(!QueueStore.Test(queueFile)||!TestRecovery())return false;
  Parse("FORMATS:[720,1080,720,null]");
  return heights.Count==2&&WindowsDownloadEngine.Args(false,"sample","720",null).Contains("b[height<=720]")&&
   !Media.IsMatch("../x.mp4")&&Media.IsMatch("PGo-test123-best.mp4")&&!Key.IsMatch("abcd --help")&&Handle("dl?op=start&id=bad%20input").Contains("error");
  }finally{Release();File.Delete(queueFile);File.Delete(queueFile+".lock");}
 }
}

