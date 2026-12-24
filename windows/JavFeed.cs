using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web;
using System.Web.Script.Serialization;

// Isolated feed and HLS resolver for Jable and MissAV. Keeps PH/EP/XV paths untouched.
static class JavFeed {
 static readonly Semaphore lane=new Semaphore(4,4);
 static readonly string[] MissavHosts={"missav.ws","missav.ai","missav123.com","missav.com"};
 static readonly object cookieGate=new object();
 static readonly Dictionary<string,string> hostCookies=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
 static readonly Dictionary<string,Tuple<DateTime,string,string>> detailCache=new Dictionary<string,Tuple<DateTime,string,string>>(StringComparer.OrdinalIgnoreCase);
 static readonly Dictionary<string,Tuple<DateTime,List<Uri>>> sourceCache=new Dictionary<string,Tuple<DateTime,List<Uri>>>(StringComparer.OrdinalIgnoreCase);
 static readonly HashSet<string> coverHosts=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
 static readonly string hostFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","missav.host");
 static volatile string activeMissavHost=LoadMissavHost();
 static volatile string browserUa="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

 static string LoadMissavHost(){
  try{
   if(File.Exists(hostFile)){
    var saved=(File.ReadAllText(hostFile)??"").Trim().ToLowerInvariant();
    if(saved.Length>0&&saved.Contains("missav")&&Regex.IsMatch(saved,@"\A[a-z0-9-]+(?:\.[a-z0-9-]+)+\z"))return saved;
   }
  }catch{}
  return "missav.ws";
 }
 static void RememberMissavHost(string host){
  if(String.IsNullOrWhiteSpace(host))return;
  var h=host.Trim().ToLowerInvariant();
  if(!Regex.IsMatch(h,@"\A[a-z0-9-]+(?:\.[a-z0-9-]+)+\z"))return;
  if(!String.Equals(activeMissavHost,h,StringComparison.OrdinalIgnoreCase)){
   activeMissavHost=h;
   try{
    Directory.CreateDirectory(Path.GetDirectoryName(hostFile));
    File.WriteAllText(hostFile,h);
   }catch{}
  }
 }
 static void CacheSources(string site,string id,List<Uri> list){
  if(list==null||list.Count==0)return;
  lock(cookieGate){
   if(sourceCache.Count>24)sourceCache.Clear();
   sourceCache[site+":"+id]=Tuple.Create(DateTime.UtcNow.AddMinutes(5),new List<Uri>(list));
  }
 }
 static List<Uri> CachedSources(string site,string id){
  lock(cookieGate){
   Tuple<DateTime,List<Uri>> hit;
   if(sourceCache.TryGetValue(site+":"+id,out hit)){
    if(hit.Item1>DateTime.UtcNow)return new List<Uri>(hit.Item2);
    sourceCache.Remove(site+":"+id);
   }
  }
  return null;
 }

 static void CacheDetail(string site,string id,string html,string host){
  lock(cookieGate){
   if(detailCache.Count>24)detailCache.Clear();
   detailCache[site+":"+id]=Tuple.Create(DateTime.UtcNow.AddMinutes(5),html,host??"");
  }
 }
 static Tuple<string,string> CachedDetail(string site,string id){
  lock(cookieGate){
   Tuple<DateTime,string,string> hit;
   if(detailCache.TryGetValue(site+":"+id,out hit)){
    if(hit.Item1>DateTime.UtcNow)return Tuple.Create(hit.Item2,hit.Item3);
    detailCache.Remove(site+":"+id);
   }
  }
  return null;
 }

