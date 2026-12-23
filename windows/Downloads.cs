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
  public string site="ph"; // Also the default for v1 jobs without a source.
  public bool @private;
  public string id,limit,token,reason,title;
  public Job(string video,string cap){id=video;limit=cap;token=Guid.NewGuid().ToString("N");}
  public bool Same(Job other){return site==other.site&&id==other.id&&limit==other.limit;}
 }
 sealed class Running {
  public Job job;
  public IDownloadEngine engine;
  public string phase,message,done;
  public bool pauseRequested;
 }
 static List<Job> pending=new List<Job>(),failed=new List<Job>();
 static List<Running> active=new List<Running>();
 static Job activeJob {get{return active.Count>0?active[0].job:null;}}
 static HashSet<string> enabled=new HashSet<string>{"ph"};
 static void SetSites(HashSet<string> sites){
  if(enabled.SetEquals(sites))return;
  enabled=sites;
  OnlineVideo.SetSites(sites);
  if(!enabled.Contains(keySite)){key="";heights.Clear();}
  foreach(var slot in active.ToArray()){
   if(slot.job==null||enabled.Contains(slot.job.site))continue;
   slot.pauseRequested=slot.phase=="start";slot.engine.Cancel();
  }
  if(lease!=null&&!paused)Advance();
 }
 static int maxConcurrent=2;
 static void Begin(Job job,bool probe){
  if(keySite!=job.site||key!=job.id||probe)heights.Clear();
  keySite=job.site;key=job.id;quality=job.limit;Busy=true;
  var runner=createEngine();
  var slot=new Running{job=job,engine=runner,phase=probe?"probe":"start",message=probe?"正在检测清晰度…":"正在连接媒体源…",done=""};
  active.Add(slot);
  phase=slot.phase;message=slot.message;
  ThreadPool.QueueUserWorkItem(o=>runner.Run(probe,job,folder,line=>Parse(slot,line),(s,t)=>FinishSlot(slot,s,t)));
 }
 static void Advance(bool finished=false){
  if(paused||pending.Count==0||phase=="install"&&Busy)return;
  if(active.Any(r=>r.phase=="probe"||r.phase=="install"))return;
  while(pending.Count>0&&active.Count<maxConcurrent){
   var next=pending.FirstOrDefault(j=>enabled.Contains(j.site));
   if(next==null){
    if(active.Count==0){paused=true;message="任务所属站点已停用，重新启用后可继续。";}
    return;
   }
   pending.Remove(next);
   Begin(next,false);
  }
 }
 static string phase="idle", message="就绪", key="", keySite="ph", quality="";
 static bool toolsChecking;
 static string installing="",toolsError="";
 static void CheckTools(){
  if(toolsChecking||Busy&&phase=="install")return;
  toolsChecking=true;toolsError="";
  ThreadPool.QueueUserWorkItem(o=>{
   try{ToolSetup.Inspect();}
   catch{lock(gate){toolsError="环境检测失败，请检查引擎目录或重新检测。";}}
   finally{lock(gate){toolsChecking=false;}}
  });
 }
 static SortedSet<int> heights=new SortedSet<int>();
 static Func<IDownloadEngine> createEngine=()=>new WindowsDownloadEngine();
 static bool paused;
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
  for(int i=active.Count-1;i>=0;i--)if(active[i].phase=="start"&&active[i].job!=null)jobs.Insert(0,active[i].job);
  QueueStore.Save(queueFile,jobs,failed);
  if(pending.Count==0&&active.Count==0)paused=false;
 }
 static bool ValidInput(string site,string id,string limit){
  return PortalMedia.ValidId(site,id)&&Regex.IsMatch(limit??"",@"\A(best|[1-9][0-9]{1,4})\z");
 }
 internal static bool ValidJob(Job j){
  return j!=null&&ValidInput(j.site,j.id,j.limit)&&Regex.IsMatch(j.token??"",@"\A[a-f0-9]{32}\z");
 }
 public static volatile bool Busy;
 static readonly Regex Media=new Regex(@"\APGo-(?:[A-Za-z0-9_-]{4,100}|(?<site>eporner|xv|jable|missav)\.(?<hidden>private\.)?[a-zA-Z0-9_-]{1,80})-(best|[0-9]{2,5})\.(mp4|webm|mkv|mov)\z",RegexOptions.IgnoreCase);
 static bool Valid(string name){
  if(String.IsNullOrEmpty(name)||!Media.IsMatch(name))return false;
  var f=new FileInfo(Path.Combine(folder,name));
  return f.Exists&&f.Length>0&&(f.Attributes&FileAttributes.ReparsePoint)==0;
 }
 static string Json(object value){return new JavaScriptSerializer().Serialize(value);}
 static void Finish(string state,string text){
  lock(gate){
   if(active.Count>0){FinishSlot(active[0],state,text);return;}
   phase=state;message=text;Busy=false;Release();
  }
 }
 static void FinishSlot(Running slot,string state,string text){
  lock(gate){
   if(!active.Remove(slot))return;
   bool transfer=slot.phase=="start";
   if(transfer&&slot.pauseRequested){
    slot.pauseRequested=false;
    if(state=="stopped"&&slot.job!=null){
     pending.Insert(0,slot.job);text="队列已暂停，恢复时将尝试续传。";
    }
   }
   if(state=="probed")text=heights.Count>0?"已读取可选清晰度":"未返回分辨率，可尝试最佳质量";
   if(state=="complete"){
    try{if(!Valid(slot.done))state="error";}catch{state="error";}
    text=state=="complete"?"已保存到下载目录":"没有检测到完整的媒体文件";
   }
   if(transfer&&state=="error"&&slot.job!=null){
    slot.job.reason=text;failed.Insert(0,slot.job);
    if(failed.Count>50)failed.RemoveAt(50);
   }
   if(active.Count>0){
    phase=active[0].phase;message=active[0].message;
   }else{
    phase=state;message=text;
   }
   try{
    if(transfer)Save();
    if(!paused&&pending.Count>0)Advance(true);
    Busy=active.Count>0;
   }catch{Busy=false;phase="error";message="队列保存失败，已停止调度，请检查磁盘空间和目录权限。";}
   finally{if(!Busy)Release();}
  }
 }
 static void Parse(string line){
  lock(gate){if(active.Count>0)Parse(active[0],line);else if(line.StartsWith("FORMATS:")){foreach(Match m in Regex.Matches(line,@"\b\d{2,5}\b"))heights.Add(int.Parse(m.Value));}}
 }
 static void Parse(Running slot,string line){
  lock(gate){
   if(line.StartsWith("FORMATS:")&&slot.job.site==keySite&&slot.job.id==key&&enabled.Contains(keySite)){
    foreach(Match m in Regex.Matches(line,@"\b\d{2,5}\b"))heights.Add(int.Parse(m.Value));
   }else if(line.StartsWith("PROGRESS:")){
    slot.message=line.Substring(9).Trim();
    if(active.Count>0&&active[0]==slot)message=slot.message;
   }else if(line.StartsWith("FILE:"))slot.done=Path.GetFileName(line.Substring(5).Trim());
  }
 }
 public static string Handle(string path){
  lock(gate){
   try{
    var command=HttpUtility.ParseQueryString(path.Substring(3));
    var op=command["op"];
    if((op=="sites"||op=="start"||op=="probe"||op=="resume")&&command["enabledSites"]!=null){
     var requested=new HashSet<string>(command["enabledSites"].Split(new[]{','},StringSplitOptions.RemoveEmptyEntries));
     if(requested.Any(s=>s!="ph"&&s!="eporner"&&s!="xv"&&s!="jable"&&s!="missav"))return Json(new{error="未知下载来源"});
     // Site shutdown must not depend on a writable queue or an available downloader.
     SetSites(requested);
     if(op=="sites"&&command["playbackSites"]!=null){
      var play=new HashSet<string>(requested);
      foreach(var s in command["playbackSites"].Split(new[]{','},StringSplitOptions.RemoveEmptyEntries))
       if(s=="jable"||s=="missav")play.Add(s);
      OnlineVideo.SetSites(play);
     }
    }
    if(op=="sites")return "{}";
    try{Acquire();}catch(InvalidDataException){return Json(new{error="下载队列无法解密或读取，原文件已保留。"});}
    catch(IOException){return Json(new{error="无法锁定下载队列，请检查是否有其他 PGo 窗口正在下载。"});}
    return Dispatch(command);
   }catch{return Json(new{error="无法保存或读取下载队列，请检查磁盘空间和权限。"});}
   finally{if(!Busy)Release();}
  }
 }
 static string Dispatch(System.Collections.Specialized.NameValueCollection q){
  try{
   string op=q["op"],id=q["id"]??"",site=q["site"]??"ph",limit=q["quality"]??"best";
   if(op=="choose"||op=="resetFolder"){
    if(Busy)return Json(new{error="任务进行中，请等队列结束后再更改目录"});
    var problem=ChooseFolder(op=="resetFolder");if(problem!=null)return Json(new{error=problem});
   }
   lock(gate){
    var adapter=active.Count>0?active[0].engine:createEngine();
    string token=q["token"]??"";
    if(op=="location"||op=="choose"||op=="resetFolder")return Json(new{folder,busy=Busy});
    if(op=="concurrency"){
     int n;if(int.TryParse(q["value"],out n)&&n>=1&&n<=3){maxConcurrent=n;if(!paused)Advance();}
    }else if(op=="pause"){
     var transfers=active.Where(r=>r.phase=="start").ToList();
     if(transfers.Count==0)return Json(new{error="任务已变化，请刷新"});
     paused=true;
     foreach(var r in transfers){r.pauseRequested=true;r.engine.Cancel();}
    }else if(op=="cancel"){
     var target=active.FirstOrDefault(r=>r.phase!="install"&&r.job!=null&&r.job.token==token);
     if(target!=null)target.engine.Cancel();
    }else if(op=="remove"){
     EditQueue(()=>{pending.RemoveAll(j=>j.token==token);failed.RemoveAll(j=>j.token==token);});
    }else if(op=="clear"){
     EditQueue(()=>pending.Clear());
    }else if(op=="resume"){
     if((Busy&&active.Count>=maxConcurrent)||!paused||pending.Count==0)return Json(new{error="当前没有可继续的队列"});
     if(!pending.Any(j=>enabled.Contains(j.site)))return Json(new{error="请先启用暂停任务所属的来源"});
     if(!adapter.Available)return Json(new{error="请先安装 yt-dlp"});
     paused=false;Advance();
    }else if(op=="folder"||op=="tools"){
     string dir=op=="folder"?folder:adapter.ToolsPath;
     Directory.CreateDirectory(dir);Process.Start(new ProcessStartInfo(dir){UseShellExecute=true});
    }else if(op=="install"){
     string tool=q["tool"]??"yt";
     if(tool!="yt"&&tool!="ffmpeg"&&tool!="mpv")return Json(new{error="未知组件"});
     if(Busy||toolsChecking)return Json(new{error="请等待当前任务或环境检测完成"});
     installing=tool;toolsError="";Busy=true;phase="install";
     message=tool=="mpv"?"正在从安装包恢复播放器…":"正在获取发布文件…";
     ThreadPool.QueueUserWorkItem(o=>adapter.Install(tool,
      text=>{lock(gate){message=text;}},
      (state,text)=>{lock(gate){installing="";if(state=="error")toolsError=text;Finish(state,text);}}));
    }else if(op=="inspect"){
     CheckTools();
    }else if(op!="status"){
     if((op!="probe"&&op!="start")||!ValidInput(site,id,limit))return Json(new{error="视频地址或清晰度无效"});
     if(!enabled.Contains(site))return Json(new{error="来源已停用"});
     if(!adapter.Available)return Json(new{error="请先安装 yt-dlp"});
     if(Busy&&(phase=="install"||op=="probe"))return Json(new{error="任务进行中，暂时无法检测清晰度"});
     var job=new Job(id,limit){site=site,@private=q["private"]=="1"};
     if(!job.@private&&!String.IsNullOrEmpty(q["title"])&&q["title"].Length<=180)job.title=q["title"];
     if(op=="probe")Begin(job,true);
     else{
      if(active.Any(r=>r.phase=="start"&&r.job!=null&&r.job.Same(job))||pending.Any(j=>j.Same(job)))return Json(new{error="该视频和清晰度已在下载队列中"});
      if(pending.Count>=100)return Json(new{error="等待队列已满（100 条）"});
      EditQueue(()=>{failed.RemoveAll(j=>j.Same(job));pending.Add(job);});
      Advance();
     }
    }
    var files=Directory.Exists(folder)?new DirectoryInfo(folder).GetFiles("PGo-*").OrderByDescending(f=>f.LastWriteTimeUtc).Where(f=>Valid(f.Name)).Select(f=>{
     var fields=Media.Match(f.Name).Groups;
     return new{name=f.Name,size=f.Length,site=fields["site"].Success?fields["site"].Value.ToLowerInvariant():"ph",@private=fields["hidden"].Success};
    }).ToArray():null;
    long free=-1,total=-1;
    try{var drive=new DriveInfo(Path.GetPathRoot(folder));if(drive.DriveType==DriveType.Fixed){free=drive.AvailableFreeSpace;total=drive.TotalSize;}}catch{}
    var actives=active.Where(r=>r.job!=null).Select(r=>new{r.job.site,r.job.id,r.job.limit,r.job.token,r.job.title,r.job.@private,r.phase,r.message}).ToArray();
    return Json(new{free,total,phase,message,busy=Busy,active=activeJob,actives,concurrency=maxConcurrent,pending,failed,key,keySite,quality,heights=heights.Reverse().ToArray(),files,folder,paused=paused&&pending.Count>0,engine=adapter.Available,ffmpeg=adapter.CanMerge,canInstall=true,
     tools=ToolSetup.Last,toolsChecking,installing,toolsError});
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
  Action<string,string> doneCb;
  readonly ManualResetEventSlim started=new ManualResetEventSlim();
  public bool Available {get{return true;}}
  public bool CanMerge {get{return true;}}
  public string ToolsPath {get{return "";}}
  public void Install(string tool,Action<string> progress,Action<string,string> finish){throw new NotSupportedException();}
  public void Run(bool probe,Job job,string dir,Action<string> parse,Action<string,string> finish){doneCb=finish;started.Set();}
  public void Cancel(){if(!started.Wait(3000))throw new TimeoutException();doneCb("stopped","cancelled");}
 }
 static bool TestRecovery(){
  maxConcurrent=1;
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
  if(Busy||QueueStore.Load(queueFile).pending.Count!=0)return false;
  Handle("dl?op=concurrency&value=2");
  Handle("dl?op=start&id=conc0001&quality=720");
  Handle("dl?op=start&id=conc0002&quality=720");
  if(active.Count!=2||pending.Count!=0)return false;
  Handle("dl?op=pause&token="+active[0].job.token);
  if(Busy||active.Count!=0||pending.Count!=2)return false;
  Handle("dl?op=clear");
  maxConcurrent=2;
  return !Busy&&pending.Count==0;
 }
 static bool TestSiteJobs(){
  if(!Handle("dl?op=start&site=xv&id=sample01").Contains("error"))return false;
  Handle("dl?op=sites&enabledSites=ph,eporner,xv");
  if(!Handle("dl?op=start&site=xv&id=BadID").Contains("error")||
     !Handle("dl?op=probe&site=eporner&id=bad%2Fid").Contains("error"))return false;
  Handle("dl?op=probe&site=eporner&id=sample01");Parse("FORMATS:[720,1080]");Finish("probed","test");
  if(keySite!="eporner"||heights.Count!=2)return false;
  Handle("dl?op=start&site=xv&id=sample01&private=1&title=hidden");
  if(heights.Count!=0||!activeJob.@private||activeJob.title!=null)return false;
  Handle("dl?op=start&site=eporner&id=sample01");
  Handle("dl?op=start&id=sample01");
  if(active.Count!=2||pending.Count!=1||!Handle("dl?op=start&site=eporner&id=sample01").Contains("error"))return false;
  Handle("dl?op=sites&enabledSites=ph,eporner");
  if(active.Count!=2||active.Any(r=>r.job.site=="xv")||pending.Single().site!="xv")return false;
  Handle("dl?op=pause");
  var stored=QueueStore.Load(queueFile);
  if(stored.pending.Select(j=>j.site).Distinct().Count()!=3||!stored.pending.Single(j=>j.site=="xv").@private)return false;
  Handle("dl?op=resume&enabledSites=ph");
  if(active.Single().job.site!="ph"||pending.Count!=2)return false;
  Handle("dl?op=clear");Handle("dl?op=cancel&token="+activeJob.token);
  return !Busy&&pending.Count==0;
 }
 public static bool Test(){
  queueFile=Path.Combine(Environment.CurrentDirectory,Guid.NewGuid().ToString("N")+".test");
  try{
  if(!ToolSetup.Test()||!QueueStore.Test(queueFile)||!TestRecovery()||!TestSiteJobs())return false;
  if(!Handle("dl?op=install&tool=unknown").Contains("error")||Busy)return false;
  Parse("FORMATS:[720,1080,720,null]");
  return heights.Count==2&&WindowsDownloadEngine.Args(false,"sample","720",null).Contains("b[height<=720]")&&
   !Media.IsMatch("../x.mp4")&&Media.IsMatch("PGo-test123-best.mp4")&&Media.IsMatch("PGo-eporner.sample-best.mp4")&&
   !PortalMedia.ValidId("ph","abcd --help")&&Handle("dl?op=start&id=bad%20input").Contains("error");
  }finally{Release();File.Delete(queueFile);File.Delete(queueFile+".lock");}
 }
}

