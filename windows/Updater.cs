using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

static class AppUpdater {
 const string Repo="18566268089/PGo";
 const string UserAgent="PGo-Updater/1.0";
 static readonly object gate=new object();
 static readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=4*1024*1024};

 static string state="idle";
 static long downloaded,total;
 static string fileName="",version="",lastError="",readyPath="";
 static volatile bool cancelRequested;

 static string CurrentVersion(){
  var v=Assembly.GetExecutingAssembly().GetName().Version;
  return v==null?"0.0.0":(v.Major+"."+v.Minor+"."+v.Build);
 }

 internal static bool IsNewer(string latest,string current){
  var a=ParseParts(latest);
  var b=ParseParts(current);
  int max=Math.Max(a.Length,b.Length);
  for(int i=0;i<max;i++){
   int av=i<a.Length?a[i]:0;
   int bv=i<b.Length?b[i]:0;
   if(av!=bv)return av>bv;
  }
  return false;
 }

 static int[] ParseParts(string raw){
  if(String.IsNullOrWhiteSpace(raw))return new[]{0};
  string s=raw.Trim();
  if(s.StartsWith("v",StringComparison.OrdinalIgnoreCase))s=s.Substring(1);
  int dash=s.IndexOf('-');
  if(dash>=0)s=s.Substring(0,dash);
  var segs=s.Split('.');
  var nums=new int[segs.Length];
  for(int i=0;i<segs.Length;i++)int.TryParse(segs[i],out nums[i]);
  return nums;
 }

 static string NormalizeProxy(string raw){
  if(String.IsNullOrWhiteSpace(raw))return "";
  string s=raw.Trim();
  if(!s.StartsWith("https://",StringComparison.OrdinalIgnoreCase))return "";
  return s.EndsWith("/")?s:(s+"/");
 }

 static string ApplyProxy(string url,string proxy){
  string p=NormalizeProxy(proxy);
  return String.IsNullOrEmpty(p)?url:(p+url);
 }

 internal static bool ValidDownloadUrl(string url){
  if(String.IsNullOrEmpty(url))return false;
  return url.StartsWith("https://github.com/"+Repo+"/releases/download/",StringComparison.Ordinal)||
   url.StartsWith("https://objects.githubusercontent.com/",StringComparison.Ordinal)||
   url.StartsWith("https://release-assets.githubusercontent.com/",StringComparison.Ordinal);
 }

 internal static string ParseSha256Sums(string text,string targetName){
  if(String.IsNullOrEmpty(text)||String.IsNullOrEmpty(targetName))return "";
  foreach(var line in text.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries)){
   var m=Regex.Match(line.Trim(),@"^([a-fA-F0-9]{64})\s+\*?(.+)$");
   if(!m.Success)continue;
   string name=m.Groups[2].Value.Trim();
   int slash=name.LastIndexOf('/');
   if(slash>=0)name=name.Substring(slash+1);
   if(String.Equals(name,targetName,StringComparison.OrdinalIgnoreCase))return m.Groups[1].Value.ToLowerInvariant();
  }
  return "";
 }

 static string HttpGetText(string url,int timeoutMs=15000){
  string cur=url;
  for(int step=0;step<6;step++){
   var req=(HttpWebRequest)WebRequest.Create(cur);
   req.AllowAutoRedirect=false;
   req.Timeout=timeoutMs;
   req.ReadWriteTimeout=timeoutMs;
   req.UserAgent=UserAgent;
   req.Accept="application/vnd.github+json, application/json;q=0.9, text/plain;q=0.5";
   req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   using(var res=(HttpWebResponse)req.GetResponse()){
    int code=(int)res.StatusCode;
    if(code>=300&&code<400){
     string loc=res.Headers["Location"];
     if(String.IsNullOrEmpty(loc))throw new IOException("HTTP "+code);
     cur=new Uri(new Uri(cur),loc).AbsoluteUri;
     continue;
    }
    if(code!=200)throw new IOException("HTTP "+code);
    using(var reader=new StreamReader(res.GetResponseStream(),Encoding.UTF8)){
     var sb=new StringBuilder();
     var buf=new char[8192];
     int n;
     while((n=reader.Read(buf,0,buf.Length))>0){
      if(sb.Length+n>2000000)throw new IOException("响应过大");
      sb.Append(buf,0,n);
     }
     return sb.ToString();
    }
   }
  }
  throw new IOException("重定向次数过多");
 }

 static string Str(IDictionary<string,object> d,string k){
  object v;
  return d!=null&&d.TryGetValue(k,out v)&&v!=null?Convert.ToString(v):"";
 }

 static long Num(IDictionary<string,object> d,string k){
  object v;
  if(d==null||!d.TryGetValue(k,out v)||v==null)return 0;
  try{return Convert.ToInt64(v);}catch{return 0;}
 }

 static bool Bool(IDictionary<string,object> d,string k){
  object v;
  return d!=null&&d.TryGetValue(k,out v)&&true.Equals(v);
 }

 static string TryParseLatestJson(string raw,string current){
  try{
   var meta=json.Deserialize<Dictionary<string,object>>(raw);
   string lat=Str(meta,"version").Trim().TrimStart('v','V');
   if(String.IsNullOrEmpty(lat))return null;
   var win=meta!=null&&meta.ContainsKey("windows")?meta["windows"] as Dictionary<string,object>:null;
   return json.Serialize(new{
    ok=true,current,latest=lat,hasUpdate=IsNewer(lat,current),
    prerelease=Bool(meta,"prerelease"),name=String.IsNullOrEmpty(Str(meta,"name"))?("v"+lat):Str(meta,"name"),
    notes=Str(meta,"notes"),
    htmlUrl=String.IsNullOrEmpty(Str(meta,"htmlUrl"))?"https://github.com/"+Repo+"/releases/latest":Str(meta,"htmlUrl"),
    publishedAt=Str(meta,"publishedAt"),
    assetName=Str(win,"name"),assetUrl=Str(win,"url"),assetSize=Num(win,"size"),sha256=Str(win,"sha256")
   });
  }catch{return null;}
 }

 static string CheckViaLatestRedirect(string current,string proxy){
  try{
   var req=(HttpWebRequest)WebRequest.Create(ApplyProxy("https://github.com/"+Repo+"/releases/latest",proxy));
   req.AllowAutoRedirect=false;
   req.Timeout=10000;
   req.ReadWriteTimeout=10000;
   req.UserAgent=UserAgent;
   using(var res=(HttpWebResponse)req.GetResponse()){
    int code=(int)res.StatusCode;
    if(code<300||code>=400)return null;
    string loc=res.Headers["Location"]??"";
    var m=Regex.Match(loc,@"/releases/tag/v?(\d+(?:\.\d+)+)",RegexOptions.IgnoreCase);
    if(!m.Success)return null;
    string lat=m.Groups[1].Value,tag="v"+lat;
    return json.Serialize(new{
     ok=true,current,latest=lat,hasUpdate=IsNewer(lat,current),
     prerelease=false,name="PGo "+tag,
     notes="已通过 GitHub Releases 检测到最新版本 "+tag+"（已自动绕过 API 限流）。",
     htmlUrl="https://github.com/"+Repo+"/releases/tag/"+tag,
     publishedAt="",
     assetName="PGo.exe",
     assetUrl="https://github.com/"+Repo+"/releases/download/"+tag+"/PGo.exe",
     assetSize=0L,sha256=""
    });
   }
  }catch{return null;}
 }

 static string Check(bool prerelease,string proxy){
  string current=CurrentVersion();
  // 1. Prefer static latest.json on github.com CDN (immune to api.github.com 60/hr IP rate limit HTTP 403)
  if(!prerelease){
   try{
    string fast=TryParseLatestJson(HttpGetText(ApplyProxy("https://github.com/"+Repo+"/releases/latest/download/latest.json",proxy),15000),current);
    if(!String.IsNullOrEmpty(fast))return fast;
   }catch{}
  }
  Dictionary<string,object> release=null;
  try{
   if(!prerelease){
    release=json.Deserialize<Dictionary<string,object>>(HttpGetText("https://api.github.com/repos/"+Repo+"/releases/latest",10000));
   }else{
    var list=json.Deserialize<ArrayList>(HttpGetText("https://api.github.com/repos/"+Repo+"/releases?per_page=8",10000));
    if(list!=null){
     foreach(var item in list){
      var d=item as Dictionary<string,object>;
      if(d!=null&&!Bool(d,"draft")){release=d;break;}
     }
    }
   }
  }catch(Exception ex){
   if(prerelease){
    try{
     string fast=TryParseLatestJson(HttpGetText(ApplyProxy("https://github.com/"+Repo+"/releases/latest/download/latest.json",proxy),15000),current);
     if(!String.IsNullOrEmpty(fast))return fast;
    }catch{}
   }
   string redir=CheckViaLatestRedirect(current,proxy);
   if(!String.IsNullOrEmpty(redir))return redir;
   string hint=ex.Message!=null&&ex.Message.Contains("403")
    ?"GitHub API 匿名限流（HTTP 403），请稍后重试或配置下载镜像前缀"
    :("检查更新失败："+ex.Message);
   return json.Serialize(new{ok=false,error=hint});
  }
  if(release==null)return json.Serialize(new{ok=false,error="暂无可用发布版本"});
  string tag=Str(release,"tag_name").Trim();
  string latest=tag.TrimStart('v','V');
  if(String.IsNullOrEmpty(latest))return json.Serialize(new{ok=false,error="未识别到发布版本号"});
  string exeName="",exeUrl="",sumsUrl="",latestJsonUrl="";
  long exeSize=0;
  var assets=release.ContainsKey("assets")?release["assets"] as ArrayList:null;
  if(assets!=null){
   foreach(var item in assets){
    var a=item as Dictionary<string,object>;
    if(a==null)continue;
    string n=Str(a,"name"),u=Str(a,"browser_download_url");
    if(String.Equals(n,"SHA256SUMS.txt",StringComparison.OrdinalIgnoreCase))sumsUrl=u;
    else if(String.Equals(n,"latest.json",StringComparison.OrdinalIgnoreCase))latestJsonUrl=u;
    else if(String.Equals(n,"PGo.exe",StringComparison.OrdinalIgnoreCase)||
            (String.IsNullOrEmpty(exeName)&&n.EndsWith(".exe",StringComparison.OrdinalIgnoreCase))){
     exeName=n;exeUrl=u;exeSize=Num(a,"size");
    }
   }
  }
  string sha256="";
  if(!String.IsNullOrEmpty(exeName)&&!String.IsNullOrEmpty(sumsUrl)){
   try{sha256=ParseSha256Sums(HttpGetText(ApplyProxy(sumsUrl,proxy),6000),exeName);}catch{}
  }
  if(String.IsNullOrEmpty(sha256)&&!String.IsNullOrEmpty(latestJsonUrl)){
   try{
    var meta=json.Deserialize<Dictionary<string,object>>(HttpGetText(ApplyProxy(latestJsonUrl,proxy),6000));
    var win=meta!=null&&meta.ContainsKey("windows")?meta["windows"] as Dictionary<string,object>:null;
    sha256=Str(win,"sha256");
   }catch{}
  }
  return json.Serialize(new{
   ok=true,current,latest,hasUpdate=IsNewer(latest,current),
   prerelease=Bool(release,"prerelease"),name=String.IsNullOrEmpty(Str(release,"name"))?tag:Str(release,"name"),
   notes=Str(release,"body"),
   htmlUrl=String.IsNullOrEmpty(Str(release,"html_url"))?"https://github.com/"+Repo+"/releases/latest":Str(release,"html_url"),
   publishedAt=Str(release,"published_at"),
   assetName=exeName,assetUrl=exeUrl,assetSize=exeSize,sha256
  });
 }

 static object StatusObj(){
  int pct=total>0?(int)Math.Min(100,Math.Max(0,(downloaded*100L)/total)):0;
  return new{
   ok=true,state,progress=pct,downloaded,total,fileName,version,error=lastError,
   canInstall=state=="ready"&&!String.IsNullOrEmpty(readyPath)&&File.Exists(readyPath)
  };
 }

 static string StartDownload(Dictionary<string,object> args){
  string rawUrl=Str(args,"url").Trim();
  string rawName=Str(args,"name").Trim();
  string expectedSha=Str(args,"sha256").Trim().ToLowerInvariant();
  string ver=Str(args,"version").Trim();
  string proxy=Str(args,"proxy").Trim();
  if(!ValidDownloadUrl(rawUrl))return json.Serialize(new{ok=false,error="下载地址不受信任"});
  if(!Regex.IsMatch(rawName,@"^PGo[\w.-]{0,40}\.exe$",RegexOptions.IgnoreCase))
   return json.Serialize(new{ok=false,error="安装包文件名无效"});
  lock(gate){
   if(state=="downloading"||state=="verifying")return json.Serialize(StatusObj());
   cancelRequested=false;
   state="downloading";downloaded=0;total=Math.Max(0,Num(args,"size"));
   fileName=rawName;version=ver;lastError="";readyPath="";
  }
  ThreadPool.QueueUserWorkItem(_=>{
   string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","updates");
   string part=Path.Combine(dir,rawName+".part");
   string final=Path.Combine(dir,rawName+".new");
   try{
    Directory.CreateDirectory(dir);
    if(File.Exists(part))File.Delete(part);
    string cur=ApplyProxy(rawUrl,proxy);
    HttpWebResponse res=null;
    for(int step=0;step<6;step++){
     var req=(HttpWebRequest)WebRequest.Create(cur);
     req.AllowAutoRedirect=false;
     req.Timeout=15000;
     req.ReadWriteTimeout=30000;
     req.UserAgent=UserAgent;
     var r=(HttpWebResponse)req.GetResponse();
     int code=(int)r.StatusCode;
     if(code>=300&&code<400){
      string loc=r.Headers["Location"];
      r.Close();
      if(String.IsNullOrEmpty(loc))throw new IOException("HTTP "+code);
      cur=new Uri(new Uri(cur),loc).AbsoluteUri;
      continue;
     }
     if(code!=200){r.Close();throw new IOException("下载失败 HTTP "+code);}
     res=r;break;
    }
    if(res==null)throw new IOException("下载重定向失败");
    using(res){
     if(res.ContentLength>0)total=res.ContentLength;
     using(var sha=SHA256.Create())
     using(var input=res.GetResponseStream())
     using(var output=File.Create(part)){
      var buf=new byte[32768];
      int n;
      while((n=input.Read(buf,0,buf.Length))>0){
       if(cancelRequested){
        output.Close();
        try{File.Delete(part);}catch{}
        state="idle";return;
       }
       output.Write(buf,0,n);
       sha.TransformBlock(buf,0,n,null,0);
       downloaded+=n;
      }
      sha.TransformFinalBlock(new byte[0],0,0);
      state="verifying";
      string actualSha=BitConverter.ToString(sha.Hash).Replace("-","").ToLowerInvariant();
      if(expectedSha.Length==64&&!String.Equals(actualSha,expectedSha,StringComparison.OrdinalIgnoreCase)){
       output.Close();
       try{File.Delete(part);}catch{}
       lastError="安装包 SHA-256 校验失败，请重新下载";state="error";return;
      }
     }
    }
    using(var check=File.OpenRead(part)){
     if(check.Length<4096||check.ReadByte()!='M'||check.ReadByte()!='Z'){
      check.Close();
      try{File.Delete(part);}catch{}
      lastError="下载的文件不是有效的 Windows 可执行程序";state="error";return;
     }
    }
    if(File.Exists(final))File.Delete(final);
    File.Move(part,final);
    readyPath=final;
    state="ready";
   }catch(Exception ex){
    try{if(File.Exists(part))File.Delete(part);}catch{}
    if(cancelRequested){state="idle";}
    else{lastError=ex.Message;state="error";}
   }
  });
  return json.Serialize(StatusObj());
 }

 static string Install(){
  if(state!="ready"||String.IsNullOrEmpty(readyPath)||!File.Exists(readyPath))
   return json.Serialize(new{ok=false,error="更新文件尚未就绪，请先下载"});
  try{
   string targetExe=Process.GetCurrentProcess().MainModule.FileName;
   if(String.IsNullOrEmpty(targetExe)||!File.Exists(targetExe))
    return json.Serialize(new{ok=false,error="无法定位当前程序路径"});
   string script=Path.Combine(Path.GetTempPath(),"pgo-update-"+Guid.NewGuid().ToString("N")+".cmd");
   int pid=Process.GetCurrentProcess().Id;
   string bat="@echo off\r\n"+
    "setlocal\r\n"+
    "set \"PID="+pid+"\"\r\n"+
    "set \"SRC="+readyPath+"\"\r\n"+
    "set \"DST="+targetExe+"\"\r\n"+
    "for /L %%i in (1,1,40) do (\r\n"+
    " tasklist /FI \"PID eq %PID%\" 2>nul | find \"%PID%\" >nul || goto replace\r\n"+
    " timeout /t 1 /nobreak >nul\r\n"+
    ")\r\n"+
    ":replace\r\n"+
    "for /L %%i in (1,1,15) do (\r\n"+
    " move /Y \"%SRC%\" \"%DST%\" >nul 2>&1 && goto launch\r\n"+
    " timeout /t 1 /nobreak >nul\r\n"+
    ")\r\n"+
    "goto cleanup\r\n"+
    ":launch\r\n"+
    "start \"\" \"%DST%\"\r\n"+
    ":cleanup\r\n"+
    "del /f /q \"%~f0\" >nul 2>&1\r\n";
   File.WriteAllText(script,bat,Encoding.Default);
   var psi=new ProcessStartInfo("cmd.exe","/c \""+script+"\""){
    UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden
   };
   Process.Start(psi);
   state="installing";
   ThreadPool.QueueUserWorkItem(_=>{
    Thread.Sleep(450);
    try{Environment.Exit(0);}catch{}
   });
   return json.Serialize(new{ok=true,restarting=true});
  }catch(Exception ex){
   return json.Serialize(new{ok=false,error="启动更新程序失败："+ex.Message});
  }
 }

 public static string Handle(Dictionary<string,object> args,bool mock=false){
  string op=Str(args,"op");
  if(String.IsNullOrEmpty(op))op="status";
  if(mock){
   if(op=="check")return json.Serialize(new{ok=true,current=CurrentVersion(),latest=CurrentVersion(),hasUpdate=false,prerelease=false,name="v"+CurrentVersion(),notes="",htmlUrl="https://github.com/"+Repo+"/releases",publishedAt="",assetName="PGo.exe",assetUrl="",assetSize=0,sha256=""});
   return json.Serialize(new{ok=true,state="idle",progress=0,downloaded=0,total=0,fileName="",version="",error="",canInstall=false});
  }
  switch(op){
   case "check":return Check(Bool(args,"prerelease"),Str(args,"proxy"));
   case "download":return StartDownload(args);
   case "status":return json.Serialize(StatusObj());
   case "cancel":
    cancelRequested=true;
    if(state!="downloading")state="idle";
    return json.Serialize(StatusObj());
   case "install":return Install();
   default:return json.Serialize(new{ok=false,error="不支持的更新操作"});
  }
 }

 public static bool Test(){
  if(!IsNewer("0.55.0","0.54.4")||!IsNewer("v1.0.0","0.99.9")||IsNewer("0.54.4","0.54.4")||IsNewer("0.54.3","0.54.4"))return false;
  if(!ValidDownloadUrl("https://github.com/18566268089/PGo/releases/download/v0.55.0/PGo.exe"))return false;
  if(ValidDownloadUrl("https://evil.example/PGo.exe")||ValidDownloadUrl("http://github.com/18566268089/PGo/releases/download/v0.55.0/PGo.exe"))return false;
  string sample="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  dist/PGo.exe\nbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb *PGo-v0.55.0.apk\n";
  if(ParseSha256Sums(sample,"PGo.exe")!="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")return false;
  if(ParseSha256Sums(sample,"PGo-v0.55.0.apk")!="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")return false;
  if(!Handle(new Dictionary<string,object>{{"op","download"},{"url","https://evil.example/PGo.exe"},{"name","PGo.exe"}}).Contains("\"ok\":false"))return false;
  return Handle(new Dictionary<string,object>{{"op","status"}}).Contains("\"state\":\"idle\"");
 }
}
