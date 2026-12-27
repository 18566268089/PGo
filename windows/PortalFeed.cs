using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web;
using System.Web.Script.Serialization;

// The WebView and Edge compatibility paths share the Android feed contract.
// Input consists of site identifiers and typed fields, never a URL to fetch.
static class PortalFeed {
 const string Ep="https://www.eporner.com/", Xv="https://www.xvideos.com";
 const string InputError="{\"error\":\"input\"}";
 static readonly Semaphore epLane=new Semaphore(1,1), xvLane=new Semaphore(4,4);
 static readonly string client="PGo/"+typeof(PortalFeed).Assembly.GetName().Version.ToString(3)+" (Windows)";
 static readonly string[] epSections={"","videos/","uploads/","uploaded-videos/"};
 static DateTime epRetryAt;
 static int epRetryStatus;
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
 static string Endpoint(NameValueCollection args){
  foreach(string key in args)if(key==null||args.GetValues(key).Length!=1)return null;
  string site=args["site"],kind=args["kind"],value=args["value"]??"";
  int n=Number(args["page"],999);
  if(site=="eporner")return EpEndpoint(args,kind,value,n);
  if(site!="xv"||n==0||!Match(args["strictPage"]??"","1?"))return null;
  switch(kind){
   case "home":case "categories":return Xv+(n==1?"/":"/new/"+(n-1));
   case "fresh":return Xv+"/new/"+n;
   case "best":return Xv+(n==1?"/best":"/best/"+DateTime.Now.ToString("yyyy-MM",CultureInfo.InvariantCulture)+"/"+n);
   case "search":return Text(value,200)?Xv+"/?k="+Uri.EscapeDataString(value)+(n==1?"":"&p="+(n-1)):null;
   case "category":return Match(value,"[A-Za-z0-9_-]{1,80}")?Xv+"/c/"+value+(n==1?"":"/"+(n-1)):null;
   case "detail":return n==1&&args["strictPage"]=="1"&&PortalMedia.ValidId("xv",value)?PortalMedia.Page("xv",value):null;
   case "publisher":
    string suffix=args["suffix"]??"";
    if(!Match(value,@"(?:(?:profiles|channels|models)/)?[A-Za-z0-9_-]{1,128}"))return null;
    // Keep single-segment channel exclusions in sync with shared/library.js.
    if(!value.Contains("/")&&(!Regex.IsMatch(value,"[A-Za-z]")||Match(value.ToLowerInvariant(),
      @"videos?(?:[0-9_-].*)?|new|best|search(?:-video)?|embed(?:frame)?|channels?|profiles?(?:list)?|models?|pornstars?(?:-index)?|categories|verified|tags?|c|home|account|login|logout|register|signup|premium|live|playlists?|upload|uploads|favorites|favourites|videos-i-like|subscriptions|settings|users?|members?|api|support|help|terms|legal|privacy|redirect|report|contact|about|rss|feed|index")))return null;
    if(n==1){
     if(suffix!=""&&!Match(suffix,@"/(?:videos|uploads)/?"))return null;
    }else{
     var found=Regex.Match(suffix,@"\A(?:/(?:videos|uploads)(?:/(?:latest|new|best))?)?(?:/([1-9][0-9]{0,2})/?|/?\?(?:page|p)=([1-9][0-9]{0,2}))\z");
     if(!found.Success)return null;
     int index=Number(found.Groups[1].Value+found.Groups[2].Value,999);
     if(index!=n&&index!=n-1)return null;
    }
    return Xv+"/"+value+suffix;
   default:return null;
  }
 }
 static string EpEndpoint(NameValueCollection args,string kind,string value,int page){
  const string api=Ep+"api/v2/", fields="&fields=pornstars%2Ccategories%2Cquality";
  switch(kind){
   case "categories":return api+"categories/";
   case "performers":
    int index=Number(args["page"],100000);
    return index>0?api+"pornstars/?page="+index+"&per_page=30":null;
   case "publisher":
    if(page==0||!Match(value,@"(?:profile|channel)/[A-Za-z0-9_-]{1,128}"))return null;
    string path=args["path"]??"";
    foreach(string section in epSections){
     if(page==1?path==section:
       path==section+page||path==section+page+"/"||path==section+"?page="+page||path==section+"?p="+page)
      return Ep+value+"/"+path;
    }
    return null;
   case "detail":case "status":
    if(!Match(value,@"[A-Za-z0-9]{1,80}"))return null;
    return api+(kind=="status"?"video/status/?id="+value:"video/id/?id="+value+fields+"&thumbs=all");
   case "removed":
    string after=args["after"],since=args["since"];
    const string removed=api+"video/removed/?per_page=1000&";
    if(after!=null)return since==null&&Text(after,2048)?removed+"after="+Uri.EscapeDataString(after):null;
    long epoch;
    return Match(since,@"[1-9][0-9]{0,18}")&&Int64.TryParse(since,out epoch)?removed+"since="+since:null;
   case "list":
    string sort=args["sort"],gay=args["gay"]??"0";
    if(String.IsNullOrWhiteSpace(value))value="all";
    if(page==0||!Text(value,256)||!Match(gay,"[012]")||!Match(sort,"weekly|featured|newest|relevance"))return null;
    string order=sort=="weekly"?"top-weekly":sort=="featured"?"top-rated":"latest";
    return api+"video/search/?query="+Uri.EscapeDataString(value)+"&per_page=30&page="+page+"&order="+order+
      fields+"&thumbs=default&thumbsize=medium&gay="+gay;
   default:return null;
  }
 }

