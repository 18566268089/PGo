using System;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Collections.Generic;

static class SyncServer {
 static readonly object gate=new object();
 static TcpListener listener;
 static UdpClient beacon;
 const int DiscoveryPort=18924;
 static bool legacyPeer;
 static string pairingCode="",localSnapshot="{}",incomingSnapshot=null,bindAddr="";
 static DateTime expires=DateTime.MinValue;

 static string Json(object v){return new JavaScriptSerializer{MaxJsonLength=12*1024*1024}.Serialize(v);}
 static string LocalLanIp(){
  try{
   foreach(var ni in NetworkInterface.GetAllNetworkInterfaces()){
    if(ni.OperationalStatus!=OperationalStatus.Up||ni.NetworkInterfaceType==NetworkInterfaceType.Loopback)continue;
    foreach(var ip in ni.GetIPProperties().UnicastAddresses){
     if(ip.Address.AddressFamily!=AddressFamily.InterNetwork)continue;
     var b=ip.Address.GetAddressBytes();
     if(b[0]==192&&b[1]==168||b[0]==10||b[0]==172&&b[1]>=16&&b[1]<=31)return ip.Address.ToString();
    }
   }
  }catch{}
  return "127.0.0.1";
 }
 static string GenerateCode(){
  var bytes=new byte[4];
  using(var rng=RandomNumberGenerator.Create())rng.GetBytes(bytes);
  int num=(int)(BitConverter.ToUInt32(bytes,0)%900000)+100000;
  return num.ToString();
 }
 static bool FixedEquals(string a,string b){
  if(a==null||b==null||a.Length!=b.Length)return false;
  int diff=0;for(int i=0;i<a.Length;i++)diff|=a[i]^b[i];
  return diff==0;
 }
 static void StopLocked(){
  try{if(listener!=null)listener.Stop();}catch{}
  try{if(beacon!=null)beacon.Close();}catch{}
  listener=null;beacon=null;pairingCode="";bindAddr="";expires=DateTime.MinValue;incomingSnapshot=null;legacyPeer=false;
 }
 static void HandleClient(TcpClient client){
  using(client)try{
   client.ReceiveTimeout=8000;client.SendTimeout=8000;
   using(var s=client.GetStream()){
    var head=new StringBuilder();int b;
    while(head.Length<8192&&(b=s.ReadByte())>=0){
     head.Append((char)b);
     if(b==10&&head.Length>=4&&head.ToString(head.Length-4,4)=="\r\n\r\n")break;
    }
    string h=head.ToString();
    var line=h.Split('\r')[0].Split(' ');
    if(line.Length==3&&line[1]=="/sync"){lock(gate){legacyPeer=true;}Write(s,426,"{\"error\":\"同步版本不兼容，请升级两端 PGo\"}");return;}
    if(line.Length!=3||line[0]!="POST"||line[1]!="/sync/v2"){Write(s,404,"{\"error\":\"not_found\"}");return;}
    var codeMatch=Regex.Match(h,@"(?im)^X-PGo-Sync-Code:\s*(\d{6})\r?$");
    var lenMatch=Regex.Match(h,@"(?im)^Content-Length:\s*(\d+)\r?$");
    int len;
    if(!codeMatch.Success||!lenMatch.Success||!int.TryParse(lenMatch.Groups[1].Value,out len)||len<2||len>4194304){
     Write(s,400,"{\"error\":\"bad_request\"}");return;
    }
    string reply;
    lock(gate){
     if(listener==null||DateTime.UtcNow>expires){StopLocked();Write(s,410,"{\"error\":\"expired\"}");return;}
     if(!FixedEquals(codeMatch.Groups[1].Value,pairingCode)){Write(s,403,"{\"error\":\"配对码错误\"}");return;}
     reply=localSnapshot;
    }
    var buf=new byte[len];
    for(int pos=0;pos<len;){
     int n=s.Read(buf,pos,len-pos);if(n<=0)return;pos+=n;
    }
    string body=Encoding.UTF8.GetString(buf);
    lock(gate){if(listener!=null)incomingSnapshot=body;}
    Write(s,200,reply);
   }
  }catch{}
 }
 static void Write(Stream s,int status,string body){
  var data=Encoding.UTF8.GetBytes(body);
  var head=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+" "+(status==200?"OK":"Error")+"\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: "+data.Length+"\r\n\r\n");
  s.Write(head,0,head.Length);s.Write(data,0,data.Length);
 }
 public static string Handle(Dictionary<string,object> args,bool localTest=false){
  string op=args!=null&&args.ContainsKey("op")?Convert.ToString(args["op"]):"status";
  // Do not block the listener or status polling while waiting for another device.
  if(op=="discover"&&!localTest)return Discover();
  if(op=="push"&&!localTest)return Push(args);
  lock(gate){
   if(listener!=null&&DateTime.UtcNow>expires)StopLocked();
   if(op=="stop"){StopLocked();return "{\"active\":false}";}
   if(op=="update"){
    if(args.ContainsKey("snapshot"))localSnapshot=Convert.ToString(args["snapshot"]);
    return "{\"active\":"+(listener!=null?"true":"false")+"}";
   }
   // Integration tests use the real host on loopback and a simulated peer, without LAN traffic.
   if(localTest&&op=="discover")return Json(new{addr="127.0.0.1:45678",host="Test"});
   if(localTest&&op=="push"){
    if(listener==null||!FixedEquals(Convert.ToString(args["code"]),pairingCode))return Json(new{error="配对码错误"});
    if(!Convert.ToString(args["snapshot"]).Contains("\"pgo-backup-enc-v1\""))return Json(new{error="加密同步数据无效"});
    return Json(new{remote=localSnapshot});
   }
   if(op=="start"){
    StopLocked();
    localSnapshot=args.ContainsKey("snapshot")?Convert.ToString(args["snapshot"]):"{}";
    if(localSnapshot.Length>4194304)return "{\"error\":\"数据过大\"}";
    string customCode=args.ContainsKey("code")?Convert.ToString(args["code"]).Trim():"";
    bool persistent=args.ContainsKey("persistent")&&Convert.ToBoolean(args["persistent"]);
    try{
     var l=new TcpListener(localTest?IPAddress.Loopback:IPAddress.Any,0);l.Start();
     listener=l;
     pairingCode=Regex.IsMatch(customCode,@"^\d{6}$")?customCode:GenerateCode();
     expires=persistent?DateTime.UtcNow.AddDays(365):DateTime.UtcNow.AddMinutes(5);
     bindAddr=(localTest?"127.0.0.1":LocalLanIp())+":"+((IPEndPoint)l.LocalEndpoint).Port;
     var th=new Thread(()=>{
      try{
       while(true){
        var c=l.AcceptTcpClient();
        ThreadPool.QueueUserWorkItem(_=>HandleClient(c));
       }
      }catch{}
     }){IsBackground=true};
     th.Start();
     if(!localTest)try{
      var u=new UdpClient(DiscoveryPort);
      beacon=u;
      string addrSnap=bindAddr;
      string hostSnap=Environment.MachineName??"Windows";
      var ut=new Thread(()=>{
       try{
        var ep=new IPEndPoint(IPAddress.Any,0);
        while(true){
         var pkt=u.Receive(ref ep);
         if(pkt!=null&&Encoding.ASCII.GetString(pkt).Trim()=="PGO-SYNC-DISCOVER"){
          var resp=Encoding.UTF8.GetBytes(Json(new{addr=addrSnap,host=hostSnap}));
          u.Send(resp,resp.Length,ep);
         }
        }
       }catch{}
      }){IsBackground=true};
      ut.Start();
     }catch{}
     return Json(new{active=true,addr=bindAddr,code=pairingCode,persistent=persistent});
    }catch{StopLocked();return "{\"error\":\"无法打开局域网同步端口\"}";}
   }
   bool incompatible=legacyPeer;legacyPeer=false;
   string inc=incomingSnapshot;
   incomingSnapshot=null;
   return Json(new{active=listener!=null,addr=bindAddr,code=pairingCode,incoming=inc,legacyPeer=incompatible});
  }
 }
 static readonly Regex privateIp=new Regex(@"^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|127\.0\.0\.1)$");
 static string Discover(){
  string selfAddr;
  lock(gate){selfAddr=bindAddr;}
  try{
   using(var u=new UdpClient()){
    u.EnableBroadcast=true;u.Client.ReceiveTimeout=400;
    var probe=Encoding.ASCII.GetBytes("PGO-SYNC-DISCOVER");
    var targets=new HashSet<string>{"255.255.255.255"};
    try{
     foreach(var ni in NetworkInterface.GetAllNetworkInterfaces()){
      if(ni.OperationalStatus!=OperationalStatus.Up||ni.NetworkInterfaceType==NetworkInterfaceType.Loopback)continue;
      foreach(var ua in ni.GetIPProperties().UnicastAddresses){
       if(ua.Address.AddressFamily!=AddressFamily.InterNetwork||ua.IPv4Mask==null)continue;
       var ipB=ua.Address.GetAddressBytes();
       if(!(ipB[0]==192&&ipB[1]==168||ipB[0]==10||ipB[0]==172&&ipB[1]>=16&&ipB[1]<=31))continue;
       var maskB=ua.IPv4Mask.GetAddressBytes();
       var bc=new byte[4];
       for(int i=0;i<4;i++)bc[i]=(byte)(ipB[i]|(maskB[i]^255));
       targets.Add(new IPAddress(bc).ToString());
      }
     }
    }catch{}
    foreach(var t in targets){
     try{u.Send(probe,probe.Length,new IPEndPoint(IPAddress.Parse(t),DiscoveryPort));}catch{}
    }
    var deadline=DateTime.UtcNow.AddMilliseconds(1600);
    var ep=new IPEndPoint(IPAddress.Any,0);
    while(DateTime.UtcNow<deadline){
     try{
      var resp=u.Receive(ref ep);
      var text=Encoding.UTF8.GetString(resp);
      var obj=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(text);
      string addr=obj!=null&&obj.ContainsKey("addr")?Convert.ToString(obj["addr"]).Trim():"";
      if(string.IsNullOrEmpty(addr)||addr==selfAddr)continue;
      var parts=addr.Split(':');int port;
      if(parts.Length!=2||!privateIp.IsMatch(parts[0])||!int.TryParse(parts[1],out port)||port<1024||port>65535)continue;
      string host=obj.ContainsKey("host")?Convert.ToString(obj["host"]):"设备";
      return Json(new{addr=addr,host=host});
     }catch(SocketException){}
    }
   }
  }catch{}
  return "{\"error\":\"未发现其他开启同步的局域网设备（已自动排除本机），请确认对方已开启同步主机且在同一 Wi-Fi\"}";
 }
 static string Push(Dictionary<string,object> args){
  string addr=args!=null&&args.ContainsKey("addr")?Convert.ToString(args["addr"]).Trim():"";
  string code=args!=null&&args.ContainsKey("code")?Convert.ToString(args["code"]).Trim():"";
  string snap=args!=null&&args.ContainsKey("snapshot")?Convert.ToString(args["snapshot"]):"{}";
  lock(gate){if(!string.IsNullOrEmpty(bindAddr)&&addr==bindAddr)return "{\"error\":\"目标地址是本机，请扫描或输入另一台设备的地址\"}";}
  var parts=addr.Split(':');int port;
  if(parts.Length!=2||!privateIp.IsMatch(parts[0])||!int.TryParse(parts[1],out port)||port<1024||port>65535)
   return "{\"error\":\"仅支持局域网私有 IP:端口\"}";
  if(!Regex.IsMatch(code,@"^\d{6}$"))return "{\"error\":\"请输入 6 位数字配对码\"}";
  var payload=Encoding.UTF8.GetBytes(snap);
  if(payload.Length>4194304)return "{\"error\":\"同步数据超过 4 MB 限制\"}";
  try{
   using(var c=new TcpClient()){
    var ar=c.BeginConnect(parts[0],port,null,null);
    if(!ar.AsyncWaitHandle.WaitOne(5000))return "{\"error\":\"连接超时，请确认同一 Wi-Fi 且对方已开启同步\"}";
    c.EndConnect(ar);
    c.ReceiveTimeout=10000;c.SendTimeout=10000;
    using(var s=c.GetStream()){
     var head=Encoding.ASCII.GetBytes("POST /sync/v2 HTTP/1.1\r\nHost: "+addr+"\r\nX-PGo-Sync-Code: "+code+"\r\nContent-Type: application/json\r\nContent-Length: "+payload.Length+"\r\nConnection: close\r\n\r\n");
     s.Write(head,0,head.Length);s.Write(payload,0,payload.Length);s.Flush();
     using(var ms=new MemoryStream()){
      s.CopyTo(ms);
      var text=Encoding.UTF8.GetString(ms.ToArray());
      int split=text.IndexOf("\r\n\r\n",StringComparison.Ordinal);
      if(split<0)return "{\"error\":\"对方响应无效\"}";
      string statusLine=text.Substring(0,text.IndexOf("\r\n",StringComparison.Ordinal));
      string body=text.Substring(split+4);
      if(statusLine.Contains(" 404 ")||statusLine.Contains(" 426 "))return "{\"error\":\"同步版本不兼容，请升级两端 PGo\"}";
      if(!statusLine.Contains(" 200 "))return "{\"error\":\"配对码错误或同步被拒绝\"}";
      return Json(new{remote=body});
     }
    }
   }
  }catch{return "{\"error\":\"无法连接目标设备，请确认同一 Wi-Fi 且防火墙允许访问\"}";}
 }
 public static bool Test(){
  try{
   var started=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Handle(new Dictionary<string,object>{{"op","start"},{"snapshot","{\"folders\":[{\"name\":\"A\",\"items\":[]}]}"}},true));
   if(!true.Equals(started["active"]))return false;
   string addr=(string)started["addr"],code=(string)started["code"];
   int port=int.Parse(addr.Split(':')[1]);
   using(var c=new TcpClient("127.0.0.1",port))using(var s=c.GetStream()){
    var payload=Encoding.UTF8.GetBytes("{\"folders\":[{\"name\":\"B\",\"items\":[]}]}");
    var req=Encoding.ASCII.GetBytes("POST /sync/v2 HTTP/1.1\r\nHost: 127.0.0.1\r\nX-PGo-Sync-Code: "+code+"\r\nContent-Length: "+payload.Length+"\r\n\r\n");
    s.Write(req,0,req.Length);s.Write(payload,0,payload.Length);
    using(var r=new StreamReader(s,Encoding.UTF8)){
     string resp=r.ReadToEnd();
     if(!resp.Contains("\"name\":\"A\""))return false;
    }
   }
   string st=Handle(new Dictionary<string,object>{{"op","status"}});
   Handle(new Dictionary<string,object>{{"op","stop"}});
   return st.Contains("name")&&st.Contains("B");
  }catch{Handle(new Dictionary<string,object>{{"op","stop"}});return false;}
 }
}
