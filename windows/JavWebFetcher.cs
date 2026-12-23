using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[ComVisible(true),Guid("49511172-CC67-4BCA-9923-137112F4C4CC"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ScriptDone { [PreserveSig] int Invoke(int hr,[MarshalAs(UnmanagedType.LPWStr)]string jsonResult); }

// Dedicated per-site keep-alive WebView2 fetcher for Jable and MissAV on Windows.
// Once verified, subsequent same-origin requests use in-page fetch() over Chromium's TLS/cookie stack.
static class JavWebFetcher {
 internal sealed class Result {
  public int Code;
  public string Body="",Host="",Error="";
 }
 static readonly object fetchLock=new object();
 static readonly object initLock=new object();
 static readonly Dictionary<string,FetchForm> siteForms=new Dictionary<string,FetchForm>(StringComparer.OrdinalIgnoreCase);
 static volatile bool unavailable;

 internal static Result FetchHtml(string url,string siteLabel,CancellationToken stop){
  if(unavailable)return null;
  var proc=DesktopWindow.Loader();
  if(proc==IntPtr.Zero){unavailable=true;return null;}
  string siteKey=url.IndexOf("jable",StringComparison.OrdinalIgnoreCase)>=0?"jable":"missav";
  lock(fetchLock){
   stop.ThrowIfCancellationRequested();
   var hostForm=EnsureForm(siteKey,proc);
   if(hostForm==null)return null;
   return hostForm.RunFetch(url,siteLabel,stop);
  }
 }

 static FetchForm EnsureForm(string siteKey,IntPtr proc){
  lock(initLock){
   FetchForm existing;
   if(siteForms.TryGetValue(siteKey,out existing)&&!existing.IsDisposed&&existing.WebReady)return existing;
   if(unavailable)return null;
   var readyEvent=new ManualResetEventSlim(false);
   FetchForm created=null;
   var uiThread=new Thread(()=>{
    try{
     Application.EnableVisualStyles();
     var f=new FetchForm(siteKey,proc,readyEvent);
     created=f;
     Application.Run(f);
    }catch{
     unavailable=true;
     readyEvent.Set();
    }
   }){IsBackground=true,Name="PGo-JavWebView-"+siteKey};
   uiThread.SetApartmentState(ApartmentState.STA);
   uiThread.Start();
   readyEvent.Wait(12000);
   if(created==null||created.IsDisposed||!created.WebReady){
    unavailable=true;
    return null;
   }
   siteForms[siteKey]=created;
   return created;
  }
 }

 [ComVisible(true),ClassInterface(ClassInterfaceType.None)]
 sealed class FetchForm : Form,EnvReady,ControllerReady,Loaded,ScriptDone,Received {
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

  readonly string siteKey;
  readonly IntPtr loaderProc;
  readonly ManualResetEventSlim initSignal;
  readonly JavaScriptSerializer serializer=new JavaScriptSerializer{MaxJsonLength=26*1024*1024};
  readonly Panel topBar=new Panel{Dock=DockStyle.Top,Height=48,BackColor=Color.FromArgb(20,22,30),Padding=new Padding(14,8,12,8)};
  readonly Label hintLabel=new Label{Dock=DockStyle.Fill,ForeColor=Color.FromArgb(245,247,252),Font=new Font("Segoe UI",9.5f,FontStyle.Bold),TextAlign=ContentAlignment.MiddleLeft,Text="● Cloudflare 安全验证"};
  readonly Button reloadBtn=new Button{Dock=DockStyle.Right,Width=72,Text="刷新",FlatStyle=FlatStyle.Flat,Font=new Font("Segoe UI",9f),ForeColor=Color.FromArgb(232,236,245),BackColor=Color.FromArgb(34,38,50),Cursor=Cursors.Hand};
  readonly Button cancelBtn=new Button{Dock=DockStyle.Right,Width=72,Text="取消",FlatStyle=FlatStyle.Flat,Font=new Font("Segoe UI",9f),ForeColor=Color.FromArgb(255,146,132),BackColor=Color.FromArgb(46,28,34),Cursor=Cursors.Hand};
  readonly System.Windows.Forms.Timer pollTimer=new System.Windows.Forms.Timer{Interval=380};
  IntPtr controller,view;
  internal volatile bool WebReady;

  ManualResetEventSlim fetchDone;
  Result fetchResult;
  bool fetching,shownForCf,pageFinished,waitingHtml,waitingScript;
  string currentUrl="",currentHost="",currentSite="",readyOrigin="";
  int fastFetchId;
  DateTime startedAt,cfSeenAt;

  internal FetchForm(string key,IntPtr proc,ManualResetEventSlim ready){
   siteKey=key;loaderProc=proc;initSignal=ready;
   Text="Cloudflare 验证 · PGo";
   BackColor=Color.FromArgb(16,17,21);
   Size=new Size(960,720);
   StartPosition=FormStartPosition.Manual;
   Location=new Point(-32000,-32000);
   Opacity=0;
   ShowInTaskbar=false;
   reloadBtn.Click+=(s,e)=>{if(view!=IntPtr.Zero)try{Method<ReloadView>(view,31)(view);}catch{}};
   cancelBtn.Click+=(s,e)=>Complete(new Result{Code=403,Host=currentHost,Error=currentSite+" 已取消验证"},false);
   topBar.Controls.Add(hintLabel);
   topBar.Controls.Add(reloadBtn);
   topBar.Controls.Add(cancelBtn);
   Controls.Add(topBar);
   pollTimer.Tick+=(s,e)=>PollTick();
   Shown+=(s,e)=>{
    try{
     var create=(CreateEnv)Marshal.GetDelegateForFunctionPointer(loaderProc,typeof(CreateEnv));
     var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","WebView2-Jav-"+siteKey);
     Directory.CreateDirectory(dir);
     Marshal.ThrowExceptionForHR(create(IntPtr.Zero,dir,IntPtr.Zero,this));
    }catch{initSignal.Set();Close();}
   };
  }

  protected override void OnFormClosing(FormClosingEventArgs e){
   if(fetching&&e.CloseReason==CloseReason.UserClosing){
    e.Cancel=true;
    Complete(new Result{Code=403,Host=currentHost,Error=currentSite+" 已取消验证"},false);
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

  void Listen(int slot,Type type){
   var ptr=Marshal.GetComInterfaceForObject(this,type);long token;
   try{Marshal.ThrowExceptionForHR(Method<Subscribe>(view,slot)(view,ptr,out token));}finally{Marshal.Release(ptr);}
  }

  int ControllerReady.Invoke(int hr,IntPtr obj){
   try{
    Marshal.ThrowExceptionForHR(hr);
    if(obj==IntPtr.Zero)throw new InvalidOperationException();
    Marshal.AddRef(obj);controller=obj;
    Marshal.ThrowExceptionForHR(Method<ReadPtr>(controller,25)(controller,out view));
    Listen(15,typeof(Loaded));
    Listen(34,typeof(Received));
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

  static bool LooksLikeCfBody(int code,string body){
   if(code==403||code==503||String.IsNullOrEmpty(body)||body.Length<400)return true;
   return body.IndexOf("cf-browser-verification",StringComparison.OrdinalIgnoreCase)>=0||
    body.IndexOf("challenges.cloudflare.com",StringComparison.OrdinalIgnoreCase)>=0||
    body.IndexOf("id=\"challenge-form\"",StringComparison.OrdinalIgnoreCase)>=0||
    Regex.IsMatch(body,@"<title[^>]*>\s*(?:Just a moment|Attention Required|Please wait|请稍候|稍等)",RegexOptions.IgnoreCase);
  }

  void StartFullNavigate(){
   readyOrigin="";
   pageFinished=false;waitingHtml=false;waitingScript=false;cfSeenAt=DateTime.MinValue;
   try{
    Marshal.ThrowExceptionForHR(Method<NavigateUrl>(view,5)(view,currentUrl));
    pollTimer.Start();
   }catch{
    Complete(new Result{Code=0,Host=currentHost,Error=currentSite+" WebView2 导航失败"},false);
   }
  }

  int Received.Invoke(IntPtr sender,IntPtr args){
   try{
    IntPtr p;
    Marshal.ThrowExceptionForHR(Method<ReadPtr>(args,5)(args,out p));
    string raw;
    try{raw=Marshal.PtrToStringUni(p);}finally{Marshal.FreeCoTaskMem(p);}
    if(!fetching||String.IsNullOrEmpty(raw))return 0;
    var data=serializer.Deserialize<Dictionary<string,object>>(raw);
    if(data==null||!data.ContainsKey("id")||Convert.ToInt32(data["id"])!=fastFetchId)return 0;
    int status=data.ContainsKey("status")?Convert.ToInt32(data["status"]):0;
    string html=data.ContainsKey("html")?Convert.ToString(data["html"]):"";
    string finalUrl=data.ContainsKey("url")?Convert.ToString(data["url"]):currentUrl;
    string cookie=data.ContainsKey("cookie")?Convert.ToString(data["cookie"]):"";
    Uri u;
    string finalHost=Uri.TryCreate(finalUrl,UriKind.Absolute,out u)?u.Host:currentHost;
    if(!String.IsNullOrEmpty(cookie)&&!String.IsNullOrEmpty(finalHost))JavFeed.SaveCookie(finalHost,cookie);
    if(status==200&&html.Length>1500&&!LooksLikeCfBody(status,html)){
     Complete(new Result{Code=200,Body=html,Host=finalHost},true);
     return 0;
    }
    // Same-origin fetch hit Cloudflare or failed; seamlessly fall back to full navigation.
    fastFetchId=0;
    StartFullNavigate();
   }catch{
    if(fetching&&fastFetchId!=0){fastFetchId=0;StartFullNavigate();}
   }
   return 0;
  }

  internal Result RunFetch(string url,string siteLabel,CancellationToken stop){
   var signal=new ManualResetEventSlim(false);
   BeginInvoke(new Action(()=>{
    fetching=true;shownForCf=false;pageFinished=false;waitingHtml=false;waitingScript=false;
    currentUrl=url;currentSite=siteLabel;
    Uri u;currentHost=Uri.TryCreate(url,UriKind.Absolute,out u)?u.Host:"";
    string targetOrigin=u!=null?(u.Scheme+"://"+u.Host):"";
    startedAt=DateTime.UtcNow;cfSeenAt=DateTime.MinValue;
    fetchDone=signal;fetchResult=null;
    SetVisibleForCf(false);
    // Fast path: reuse verified same-origin Chromium session via in-page fetch().
    if(!String.IsNullOrEmpty(readyOrigin)&&String.Equals(readyOrigin,targetOrigin,StringComparison.OrdinalIgnoreCase)){
     fastFetchId=Environment.TickCount&0x3fffffff;
     if(fastFetchId==0)fastFetchId=1;
     string js="(async()=>{try{const r=await fetch("+serializer.Serialize(url)+",{credentials:'include',cache:'no-store',headers:{'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'}});const t=await r.text();window.chrome.webview.postMessage(JSON.stringify({id:"+fastFetchId+",status:r.status,html:t,url:r.url||"+serializer.Serialize(url)+",cookie:document.cookie||''}));}catch(e){window.chrome.webview.postMessage(JSON.stringify({id:"+fastFetchId+",status:0,html:'',url:"+serializer.Serialize(url)+"}));}})()";
     try{
      Method<ExecScript>(view,29)(view,js,null);
      pollTimer.Start();
      return;
     }catch{fastFetchId=0;}
    }
    fastFetchId=0;
    StartFullNavigate();
   }));
   using(stop.Register(()=>{
    try{BeginInvoke(new Action(()=>Complete(new Result{Code=0,Host=currentHost,Error=siteLabel+" 请求已取消"},false)));}catch{}
   })){
    if(!signal.Wait(95000)){
     try{BeginInvoke(new Action(()=>Complete(new Result{Code=0,Host=currentHost,Error=siteLabel+" 请求超时"},false)));}catch{}
    }
   }
   return fetchResult??new Result{Code=0,Host=currentHost,Error=siteLabel+" 请求超时"};
  }

  void Complete(Result res,bool keepOrigin){
   if(!fetching)return;
   fetching=false;
   fastFetchId=0;
   pollTimer.Stop();
   SetVisibleForCf(false);
   try{if(view!=IntPtr.Zero)Method<StopView>(view,43)(view);}catch{}
   if(keepOrigin&&res.Code==200&&!String.IsNullOrEmpty(res.Host))readyOrigin="https://"+res.Host;
   else if(!keepOrigin)readyOrigin="";
   fetchResult=res;
   var done=fetchDone;fetchDone=null;
   if(done!=null)done.Set();
  }

  void PollTick(){
   if(!fetching||view==IntPtr.Zero)return;
   double elapsed=(DateTime.UtcNow-startedAt).TotalSeconds;
   if(fastFetchId!=0){
    if(elapsed>12){fastFetchId=0;StartFullNavigate();}
    return;
   }
   if(waitingScript)return;
   if(elapsed>(shownForCf?90:18)){
    Complete(new Result{Code=0,Host=currentHost,Error=shownForCf?(currentSite+" Cloudflare 验证超时"):(currentSite+" 页面加载超时")},false);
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
     ||document.querySelectorAll('a[href*=""/videos/""],.thumbnail,.video-img-box,a[href*=""/genres/""],a[href*=""/categories/""],a[href*=""/models/""],a[href*=""/actresses/""],a[href*=""/makers/""]').length>=3);
    return JSON.stringify({ready:document.readyState||'',title:t,cf:cf,fast:fast,len:html.length,url:location.href||'',ua:navigator.userAgent||'',cookie:document.cookie||''});
   })()";
   try{
    Method<ExecScript>(view,29)(view,probe,this);
   }catch{
    waitingScript=false;
    Complete(new Result{Code=0,Host=currentHost,Error=currentSite+" 脚本执行失败"},false);
   }
  }

  int ScriptDone.Invoke(int hr,string jsonResult){
   waitingScript=false;
   if(!fetching||fastFetchId!=0)return 0;
   if(hr!=0||String.IsNullOrEmpty(jsonResult)||jsonResult=="null")return 0;
   try{
    string decoded=serializer.Deserialize<string>(jsonResult);
    if(String.IsNullOrEmpty(decoded))return 0;
    if(waitingHtml){
     waitingHtml=false;
     if(decoded.Length>1500){
      Complete(new Result{Code=200,Body=decoded,Host=currentHost},true);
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
     u.Host.IndexOf(siteKey,StringComparison.OrdinalIgnoreCase)>=0;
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