 static int CacheSeconds(string header,string age){
  int ttl=0,elapsed;
  foreach(var field in (header??"").ToLowerInvariant().Split(',')){
   string token=field.Trim();
   if(token=="no-store"||token.StartsWith("no-cache",StringComparison.Ordinal))return 0;
   if(token.StartsWith("max-age=",StringComparison.Ordinal))Int32.TryParse(token.Substring(8),out ttl);
  }
  Int32.TryParse(age,out elapsed);
  return Math.Max(0,Math.Min(3600,Math.Max(0,ttl))-Math.Max(0,elapsed));
 }
 static int RetrySeconds(string header){
  int n;
  DateTimeOffset until;
  if(!Int32.TryParse(header,out n))n=DateTimeOffset.TryParse(header,CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal,out until)?
   (int)Math.Ceiling(Math.Min(86400,Math.Max(1,(until-DateTimeOffset.UtcNow).TotalSeconds))):60;
  return Math.Max(1,Math.Min(86400,n));
 }
 static string WaitError(string site,int code,int seconds){
  return Json(new {error=site+" HTTP "+code+" · 请在 "+seconds+" 秒后重试",retryAfter=seconds});
 }
 static string Read(HttpWebResponse response,int limit){
  if(response.ContentLength>limit*4L)throw new InvalidDataException();
  using(var stream=new StreamReader(response.GetResponseStream(),Encoding.UTF8)){
   var buf=new char[8192];var data=new StringBuilder();int n;
   while((n=stream.Read(buf,0,buf.Length))>0){
    if(data.Length+n>limit)throw new InvalidDataException();
    data.Append(buf,0,n);
   }
   return data.ToString();
  }
 }
 static HttpWebResponse Open(Uri target,bool html,bool xv){
  var request=(HttpWebRequest)WebRequest.Create(target);
  request.AllowAutoRedirect=false;request.Timeout=6000;request.ReadWriteTimeout=9000;
  request.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
  request.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
  request.Accept=html?"text/html,application/xhtml+xml;q=0.9,*/*;q=0.8":"application/json";
  request.UserAgent=html?"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 "+client:client;
  if(xv){
   request.Headers["Accept-Language"]="en-US,en;q=0.8";
   request.Headers["Upgrade-Insecure-Requests"]="1";
  }
  try{return (HttpWebResponse)request.GetResponse();}
  catch(WebException ex){
   var response=ex.Response as HttpWebResponse;
   if(response==null)throw;
   return response;
  }
 }
 static string EpResult(NameValueCollection args,string body,int seconds){
  if(args["kind"]=="publisher")
   return Json(new {site="eporner",profile=args["value"],page=Number(args["page"],999),path=args["path"]??"",html=body});
  if(body.Trim()=="[]")return Json(new {error="EP 视频暂不可用"});
  var obj=Serializer().DeserializeObject(body) as Dictionary<string,object>;
  if(obj==null)return Json(new {error="EP 返回格式异常"});
  obj["cacheSeconds"]=seconds;obj["site"]="eporner";
  return Json(obj);
 }
 static string LoadEp(Uri url,NameValueCollection args){
  double delay=(epRetryAt-DateTime.UtcNow).TotalSeconds;
  if(delay>0)return WaitError("EP",epRetryStatus,(int)Math.Ceiling(delay));
  bool html=args["kind"]=="publisher";
  using(var response=Open(url,html,false)){
   int code=(int)response.StatusCode;
   if(code==429||code==503){
    int seconds=RetrySeconds(response.Headers["Retry-After"]);
    epRetryAt=DateTime.UtcNow.AddSeconds(seconds);epRetryStatus=code;
    return WaitError("EP",code,seconds);
   }
   if(code!=200)return Json(new {error="EP HTTP "+code});
   string type=response.ContentType.Split(';')[0].Trim().ToLowerInvariant();
   if(html&&type!="text/html"&&type!="application/xhtml+xml")return Json(new {error="EP 主页返回格式无效"});
   return EpResult(args,Read(response,2000000),CacheSeconds(response.Headers["Cache-Control"],response.Headers["Age"]));
  }
 }

