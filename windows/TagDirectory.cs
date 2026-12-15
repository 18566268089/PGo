using System;
using System.Collections.Generic;
using System.IO;
using System.Xml;
using System.Runtime.Serialization.Json;
using System.Web.Script.Serialization;

static class TagDirectory {
 const int PageSize=120;
 sealed class Index {
  internal List<string> Names=new List<string>();
  internal bool Partial;
 }
 static readonly Dictionary<string,Index> cache=new Dictionary<string,Index>();
 static readonly Queue<string> keys=new Queue<string>();
 static Index Read(Stream stream){
  var result=new Index();
  var seen=new HashSet<string>();
  var quotas=new XmlDictionaryReaderQuotas{MaxDepth=32,MaxStringContentLength=65536,MaxBytesPerRead=8192};
  using(var r=JsonReaderWriterFactory.CreateJsonReader(stream,quotas)){
   r.MoveToContent();
   if(r.GetAttribute("type")=="object"){
    r.ReadStartElement();
    while(r.MoveToContent()==XmlNodeType.Element&&r.LocalName!="tags")r.Skip();
   }
   if(r.GetAttribute("type")!="array")throw new InvalidDataException();
   if(r.IsEmptyElement)return result;
   r.ReadStartElement();
   int count=0;
   while(r.MoveToContent()==XmlNodeType.Element){
    if(result.Names.Count>=100000||++count>500000){result.Partial=true;break;}
    string name=null;
    if(r.GetAttribute("type")=="string")name=r.ReadElementContentAsString();
    else if(r.GetAttribute("type")=="object"&&!r.IsEmptyElement){
     r.ReadStartElement();
     while(r.MoveToContent()==XmlNodeType.Element){
      string k=r.LocalName;
      if((k=="tag_name"||((k=="name"||k=="tag")&&name==null))&&r.GetAttribute("type")=="string")
       name=r.ReadElementContentAsString();
      else r.Skip();
     }
     r.ReadEndElement();
    }else r.Skip();
    if(name==null)continue;
    name=name.Trim();
    if(name.Length>0&&name.Length<=200&&seen.Add(name))result.Names.Add(name);
   }
  }
  return result;
 }
 internal static string Page(string url,int offset,Stream stream){
  Index index;
  lock(cache)cache.TryGetValue(url,out index);
  if(index==null){
   if(stream==null)return null;
   try{index=Read(stream);}catch{return "{\"error\":\"format\"}";}
   lock(cache){
    if(index.Names.Count!=0&&!cache.ContainsKey(url)){
     if(keys.Count>=2)cache.Remove(keys.Dequeue());
     keys.Enqueue(url);cache[url]=index;
    }
   }
  }
  var total=index.Names.Count;
  var start=Math.Max(0,Math.Min(offset,total));
  return new JavaScriptSerializer().Serialize(new {tags=index.Names.GetRange(start,Math.Min(PageSize,total-start)),total=total,pageSize=PageSize,partial=index.Partial});
 }
 internal static bool Test(){
  var s=new System.Text.StringBuilder("{\"meta\":{},\"tags\":[\"first\",{\"tag_name\":\"first\"}");
  for(int i=0;i<65000;i++)s.Append(",{\"tag_name\":\"abc").Append(i).Append("\",\"desc\":\"").Append('x',70).Append("\"}");
  s.Append("]}");
  using(var data=new MemoryStream(System.Text.Encoding.UTF8.GetBytes(s.ToString()))){
   string page=Page("test",0,data);
   return s.Length>6000000&&page.Contains("\"total\":65001")&&Page("test",120,null).Contains("\"abc119\"");
  }
 }
}
