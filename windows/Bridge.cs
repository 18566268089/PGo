using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web;
using System.Web.Script.Serialization;

partial class PGo {
 internal static string Page(string address){
  string source=html;
  if(integration){
   using(var reader=new StreamReader(typeof(PGo).Assembly.GetManifestResourceStream("ui-test")))
    source=source.Replace("<script>","<script>window.onerror=(msg,src,line)=>window.chrome.webview.postMessage(JSON.stringify({id:0,op:'test',args:{status:msg+' line '+line}}));</script><script>").Replace("</script></html>","\n"+reader.ReadToEnd()+"\n</script></html>");
  }
  return source.Replace("<script>","<script>'use strict';window.pgoMediaBase='"+address+"media/';");
 }
 static string Query(Dictionary<string,object> args){
  var parts=new List<string>();
  foreach(var kv in args)parts.Add(HttpUtility.UrlEncode(kv.Key)+"="+HttpUtility.UrlEncode(Convert.ToString(kv.Value)));
  return String.Join("&",parts);
 }
 internal static string Dispatch(string input){
  var json=new JavaScriptSerializer{MaxJsonLength=12*1024*1024};
  var msg=json.Deserialize<Dictionary<string,object>>(input);
  int id=Convert.ToInt32(msg["id"]);
  var args=(Dictionary<string,object>)msg["args"];
  string result="{\"error\":\"input\"}";
  try{
   string op=(string)msg["op"];
   if(op=="mpv"){
    var window=desktopWindow;
    var player=window==null?null:window.Player;
    result=player==null?"{\"ok\":false,\"error\":\"unavailable\"}":player.Request(args);
   }else if(integration){
    switch(op){
     case "test":
      if((string)args["status"]=="ok")desktopWindow.Confirm();
      else desktopWindow.TestFailed((string)args["status"]);
      break;
     case "sync":result=SyncServer.Handle(args,true);break;
     case "update":result=AppUpdater.Handle(args,true);break;
     case "cloudSync":result=CloudSync.Handle(args,true);break;
     case "download":result="{\"engine\":true,\"ffmpeg\":true,\"phase\":\"idle\",\"message\":\"ready\",\"folder\":\"Test\"}";break;
     case "feed":
      if(args.ContainsKey("q")&&Convert.ToString(args["q"])=="scroll-test"){
       string n=Convert.ToString(args["page"]);
       var rows=new List<object>();
       for(int i=0;i<36;i++)rows.Add(new {video_id="scroll"+n+"x"+i,title="Scroll "+i,duration="01:00"});
       result=json.Serialize(new {videos=rows});break;
      }
      if(args.ContainsKey("kind")&&Convert.ToString(args["kind"])=="detail"&&args.ContainsKey("value")&&
         Convert.ToString(args["value"]).StartsWith("seekdemo",StringComparison.Ordinal)){
       string demo=Convert.ToString(args["value"]);
       result=json.Serialize(new {video=new {video_id=args["value"],title="Seek",duration=demo=="seekdemolate"?"":demo=="seekdemoskip"?"02:00":"00:16"}});break;
      }
      if(args.ContainsKey("site")&&Convert.ToString(args["site"])!="ph"){
       result=PortalFeed.Fixture(HttpUtility.ParseQueryString(Query(args)));break;
      }
      if(args.ContainsKey("page")&&Convert.ToString(args["page"])=="2"){
       result="{\"videos\":[{\"video_id\":\"item02\",\"title\":\"Lake\"},{\"video_id\":\"item03\",\"title\":\"Sky\"}]}";break;
      }
      result="{\"html\":\"<ul id='uploads'><li data-viewkey='item01'>Sunset</li><li data-viewkey='item02'>Lake</li></ul>\",\"videos\":[{\"video_id\":\"item01\",\"title\":\"Sunset\",\"duration\":\"18:42\"},{\"video_id\":\"item02\",\"title\":\"Lake\"}]}";break;
     case "read":result="{\"revision\":\"0\",\"data\":{\"prefs\":{\"infinite\":false,\"mode\":\"all\"}}}";break;
     case "readWorkCache":result="{\"revision\":\"0\",\"data\":{}}";break;
     case "saveWorkCache":
     case "save":result="{\"revision\":\"1\"}";break;
     default:result="{}";break;
    }
   }else switch(op){
    case "window":
     var win=desktopWindow;
     if(win!=null)win.ActionFromPage((string)args["action"]);
     result="{}";break;
    case "readWorkCache":
    case "read":
     result=(op=="read"?LocalStore.Collection:LocalStore.WorkCache).Handle(Stream.Null,"",false);
     if(op=="read"&&desktopWindow!=null)desktopWindow.Confirm();
     break;
    case "saveWorkCache":
    case "save":
     string rev=(string)args["revision"];
     if(!System.Text.RegularExpressions.Regex.IsMatch(rev,@"\A[a-f0-9]{1,32}\z"))break;
     byte[] data=Encoding.UTF8.GetBytes((string)args["body"]);
     using(var stream=new MemoryStream(data))
      result=(op=="save"?LocalStore.Collection:LocalStore.WorkCache).Handle(stream,"Content-Length: "+data.Length+"\r\nX-PGo-Version: "+rev+"\r\n",true);
     break;
    case "download":result=Downloads.Handle("dl?"+Query(args));break;
    case "feed":
     result=Feed("feed?"+Query(args));
     break;
    case "clearCovers":result=Covers.Clear();break;
    case "cover":result=Covers.AsJson((string)args["url"],args.ContainsKey("disk")&&true.Equals(args["disk"]));break;
    case "sync":result=SyncServer.Handle(args);break;
    case "update":result=AppUpdater.Handle(args);break;
    case "cloudSync":result=CloudSync.Handle(args);break;
   }
  }catch{result="{\"error\":\"network\"}";}
  return "{\"id\":"+id+",\"result\":"+result+"}";
 }
}