 // HTTPS only, no user info or cross-site redirects. A profile request must
 // keep the queried identity and page even on an otherwise approved mirror.
 static Uri Next(Uri current,string location,bool strict,out bool upgrade){
  upgrade=false;
  if(!Text(location,4096)||location.Contains("\\")||location.StartsWith("///",StringComparison.Ordinal))return null;
  Uri next;
  if(!Uri.TryCreate(current,location,out next))return null;
  upgrade=next.Scheme=="http";
  if((!upgrade&&next.Scheme!="https")||!next.IsDefaultPort||next.UserInfo!=""||
     !Match(next.Host,@"(?:www\.)?xvideos2?\.com"))return null;
  if(strict&&(next.AbsolutePath.TrimEnd('/')!=current.AbsolutePath.TrimEnd('/')||next.Query!=current.Query))return null;
  return new Uri("https://"+next.Host+next.PathAndQuery);
 }
 static string LoadXv(Uri current,NameValueCollection args){
  bool strict=args["kind"]=="publisher"||args["strictPage"]=="1";
  string detailPath=args["kind"]=="detail"?current.AbsolutePath.TrimEnd('_'):null;
  bool allowLatest=!strict&&current.PathAndQuery=="/"&&(args["kind"]=="home"||args["kind"]=="categories");
  bool numbered=current.AbsolutePath.StartsWith("/new/",StringComparison.Ordinal),usedLatest=false;
  int redirects=0,upgrades=0;
  var visited=new HashSet<string>(StringComparer.Ordinal){current.AbsoluteUri};
  var trace=new StringBuilder("XV 客户端 Windows");
  while(true){
   var watch=System.Diagnostics.Stopwatch.StartNew();
   using(var response=Open(current,true,true)){
    int code=(int)response.StatusCode;
    trace.Append(" · ").Append(current.Host).Append(" HTTP ").Append(code).Append(' ').Append(watch.ElapsedMilliseconds).Append("ms");
    if(code==301||code==302||code==303||code==307||code==308){
     bool upgrade;
     var next=Next(current,response.Headers["Location"],strict&&detailPath==null,out upgrade);
     if(next==null||redirects>=4)return Json(new {error="XV 跳转地址不受支持或跳转次数过多",trace=trace.ToString()});
     // A detail page can change its slug, but the video ID must be preserved.
     if(detailPath!=null&&(next.Query!=""||!next.AbsolutePath.StartsWith(detailPath,StringComparison.Ordinal)||
       !Match(next.AbsolutePath.Substring(detailPath.Length),"[^/]{0,512}/?")))return Json(new {error="XV 详情跳转与请求不符"});
     if(numbered&&next.PathAndQuery=="/")return Json(new {error="XV 分页跳回首页",trace=trace.ToString()});
     if(!visited.Add(next.AbsoluteUri)){
      if(allowLatest&&!usedLatest&&upgrade&&next.PathAndQuery=="/"){
       next=new Uri(next,"/new/1");usedLatest=numbered=true;
       if(!visited.Add(next.AbsoluteUri))return Json(new {error="XV 最新页跳转循环",trace=trace.ToString()});
      }else return Json(new {error="XV 跳转循环",trace=trace.ToString()});
     }
     if(upgrade)upgrades++;
     redirects++;current=next;continue;
    }
    if(code==429||code==503)return WaitError("XV",code,RetrySeconds(response.Headers["Retry-After"]));
    if(code!=200)return Json(new {error="XV HTTP "+code,trace=trace.ToString()});
    if(!response.ContentType.Split(';')[0].Trim().Equals("text/html",StringComparison.OrdinalIgnoreCase))
     return Json(new {error="XV 返回格式异常",trace=trace.ToString()});
    return Json(new {site="xv",html=Read(response,4*1024*1024),trace=trace.ToString(),host=current.Host,redirects,upgrades,usedLatest});
   }
  }
 }
 internal static string Load(NameValueCollection args){
  if(args["site"]=="jable"||args["site"]=="missav")return JavFeed.Load(args);
  string url=Endpoint(args);
  if(url==null)return InputError;
  bool ep=args["site"]=="eporner";
  var lane=ep?epLane:xvLane;
  if(!lane.WaitOne(2000))return "{\"error\":\"busy\"}";
  try{
   var target=new Uri(url);
   return ep?LoadEp(target,args):LoadXv(target,args);
  }catch(InvalidDataException){return Json(new {error=(ep?"EP":"XV")+" 响应过大"});}
  catch(WebException ex){return Json(new {error=ex.Status.ToString()});}
  catch(ArgumentException){return Json(new {error=(ep?"EP":"XV")+" 返回格式异常"});}
  catch(Exception){return "{\"error\":\"network\"}";}
  finally{lane.Release();}
 }
 // Offline fixtures exercise the exact same parameter validation as real requests.
 internal static string Fixture(NameValueCollection args){
  if(Endpoint(args)==null)return InputError;
  int page=Number(args["page"],100000);
  string kind=args["kind"],name=args["value"];
  if(args["site"]=="eporner"){
   if(kind=="publisher"){
    string html="<link rel='canonical' href='"+Ep+"profile/demo/'><section id='uploads'><div class='mb' data-video-id='epdemo1'>"+
     "<a href='/video-epdemo1/demo/' title='EP Demo 1'>EP Demo 1</a><span class='mbtim'>2:00</span>"+
     "<a class='uploader' href='/profile/demo/'>Demo</a></div></section>";
    return EpResult(args,html,0);
   }
   if(kind=="removed")return Json(new {site="eporner",removed=new object[0],has_more=false});
   if(kind=="status")return Json(new {site="eporner",videos=new[]{new {id=name,status="active"}}});
   if(kind=="categories")return Json(new {site="eporner",categories=new[]{new {name="Travel"}}});
   if(kind=="performers")return Json(new {site="eporner",page,total_pages=1,pornstars=new[]{new {name="Cast",id=10,url=Ep+"pornstar/cast/"}}});
   var videos=new List<object>();
   for(int i=1;i<=2;i++){
    string key="epdemo"+i;
    var item=new {id=key,url=Ep+"video-"+key+"/demo/",embed=Ep+"embed/"+key+"/",title="EP Demo "+i,
     length_min=i==1?"2:00":"17:00",hd=i==1,keywords="Travel",views=i*100,uploader=new {url="/profile/demo/",name="Demo"}};
    if(kind=="detail"&&name==key)return EpResult(args,Json(item),0);
    if(page==1)videos.Add(item);
   }
   return kind=="detail"?InputError:Json(new {site="eporner",page,total_pages=1,videos});
  }
  var cards=new StringBuilder("<nav><a href='/c/Travel'>Travel</a></nav>");
  if(kind=="publisher")cards.Append("<link rel='canonical' href='"+Xv+"/profiles/demo'><main><div class='profile-videos'>");
  if(page==1)for(int i=1;i<=2;i++){
   cards.Append("<div class='thumb-block'><a href='/video.xvdemo"+i+"/demo'>XV Demo "+i+"</a><span class='duration'>"+
    (i==1?"2:00":"17:00")+"</span><span class='quality'>"+(i==1?"1080p":"480p")+"</span>"+
    "<p class='metadata'><a href='/profiles/demo'><span class='name'>Demo</span></a> "+i+"K views</p></div>");
  }
  if(kind=="publisher")cards.Append("</div></main>");
  return Json(new {site="xv",html=cards.ToString()});
 }
 static string Address(string query){return Endpoint(HttpUtility.ParseQueryString(query));}
 internal static bool Test(){
  const string e="site=eporner&kind=",v="site=xv&kind=";
  foreach(string invalid in new[]{
   e+"list&page=0&sort=weekly",e+"list&page=1&sort=weekly&gay=4",e+"detail&value=a%26b",
   e+"performers&page=100001",e+"removed&since=-1",e+"publisher&value=profile%2Fdemo&page=2&path=videos%2F3",
   e+"publisher&value=profile%2Fdemo&page=1&path=..%2F",e+"list&page=1&page=2&sort=weekly",
   v+"home&page=1000",v+"category&page=2&value=demo%2F..",v+"publisher&page=1&value=login",
   v+"detail&page=2&strictPage=1&value=demo",v+"detail&page=1&strictPage=1&value=demo%2F..",
   v+"publisher&page=2&value=demo&suffix=%2Fvideos%2F3",v+"publisher&page=1&value=profiles%2Fdemo&suffix=%2F..",
   v+"search&page=1&value=%20",v+"detail&page=1&value=demo","site=unknown&kind=home&page=1"}){
   if(Address(invalid)!=null)return false;
  }
  if(Address(e+"list&page=1&sort=featured&gay=1&value=a%26b")!=Ep+"api/v2/video/search/?query=a%26b&per_page=30&page=1&order=top-rated&fields=pornstars%2Ccategories%2Cquality&thumbs=default&thumbsize=medium&gay=1"||
    Address(e+"detail&value=demo1")!=Ep+"api/v2/video/id/?id=demo1&fields=pornstars%2Ccategories%2Cquality&thumbs=all"||
    Address(e+"publisher&value=profile%2Fdemo&page=2&path=videos%2F2%2F")!=Ep+"profile/demo/videos/2/"||
    Address(e+"removed&after=x%2By")!=Ep+"api/v2/video/removed/?per_page=1000&after=x%2By"||
    Address(v+"home&page=2")!=Xv+"/new/1"||Address(v+"fresh&page=2")!=Xv+"/new/2"||
    Address(v+"detail&page=1&strictPage=1&value=demo1")!=Xv+"/video.demo1/_"||
    Address(v+"detail&page=1&strictPage=1&value=123")!=Xv+"/video123/_"||
    Address(v+"category&page=2&value=Travel")!=Xv+"/c/Travel/1"||
    Address(v+"search&page=2&value=a%26b")!=Xv+"/?k=a%26b&p=1"||
    Address(v+"publisher&page=2&value=profiles%2Fdemo&suffix=%2Fvideos%2F1")!=Xv+"/profiles/demo/videos/1")return false;
  bool upgrade;
  var from=new Uri(Xv+"/profiles/demo");
  foreach(string denied in new[]{"//other.example/",Xv+":444/",Xv+".example/",@"https://user@www.xvideos.com/",@"https://www.xvideos.com\example/","file:///C:/x",""})
   if(Next(from,denied,false,out upgrade)!=null)return false;
  var next=Next(from,"http://www.xvideos2.com/profiles/demo/",true,out upgrade);
  if(next==null||!upgrade||next.Scheme!="https"||Next(from,"/profiles/other",true,out upgrade)!=null)return false;
  return CacheSeconds("max-age=70","20")==50&&CacheSeconds("max-age=300, no-store","0")==0&&
    RetrySeconds("0")==1&&RetrySeconds("90")==90&&
    Fixture(HttpUtility.ParseQueryString(v+"home&page=1")).Contains("xvdemo1")&&
    Fixture(HttpUtility.ParseQueryString(e+"list&page=1&sort=weekly")).Contains("epdemo1")&&
    JavFeed.Test();
 }
}
