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
   if(integration){
    switch((string)msg["op"]){
     case "test":
      if((string)args["status"]=="ok")desktopWindow.Confirm();
      else desktopWindow.TestFailed((string)args["status"]);
      break;
     case "download":result="{\"engine\":true,\"ffmpeg\":true,\"phase\":\"idle\",\"message\":\"ready\",\"folder\":\"Test\"}";break;
     case "feed":
      if(args.ContainsKey("page")&&Convert.ToString(args["page"])=="2"){
       result="{\"videos\":[{\"video_id\":\"item02\",\"title\":\"Lake\"},{\"video_id\":\"item03\",\"title\":\"Sky\"}]}";break;
      }
      result="{\"html\":\"<ul id='uploads'><li data-viewkey='item01'>Sunset</li><li data-viewkey='item02'>Lake</li></ul>\",\"videos\":[{\"video_id\":\"item01\",\"title\":\"Sunset\",\"duration\":\"18:42\"},{\"video_id\":\"item02\",\"title\":\"Lake\"}]}";break;
     case "read":result="{\"revision\":\"0\",\"data\":{}}";break;
     case "save":result="{\"revision\":\"1\"}";break;
     default:result="{}";break;
    }
   }else switch((string)msg["op"]){
    case "window":
     var win=desktopWindow;
     if(win!=null)win.ActionFromPage((string)args["action"]);
     result="{}";break;
    case "read":
     result=LocalStore.Handle(Stream.Null,"",false);
     if(desktopWindow!=null)desktopWindow.Confirm();
     break;
    case "save":
     string rev=(string)args["revision"];
     if(!System.Text.RegularExpressions.Regex.IsMatch(rev,@"\A[a-f0-9]{1,32}\z"))break;
     byte[] data=Encoding.UTF8.GetBytes((string)args["body"]);
     using(var stream=new MemoryStream(data))
      result=LocalStore.Handle(stream,"Content-Length: "+data.Length+"\r\nX-PGo-Version: "+rev+"\r\n",true);
     break;
    case "download":result=Downloads.Handle("dl?"+Query(args));break;
    case "feed":
     result=Feed("feed?"+Query(args));
     break;
    case "clearCovers":result=Covers.Clear();break;
    case "cover":result=Covers.AsJson((string)args["url"],args.ContainsKey("disk")&&true.Equals(args["disk"]));break;
    case "sync":result=SyncServer.Handle(args);break;
   }
  }catch{result="{\"error\":\"network\"}";}
  return "{\"id\":"+id+",\"result\":"+result+"}";
 }
}
