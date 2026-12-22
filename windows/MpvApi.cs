using System;
using System.Globalization;
using System.Runtime.InteropServices;

// Small, explicitly bound subset of the libmpv client API v2, Windows x64.
// All command strings here are ASCII. The host constructs every media URI.
internal sealed class MpvApi : IDisposable {
 delegate uint Version();
 delegate IntPtr Create();
 delegate int Init(IntPtr ctx);
 delegate void Release(IntPtr handle);
 delegate int SetString(IntPtr ctx,string option,string value);
 delegate IntPtr GetString(IntPtr ctx,string option);
 delegate int Real(IntPtr ctx,string name,int format,out double value);
 delegate int Flag(IntPtr ctx,string name,int format,out int value);
 [StructLayout(LayoutKind.Explicit,Size=16)]
 struct Node {
  [FieldOffset(0)] public IntPtr list;
  [FieldOffset(0)] public double number;
  [FieldOffset(0)] public int flag;
  [FieldOffset(8)] public int format;
  public int Count {get{return (format==7||format==8)&&list!=IntPtr.Zero?Marshal.ReadInt32(list):0;}}
  public Node At(int i){
   var values=Marshal.ReadIntPtr(list,8);
   return (Node)Marshal.PtrToStructure(IntPtr.Add(values,i*16),typeof(Node));
  }
  public Node Field(string key){
   if(format==8&&Count>0){
    var keys=Marshal.ReadIntPtr(list,16);
    for(int i=0;i<Count;i++)if(Marshal.PtrToStringAnsi(Marshal.ReadIntPtr(keys,i*8))==key)return At(i);
   }
   return new Node();
  }
 }
 delegate int ReadNode(IntPtr ctx,string name,int format,out Node value);
 delegate void FreeNode(ref Node value);
 delegate IntPtr Event(IntPtr ctx,double timeout);
 delegate int Cmd(IntPtr ctx,IntPtr[] args);
 static T Bind<T>(string name) where T:class {
  var address=MpvRuntime.GetProcAddress(MpvRuntime.Library,"mpv_"+name);
  if(address==IntPtr.Zero)throw new EntryPointNotFoundException(name);
  return (T)(object)Marshal.GetDelegateForFunctionPointer(address,typeof(T));
 }
 internal static bool Check(){return (Bind<Version>("client_api_version")()>>16)==2;}
 readonly Release destroy=Bind<Release>("terminate_destroy"),free=Bind<Release>("free");
 readonly SetString option=Bind<SetString>("set_option_string"),set=Bind<SetString>("set_property_string");
 readonly GetString property=Bind<GetString>("get_property_string");
 readonly Real number=Bind<Real>("get_property");
 readonly Flag flag=Bind<Flag>("get_property");
 readonly ReadNode readNode=Bind<ReadNode>("get_property");
 readonly FreeNode releaseNode=Bind<FreeNode>("free_node_contents");
 readonly Event wait=Bind<Event>("wait_event");
 readonly Cmd command=Bind<Cmd>("command");
 IntPtr ctx;
 static readonly CultureInfo Culture=CultureInfo.InvariantCulture;
 internal MpvApi(IntPtr window,bool quiet){
  if(!Check())throw new NotSupportedException();
  ctx=Bind<Create>("create")();
  if(ctx==IntPtr.Zero)throw new InvalidOperationException();
  try{
   Option("config","no");Option("load-scripts","no");Option("ytdl","no");
   Option("osc","no");Option("input-default-bindings","no");Option("input-vo-keyboard","no");
   Option("input-cursor","no");Option("terminal","no");Option("osd-level","0");
   Option("sub-auto","no");Option("audio-file-auto","no");Option("autoload-files","no");
   Option("save-position-on-quit","no");Option("cache-on-disk","no");
   Option("cache","yes");Option("demuxer-seekable-cache","yes");
   Option("idle","yes");Option("keep-open","yes");Option("network-timeout","20");
   Option("demuxer-max-bytes","32MiB");Option("demuxer-max-back-bytes","8MiB");
   if(quiet)Option("ao","null");
   if(window==IntPtr.Zero)Option("vo","null");
   else{
    Option("wid",unchecked((uint)window.ToInt64()).ToString(Culture));
    Option("vo","gpu-next,gpu");Option("hwdec","auto");
    Option("gpu-api","d3d11");Option("gpu-sw","yes");
   }
   if(Bind<Init>("initialize")(ctx)<0)throw new InvalidOperationException("mpv_initialize");
  }catch{Dispose();throw;}
 }
 void Option(string name,string value){
  if(option(ctx,name,value)<0)throw new InvalidOperationException("mpv option "+name);
 }
 internal string Text(string name){
  var p=property(ctx,name);if(p==IntPtr.Zero)return "";
  try{return Marshal.PtrToStringAnsi(p);}finally{free(p);}
 }
 internal double Number(string name,double fallback){
  double n;return number(ctx,name,5,out n)>=0&&!Double.IsNaN(n)&&!Double.IsInfinity(n)?n:fallback;
 }
 internal bool Is(string name){
  int b;return flag(ctx,name,3,out b)>=0&&b!=0;
 }
 internal void Set(string name,object value){
  var text=value is bool?((bool)value?"yes":"no"):Convert.ToString(value,Culture);
  if(set(ctx,name,text)<0)throw new InvalidOperationException("mpv property "+name);
 }
 internal bool Command(params string[] args){
  var list=new IntPtr[args.Length+1];
  try{
   for(int i=0;i<args.Length;i++)list[i]=Marshal.StringToHGlobalAnsi(args[i]);
   return command(ctx,list)>=0;
  }finally{foreach(var arg in list)if(arg!=IntPtr.Zero)Marshal.FreeHGlobal(arg);}
 }
 internal bool Seek(double value){return Command("seek",value.ToString("0.###",Culture),"absolute+exact");}
 // For a sequential source seekable may be false even with a full in-memory
 // index. demuxer-cache-time alone includes frames that cannot yet be sought.
 internal struct Cached {
  public bool range,bof,eof;
  public double first,last;
 }
 internal Cached CacheAt(double target){
  Node state;
  var result=new Cached();
  if(readNode(ctx,"demuxer-cache-state",6,out state)<0)return result;
  try{
   var ranges=state.Field("seekable-ranges");
   result.bof=state.Field("bof-cached").flag!=0;
   result.eof=state.Field("eof-cached").flag!=0;
   // Disjoint ranges can survive a seek. Select the containing range, or
   // the furthest buffered range for a pending forward seek.
   for(int i=0;i<ranges.Count;i++){
    var range=ranges.At(i);
    var a=range.Field("start");var b=range.Field("end");
    if(a.format!=5||b.format!=5||a.number>b.number)continue;
    bool inside=a.number<=target&&target<=b.number;
    if(inside||!result.range||result.last<b.number){
     result.range=true;result.first=a.number;result.last=b.number;
     if(inside)break;
    }
   }
   return result;
  }finally{releaseNode(ref state);}
 }
 // mpv_event is an int id, int error, uint64 userdata and void* data.
 internal int Next(out long entry,out int reason){
  var ev=wait(ctx,0);
  int type=Marshal.ReadInt32(ev);entry=0;reason=0;
  if(type==6||type==7){
   var data=Marshal.ReadIntPtr(ev,16);
   if(data!=IntPtr.Zero){
    entry=Marshal.ReadInt64(data,type==6?0:8);
    if(type==7)reason=Marshal.ReadInt32(data);
   }
  }
  return type;
 }
 public void Dispose(){if(ctx!=IntPtr.Zero){destroy(ctx);ctx=IntPtr.Zero;}}
}
