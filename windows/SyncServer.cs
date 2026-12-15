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
  listener=null;pairingCode="";bindAddr="";expires=DateTime.MinValue;incomingSnapshot=null;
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
    if(line.Length!=3||line[0]!="POST"||line[1]!="/sync"){Write(s,404,"{\"error\":\"not_found\"}");return;}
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
 public static string Handle(Dictionary<string,object> args){
  string op=args!=null&&args.ContainsKey("op")?Convert.ToString(args["op"]):"status";
  lock(gate){
   if(listener!=null&&DateTime.UtcNow>expires)StopLocked();
   if(op=="stop"){StopLocked();return "{\"active\":false}";}
   if(op=="update"){
    if(args.ContainsKey("snapshot"))localSnapshot=Convert.ToString(args["snapshot"]);
    return "{\"active\":"+(listener!=null?"true":"false")+"}";
   }
   if(op=="start"){
    StopLocked();
    localSnapshot=args.ContainsKey("snapshot")?Convert.ToString(args["snapshot"]):"{}";
    if(localSnapshot.Length>4194304)return "{\"error\":\"数据过大\"}";
    try{
     var l=new TcpListener(IPAddress.Any,0);l.Start();
     listener=l;
     pairingCode=GenerateCode();
     expires=DateTime.UtcNow.AddMinutes(5);
     bindAddr=LocalLanIp()+":"+((IPEndPoint)l.LocalEndpoint).Port;
     var th=new Thread(()=>{
      try{
       while(true){
        var c=l.AcceptTcpClient();
        ThreadPool.QueueUserWorkItem(_=>HandleClient(c));
       }
      }catch{}
     }){IsBackground=true};
     th.Start();
     return Json(new{active=true,addr=bindAddr,code=pairingCode});
    }catch{StopLocked();return "{\"error\":\"无法打开局域网同步端口\"}";}
   }
   string inc=incomingSnapshot;
   incomingSnapshot=null;
   return Json(new{active=listener!=null,addr=bindAddr,code=pairingCode,incoming=inc});
  }
 }
 public static bool Test(){
  try{
   var started=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Handle(new Dictionary<string,object>{{"op","start"},{"snapshot","{\"folders\":[{\"name\":\"A\",\"items\":[]}]}"}}));
   if(!true.Equals(started["active"]))return false;
   string addr=(string)started["addr"],code=(string)started["code"];
   int port=int.Parse(addr.Split(':')[1]);
   using(var c=new TcpClient("127.0.0.1",port))using(var s=c.GetStream()){
    var payload=Encoding.UTF8.GetBytes("{\"folders\":[{\"name\":\"B\",\"items\":[]}]}");
    var req=Encoding.ASCII.GetBytes("POST /sync HTTP/1.1\r\nHost: 127.0.0.1\r\nX-PGo-Sync-Code: "+code+"\r\nContent-Length: "+payload.Length+"\r\n\r\n");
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
