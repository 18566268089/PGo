using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Diagnostics;

// WebView2 COM callbacks. No script-visible host objects are installed.
[ComVisible(true),Guid("4E8A3389-C9D8-4BD2-B6B5-124FEE6CC14D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface EnvReady { [PreserveSig] int Invoke(int hr,IntPtr env); }
[ComVisible(true),Guid("6C4819F3-C9B7-4260-8127-C9F5BDE7F68C"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ControllerReady { [PreserveSig] int Invoke(int hr,IntPtr controller); }
[ComVisible(true),Guid("9ADBE429-F36D-432B-9DDC-F8881FBD76E3"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface Navigation { [PreserveSig] int Invoke(IntPtr sender,IntPtr args); }
[ComVisible(true),Guid("D4C185FE-C81C-4989-97AF-2D3FA7AB5651"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface Popup { [PreserveSig] int Invoke(IntPtr sender,IntPtr args); }

[ComVisible(true),Guid("D33A35BF-1C49-4F98-93AB-006E0533FE1C"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface Loaded { [PreserveSig] int Invoke(IntPtr sender,IntPtr args); }

[ComVisible(true),Guid("57213F19-00E6-49FA-8E07-898EA01ECBD2"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface Received { [PreserveSig] int Invoke(IntPtr sender,IntPtr args); }

[ComVisible(true),ClassInterface(ClassInterfaceType.None)]
public sealed class DesktopWindow : Form,EnvReady,ControllerReady,Navigation,Popup,Loaded,Received {
 [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr LoadLibraryEx(string path,IntPtr file,uint flags);
 [DllImport("kernel32",CharSet=CharSet.Ansi,ExactSpelling=true)] static extern IntPtr GetProcAddress(IntPtr lib,string name);
 delegate int Create(IntPtr browser,[MarshalAs(UnmanagedType.LPWStr)]string data,IntPtr options,EnvReady cb);
 delegate int Attach(IntPtr env,IntPtr hwnd,ControllerReady cb);
 delegate int ReadPtr(IntPtr obj,out IntPtr value);
 delegate int GetInt(IntPtr obj,out int value);
 delegate int SetInt(IntPtr obj,int value);
 delegate int SetBoundsNative(IntPtr obj,Rect rect);
 delegate int Navigate(IntPtr obj,[MarshalAs(UnmanagedType.LPWStr)]string url);
 delegate int Subscribe(IntPtr obj,IntPtr handler,out long token);
 delegate int CloseView(IntPtr obj);
 [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
 // Slots are in the original ICoreWebView2 and ICoreWebView2Controller ABI.
 static T Method<T>(IntPtr self,int slot) where T:class {
  return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(self),slot*IntPtr.Size),typeof(T));
 }
 [DllImport("wintrust.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern uint WinVerifyTrust(IntPtr hwnd,ref Guid pgActionID,ref WinTrustData pWVTData);
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct WinTrustFileInfo {public uint cbStruct;public string pcwszFilePath;public IntPtr hFile;public IntPtr pgKnownSubject;}
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct WinTrustData {
  public uint cbStruct;public IntPtr pPolicyCallbackData,pSIPClientData;
  public uint dwUIChoice,fdwRevocationChecks,dwUnionChoice;
  public IntPtr pFile;public uint dwStateAction;public IntPtr hWVTStateData;
  public string pwszURLReference;public uint dwProvFlags,dwUIContext;
 }
 static bool TrustedMicrosoftDll(string file){
  IntPtr infoPtr=IntPtr.Zero;
  try{
   var fi=new WinTrustFileInfo{cbStruct=(uint)Marshal.SizeOf(typeof(WinTrustFileInfo)),pcwszFilePath=file};
   infoPtr=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(WinTrustFileInfo)));
   Marshal.StructureToPtr(fi,infoPtr,false);
   var wd=new WinTrustData{
    cbStruct=(uint)Marshal.SizeOf(typeof(WinTrustData)),
    dwUIChoice=2,fdwRevocationChecks=0,dwUnionChoice=1,pFile=infoPtr,dwStateAction=0,dwProvFlags=0x10
   };
   var action=new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");
   if(WinVerifyTrust(IntPtr.Zero,ref action,ref wd)!=0)return false;
   var cert=X509Certificate.CreateFromSignedFile(file);
   return cert!=null&&cert.Subject!=null&&cert.Subject.IndexOf("CN=Microsoft Corporation",StringComparison.OrdinalIgnoreCase)>=0;
  }catch{return false;}
  finally{if(infoPtr!=IntPtr.Zero)Marshal.FreeHGlobal(infoPtr);}
 }
 internal static IntPtr Loader(){
  try{
   var bundled=MpvRuntime.WebViewLoader();
   if(bundled!=IntPtr.Zero)return bundled;
  }catch{ /* Retain the verified system loader fallback. */ }
  var pins=new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase){
   "CA0C39FD59FDEB1A77897245262FEF4BCC355AA7969B4272DCE8B8B7A72E8DF5",
   "585F89C90887782E28730F4E8A282A8726ED4722438ED62BF53EF12E4189E968"
  };
  var files=new System.Collections.Generic.List<string>{Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"WebView2Loader.dll")};
  var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"AppData","Local","Microsoft","OneDrive");
  if(Directory.Exists(dir))foreach(var sub in Directory.GetDirectories(dir))files.Add(Path.Combine(sub,"WebView2Loader.dll"));
  foreach(string file in files)try{
   if(!File.Exists(file))continue;
   bool trusted=false;
   using(var input=File.OpenRead(file))using(var sha=SHA256.Create()){
    trusted=pins.Contains(BitConverter.ToString(sha.ComputeHash(input)).Replace("-",""));
   }
   if(!trusted)trusted=TrustedMicrosoftDll(file);
   if(!trusted)continue;
   var lib=LoadLibraryEx(file,IntPtr.Zero,0x800);
   if(lib!=IntPtr.Zero)return GetProcAddress(lib,"CreateCoreWebView2EnvironmentWithOptions");
  }catch(IOException){}catch(UnauthorizedAccessException){}
  return IntPtr.Zero;
 }
 IntPtr controller,view;
 internal MpvSession Player;
 internal bool FullVideo;
 internal int VideoMargin{get{return FullVideo||WindowState==FormWindowState.Maximized?0:5;}}
 bool releasing;
 readonly string address;
 readonly Timer timer=new Timer{Interval=16000};
 readonly Label status=new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,Text="PGo   ·   正在启动…",ForeColor=Color.White};
 readonly bool smoke,inline;
 public bool Ready,Failed;
 [DllImport("user32.dll")] static extern bool ReleaseCapture();
 [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int msg,IntPtr w,IntPtr l);
 NotifyIcon tray;
 bool toTray,exit;
 public void ActionFromPage(string action){
  if(IsDisposed||Failed||smoke)return;
  BeginInvoke(new Action(()=>{
   switch(action){
    case "trayOn":toTray=true;break;
    case "trayOff":toTray=false;break;
    case "min":WindowState=FormWindowState.Minimized;break;
    case "max":WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;break;
    case "close":Close();break;
    case "drag":
     if(Control.MouseButtons!=MouseButtons.Left)break;
     ReleaseCapture();SendMessage(Handle,0xA1,(IntPtr)2,IntPtr.Zero);break;
   }
  }));
 }
 void RestoreTray(){
  Show();if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
  Activate();tray.Visible=false;
 }
 protected override void OnFormClosing(FormClosingEventArgs e){
  if(!exit&&!smoke&&Ready&&!Failed&&toTray&&e.CloseReason==CloseReason.UserClosing){
   if(tray==null){
    tray=new NotifyIcon{Icon=Icon,Text="PGo",ContextMenuStrip=new ContextMenuStrip()};
    tray.DoubleClick+=(s,a)=>RestoreTray();
    tray.ContextMenuStrip.Items.Add("打开 PGo",null,(s,a)=>RestoreTray());
    tray.ContextMenuStrip.Items.Add("退出",null,(s,a)=>{exit=true;Close();});
   }
   tray.Visible=true;Hide();e.Cancel=true;
  }
  if(!e.Cancel&&Player!=null){
   // mpv owns a video thread which can send window messages during shutdown.
   // Keep pumping those messages until its child HWND has been destroyed.
   e.Cancel=true;
   if(!releasing){
    releasing=true;
    var player=Player;
    System.Threading.ThreadPool.QueueUserWorkItem(_=>{
     try{player.Dispose();}
     finally{
      try{BeginInvoke(new Action(()=>{Player=null;exit=true;Close();}));}catch(InvalidOperationException){}
     }
    });
   }
  }
  base.OnFormClosing(e);
 }
 protected override void WndProc(ref Message m){
  if(m.Msg==0x84&&!FullVideo&&WindowState==FormWindowState.Normal){
   Point p=PointToClient(Cursor.Position);
   bool left=p.X<6,right=p.X>=ClientSize.Width-6,top=p.Y<6,bottom=p.Y>=ClientSize.Height-6;
   int hit=top?(left?13:right?14:12):bottom?(left?16:right?17:15):left?10:right?11:0;
   if(hit!=0){m.Result=(IntPtr)hit;return;}
  }
  base.WndProc(ref m);
 }
 public DesktopWindow(string url,bool test,bool inlineTest){
  address=url;smoke=test;inline=inlineTest;
  if(smoke)timer.Interval=60000;
  Text="PGo 0.61.2 · Windows";BackColor=Color.FromArgb(15,16,20);
  Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  FormBorderStyle=FormBorderStyle.None;
  var area=Screen.FromPoint(Cursor.Position).WorkingArea;
  ClientSize=new Size(Math.Min(1440,area.Width-60),Math.Min(960,area.Height-60));
  MinimumSize=new Size(520,440);StartPosition=FormStartPosition.CenterScreen;
  MaximizedBounds=new Rectangle(Point.Empty,area.Size);
  ResizeBegin+=(s,e)=>MaximizedBounds=new Rectangle(Point.Empty,Screen.FromControl(this).WorkingArea.Size);
  if(test){Opacity=0;ShowInTaskbar=false;}
  Controls.Add(status);
  timer.Tick+=(s,e)=>Fail();
  Shown+=(s,e)=>{
   try{
    var proc=Loader();if(proc==IntPtr.Zero){Fail();return;}
    var create=(Create)Marshal.GetDelegateForFunctionPointer(proc,typeof(Create));
    timer.Start();
    var dir=smoke?Path.Combine(Path.GetTempPath(),"PGo-WebView-Test"):Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","WebView2");
    Marshal.ThrowExceptionForHR(create(IntPtr.Zero,dir,IntPtr.Zero,this));
   }catch(Exception ex){Trace(ex.ToString());Fail();}
  };
 }
 public void TestFailed(string reason){
  if(!smoke)return;
  Console.Error.WriteLine(reason);
  BeginInvoke(new Action(Fail));
 }
 public void Confirm(){if(!IsDisposed&&!Failed&&!Ready)BeginInvoke(new Action(()=>{Ready=true;timer.Stop();if(smoke)Close();}));}
 void Trace(string message){if(smoke)Debug.WriteLine(message);}
 void Fail(){Trace("failed");if(IsDisposed||Failed)return;Failed=true;timer.Stop();BeginInvoke(new Action(Close));}
 int EnvReady.Invoke(int hr,IntPtr env){
  Trace("callback "+hr);if(IsDisposed||Failed)return 0;
  try{Marshal.ThrowExceptionForHR(hr);if(env==IntPtr.Zero)throw new InvalidOperationException();
   Marshal.ThrowExceptionForHR(Method<Attach>(env,3)(env,Handle,this));
  }catch(Exception ex){Trace(ex.ToString());Fail();}return 0;
 }
 void Listen(int slot,Type type){
  var ptr=Marshal.GetComInterfaceForObject(this,type);long token;
  try{Marshal.ThrowExceptionForHR(Method<Subscribe>(view,slot)(view,ptr,out token));}finally{Marshal.Release(ptr);}
 }
 int ControllerReady.Invoke(int hr,IntPtr obj){
  Trace("callback "+hr);if(IsDisposed||Failed)return 0;
  try{
   Marshal.ThrowExceptionForHR(hr);if(obj==IntPtr.Zero)throw new InvalidOperationException();
   Marshal.AddRef(obj);controller=obj;
   Marshal.ThrowExceptionForHR(Method<ReadPtr>(controller,25)(controller,out view));
   Listen(7,typeof(Navigation));Listen(15,typeof(Loaded));Listen(43,typeof(Popup));
   status.Hide();ResizeView();
   Marshal.ThrowExceptionForHR(Method<SetInt>(controller,4)(controller,1));
   if(inline)Marshal.ThrowExceptionForHR(Method<Navigate>(view,6)(view,"<script>location.replace('"+address+"')</script>"));
   else {
    Listen(34,typeof(Received));
    Player=new MpvSession(address,new MpvSurface(this),smoke);
    // Navigate to this instance's loopback document. NavigateToString leaves Web Crypto unavailable.
    Marshal.ThrowExceptionForHR(Method<Navigate>(view,5)(view,address));
   }
  }catch(Exception ex){Trace(ex.ToString());Fail();}return 0;
 }
 static string UriOf(IntPtr args){
  IntPtr p;Marshal.ThrowExceptionForHR(Method<ReadPtr>(args,3)(args,out p));
  try{return Marshal.PtrToStringUni(p);}finally{Marshal.FreeCoTaskMem(p);}
 }
 static void External(string url){
  Uri u;
  if(Uri.TryCreate(url,UriKind.Absolute,out u)&&u.Scheme=="https"&&u.IsDefaultPort&&u.UserInfo==""&&
    (u.Host=="pornhub.com"||u.Host.EndsWith(".pornhub.com",StringComparison.OrdinalIgnoreCase)||
     u.Host=="www.eporner.com"||u.Host=="www.xvideos.com"||
     u.Host=="jable.tv"||u.Host=="www.jable.tv"||
     u.Host=="missav.ws"||u.Host=="missav.ai"||u.Host=="missav.com"||u.Host=="missav123.com"))
   Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});
 }
 int Navigation.Invoke(IntPtr sender,IntPtr args){
  try{
   string url=UriOf(args);
   if(!navigated&&(inline?(url.StartsWith("data:text/html",StringComparison.OrdinalIgnoreCase)||url=="about:blank"):url==address)){
    navigated=true;return 0;
   }
   if(inline&&url==address){
    Method<SetInt>(args,8)(args,1);Confirm();
   }
   else{Method<SetInt>(args,8)(args,1);External(url);}
  }catch(Exception ex){Trace(ex.ToString());Fail();}return 0;
 }
 bool navigated;
 int Received.Invoke(IntPtr sender,IntPtr args){
  try{
   if(!navigated||sender==IntPtr.Zero)return 0;
   string origin=UriOf(args);
   if(origin!=address)return 0;
   IntPtr p;
   Marshal.ThrowExceptionForHR(Method<ReadPtr>(args,5)(args,out p));
   string input;
   try{input=Marshal.PtrToStringUni(p);}finally{Marshal.FreeCoTaskMem(p);}
   Trace("message");
   System.Threading.ThreadPool.QueueUserWorkItem(_=>{
    try{
     string reply=PGo.Dispatch(input);
     BeginInvoke(new Action(()=>{
      if(view!=IntPtr.Zero)Method<Navigate>(view,33)(view,reply);
     }));
    }catch(Exception ex){Trace(ex.Message);}
   });
  }catch(Exception ex){Trace(ex.Message);}
  return 0;
 }
 int Loaded.Invoke(IntPtr sender,IntPtr args){
  int ok,err;
  Method<GetInt>(args,3)(args,out ok);
  Method<GetInt>(args,4)(args,out err);
  Trace("loaded "+ok+" "+err);
  if(ok==0&&!Ready&&!inline)Fail();
  return 0;
 }
 int Popup.Invoke(IntPtr sender,IntPtr args){
  try{Method<SetInt>(args,6)(args,1);External(UriOf(args));}catch{}return 0;
 }
 internal void ResizeView(){
  if(controller!=IntPtr.Zero&&WindowState!=FormWindowState.Minimized)
  {
   int edge=VideoMargin;
   Method<SetBoundsNative>(controller,6)(controller,new Rect{left=edge,top=edge,right=ClientSize.Width-edge,bottom=ClientSize.Height-edge});
  }
 }
 protected override void OnResize(EventArgs e){base.OnResize(e);ResizeView();}
 protected override void OnFormClosed(FormClosedEventArgs e){
  if(tray!=null){tray.Visible=false;tray.ContextMenuStrip.Dispose();tray.Dispose();}
  timer.Dispose();
  if(controller!=IntPtr.Zero){Method<CloseView>(controller,24)(controller);Marshal.Release(controller);controller=IntPtr.Zero;}
  if(view!=IntPtr.Zero){Marshal.Release(view);view=IntPtr.Zero;}
  base.OnFormClosed(e);
 }
}