 internal static void RegisterCoverHosts(string html){
  if(String.IsNullOrEmpty(html))return;
  lock(cookieGate){
   if(coverHosts.Count>64)coverHosts.Clear();
   foreach(Match m in Regex.Matches(html,@"https://([a-z0-9-]+(?:\.[a-z0-9-]+)+)/[^\s'""<>]+\.(?:jpe?g|webp|png|avif)(?:\?[^\s'""<>]*)?",RegexOptions.IgnoreCase)){
    string h=m.Groups[1].Value.ToLowerInvariant();
    IPAddress ip;
    if(h=="localhost"||h.EndsWith(".local")||h.EndsWith(".internal")||IPAddress.TryParse(h,out ip))continue;
    if(h.Contains("pornhub")||h.Contains("eporner")||h.Contains("xvideos"))continue;
    coverHosts.Add(h);
   }
  }
 }
 internal static bool IsAllowedCoverHost(string host){
  if(String.IsNullOrEmpty(host))return false;
  lock(cookieGate)return coverHosts.Contains(host);
 }

 internal static void UpdateUserAgent(string ua){if(!String.IsNullOrWhiteSpace(ua))browserUa=ua;}
 internal static string UserAgent(){return browserUa;}
 internal static void SaveCookie(string host,string cookie){
  if(String.IsNullOrWhiteSpace(host)||String.IsNullOrWhiteSpace(cookie))return;
  string h=host.ToLowerInvariant();
  if(h.StartsWith("www.",StringComparison.Ordinal))h=h.Substring(4);
  lock(cookieGate)hostCookies[h]=cookie;
 }
 internal static string CookieFor(Uri u){
  if(u==null)return null;
  string host=u.Host.ToLowerInvariant();
  lock(cookieGate){
   string exact;
   if(hostCookies.TryGetValue(host,out exact))return exact;
   foreach(var kv in hostCookies)
    if(host==kv.Key||host.EndsWith("."+kv.Key,StringComparison.Ordinal))return kv.Value;
  }
  return null;
 }

