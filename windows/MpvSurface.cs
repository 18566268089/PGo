using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Args=System.Collections.Generic.Dictionary<string,object>;

// The outer panel clips instead of scaling partially scrolled video. A disabled
// inner HWND receives the libmpv child, leaving input on the non-focusing frame.
sealed class MpvSurface : Panel {
 [DllImport("user32.dll")]
 static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
 [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window,uint cmd);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window,out Rectangle area);
 internal object Inspect(){
  var child=GetWindow(Output,5);
  Rectangle area;
  var present=child!=IntPtr.Zero&&IsWindowVisible(child);
  if(!GetClientRect(Output,out area))area=Rectangle.Empty;
  return new {ok=true,visible=present,width=area.Width,height=area.Height,full};
 }
 readonly DesktopWindow owner;
 readonly Panel target=new Panel{TabStop=false,Enabled=false,BackColor=Color.Black};
 readonly System.Windows.Forms.Timer clickTimer=new System.Windows.Forms.Timer{Interval=SystemInformation.DoubleClickTime};
 internal readonly IntPtr Output;
 string click;
 bool full;
 Rectangle normal;
 FormWindowState initial;
 internal MpvSurface(DesktopWindow window){
  owner=window;Visible=false;TabStop=false;BackColor=Color.Black;
  SetStyle(ControlStyles.Selectable,false);
  Size=target.Size=new Size(640,360);
  Controls.Add(target);owner.Controls.Add(this);Output=target.Handle;
  clickTimer.Tick+=(s,e)=>{clickTimer.Stop();Interlocked.Exchange(ref click,"toggle");};
 }
 protected override void WndProc(ref Message m){
  if(m.Msg==0x21){m.Result=(IntPtr)3;return;} // MA_NOACTIVATE
  if(m.Msg==0x201){clickTimer.Start();return;}
  if(m.Msg==0x203){clickTimer.Stop();Interlocked.Exchange(ref click,"fullscreen");return;}
  if(m.Msg==0x20a){Interlocked.Exchange(ref click,m.WParam.ToInt64()>>16>0?"wheelUp":"wheelDown");return;}
  base.WndProc(ref m);
 }
 internal string TakeClick(){return Interlocked.Exchange(ref click,null)??"";}
 protected override void Dispose(bool disposing){if(disposing)clickTimer.Dispose();base.Dispose(disposing);}
 void Full(bool on){
  if(on==full)return;
  full=on;
  if(on){
   initial=owner.WindowState;
   normal=initial==FormWindowState.Normal?owner.Bounds:owner.RestoreBounds;
   var bounds=Screen.FromControl(owner).Bounds;
   owner.FullVideo=true;
   owner.WindowState=FormWindowState.Normal;owner.Bounds=bounds;
  }else{
   owner.FullVideo=false;
   owner.Bounds=normal;owner.WindowState=initial;
  }
  owner.ResizeView();
 }
 internal void Place(Args box){
  if(owner.IsDisposed||!owner.IsHandleCreated)return;
  // Validate all dimensions before queuing work to the WinForms thread.
  bool visible=box!=null&&true.Equals(box["visible"]);
  bool expand=box!=null&&box.ContainsKey("full")&&true.Equals(box["full"]);
  double x=0,y=0,w=0,h=0,vw=1,vh=1,crop=0;
  if(visible){
   x=MpvSession.Numeric(box,"x",-65536,65536);y=MpvSession.Numeric(box,"y",-65536,65536);
   w=MpvSession.Numeric(box,"w",1,32768);h=MpvSession.Numeric(box,"h",1,32768);
   vw=MpvSession.Numeric(box,"vw",1,32768);vh=MpvSession.Numeric(box,"vh",1,32768);
   if(box.ContainsKey("clipTop"))crop=MpvSession.Numeric(box,"clipTop",0,65536);
  }
  try{owner.BeginInvoke(new Action(()=>{
   if(IsDisposed||owner.IsDisposed)return;
   if(box==null){clickTimer.Stop();TakeClick();}
   Full(expand);
   if(!visible||owner.WindowState==FormWindowState.Minimized){Hide();return;}
   int edge=owner.VideoMargin;
   var viewport=Rectangle.Inflate(owner.ClientRectangle,-edge,-edge);
   double sx=viewport.Width/vw,sy=viewport.Height/vh;
   var frame=new Rectangle(edge+(int)Math.Round(x*sx),edge+(int)Math.Round(y*sy),
    (int)Math.Round(w*sx),(int)Math.Round(h*sy));
   var clip=Rectangle.Intersect(viewport,Rectangle.FromLTRB(frame.Left,frame.Top+(int)Math.Ceiling(crop*sy),frame.Right,frame.Bottom));
   if(clip.Width<2||clip.Height<2||frame.Width>32768||frame.Height>32768){Hide();return;}
   if(Bounds!=clip)Bounds=clip;
   var inner=new Rectangle(frame.X-clip.X,frame.Y-clip.Y,frame.Width,frame.Height);
   if(target.Bounds!=inner)target.Bounds=inner;
   if(!Visible)Show();
   SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x13); // top sibling, no activation
  }));}catch(InvalidOperationException){}
 }
}
