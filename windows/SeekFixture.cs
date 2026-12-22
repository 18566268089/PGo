using System;
using System.IO;
using System.Text;
using System.Threading;

// Only called in --integration-test. The same synthetic 16 s MP4 is served
// as a progressive MP4, HLS and a sequential stream without any byte ranges.
static class SeekFixture {
 internal static volatile bool skipped,target;
 internal static void Prepare(OnlineVideo.PhIndex ph){
  ph.queried=true; // No external metadata requests during integration tests.
  if(ph.id=="seekdemomp4")ph.media=new PortalMedia.Sources{direct=new Uri("https://cdn.phncdn.com/test.mp4"),duration=16};
  if(ph.id!="seekdemoskip")return;
  skipped=true;target=false;
  var rows=new StringBuilder(@"{""id"":""seekdemoskip"",""duration"":120,""formats"":[{""protocol"":""http_dash_segments"",""vcodec"":""avc1"",""acodec"":""mp4a"",""fragment_base_url"":""https://cdn.phncdn.com/test/"",""fragments"":[{""path"":""init.mp4""}");
  for(int i=1;i<=60;i++)rows.Append(@",{""duration"":2,""path"":""").Append(i).Append(@".m4s""}");
  var media=new PortalMedia.Sources();
  PortalMedia.Formats("ph",ph.id,rows.Append("]}]}").ToString(),media);
  ph.media=media;
 }
 static void Write(Stream s,string text){
  var b=Encoding.ASCII.GetBytes(text);s.Write(b,0,b.Length);
 }
 internal static bool Send(string path,Stream output){
  if(path.StartsWith("media/live/")&&NativeStream.IsResource(path.Substring(11))){
   NativeStream.Send(path.Substring(11),output,-1,-1,uri=>Fragment(uri,output));
   return true;
  }
  if(!path.Contains("seekdemo"))return false;
  const string hls="media/live/mux/ph/seekdemohls.m3u8";
  bool blocked=path=="media/live/mp4/seekdemoskip";
  bool pipe=blocked||path=="media/live/mux/seekdemopipe"||path=="media/live/mux/seekdemolate";
  const string parts="media/live/mux/ph/seekdemopart";
  if(path==hls){
   var list=new StringBuilder("#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-TARGETDURATION:2\n#EXT-X-MAP:URI=\"seekdemopart0.mp4\"\n");
   for(int n=1;n<=8;n++)list.Append("#EXTINF:2,\nseekdemopart"+n+".m4s\n");
   list.Append("#EXT-X-ENDLIST\n");
   Write(output,"HTTP/1.1 200 OK\r\nContent-Type: application/vnd.apple.mpegurl\r\nConnection: close\r\nContent-Length: "+list.Length+"\r\n\r\n"+list);
   return true;
  }
  if(!pipe&&!path.StartsWith(parts)){
   Write(output,"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
   return true;
  }
  using(var source=typeof(SeekFixture).Assembly.GetManifestResourceStream("test-seek")){
   var buffer=new byte[(int)source.Length];source.Read(buffer,0,buffer.Length);
   // init and eight closed GOPs, cut on moof boundaries.
   var cuts=new System.Collections.Generic.List<int>{0};
   for(int i=0;i+8<=buffer.Length;){
    string type=Encoding.ASCII.GetString(buffer,i+4,4);
    if(type=="moof"||type=="mfra")cuts.Add(i);
    int size=System.Net.IPAddress.NetworkToHostOrder(BitConverter.ToInt32(buffer,i));
    if(size<8)throw new InvalidDataException();
    i+=size;
   }
   if(cuts.Count!=10)throw new InvalidDataException();
   if(pipe){
    Write(output,"HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nAccept-Ranges: none\r\nConnection: close\r\n\r\n");
    output.Write(buffer,0,cuts[4]);
    // Keep the synthetic clip small on disk while satisfying read-ahead on a
    // network stream. A valid MP4 free box contains no extra frames.
    var padding=new byte[131072];
    padding[1]=2;Encoding.ASCII.GetBytes("free").CopyTo(padding,4);
    output.Write(padding,0,padding.Length);
    if(blocked){Thread.Sleep(12000);return true;} // Never send the rest of the sequential stream.
    Thread.Sleep(2900); // Seek to second 12 before this part is buffered.
    output.Write(buffer,cuts[4],cuts[9]-cuts[4]);
   }else{
    int index=path[parts.Length]-'0';
    if(index<0||index>8)throw new InvalidDataException();
    int length=cuts[index+1]-cuts[index];
    Write(output,"HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nContent-Length: "+length+"\r\nConnection: close\r\n\r\n");
    output.Write(buffer,cuts[index],length);
   }
  }
  return true;
 }
 // Repeat a closed 2 s GOP with a new sequence number and decode timestamp.
 // The middle minute is unavailable. A sequential reader cannot reach 108 s.
 static void Fragment(Uri uri,Stream output){
  int n=uri.AbsolutePath.EndsWith("init.mp4")?0:int.Parse(Path.GetFileNameWithoutExtension(uri.AbsolutePath));
  if(n<0||n>60)throw new InvalidDataException();
  if(n>=11&&n<=45){
   skipped=false;
   Write(output,"HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");return;
  }
  if(n==55)target=true;
  if(n>0)Thread.Sleep(90);
  using(var source=typeof(SeekFixture).Assembly.GetManifestResourceStream("test-seek")){
   var data=new byte[(int)source.Length];source.Read(data,0,data.Length);
   string boxes=Encoding.ASCII.GetString(data);
   int first=boxes.IndexOf("moof",StringComparison.Ordinal)-4;
   int end=boxes.IndexOf("moof",first+8,StringComparison.Ordinal)-4;
   if(n>0){
    int seq=boxes.IndexOf("mfhd",first,StringComparison.Ordinal)+8;
    int ticks=boxes.IndexOf("tfdt",first,StringComparison.Ordinal)+8;
    BitConverter.GetBytes(System.Net.IPAddress.HostToNetworkOrder(n)).CopyTo(data,seq);
    BitConverter.GetBytes(System.Net.IPAddress.HostToNetworkOrder((n-1)*32768L)).CopyTo(data,ticks);
   }
   int count=n==0?first:end-first;
   Write(output,"HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nContent-Length: "+count+"\r\nConnection: close\r\n\r\n");
   output.Write(data,n==0?0:first,count);
  }
 }
}