 static JavaScriptSerializer Serializer(){return new JavaScriptSerializer{MaxJsonLength=26*1024*1024,RecursionLimit=64};}
 static string Json(object data){return Serializer().Serialize(data);}
 static bool Match(string value,string pattern){
  return value!=null&&Regex.IsMatch(value,@"\A(?:"+pattern+@")\z",RegexOptions.CultureInvariant);
 }
 static bool Text(string s,int length){return !String.IsNullOrWhiteSpace(s)&&s.Length<=length&&!Regex.IsMatch(s,@"[\x00-\x1F\x7F]");}
 static int Number(string s,int max){
  int n;
  return Match(s,@"[1-9][0-9]{0,5}")&&Int32.TryParse(s,out n)&&n<=max?n:0;
 }
 internal static bool ValidId(string site,string id){
  if(site=="jable")return Match(id,@"[a-zA-Z0-9_-]{2,80}");
  if(site=="missav")return Match(id,@"[a-zA-Z0-9][a-zA-Z0-9_-]{2,79}");
  return false;
 }
 internal static string Page(string site,string id){
  if(!ValidId(site,id))throw new InvalidDataException();
  if(site=="jable")return "https://jable.tv/videos/"+id+"/";
  return "https://"+activeMissavHost+"/cn/"+id;
 }
 internal static bool AllowedMedia(string site,Uri u){
  if(site!="jable"&&site!="missav")return false;
  if(u==null||u.Scheme!="https"||!u.IsDefaultPort||u.UserInfo!=""||u.Fragment!=""||
   u.OriginalString.Length>4096||Regex.IsMatch(u.OriginalString,@"[\s\\\x00-\x1f]"))return false;
  var host=u.Host.ToLowerInvariant();
  if(host=="localhost"||host.EndsWith(".local")||host.EndsWith(".internal")||!host.Contains("."))return false;
  IPAddress ip;
  if(IPAddress.TryParse(host,out ip))return false;
  return Regex.IsMatch(host,@"\A[a-z0-9-]+(?:\.[a-z0-9-]+)+\z");
 }
 static string JableEndpoint(NameValueCollection args){
  string kind=args["kind"],value=(args["value"]??"").Trim();
  int n=Number(args["page"],999);
  if(n==0)return null;
  switch(kind){
   case "home":case "hot":return n==1?"https://jable.tv/hot/":"https://jable.tv/hot/"+n+"/";
   case "newest":return n==1?"https://jable.tv/latest-updates/":"https://jable.tv/latest-updates/"+n+"/";
   case "categories":return "https://jable.tv/categories/";
   case "models":return n==1?"https://jable.tv/models/":"https://jable.tv/models/"+n+"/";
   case "model":return Match(value,@"[a-zA-Z0-9_-]{1,120}")?(n==1?"https://jable.tv/models/"+value+"/":"https://jable.tv/models/"+value+"/"+n+"/"):null;
   case "detail":return ValidId("jable",value)?"https://jable.tv/videos/"+value+"/":null;
   case "category":return Match(value,@"[a-zA-Z0-9_-]{1,80}")?(n==1?"https://jable.tv/categories/"+value+"/":"https://jable.tv/categories/"+value+"/"+n+"/"):null;
   case "search":return Text(value,200)?"https://jable.tv/search/"+Uri.EscapeDataString(value)+"/"+(n>1?"?from_videos="+n:""):null;
   default:return null;
  }
 }
 static string MissavQuery(string filterVal,string sortVal,int n){
  var qp=new List<string>();
  if(!String.IsNullOrEmpty(filterVal))qp.Add("filters="+filterVal);
  if(!String.IsNullOrEmpty(sortVal))qp.Add("sort="+sortVal);
  if(n>1)qp.Add("page="+n);
  return qp.Count>0?"?"+String.Join("&",qp):"";
 }
 static string MissavPath(NameValueCollection args){
  string kind=args["kind"],value=(args["value"]??"").Trim(),cast=(args["castFilter"]??"").Trim(),ver=(args["versionFilter"]??"").Trim();
  int n=Number(args["page"],999);
  if(n==0)return null;
  string castVal=(cast=="individual"||cast=="multiple")?cast:"";
  string verVal=(ver=="chinese-subtitle"||ver=="uncensored-leak")?ver:"";
  string listFilter=!String.IsNullOrEmpty(castVal)?castVal:(verVal=="chinese-subtitle"?"chinese-subtitle":"");
  string qCast=MissavQuery(castVal,"",n);
  string qList=MissavQuery(listFilter,"",n);
  string p=n>1?"?page="+n:"";
  switch(kind){
   case "home":return !String.IsNullOrEmpty(verVal)?"/cn/"+verVal+MissavQuery(castVal,"today_views",n):"/cn/new"+qCast;
   case "newest":return !String.IsNullOrEmpty(verVal)?"/cn/"+verVal+qCast:"/cn/new"+qCast;
   case "hot":return !String.IsNullOrEmpty(verVal)?"/cn/"+verVal+MissavQuery(castVal,"weekly_views",n):"/cn/weekly-hot"+qCast;
   case "filter":return (value=="chinese-subtitle"||value=="uncensored-leak")?"/cn/"+value+qCast:null;
   case "categories":return "/cn/genres";
   case "actresses":return "/cn/actresses"+p;
   case "makers":return "/cn/makers"+p;
   case "actress":return Text(value,120)&&!value.Contains("/")&&!value.Contains("..")?"/cn/actresses/"+Uri.EscapeDataString(value)+qList:null;
   case "maker":return Text(value,120)&&!value.Contains("/")&&!value.Contains("..")?"/cn/makers/"+Uri.EscapeDataString(value)+qList:null;
   case "detail":return ValidId("missav",value)?"/cn/"+value:null;
   case "category":return Text(value,80)&&!value.Contains("/")&&!value.Contains("..")?"/cn/genres/"+Uri.EscapeDataString(value)+qList:null;
   case "search":return Text(value,200)?"/cn/search/"+Uri.EscapeDataString(value)+qList:null;
   default:return null;
  }
 }
 static bool LooksLikeCloudflare(HttpStatusCode code,string body){
  if(code==HttpStatusCode.Forbidden||code==HttpStatusCode.ServiceUnavailable)return true;
  if(String.IsNullOrEmpty(body))return false;
  return body.IndexOf("cf-browser-verification",StringComparison.OrdinalIgnoreCase)>=0||
   body.IndexOf("challenges.cloudflare.com",StringComparison.OrdinalIgnoreCase)>=0||
   Regex.IsMatch(body,@"<title[^>]*>\s*(?:Just a moment|Attention Required|请稍候)",RegexOptions.IgnoreCase);
 }
 static string FetchHtml(Uri target,string referer,string siteLabel,out HttpStatusCode status,out Uri finalUri,out string error,CancellationToken stop){
  status=0;finalUri=target;error="";
  var web=JavWebFetcher.FetchHtml(target.AbsoluteUri,siteLabel,stop);
  if(web!=null){
   status=(HttpStatusCode)web.Code;
   Uri resolved;
   if(!String.IsNullOrEmpty(web.Host)&&Uri.TryCreate("https://"+web.Host+target.PathAndQuery,UriKind.Absolute,out resolved))finalUri=resolved;
   error=web.Error??"";
   return web.Body??"";
  }
  var current=target;
  for(int hop=0;hop<5;hop++){
   stop.ThrowIfCancellationRequested();
   var req=(HttpWebRequest)WebRequest.Create(current);
   req.AllowAutoRedirect=false;req.Timeout=9000;req.ReadWriteTimeout=12000;
   req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   req.Accept="text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8";
   req.UserAgent=browserUa;
   req.Headers["Accept-Language"]="zh-CN,zh;q=0.9,en;q=0.8";
   req.Headers["Upgrade-Insecure-Requests"]="1";
   string ck=CookieFor(current);
   if(!String.IsNullOrEmpty(ck))req.Headers["Cookie"]=ck;
   if(!String.IsNullOrEmpty(referer))req.Referer=referer;
   HttpWebResponse res=null;
   try{
    using(stop.Register(req.Abort))
     res=(HttpWebResponse)req.GetResponse();
   }catch(WebException ex){
    res=ex.Response as HttpWebResponse;
    if(res==null)throw;
   }
   using(res){
    status=res.StatusCode;finalUri=res.ResponseUri??current;
    if((int)status>=300&&(int)status<400){
     Uri next;
     if(!Uri.TryCreate(current,res.Headers["Location"],out next)||next.Scheme!="https"||!next.IsDefaultPort)break;
     current=next;continue;
    }
    using(var reader=new StreamReader(res.GetResponseStream(),Encoding.UTF8)){
     var buf=new char[8192];var sb=new StringBuilder();int n;
     while((n=reader.Read(buf,0,buf.Length))>0){
      stop.ThrowIfCancellationRequested();
      if(sb.Length+n>5*1024*1024)throw new InvalidDataException();
      sb.Append(buf,0,n);
     }
     return sb.ToString();
    }
   }
  }
  return "";
 }
 static IEnumerable<string> OrderedMissavHosts(){
  var first=activeMissavHost;
  yield return first;
  foreach(var h in MissavHosts)if(!String.Equals(h,first,StringComparison.OrdinalIgnoreCase))yield return h;
 }
 internal static string Load(NameValueCollection args){
  string site=args["site"];
  if(site!="jable"&&site!="missav")return "{\"error\":\"input\"}";
  if(!lane.WaitOne(2000))return "{\"error\":\"busy\"}";
  try{
   if(site=="jable"){
    string kind=args["kind"],value=(args["value"]??"").Trim();
    if(kind=="detail"&&ValidId("jable",value)){
     var cached=CachedDetail("jable",value);
     if(cached!=null)return Json(new {site="jable",html=cached.Item1,host=cached.Item2,cached=true});
    }
    string url=JableEndpoint(args);
    if(url==null)return "{\"error\":\"input\"}";
    HttpStatusCode code;Uri finalUri;string err;
    string html=FetchHtml(new Uri(url),"https://jable.tv/","Jable",out code,out finalUri,out err,CancellationToken.None);
    if(!String.IsNullOrEmpty(err))return Json(new {error=err});
    if(LooksLikeCloudflare(code,html))return Json(new {error="Jable 触发 Cloudflare 验证（HTTP "+(int)code+"），请重试并在弹窗中完成验证"});
    if(code!=HttpStatusCode.OK)return Json(new {error="Jable HTTP "+(int)code});
    RegisterCoverHosts(html);
    if(kind=="detail"&&ValidId("jable",value)){
     CacheDetail("jable",value,html,finalUri.Host);
     var list=ExtractM3u8("jable",html);
     if(list.Count>0)CacheSources("jable",value,list);
    }
    return Json(new {site="jable",html,host=finalUri.Host});
   }
   string mKind=args["kind"],mVal=(args["value"]??"").Trim();
   if(mKind=="detail"&&ValidId("missav",mVal)){
    var cached=CachedDetail("missav",mVal);
    if(cached!=null)return Json(new {site="missav",html=cached.Item1,host=cached.Item2,cached=true});
   }
   string path=MissavPath(args);
   if(path==null)return "{\"error\":\"input\"}";
   string lastError="MissAV 网络连接失败";
   foreach(var host in OrderedMissavHosts()){
    try{
     HttpStatusCode code;Uri finalUri;string err;
     string html=FetchHtml(new Uri("https://"+host+path),"https://"+host+"/","MissAV",out code,out finalUri,out err,CancellationToken.None);
     if(!String.IsNullOrEmpty(err)){
      lastError=err;
      if(err.Contains("取消"))return Json(new {error=err});
      continue;
     }
     if(LooksLikeCloudflare(code,html)){lastError="MissAV ("+host+") 触发 Cloudflare 验证（HTTP "+(int)code+"）";continue;}
     if(code!=HttpStatusCode.OK){lastError="MissAV ("+host+") HTTP "+(int)code;continue;}
     RememberMissavHost(finalUri.Host);
     RegisterCoverHosts(html);
     if(mKind=="detail"&&ValidId("missav",mVal)){
      CacheDetail("missav",mVal,html,finalUri.Host);
      var unpacked=UnpackPacker(html);
      var list=ExtractM3u8("missav",unpacked);
      if(list.Count==0)list=ExtractM3u8("missav",html);
      if(list.Count>0){
       list.Sort((x,y)=>(y.AbsolutePath.EndsWith("playlist.m3u8",StringComparison.OrdinalIgnoreCase)?1:0)-(x.AbsolutePath.EndsWith("playlist.m3u8",StringComparison.OrdinalIgnoreCase)?1:0));
       CacheSources("missav",mVal,list);
      }
     }
     return Json(new {site="missav",html,host=finalUri.Host,path});
    }catch(WebException ex){
     lastError="MissAV ("+host+") "+ex.Status;
    }
   }
   return Json(new {error=lastError});
  }catch(InvalidDataException){return Json(new {error=site+" 响应过大"});}
  catch(WebException ex){return Json(new {error=site+" "+ex.Status});}
  catch(Exception){return "{\"error\":\"network\"}";}
  finally{lane.Release();}
 }
 internal static string UnpackPacker(string html){
  if(String.IsNullOrEmpty(html))return "";
  var sb=new StringBuilder();
  var rx=new Regex(@"eval\(function\(p,a,c,k,e,[dr]\)\{.*?\}\('((?:\\'|[^'])*)',\s*(\d+),\s*(\d+),\s*'((?:\\'|[^'])*)'\.split\('\|'\)",RegexOptions.Singleline);
  foreach(Match m in rx.Matches(html)){
   string p=m.Groups[1].Value.Replace("\\'","'").Replace("\\\\","\\");
   int a,c;
   if(!Int32.TryParse(m.Groups[2].Value,out a)||!Int32.TryParse(m.Groups[3].Value,out c)||a<2||a>62||c<0||c>20000)continue;
   var k=m.Groups[4].Value.Split('|');
   Func<int,string> baseN=null;
   baseN=num=>{
    string prefix=num<a?"":baseN(num/a);
    int r=num%a;
    char ch=r>35?(char)(r+29):(r<10?(char)('0'+r):(char)('a'+r-10));
    return prefix+ch;
   };
   var dict=new Dictionary<string,string>(StringComparer.Ordinal);
   for(int i=c-1;i>=0;i--){
    if(i<k.Length&&!String.IsNullOrEmpty(k[i]))dict[baseN(i)]=k[i];
   }
   string decoded=Regex.Replace(p,@"\b\w+\b",tok=>{
    string rep;return dict.TryGetValue(tok.Value,out rep)?rep:tok.Value;
   });
   sb.AppendLine(decoded);
  }
  return sb.ToString();
 }
 static List<Uri> ExtractM3u8(string site,string text){
  var list=new List<Uri>();
  if(String.IsNullOrEmpty(text))return list;
  foreach(Match m in Regex.Matches(text,@"https?://[^\s'""<>\\]+\.m3u8(?:\?[^\s'""<>\\]*)?",RegexOptions.IgnoreCase)){
   Uri u;
   string raw=m.Value.Replace("\\/","/").Replace("&amp;","&");
   if(Uri.TryCreate(raw,UriKind.Absolute,out u)&&AllowedMedia(site,u)&&!list.Contains(u))list.Add(u);
  }
  return list;
 }
 internal static List<Uri> ResolvePlaylists(string site,string id,CancellationToken stop){
  if(!ValidId(site,id))throw new InvalidDataException();
  var hit=CachedSources(site,id);
  if(hit!=null&&hit.Count>0)return hit;
  if(site=="jable"){
   HttpStatusCode code;Uri finalUri;string err;
   string html=FetchHtml(new Uri("https://jable.tv/videos/"+id+"/"),"https://jable.tv/","Jable",out code,out finalUri,out err,stop);
   if(!String.IsNullOrEmpty(err)||code!=HttpStatusCode.OK||LooksLikeCloudflare(code,html))throw new InvalidDataException();
   RegisterCoverHosts(html);
   CacheDetail("jable",id,html,finalUri.Host);
   var list=ExtractM3u8("jable",html);
   if(list.Count==0)throw new InvalidDataException();
   CacheSources("jable",id,list);
   return list;
  }
  if(site=="missav"){
   foreach(var host in OrderedMissavHosts()){
    stop.ThrowIfCancellationRequested();
    try{
     HttpStatusCode code;Uri finalUri;string err;
     string html=FetchHtml(new Uri("https://"+host+"/cn/"+id),"https://"+host+"/","MissAV",out code,out finalUri,out err,stop);
     if(!String.IsNullOrEmpty(err)&&err.Contains("取消"))throw new InvalidDataException();
     if(!String.IsNullOrEmpty(err)||code!=HttpStatusCode.OK||LooksLikeCloudflare(code,html))continue;
     RememberMissavHost(finalUri.Host);
     RegisterCoverHosts(html);
     CacheDetail("missav",id,html,finalUri.Host);
     var unpacked=UnpackPacker(html);
     var list=ExtractM3u8("missav",unpacked);
     if(list.Count==0)list=ExtractM3u8("missav",html);
     if(list.Count>0){
      list.Sort((x,y)=>(y.AbsolutePath.EndsWith("playlist.m3u8",StringComparison.OrdinalIgnoreCase)?1:0)-
       (x.AbsolutePath.EndsWith("playlist.m3u8",StringComparison.OrdinalIgnoreCase)?1:0));
      CacheSources("missav",id,list);
      return list;
     }
    }catch(WebException){}
   }
   throw new InvalidDataException();
  }
  throw new InvalidDataException();
 }
 internal static bool Test(){
  if(!ValidId("jable","ssni-888")||ValidId("jable","../bad"))return false;
  if(!ValidId("missav","abw-123")||ValidId("missav","a/b"))return false;
  if(!AllowedMedia("jable",new Uri("https://cdn.mushroomtrack.com/hls/a.m3u8"))||AllowedMedia("jable",new Uri("https://127.0.0.1/a.m3u8")))return false;
  string packed="eval(function(p,a,c,k,e,d){return p}('0=\\'1://2.3/4/5.6\\';',7,7,'source|https|surrit|com|uuid1|playlist|m3u8'.split('|'),0,{}))";
  var unpacked=UnpackPacker(packed);
  var found=ExtractM3u8("missav",unpacked);
  return found.Count==1&&found[0].AbsoluteUri=="https://surrit.com/uuid1/playlist.m3u8";
 }
}
