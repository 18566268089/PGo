using System;
using System.IO;
using System.Diagnostics;
using System.Globalization;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Args=System.Collections.Generic.Dictionary<string,object>;

// WebView2 posts commands on a pool thread. All calls into a player are
// serialized here; window operations are posted to the form without waiting.
sealed class MpvSession : IDisposable {
 readonly object gate=new object();
 readonly string root;
 readonly MpvSurface surface;
 readonly bool test;
 readonly JavaScriptSerializer json=new JavaScriptSerializer();
 MpvApi player;
 long token,sequence,entry;
 bool disposed,loading,ready,ended,failed,active;
 double resume,position,duration,durationHint,completeLength;
 bool explicitSeek,priv,retriedIndex;
 OnlineVideo.PhIndex ph;
 Task<string> preparing;
 string stream,fallbackSource,route,site,id;
 bool paused,cacheSeek,reopened,seekMiss;
 double goal,step;
 readonly Stopwatch waitForCache=new Stopwatch();
 internal MpvSession(string address,MpvSurface target,bool smoke){
  root=address+"media/live/";surface=target;test=smoke;
 }
 static string Media(Args data){
  var id=data["id"] as string;
  var site=data["site"] as string;
  var mode=data["mode"] as string;
  if(!PortalMedia.ValidId(site,id))throw new InvalidDataException();
  var priv=data.ContainsKey("private")&&true.Equals(data["private"]);
  if(mode=="mux")return (priv?"private-mux/":"mux/")+site+"/"+id+".m3u8";
  if(mode!="mp4"&&mode!="retry"&&mode!="private"&&mode!="mux")throw new InvalidDataException();
  if(site=="ph")return (priv?"private":mode)+"/"+id;
  return (priv?"private":mode)+"/"+site+"/"+id;
 }
 internal static double Numeric(Args data,string name,double min,double max){
  double n=Convert.ToDouble(data[name],CultureInfo.InvariantCulture);
  if(Double.IsNaN(n)||Double.IsInfinity(n)||n<min||n>max)throw new InvalidDataException();
  return n;
 }
 void Stop(){
  if(!active)return;
  active=false;
  surface.Place(null);
  OnlineVideo.ReleaseNative();ph=null;preparing=null;
  if(player!=null)player.Command("stop");
 }
 void Open(Args data){
  string source=Media(data);
  Stop();
  if(player==null)player=new MpvApi(surface.Output,test);
  site=(string)data["site"];id=(string)data["id"];
  priv=data.ContainsKey("private")&&true.Equals(data["private"]);
  retriedIndex=false;
  fallbackSource=site=="ph"&&(string)data["mode"]=="mux"?"mux/"+id:null;
  durationHint=data.ContainsKey("duration")?Numeric(data,"duration",0,31536000):0;
  duration=durationHint;completeLength=position=0;
  explicitSeek=data.ContainsKey("explicitSeek")&&true.Equals(data["explicitSeek"]);
  paused=true.Equals(data["paused"]);cacheSeek=seekMiss=false;
  resume=Numeric(data,"start",0,31536000);
  player.Set("speed",Numeric(data,"speed",0.1,8));
  player.Set("volume",Numeric(data,"volume",0,100));
  if(fallbackSource!=null)BeginIndex();
  Load(source);
 }
 void BeginIndex(){
  ph=OnlineVideo.BeginPh(id,priv);
  if(test)SeekFixture.Prepare(ph);
 }
 string Playlist(){return (priv?"private-mux/":"mux/")+"ph/"+id+".m3u8";}
 void Load(string source){
  stream=source;
  route=stream.EndsWith(".m3u8")?"hls":stream.StartsWith("mux/")?"pipe":"mp4";
  long old;int reason;
  while(player.Next(out old,out reason)!=0){}
  active=true;ready=ended=failed=loading=false;
  player.Set("pause",paused||cacheSeek||explicitSeek);
  if(!player.Command("loadfile",root+stream,"replace")){failed=true;return;}
  entry=(long)player.Number("playlist/0/id",-1);
 }
 void Seek(double target){
  ended=seekMiss=false;
  if(duration>0)target=Math.Min(target,Math.Max(0,duration-.05));
  if(route!="pipe"&&player.Is("seekable")){
   if(player.Seek(target)){position=target;return;}
   if(site!="ph"||route!="mp4"||ph!=null){seekMiss=true;return;}
  }
  // No byte ranges on the FFmpeg stdout stream. The demuxer can still seek
  // inside its in-memory keyframe range, even when "seekable" reads false.
  goal=target;step=-1;reopened=false;cacheSeek=true;
  waitForCache.Restart();player.Set("pause",true);
  AdvanceSeek();
 }
 void AdvanceSeek(){
  var range=player.CacheAt(goal);
  // A playable MP4 may ignore byte ranges. Search once for a different
  // addressable source only when this seek lies outside the retained frames.
  bool outside=!range.range||goal>range.last&&!range.eof||goal<range.first&&!range.bof;
  if(outside&&site=="ph"&&route=="mp4"&&(ph==null||preparing!=null)){
   if(ph==null){BeginIndex();preparing=ph.Prepare();}
   if(!preparing.IsCompleted&&waitForCache.Elapsed.TotalSeconds<20)return;
   if(preparing.IsCompleted){
    var source=preparing.Result;preparing=null;
    if(source!=null){
     fallbackSource=stream;resume=goal;explicitSeek=true;cacheSeek=false;
     waitForCache.Stop();completeLength=0;
     Load(source);return;
    }
   }
  }
  if(range.range){
   if(goal<range.first&&!range.bof&&!reopened){
    // A backward seek outside the retained window needs one fresh stream.
    reopened=true;position=0;step=-1;
    Load(stream);return;
   }
   if(goal<=range.last||range.eof){
    var destination=Math.Max(range.first,Math.Min(goal,Math.Max(0,range.last-0.05)));
    if(player.Seek(destination))position=destination;
    else seekMiss=true;
    cacheSeek=false;
   }else if(!player.Is("seeking")&&range.last>step+1&&range.last>position+2){
    // Release forward buffer space as new keyframes arrive, including while
    // paused. Never ask mpv to seek outside the actual buffered range.
    step=range.last;
    player.Seek(Math.Max(range.first,range.last-.25));
   }
  }
  if(cacheSeek&&waitForCache.Elapsed.TotalSeconds>90){cacheSeek=false;seekMiss=true;}
  if(!cacheSeek){waitForCache.Stop();player.Set("pause",paused);}
 }
 void Poll(){
  long file;int reason,ev;
  while((ev=player.Next(out file,out reason))!=0){
   if(ev==1){failed=true;break;}
   if(ev==6){
    loading=entry<0||entry==file;
    if(loading)entry=file;
   }else if(ev==7&&file==entry){
    loading=false;
    if(reason==0&&ready)ended=true;
    else if(reason!=2)failed=true;
   }else if(ev==21&&loading){
    // Wait for the decoder to present a frame, not just container metadata.
    ready=player.Number("width",0)>0;
    if(!ready)failed=true;
   }
  }
  var metadata=ph==null?null:ph.media;
  double hint=metadata!=null&&metadata.duration>0?metadata.duration:durationHint;
  if(route=="hls"&&completeLength==0)completeLength=NativeStream.Duration(site,id);
  if(completeLength>0)duration=completeLength;
  else if(hint>0)duration=hint;
  if(failed&&fallbackSource!=null){
   // Use the progressive alternative from the same metadata before remuxing.
   var fallback=fallbackSource;
   if(route=="hls"&&!retriedIndex&&ph.HasAlternative){
    // A manifest can open successfully but fail when decoding its parts.
    // Keep one chance for metadata or a locally rebuilt index.
    retriedIndex=true;fallback=Playlist();
   }else if(route=="hls"&&metadata!=null&&metadata.direct!=null)fallback=ph.path;
   else fallbackSource=null;
   NativeStream.Release(null);
   if(completeLength>0){durationHint=completeLength;completeLength=0;}
   if(cacheSeek){explicitSeek=true;resume=goal;cacheSeek=false;}
   else if(!explicitSeek&&position>0)resume=position;
   Load(fallback);return;
  }
  if(!ready||failed)return;
  var length=player.Number("duration",0);
  // The length of a partially read fragmented MP4 is a buffer watermark.
  // Only use its final length once EOF is cached, never as a moving timeline.
  if(length>0&&length<=31536000){
   bool sequential=route=="pipe"||route=="mp4"&&hint>0&&!player.Is("seekable");
   bool final=sequential?player.CacheAt(position).eof:completeLength==0;
   if(final)duration=completeLength=length;
  }
  position=Math.Max(0,player.Number("time-pos",position));
  if(cacheSeek)AdvanceSeek();
  else if(explicitSeek){
   // A user selection takes precedence over playback history, including a
   // rewind to zero and a position inside the last four seconds.
   explicitSeek=false;
   var requested=resume;resume=0;
   Seek(requested);
   if(!cacheSeek)player.Set("pause",paused);
  }else if(resume>0&&duration>0){
   double saved=resume;resume=0;
   if(saved>2&&saved<duration-4)Seek(saved);
  }
  if(ready&&!cacheSeek&&player.Is("eof-reached")&&!player.Is("seeking"))ended=true;
 }
 const string Unsupported="{\"ok\":false,\"error\":\"unavailable\"}";
 const string MediaError="{\"ok\":false,\"error\":\"media\"}";
 const string Stale="{\"ok\":false,\"error\":\"stale\"}";
 internal string Request(Args data){
  lock(gate){
   try{
    if(disposed)return Unsupported;
    var action=(string)data["action"];
    if(test&&action=="inspect")return json.Serialize(surface.Inspect());
    if(test&&action=="inspectSeek"&&player!=null)
     return json.Serialize(new{ok=true,at=player.Number("time-pos",-1),paused=player.Is("pause"),cacheSeek,route,goal,duration,limit=player.CacheAt(goal).last,rebuilt=ph!=null&&ph.rebuilt,skipped=SeekFixture.skipped,target=SeekFixture.target});
    var seq=Convert.ToInt64(data["seq"]);
    var request=Convert.ToInt64(data["token"]);
    if(seq<=sequence||request<token||request<=0)return Stale;
    if(action=="open"){
     if(request==token)return Stale;
     sequence=seq;token=request;
     Open(data);
    }else if(action=="stop"){
     // A quick switch may outrun the corresponding open in the worker pool.
     token=request;sequence=seq;Stop();return "{\"ok\":true}";
    }else{
     if(request!=token||!active)return Stale;
     sequence=seq;
     switch(action){
      case "poll":
       if(data.ContainsKey("duration")){
        var hint=Numeric(data,"duration",0,31536000);
        if(hint>0)durationHint=hint;
       }
       Poll();break;
      case "rect":break;
      case "volume":player.Set("volume",Numeric(data,"value",0,100));break;
      case "speed":player.Set("speed",Numeric(data,"value",0.1,8));break;
      case "pause":
       paused=(bool)data["value"];
       if(!cacheSeek&&!explicitSeek)player.Set("pause",paused);
       break;
      case "seek":
       var target=Numeric(data,"value",0,31536000);
       if(cacheSeek&&!ready){goal=target;waitForCache.Restart();}
       else if(!ready){explicitSeek=true;resume=target;player.Set("pause",true);}
       else{resume=0;Seek(target);}
       break;
      default:return Unsupported;
     }
    }
    if(failed){Stop();return MediaError;}
    if(data.ContainsKey("rect"))surface.Place((Args)data["rect"]);
    if(action!="poll")return "{\"ok\":true}";
    var accel=ready?player.Text("hwdec-current"):"";
    bool seeking=explicitSeek||cacheSeek||player.Is("seeking");
    bool indexed=ready&&route!="pipe"&&player.Is("seekable");
    bool cacheOnly=ready&&!indexed&&(route=="pipe"||site=="ph"&&route=="mp4"||player.CacheAt(position).range);
    bool rebuilt=route=="hls"&&ph!=null&&ph.rebuilt;
    bool missed=seekMiss;seekMiss=false;
    return json.Serialize(new {ok=true,ready,ended,time=cacheSeek?goal:position,duration,route,seeking,seekMiss=missed,
     paused=cacheSeek||explicitSeek?paused:player.Is("pause"),volume=player.Number("volume",100),
     seekable=indexed||cacheOnly,cacheOnly,rebuilt,
     buffering=!ready||player.Is("paused-for-cache")||seeking,
     hw=accel!=""&&accel!="no",click=surface.TakeClick()});
   }catch(Exception ex){
    if(test)Console.Error.WriteLine("mpv "+ex.ToString());
    Stop();return Unsupported;
   }
  }
 }
 public void Dispose(){
  lock(gate){
   if(disposed)return;
   disposed=true;Stop();
   if(player!=null){player.Dispose();player=null;}
  }
 }
 internal static bool Test(){
  var a=new Args{{"site","xv"},{"id","abc123"},{"mode","mp4"}};
  if(Media(a)!="mp4/xv/abc123")return false;
  a["mode"]="mux";a["private"]=true;a["site"]="eporner";
  if(Media(a)!="private-mux/eporner/abc123.m3u8")return false;
  a["site"]="ph";
  if(Media(a)!="private-mux/ph/abc123.m3u8")return false;
  a["private"]=false;
  if(Media(a)!="mux/ph/abc123.m3u8")return false;
  a["id"]="../invalid";
  try{Media(a);return false;}catch(InvalidDataException){}
  using(var engine=new MpvApi(IntPtr.Zero,true)){
   engine.Set("pause",true);engine.Set("speed",1.25);
   return engine.Is("pause")&&engine.Number("speed",0)==1.25;
  }
 }
}
