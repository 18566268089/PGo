using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;
using System.Text;
using System.Web;
[assembly: AssemblyVersion("0.59.0.0")]
partial class PGo {
 static string root="/"+Guid.NewGuid().ToString("N")+"/", host, html;
 static bool integration;
 static DesktopWindow desktopWindow;
 static long active=DateTime.UtcNow.Ticks;
 static Semaphore requests=new Semaphore(4,4);
 static string Api(string path){
  var args=HttpUtility.ParseQueryString(path.Substring(5));
  if(args["site"]!=null&&args["site"]!="ph")return null;
  string q=(args["q"]??"").Trim(), order=args["sort"];
  const string api="https://www.pornhub.com/webmasters/";
  string kind=args["kind"]??"", value=(args["value"]??"").Trim();
  if(kind=="creatorPage")return System.Text.RegularExpressions.Regex.IsMatch(value,@"\A[a-zA-Z0-9_-]{4,100}\z")?"https://www.pornhub.com/view_video.php?viewkey="+value:null;
  if(kind=="weeklyPage"){
   int n;
   return int.TryParse(args["page"],out n)&&n>=1&&n<=999?"https://www.pornhub.com/video?o=mv&t=w&page="+n:null;
  }
  if(kind=="profile"){
   int number;
   if(!int.TryParse(args["page"],out number)||number<1||number>999||
      !System.Text.RegularExpressions.Regex.IsMatch(value,@"\A(model|users|pornstar|channels)/[\p{L}\p{N}_-]{1,150}\z"))return null;
   if(args["tab"]=="overview"&&number==1)return "https://www.pornhub.com/"+value;
   string suffix=args["tab"]=="uploads"?"/videos/upload":"/videos";
   return "https://www.pornhub.com/"+value+suffix+(number==1?"":"?page="+number);
  }
  if(kind=="categories")return api+"categories";
  if(kind=="searchPeople")return value.Length>0&&value.Length<=200?"https://www.pornhub.com/pornstars/search?search="+Uri.EscapeDataString(value):null;
  if(kind=="searchChannels")return value.Length>0&&value.Length<=200?"https://www.pornhub.com/channels/search?channelSearch="+Uri.EscapeDataString(value):null;
  if(kind=="tags")return System.Text.RegularExpressions.Regex.IsMatch(value,@"^[a-z0]$")?api+"tags?list="+value:null;
  if(kind=="detail")return System.Text.RegularExpressions.Regex.IsMatch(value,@"^[a-zA-Z0-9_-]{4,100}$")?api+"video_by_id?id="+value+"&thumbsize=medium":null;
  if(kind!=""&&kind!="categories[]"&&kind!="tags[]"&&kind!="stars[]")return null;
  if(kind!=""&&(value.Length==0||value.Length>200))return null;
  int page;
  if(q.Length>200 || !int.TryParse(args["page"],out page)||page<1||page>999||
     !(order=="weekly"||order=="newest"||order=="featured"||order=="relevance"))return null;
  string period=args["period"]??"";
  if(period!=""&&!(period=="daily"||period=="weekly"||period=="monthly"||period=="alltime"))return null;
  return api+"search?"+(args["simple"]=="1"?"":"thumbsize=medium&")+"page="+page+
    (kind==""?"":"&"+(kind=="categories[]"?"category":kind)+"="+Uri.EscapeDataString(value))+
    (q==""?"":"&search="+Uri.EscapeDataString(q))+
    (order=="weekly"?"&ordering=mostviewed&period="+(period==""?"weekly":period):
     (order=="relevance"?"":"&ordering="+order)+(period==""?"":"&period="+period));
 }
 static string Feed(string path){
  var args=HttpUtility.ParseQueryString(path.Substring(5));
  if(args["site"]!=null&&args["site"]!="ph")return PortalFeed.Load(args);
  var url=Api(path);
  if(url==null)return "{\"error\":\"input\"}";
  int offset;
  int.TryParse(args["offset"],out offset);
  return Get(url,0,offset,args["reconnect"]=="1");
 }
 static string Get(string url,int redirects=0,int offset=0,bool fresh=false){
  bool tags=url.StartsWith("https://www.pornhub.com/webmasters/tags?list=");
  if(tags){
   var cached=TagDirectory.Page(url,offset,null);
   if(cached!=null)return cached;
  }
  if(!requests.WaitOne(0))return "{\"error\":\"busy\"}";
  try{
   var req=(HttpWebRequest)WebRequest.Create(url);
   req.Timeout=tags?18000:7000;req.ReadWriteTimeout=tags?20000:8000;if(fresh){req.KeepAlive=false;req.ConnectionGroupName="pgo-retry";}req.AllowAutoRedirect=false;
   req.AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate;
   bool profile=!url.StartsWith("https://www.pornhub.com/webmasters/");
   if(profile){
    req.Accept="text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    req.Headers["Accept-Language"]="en-US,en;q=0.9";
    req.Headers["Cookie"]="accessAgeDisclaimerPH=1";
    req.UserAgent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
   }else{
    req.Accept="application/json";req.UserAgent="PGo/0.59.0";
   }
   using(var res=(HttpWebResponse)req.GetResponse()){
    if(profile&&redirects==0&&(int)res.StatusCode>=300&&(int)res.StatusCode<400){
     Uri next;var original=new Uri(url);
     if(Uri.TryCreate(original,res.Headers["Location"],out next)&&next.Scheme=="https"&&next.IsDefaultPort&&next.Host==original.Host&&next.UserInfo==""&&
        next.AbsolutePath.Length>1&&System.Text.RegularExpressions.Regex.IsMatch(next.AbsolutePath,@"\A/(model|users|pornstar|channels)/[\p{L}\p{N}_-]{1,150}(/videos(/upload)?)?/?\z")){
      res.Close();return Get(next.AbsoluteUri,1,offset,fresh);
     }
    }
    if(res.StatusCode!=HttpStatusCode.OK)return "{\"error\":\"HTTP "+(int)res.StatusCode+"\"}";
    if(tags)return TagDirectory.Page(url,offset,res.GetResponseStream());
    using(var reader=new StreamReader(res.GetResponseStream(),Encoding.UTF8)){
     var data=new StringBuilder();var buf=new char[8192];int n;
     while((n=reader.Read(buf,0,buf.Length))>0){
      data.Append(buf,0,n);if(data.Length>6000000)return "{\"error\":\"size\"}";
     }
     string s=data.ToString().Trim();
     if(profile)return "{\"html\":"+HttpUtility.JavaScriptStringEncode(s,true)+",\"tab\":\""+(new Uri(url).AbsolutePath.TrimEnd('/').EndsWith("/upload")?"uploads":"videos")+"\"}";
     return (s.StartsWith("{")||s.StartsWith("["))?s:"{\"error\":\"format\"}";
    }
   }
  }catch(WebException ex){
    using(var res=ex.Response as HttpWebResponse)
     return "{\"error\":\""+(res==null?ex.Status.ToString():"HTTP "+(int)res.StatusCode)+"\"}";
  }catch(Exception){return "{\"error\":\"network\"}";}
  finally{requests.Release();}
 }
 static void Handle(TcpClient c){
  using(c)try{
   c.ReceiveTimeout=4000;c.SendTimeout=6000;
   using(var s=c.GetStream()){
    var header=new StringBuilder();int b;
    while(header.Length<16384&&(b=s.ReadByte())>=0){
     header.Append((char)b);if(b==10&&header.Length>=4&&header.ToString(header.Length-4,4)=="\r\n\r\n")break;
    }
    var h=header.ToString();var line=h.Split('\r')[0].Split(' ');
    if(line.Length!=3||(line[0]!="GET"&&!(line[0]=="POST"&&(line[1]==root+"clearCovers"||line[1]==root+"state"||line[1]==root+"work-cache"||line[1]==root+"sync"||line[1].StartsWith(root+"dl?",StringComparison.Ordinal))))||!line[1].StartsWith(root,StringComparison.Ordinal)||
       h.IndexOf("\r\nHost: "+host+"\r\n",StringComparison.OrdinalIgnoreCase)<0)return;
    string path=line[1].Substring(root.Length),body,type="application/json";
    Interlocked.Exchange(ref active,DateTime.UtcNow.Ticks);
    bool embedded=desktopWindow!=null;
    if(embedded&&path!=""&&!path.StartsWith("media/",StringComparison.Ordinal))return;
    if(path.StartsWith("cover?",StringComparison.Ordinal)){
     if(h.IndexOf("\r\nX-PGo-Cover: 1\r\n",StringComparison.OrdinalIgnoreCase)<0)return;
     var fields=HttpUtility.ParseQueryString(path.Substring(6));Covers.Send(fields["url"],s,fields["disk"]=="1");return;
    }
    if(path.StartsWith("media/live/",StringComparison.Ordinal)){
     if(integration){
      if(SeekFixture.Send(path,s))return;
      using(var clip=typeof(PGo).Assembly.GetManifestResourceStream(path.StartsWith("media/live/ph-index/")?"test-seek":"test-clip")){
       var request=System.Text.RegularExpressions.Regex.Match(h,@"(?im)^Range: bytes=(\d+)-");
       long start=request.Success?long.Parse(request.Groups[1].Value):0L;
       if(start>=clip.Length)return;
       clip.Position=start;
       string status=request.Success?"206 Partial Content\r\nContent-Range: bytes "+start+"-"+(clip.Length-1)+"/"+clip.Length:"200 OK";
       byte[] head=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nAccept-Ranges: bytes\r\nContent-Type: video/mp4\r\nContent-Length: "+(clip.Length-start)+"\r\nConnection: close\r\n\r\n");
       s.Write(head,0,head.Length);clip.CopyTo(s);
      }
      return;
     }
     try{OnlineVideo.Send(path.Substring(11),h,s);}catch(Exception){}return;
    }
    if(path.StartsWith("media/",StringComparison.Ordinal)){
     try{Downloads.StreamFile(path.Substring(6),h,s);}catch(Exception){}
     return;
    }
    if(path.StartsWith("dl?",StringComparison.Ordinal)){
     if(line[0]!="POST"||h.IndexOf("\r\nX-PGo-Download: 1\r\n",StringComparison.OrdinalIgnoreCase)<0||
        h.IndexOf("\r\nOrigin: http://"+host+"\r\n",StringComparison.OrdinalIgnoreCase)<0)return;
     body=Downloads.Handle(path);
    }
    else if(path==""){body=embedded?Page("http://"+host+root):html;type="text/html";}
    else if(path=="clearCovers"&&line[0]=="POST"&&h.IndexOf("\r\nX-PGo-Cover: 1\r\n",StringComparison.OrdinalIgnoreCase)>=0)body=Covers.Clear();
    else if(path=="sync"&&line[0]=="POST"&&h.IndexOf("\r\nX-PGo-Sync: 1\r\n",StringComparison.OrdinalIgnoreCase)>=0){
     var lenM=System.Text.RegularExpressions.Regex.Match(h,@"(?im)^Content-Length:\s*(\d+)\r?$");
     int len=0;if(!lenM.Success||!int.TryParse(lenM.Groups[1].Value,out len)||len<2||len>4500000)return;
     var buf=new byte[len];for(int p=0;p<len;){int n=s.Read(buf,p,len-p);if(n<=0)return;p+=n;}
     var reqObj=new System.Web.Script.Serialization.JavaScriptSerializer{MaxJsonLength=12*1024*1024}.Deserialize<System.Collections.Generic.Dictionary<string,object>>(Encoding.UTF8.GetString(buf));
     body=SyncServer.Handle(reqObj);
    }
    else if(path=="update"&&line[0]=="POST"&&h.IndexOf("\r\nX-PGo-Update: 1\r\n",StringComparison.OrdinalIgnoreCase)>=0){
     var lenM=System.Text.RegularExpressions.Regex.Match(h,@"(?im)^Content-Length:\s*(\d+)\r?$");
     int len=0;if(!lenM.Success||!int.TryParse(lenM.Groups[1].Value,out len)||len<2||len>65536)return;
     var buf=new byte[len];for(int p=0;p<len;){int n=s.Read(buf,p,len-p);if(n<=0)return;p+=n;}
     var reqObj=new System.Web.Script.Serialization.JavaScriptSerializer{MaxJsonLength=65536}.Deserialize<System.Collections.Generic.Dictionary<string,object>>(Encoding.UTF8.GetString(buf));
     body=AppUpdater.Handle(reqObj);
    }
    else if(path=="cloudSync"&&line[0]=="POST"&&h.IndexOf("\r\nX-PGo-CloudSync: 1\r\n",StringComparison.OrdinalIgnoreCase)>=0){
     var lenM=System.Text.RegularExpressions.Regex.Match(h,@"(?im)^Content-Length:\s*(\d+)\r?$");
     int len=0;if(!lenM.Success||!int.TryParse(lenM.Groups[1].Value,out len)||len<2||len>12000000)return;
     var buf=new byte[len];for(int p=0;p<len;){int n=s.Read(buf,p,len-p);if(n<=0)return;p+=n;}
     var reqObj=new System.Web.Script.Serialization.JavaScriptSerializer{MaxJsonLength=16*1024*1024}.Deserialize<System.Collections.Generic.Dictionary<string,object>>(Encoding.UTF8.GetString(buf));
     body=CloudSync.Handle(reqObj);
    }
    else if(path=="state")body=LocalStore.Collection.Handle(s,h,line[0]=="POST");
    else if(path=="work-cache"&&h.IndexOf("\r\nX-PGo-Work-Cache: 1\r\n",StringComparison.OrdinalIgnoreCase)>=0)
     body=LocalStore.WorkCache.Handle(s,h,line[0]=="POST");
    else if(path=="ping")body="{}";
    else if(path.StartsWith("feed?")){
     body=Feed(path);
    }else return;
    var bytes=Encoding.UTF8.GetBytes(body);
    var headers=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Type: "+type+"; charset=utf-8\r\nContent-Length: "+bytes.Length+"\r\n\r\n");
    s.Write(headers,0,headers.Length);s.Write(bytes,0,bytes.Length);
   }
  }catch(IOException){}catch(SocketException){}catch(ArgumentException){}
 }
 [STAThread] static int Main(string[] args){
  try{
   MpvRuntime.TestMode=args.Length==1&&(args[0]=="--test"||args[0]=="--integration-test"||args[0]=="--webview-test");
   ServicePointManager.DefaultConnectionLimit=6;
   ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
   using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("page")))html=reader.ReadToEnd();
   if(args.Length==1&&args[0]=="--test"){
    if(Api("feed?site=unknown&kind=categories")!=null||Api("feed?site=ph&kind=categories")!=Api("feed?kind=categories")||
       Api("feed?kind=profile&value=model%2Ftest-name&tab=uploads&page=2")!="https://www.pornhub.com/model/test-name/videos/upload?page=2"||
       Api("feed?kind=profile&value=model%2F..%2Fother&page=1")!=null)return 4;
    if(!TagDirectory.Test())return 8;
    if(!PortalFeed.Test()||Feed("feed?site=unknown&kind=categories")!="{\"error\":\"input\"}")return 11;
    if(!OnlineVideo.Test())return 9;
    if(!MpvRuntime.Available||!MpvSession.Test())return 12;
    if(!Covers.Test()||!CoverDisk.Test())return 6;
    if(!Downloads.Test())return 5;
    if(!SyncServer.Test())return 10;
    if(!AppUpdater.Test())return 11;
    if(!CloudSync.Test())return 12;
    if(!LocalStore.Test())return 3;
    if(Api("feed?q=a%26b&page=2&sort=relevance&simple=1")!="https://www.pornhub.com/webmasters/search?page=2&search=a%26b"||
       Api("feed?kind=detail&value=bad%26key")!=null||
       !Api("feed?kind=detail&value=test123").EndsWith("video_by_id?id=test123&thumbsize=medium")||
       !Api("feed?kind=tags&value=a").EndsWith("tags?list=a")||
       !Api("feed?kind=categories").EndsWith("/categories")||
       !Api("feed?kind=categories%5B%5D&value=cosplay&page=1&sort=relevance").EndsWith("&category=cosplay")||
       !Api("feed?kind=searchPeople&value=eva").EndsWith("/pornstars/search?search=eva")||
       !Api("feed?kind=searchChannels&value=eva").EndsWith("/channels/search?channelSearch=eva")||
       !Api("feed?kind=stars%5B%5D&value=A%26B&page=1&sort=relevance").EndsWith("&stars[]=A%26B")||
       !html.Contains("0.59.0")||Api("feed?q=a%26b&page=2&sort=relevance")!="https://www.pornhub.com/webmasters/search?thumbsize=medium&page=2&search=a%26b"||
       !Api("feed?page=1&sort=weekly").EndsWith("ordering=mostviewed&period=weekly")||
       !Api("feed?page=1&sort=weekly&period=monthly").EndsWith("ordering=mostviewed&period=monthly")||
       !Api("feed?page=1&sort=newest&period=daily").EndsWith("ordering=newest&period=daily")||
       Api("feed?page=1&sort=weekly&period=bad")!=null||
       Api("feed?page=0&sort=weekly")!=null||Api("feed?page=1&sort=other")!=null)return 2;
    return 0;
   }
   integration=args.Length==1&&args[0]=="--integration-test";
   bool smoke=integration||(args.Length==1&&args[0]=="--webview-test");
   try{System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged+=(sender,e)=>{
    OnlineVideo.NetworkChanged();
    try{ServicePointManager.FindServicePoint(new Uri("https://www.pornhub.com/")).CloseConnectionGroup("pgo-retry");}catch{}
   };}catch{}
   var listener=new TcpListener(IPAddress.Loopback,0);listener.Start();
   host="127.0.0.1:"+((IPEndPoint)listener.LocalEndpoint).Port;
   string url="http://"+host+root;
   var server=new Thread(()=>{
    try{
     while(true){
      var client=listener.AcceptTcpClient();
      ThreadPool.QueueUserWorkItem(o=>Handle((TcpClient)o),client);
     }
    }catch(SocketException){}catch(ObjectDisposedException){}
   }){IsBackground=true};
   server.Start();
   Application.EnableVisualStyles();
   if(!Array.Exists(args,a=>a=="--edge")){
    using(var window=new DesktopWindow(url,smoke,!integration&&smoke)){
     desktopWindow=window;
     Application.Run(window);
     desktopWindow=null;
     if(smoke)return window.Ready?0:7;
     if(!window.Failed){
      while(Downloads.Busy)Thread.Sleep(250);
      listener.Stop();return 0;
     }
    }
   }
   string edge=null;
   foreach(var folder in new[]{Environment.SpecialFolder.ProgramFilesX86,Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.LocalApplicationData}){
    string candidate=Path.Combine(Environment.GetFolderPath(folder),@"Microsoft\Edge\Application\msedge.exe");
    if(File.Exists(candidate)){edge=candidate;break;}
   }
   if(edge==null)throw new Exception("无法初始化 WebView2，请安装 Microsoft Edge。");
   html=html.Replace("· Windows","· Windows · Edge 兼容模式");
   string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PGo","0.1.0","Profile");
   var start=new ProcessStartInfo(edge,"--no-first-run --no-default-browser-check --user-data-dir=\""+profile+"\" --window-size=1140,800 --app=http://"+host+root);
   start.UseShellExecute=false;Process.Start(start);
   while(Downloads.Busy||DateTime.UtcNow.Ticks-Interlocked.Read(ref active)<TimeSpan.FromMinutes(3).Ticks){
    Thread.Sleep(250);
   }
   listener.Stop();return 0;
  }catch(Exception ex){if(args.Length>0)Console.Error.WriteLine(ex);if(args.Length==0)MessageBox.Show(ex.Message,"PGo");return 1;}
 }
}
