using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[ComVisible(true),Guid("49511172-CC67-4BCA-9923-137112F4C4CC"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ScriptDone { [PreserveSig] int Invoke(int hr,[MarshalAs(UnmanagedType.LPWStr)]string jsonResult); }

// Dedicated WebView2 fetcher for Jable and MissAV on Windows.
// Uses real Chromium TLS/cookies and shows a visible verification window when Cloudflare requires human interaction.
static class JavWebFetcher {
 internal sealed class Result {
  public int Code;
  public string Body="",Host="",Error="";
 }
 static readonly object fetchLock=new object();
 static readonly object initLock=new object();
 static FetchForm form;
 static Thread uiThread;
 static ManualResetEventSlim readyEvent;
 static volatile bool unavailable;

 internal static Result FetchHtml(string url,string siteLabel,CancellationToken stop){
  if(unavailable)return null;
  var proc=DesktopWindow.Loader();
  if(proc==IntPtr.Zero){unavailable=true;return null;}
  lock(fetchLock){
   stop.ThrowIfCancellationRequested();
   var hostForm=EnsureForm(proc);
   if(hostForm==null)return null;
   return hostForm.RunFetch(url,siteLabel,stop);
  }
 }

 static FetchForm EnsureForm(IntPtr proc){
  lock(initLock){
   if(form!=null&&!form.IsDisposed&&form.WebReady)return form;
   if(unavailable)return null;
   readyEvent=new ManualResetEventSlim(false);
   uiThread=new Thread(()=>{
    try{
     Application.EnableVisualStyles();
     var f=new FetchForm(proc,readyEvent);
     form=f;
     Application.Run(f);
    }catch{
     unavailable=true;
     readyEvent.Set();
    }
   }){IsBackground=true,Name="PGo-JavWebView"};
   uiThread.SetApartmentState(ApartmentState.STA);
   uiThread.Start();
   readyEvent.Wait(12000);
   if(form==null||form.IsDisposed||!form.WebReady){
    unavailable=true;
    return null;
   }
   return form;
  }
 }

 [ComVisible(true),ClassInterface(ClassInterfaceType.None)]
 sealed class FetchForm : Form,EnvReady,ControllerReady,Loaded,ScriptDone {
  delegate int CreateEnv(IntPtr browser,[MarshalAs(UnmanagedType.LPWStr)]string data,IntPtr options,EnvReady cb);
  delegate int AttachCtrl(IntPtr env,IntPtr hwnd,ControllerReady cb);
  delegate int ReadPtr(IntPtr obj,out IntPtr value);
  delegate int GetInt(IntPtr obj,out int value);
  delegate int SetInt(IntPtr obj,int value);
  delegate int SetBoundsNative(IntPtr obj,Rect rect);
  delegate int NavigateUrl(IntPtr obj,[MarshalAs(UnmanagedType.LPWStr)]string url);
  delegate int Subscribe(IntPtr obj,IntPtr handler,out long token);
  delegate int ExecScript(IntPtr obj,[MarshalAs(UnmanagedType.LPWStr)]string script,ScriptDone cb);
  delegate int StopView(IntPtr obj);
  delegate int ReloadView(IntPtr obj);
  delegate int CloseView(IntPtr obj);
  [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
  static T Method<T>(IntPtr self,int slot) where T:class {
   return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(self),slot*IntPtr.Size),typeof(T));
  }

  readonly IntPtr loaderProc;
  readonly ManualResetEventSlim initSignal;
  readonly JavaScriptSerializer serializer=new JavaScriptSerializer{MaxJsonLength=26*1024*1024};
  readonly Panel topBar=new Panel{Dock=DockStyle.Top,Height=42,BackColor=Color.FromArgb(24,26,33)};
  readonly Label hintLabel=new Label{Dock=DockStyle.Fill,ForeColor=Color.White,TextAlign=ContentAlignment.MiddleLeft,Padding=new Padding(12,0,8,0),Text="Cloudflare 验证"};
  readonly Button reloadBtn=new Button{Dock=DockStyle.Right,Width=68,Text="刷新",FlatStyle=FlatStyle.Flat,ForeColor=Color.White,BackColor=Color.FromArgb(45,49,62)};
  readonly Button cancelBtn=new Button{Dock=DockStyle.Right,Width=68,Text="取消",FlatStyle=FlatStyle.Flat,ForeColor=Color.White,BackColor=Color.FromArgb(62,38,44)};
  readonly System.Windows.Forms.Timer pollTimer=new System.Windows.Forms.Timer{Interval=380};
  IntPtr controller,view;
  internal volatile bool WebReady;

  ManualResetEventSlim fetchDone;
  Result fetchResult;
  bool fetching,shownForCf,pageFinished,waitingHtml,waitingScript;
  string currentUrl="",currentHost="",currentSite="",expectToken="";
  DateTime startedAt,cfSeenAt;

  internal FetchForm(IntPtr proc,ManualResetEventSlim ready){
   loaderProc=proc;initSignal=ready;
   Text="Cloudflare 验证 · PGo";
   BackColor=Color.FromArgb(16,17,21);
   Size=new Size(960,720);
   StartPosition=FormStartPosition.Manual;
   Location=new Point(-32000,-32000);
   Opacity=0;
   ShowInTaskbar=false;
   reloadBtn.Click+=(s,e)=>{if(view!=IntPtr.Zero)try{Method<ReloadView>(view,31)(view);}catch{}};
   cancelBtn.Click+=(s,e)=>Complete(new Result{Code=403,Host=currentHost,Error=currentSite+" 已取消验证"});
   topBar.Controls.Add(hintLabel);
   topBar.Controls.Add(reloadBtn);
   topBar.Controls.Add(cancelBtn);
   Controls.Add(topBar);
   pollTimer.Tick+=(s,e)=>PollTick();
   Shown+=(s,e)=>{
    try{
     var create=(CreateEnv)Marshal.GetDelegateForFunctionPointer(loaderProc,typeof(CreateEnv));
     var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","WebView2-Jav");
     Directory.CreateDirectory(dir);
     Marshal.ThrowExceptionForHR(create(IntPtr.Zero,dir,IntPtr.Zero,this));
    }catch{initSignal.Set();Close();}
   };
  }

  protected override void OnFormClosing(FormClosingEventArgs e){
   if(fetching&&e.CloseReason==CloseReason.UserClosing){
    e.Cancel=true;
    Complete(new Result{Code=403,Host=currentHost,Error=currentSite+" 已取消验证"});
    return;
   }
   pollTimer.Stop();
   if(controller!=IntPtr.Zero){try{Method<CloseView>(controller,24)(controller);}catch{}Marshal.Release(controller);controller=IntPtr.Zero;}
   if(view!=IntPtr.Zero){Marshal.Release(view);view=IntPtr.Zero;}
   base.OnFormClosing(e);
  }

  protected override void OnResize(EventArgs e){
   base.OnResize(e);
   ResizeView();
  }

  void ResizeView(){
   if(controller!=IntPtr.Zero){
    int top=topBar.Height;
    Method<SetBoundsNative>(controller,6)(controller,new Rect{left=0,top=top,right=Math.Max(1,ClientSize.Width),bottom=Math.Max(top+1,ClientSize.Height)});
   }
  }

  void SetVisibleForCf(bool show){
   shownForCf=show;
   if(show){
    hintLabel.Text=currentSite+" 需要 Cloudflare 人机验证，请在下方完成验证（通过后自动继续）";
    var area=Screen.FromPoint(Cursor.Position).WorkingArea;
    Location=new Point(area.Left+Math.Max(0,(area.Width-Width)/2),area.Top+Math.Max(0,(area.Height-Height)/2));
    Opacity=1;
    ShowInTaskbar=true;
    TopMost=true;
    if(!Visible)Show();
    if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
    Activate();
    ResizeView();
   }else{
    TopMost=false;
    ShowInTaskbar=false;
    Opacity=0;
    Location=new Point(-32000,-32000);
   }
  }

  int EnvReady.Invoke(int hr,IntPtr env){
   try{
    Marshal.ThrowExceptionForHR(hr);
    if(env==IntPtr.Zero)throw new InvalidOperationException();
    Marshal.ThrowExceptionForHR(Method<AttachCtrl>(env,3)(env,Handle,this));
   }catch{initSignal.Set();}
   return 0;
  }

  int ControllerReady.Invoke(int hr,IntPtr obj){
   try{
    Marshal.ThrowExceptionForHR(hr);
    if(obj==IntPtr.Zero)throw new InvalidOperationException();
    Marshal.AddRef(obj);controller=obj;
    Marshal.ThrowExceptionForHR(Method<ReadPtr>(controller,25)(controller,out view));
    var ptr=Marshal.GetComInterfaceForObject(this,typeof(Loaded));long token;
    try{Marshal.ThrowExceptionForHR(Method<Subscribe>(view,15)(view,ptr,out token));}finally{Marshal.Release(ptr);}
    ResizeView();
    Marshal.ThrowExceptionForHR(Method<SetInt>(controller,4)(controller,1));
    WebReady=true;
   }catch{}
   finally{initSignal.Set();}
   return 0;
  }

  int Loaded.Invoke(IntPtr sender,IntPtr args){
   pageFinished=true;
   return 0;
  }

  internal Result RunFetch(string url,string siteLabel,CancellationToken stop){
   var signal=new ManualResetEventSlim(false);
   BeginInvoke(new Action(()=>{
    fetching=true;shownForCf=false;pageFinished=false;waitingHtml=false;waitingScript=false;
    currentUrl=url;currentSite=siteLabel;
    expectToken=url.IndexOf("jable",StringComparison.OrdinalIgnoreCase)>=0?"jable":"missav";
    Uri u;currentHost=Uri.TryCreate(url,UriKind.Absolute,out u)?u.Host:"";
    startedAt=DateTime.UtcNow;cfSeenAt=DateTime.MinValue;
    fetchDone=signal;fetchResult=null;
    SetVisibleForCf(false);
    try{
     Marshal.ThrowExceptionForHR(Method<NavigateUrl>(view,5)(view,url));
     pollTimer.Start();
    }catch{
     Complete(new Result{Code=0,Host=currentHost,Error=siteLabel+" WebView2 导航失败"});
    }
   }));
   using(stop.Register(()=>{
    try{BeginInvoke(new Action(()=>Complete(new Result{Code=0,Host=currentHost,Error=siteLabel+" 请求已取消"})));}catch{}
   })){
    if(!signal.Wait(95000)){
     try{BeginInvoke(new Action(()=>Complete(new Result{Code=0,Host=currentHost,Error=siteLabel+" 请求超时"})));}catch{}
    }
   }
   return fetchResult??new Result{Code=0,Host=currentHost,Error=siteLabel+" 请求超时"};
  }

  void Complete(Result res){
   if(!fetching)return;
   fetching=false;
   pollTimer.Stop();
   SetVisibleForCf(false);
   try{
    if(view!=IntPtr.Zero){
     Method<StopView>(view,43)(view);
     Method<NavigateUrl>(view,5)(view,"about:blank");
    }
   }catch{}
   fetchResult=res;
   var done=fetchDone;fetchDone=null;
   if(done!=null)done.Set();
  }

  void PollTick(){
   if(!fetching||waitingScript||view==IntPtr.Zero)return;
   double elapsed=(DateTime.UtcNow-startedAt).TotalSeconds;
   if(elapsed>(shownForCf?90:18)){
    Complete(new Result{Code=0,Host=currentHost,Error=shownForCf?(currentSite+" Cloudflare 验证超时"):(currentSite+" 页面加载超时")});
    return;
   }
   waitingScript=true;
   waitingHtml=false;
   const string probe=@"(()=>{
    var t=(document.title||'').trim();
    var cf=!!(document.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*=""challenges.cloudflare.com""],#turnstile-wrapper,input[name=""cf-turnstile-response""]')
     ||/^(just a moment|attention required|please wait|请稍候|稍等)/i.test(t));
    var html=document.documentElement?document.documentElement.outerHTML:'';
    var fast=!cf&&(/\.m3u8|eval\(function\(p,a,c,k,e,[dr]\)/i.test(html)
     ||document.querySelectorAll('a[href*=""/videos/""],.thumbnail,.video-img-box,a[href*=""/genres/""],a[href*=""/categories/""]').length>=3);
    return JSON.stringify({ready:document.readyState||'',title:t,cf:cf,fast:fast,len:html.length,url:location.href||'',ua:navigator.userAgent||'',cookie:document.cookie||''});
   })()";
   try{
    Method<ExecScript>(view,29)(view,probe,this);
   }catch{
    waitingScript=false;
    Complete(new Result{Code=0,Host=currentHost,Error=currentSite+" 脚本执行失败"});
   }
  }

  int ScriptDone.Invoke(int hr,string jsonResult){
   waitingScript=false;
   if(!fetching)return 0;
   if(hr!=0||String.IsNullOrEmpty(jsonResult)||jsonResult=="null")return 0;
   try{
    string decoded=serializer.Deserialize<string>(jsonResult);
    if(String.IsNullOrEmpty(decoded))return 0;
    if(waitingHtml){
     waitingHtml=false;
     if(decoded.Length>1500){
      Complete(new Result{Code=200,Body=decoded,Host=currentHost});
     }
     return 0;
    }
    var info=serializer.Deserialize<Dictionary<string,object>>(decoded);
    if(info==null)return 0;
    bool cf=info.ContainsKey("cf")&&true.Equals(info["cf"]);
    bool fast=info.ContainsKey("fast")&&true.Equals(info["fast"]);
    string ready=info.ContainsKey("ready")?Convert.ToString(info["ready"]):"";
    int len=info.ContainsKey("len")?Convert.ToInt32(info["len"]):0;
    string href=info.ContainsKey("url")?Convert.ToString(info["url"]):"";
    string ua=info.ContainsKey("ua")?Convert.ToString(info["ua"]):"";
    string cookie=info.ContainsKey("cookie")?Convert.ToString(info["cookie"]):"";
    if(!String.IsNullOrEmpty(ua))JavFeed.UpdateUserAgent(ua);
    Uri u;
    bool matched=Uri.TryCreate(href,UriKind.Absolute,out u)&&u.Scheme=="https"&&
     u.Host.IndexOf(expectToken,StringComparison.OrdinalIgnoreCase)>=0;
    if(matched){
     currentUrl=href;currentHost=u.Host;
     if(!String.IsNullOrEmpty(cookie))JavFeed.SaveCookie(u.Host,cookie);
    }
    if(matched&&cf){
     if(cfSeenAt==DateTime.MinValue)cfSeenAt=DateTime.UtcNow;
     if(!shownForCf&&(DateTime.UtcNow-cfSeenAt).TotalSeconds>=2.5)SetVisibleForCf(true);
    }else if(matched&&!cf&&len>2000&&(ready=="complete"||(fast&&len>4000)||(ready=="interactive"&&pageFinished))){
     waitingHtml=true;
     waitingScript=true;
     Method<ExecScript>(view,29)(view,"document.documentElement.outerHTML",this);
    }
   }catch{}
   return 0;
  }
 }
}
