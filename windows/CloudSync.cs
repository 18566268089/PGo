using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

static class CloudSync {
 const string Api="https://api.github.com";
 const string UserAgent="PGo-CloudSync/1.0";
 static readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=16*1024*1024};
 static readonly Regex RepoRe=new Regex(@"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$");
 static readonly Regex PathRe=new Regex(@"^[A-Za-z0-9_./-]{1,180}$");
 static readonly Regex BranchRe=new Regex(@"^[A-Za-z0-9_./-]{1,80}$");

 sealed class Resp { public int Code; public string Body,ETag; }

 internal static bool ValidRepo(string repo){ return !String.IsNullOrEmpty(repo)&&RepoRe.IsMatch(repo); }
 internal static bool ValidPath(string path){ return !String.IsNullOrEmpty(path)&&PathRe.IsMatch(path)&&!path.StartsWith("/")&&!path.Contains(".."); }

 static string EncodePath(string path){
  var segs=path.Split('/');
  for(int i=0;i<segs.Length;i++)segs[i]=Uri.EscapeDataString(segs[i]);
  return String.Join("/",segs);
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

 static Resp Send(string method,string url,string token,string bodyJson=null,string etag=""){
  var req=(HttpWebRequest)WebRequest.Create(url);
  req.Method=method;
  req.Timeout=12000;
  req.ReadWriteTimeout=20000;
  req.UserAgent=UserAgent;
  req.Accept="application/vnd.github+json";
  req.Headers["X-GitHub-Api-Version"]="2022-11-28";
  req.Headers["Authorization"]="Bearer "+token;
  if(!String.IsNullOrEmpty(etag))req.Headers["If-None-Match"]=etag;
  req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
  if(bodyJson!=null){
   byte[] bytes=Encoding.UTF8.GetBytes(bodyJson);
   req.ContentType="application/json; charset=utf-8";
   req.ContentLength=bytes.Length;
   using(var s=req.GetRequestStream())s.Write(bytes,0,bytes.Length);
  }
  try{
   using(var res=(HttpWebResponse)req.GetResponse()){
    return new Resp{Code=(int)res.StatusCode,Body=ReadAll(res.GetResponseStream()),ETag=res.Headers["ETag"]??""};
   }
  }catch(WebException ex){
   var res=ex.Response as HttpWebResponse;
   if(res==null)throw;
   using(res){
    return new Resp{Code=(int)res.StatusCode,Body=ReadAll(res.GetResponseStream()),ETag=res.Headers["ETag"]??""};
   }
  }
 }

 static string ReadAll(Stream stream){
  if(stream==null)return "";
  using(var reader=new StreamReader(stream,Encoding.UTF8)){
   var sb=new StringBuilder();
   var buf=new char[8192];
   int n;
   while((n=reader.Read(buf,0,buf.Length))>0){
    if(sb.Length+n>12000000)throw new IOException("响应过大");
    sb.Append(buf,0,n);
   }
   return sb.ToString();
  }
 }

 static string ErrorMessage(Resp r){
  string msg="";
  try{
   var obj=json.Deserialize<Dictionary<string,object>>(r.Body);
   msg=Str(obj,"message");
  }catch{}
  switch(r.Code){
   case 401:return "GitHub Token 无效或已过期（HTTP 401）";
   case 403:return "GitHub 权限不足或触发限流（HTTP 403"+(String.IsNullOrEmpty(msg)?"":": "+msg)+"）";
   case 404:return "仓库或文件路径不存在（HTTP 404）";
   case 409:
   case 422:return "云端文件已被其他设备更新（冲突）";
   default:return "GitHub 请求失败 HTTP "+r.Code+(String.IsNullOrEmpty(msg)?"":": "+msg);
  }
 }

 static string DecodeBase64(string raw){
  if(String.IsNullOrEmpty(raw))return "";
  string clean=raw.Replace("\n","").Replace("\r","").Trim();
  return Encoding.UTF8.GetString(Convert.FromBase64String(clean));
 }

 static string TestRepo(string repo,string token,string branch,string path){
  var r=Send("GET",Api+"/repos/"+repo,token);
  if(r.Code!=200)return json.Serialize(new{ok=false,error=ErrorMessage(r)});
  var obj=json.Deserialize<Dictionary<string,object>>(r.Body);
  bool isPrivate=Bool(obj,"private");
  string defBranch=String.IsNullOrEmpty(branch)?(String.IsNullOrEmpty(Str(obj,"default_branch"))?"main":Str(obj,"default_branch")):branch;
  string refQ=String.IsNullOrEmpty(defBranch)?"":("?ref="+Uri.EscapeDataString(defBranch));
  var fr=Send("GET",Api+"/repos/"+repo+"/contents/"+EncodePath(path)+refQ,token);
  bool exists=fr.Code==200;
  Dictionary<string,object> fobj=null;
  if(exists){try{fobj=json.Deserialize<Dictionary<string,object>>(fr.Body);}catch{}}
  return json.Serialize(new{
   ok=true,privateRepo=isPrivate,defaultBranch=defBranch,exists,
   sha=Str(fobj,"sha"),size=Num(fobj,"size")
  });
 }

 static string Pull(string repo,string token,string branch,string path,string etag){
  string refQ=String.IsNullOrEmpty(branch)?"":("?ref="+Uri.EscapeDataString(branch));
  var r=Send("GET",Api+"/repos/"+repo+"/contents/"+EncodePath(path)+refQ,token,null,etag);
  if(r.Code==304)return json.Serialize(new{ok=true,notModified=true,etag});
  if(r.Code==404)return json.Serialize(new{ok=true,notFound=true});
  if(r.Code!=200)return json.Serialize(new{ok=false,error=ErrorMessage(r)});
  var obj=json.Deserialize<Dictionary<string,object>>(r.Body);
  string sha=Str(obj,"sha"),rawB64=Str(obj,"content"),content="";
  if(!String.IsNullOrEmpty(rawB64)&&Str(obj,"encoding")=="base64"){
   content=DecodeBase64(rawB64);
  }else if(!String.IsNullOrEmpty(sha)){
   var br=Send("GET",Api+"/repos/"+repo+"/git/blobs/"+sha,token);
   if(br.Code!=200)return json.Serialize(new{ok=false,error=ErrorMessage(br)});
   var bobj=json.Deserialize<Dictionary<string,object>>(br.Body);
   content=DecodeBase64(Str(bobj,"content"));
  }
  return json.Serialize(new{ok=true,sha,etag=r.ETag,size=Num(obj,"size"),content});
 }

 static string Push(string repo,string token,string branch,string path,string content,string sha,string message){
  string b64=Convert.ToBase64String(Encoding.UTF8.GetBytes(content??""));
  var body=new Dictionary<string,object>{
   {"message",String.IsNullOrEmpty(message)?"sync(Windows): update backup":message},
   {"content",b64}
  };
  if(!String.IsNullOrEmpty(sha))body["sha"]=sha;
  if(!String.IsNullOrEmpty(branch))body["branch"]=branch;
  var r=Send("PUT",Api+"/repos/"+repo+"/contents/"+EncodePath(path),token,json.Serialize(body));
  if(r.Code==409||r.Code==422)return json.Serialize(new{ok=false,conflict=true,error=ErrorMessage(r)});
  if(r.Code!=200&&r.Code!=201)return json.Serialize(new{ok=false,error=ErrorMessage(r)});
  string newSha="",commitSha="";
  try{
   var obj=json.Deserialize<Dictionary<string,object>>(r.Body);
   var c=obj!=null&&obj.ContainsKey("content")?obj["content"] as Dictionary<string,object>:null;
   var cm=obj!=null&&obj.ContainsKey("commit")?obj["commit"] as Dictionary<string,object>:null;
   newSha=Str(c,"sha");commitSha=Str(cm,"sha");
  }catch{}
  return json.Serialize(new{ok=true,sha=newSha,etag=r.ETag,commitSha});
 }

 static string ListSnapshots(string repo,string token,string branch,string dir){
  string refQ=String.IsNullOrEmpty(branch)?"":("?ref="+Uri.EscapeDataString(branch));
  var r=Send("GET",Api+"/repos/"+repo+"/contents/"+EncodePath(dir)+refQ,token);
  if(r.Code==404)return json.Serialize(new{ok=true,files=new object[0]});
  if(r.Code!=200)return json.Serialize(new{ok=false,error=ErrorMessage(r)});
  var files=new List<object>();
  try{
   var arr=json.Deserialize<ArrayList>(r.Body);
   if(arr!=null){
    foreach(var item in arr){
     var d=item as Dictionary<string,object>;
     if(d==null||Str(d,"type")!="file")continue;
     files.Add(new{name=Str(d,"name"),path=Str(d,"path"),sha=Str(d,"sha"),size=Num(d,"size")});
    }
   }
  }catch{}
  return json.Serialize(new{ok=true,files});
 }

 static string DeleteFile(string repo,string token,string branch,string path,string sha,string message){
  var body=new Dictionary<string,object>{
   {"message",String.IsNullOrEmpty(message)?"sync(Windows): prune old snapshot":message},
   {"sha",sha}
  };
  if(!String.IsNullOrEmpty(branch))body["branch"]=branch;
  var r=Send("DELETE",Api+"/repos/"+repo+"/contents/"+EncodePath(path),token,json.Serialize(body));
  if(r.Code!=200&&r.Code!=204&&r.Code!=404)return json.Serialize(new{ok=false,error=ErrorMessage(r)});
  return json.Serialize(new{ok=true});
 }

 public static string Handle(Dictionary<string,object> args,bool mock=false){
  if(mock)return json.Serialize(new{ok=true,notFound=true,files=new object[0]});
  string op=Str(args,"op");
  string repo=Str(args,"repo").Trim();
  string token=Str(args,"token").Trim();
  string branch=Str(args,"branch").Trim();
  string path=Str(args,"path").Trim();
  if(String.IsNullOrEmpty(path))path="pgo-sync.enc.json";
  if(!ValidRepo(repo))return json.Serialize(new{ok=false,error="仓库名格式应为 用户名/仓库名"});
  if(token.Length<10)return json.Serialize(new{ok=false,error="请填写有效的 GitHub Token"});
  if(!String.IsNullOrEmpty(branch)&&!BranchRe.IsMatch(branch))return json.Serialize(new{ok=false,error="分支名称无效"});
  if(op!="listSnapshots"&&!ValidPath(path))return json.Serialize(new{ok=false,error="备份文件路径无效"});
  try{
   switch(op){
    case "test":return TestRepo(repo,token,branch,path);
    case "pull":return Pull(repo,token,branch,path,Str(args,"etag").Trim());
    case "push":return Push(repo,token,branch,path,Str(args,"content"),Str(args,"sha").Trim(),Str(args,"message"));
    case "listSnapshots":
     string dir=Str(args,"dir").Trim();
     if(String.IsNullOrEmpty(dir))dir="snapshots";
     if(!ValidPath(dir))return json.Serialize(new{ok=false,error="快照目录无效"});
     return ListSnapshots(repo,token,branch,dir);
    case "deleteFile":return DeleteFile(repo,token,branch,path,Str(args,"sha").Trim(),Str(args,"message"));
    default:return json.Serialize(new{ok=false,error="不支持的云同步操作"});
   }
  }catch(Exception ex){
   return json.Serialize(new{ok=false,error="云同步网络异常："+ex.Message});
  }
 }

 public static bool Test(){
  if(!ValidRepo("18566268089/pgo-backup")||ValidRepo("bad repo")||ValidRepo("onlyone"))return false;
  if(!ValidPath("pgo-sync.enc.json")||!ValidPath("snapshots/2026-W51.enc.json")||ValidPath("../escape.json")||ValidPath("/abs.json"))return false;
  if(!Handle(new Dictionary<string,object>{{"op","test"},{"repo","bad"},{"token","github_pat_1234567890"}}).Contains("\"ok\":false"))return false;
  if(!Handle(new Dictionary<string,object>{{"op","pull"},{"repo","a/b"},{"token","short"}}).Contains("\"ok\":false"))return false;
  return Handle(new Dictionary<string,object>{{"op","pull"}},true).Contains("\"notFound\":true");
 }
}
