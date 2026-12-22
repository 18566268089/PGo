using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Job=Downloads.Job;

static class QueueStore {
 public class Snapshot {
  public int version=1;
  public List<Job> pending=new List<Job>(),failed=new List<Job>();
 }
 public static Snapshot Load(string path){
  if(!File.Exists(path))return new Snapshot();
  byte[] raw=ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
  var state=new JavaScriptSerializer().Deserialize<Snapshot>(Encoding.UTF8.GetString(raw));
  // At shutdown up to 3 active transfers also re-enter the waiting queue.
  if(state.version!=1||state.pending.Count>103||state.failed.Count>50||
     !state.pending.Concat(state.failed).All(Downloads.ValidJob))throw new InvalidDataException();
  return state;
 }
 public static void Save(string path,List<Job> pending,List<Job> failed){
  var data=new JavaScriptSerializer().Serialize(new Snapshot{pending=pending,failed=failed});
  var encrypted=ProtectedData.Protect(Encoding.UTF8.GetBytes(data),null,DataProtectionScope.CurrentUser);
  string temp=path+".tmp";
  try{
   File.WriteAllBytes(temp,encrypted);
   if(!File.Exists(path)){File.Move(temp,path);return;}
   // Windows indexers can hold the old snapshot across a rapid pause/save.
   // Retry only transient locks and only while both snapshots still exist.
   for(int attempt=0;;attempt++){
    try{File.Replace(temp,path,null);break;}
    catch(IOException e){
     int code=e.HResult&0xffff;
     if((code!=32&&code!=33&&code!=1175)||attempt>=6||!File.Exists(path)||!File.Exists(temp))throw;
     System.Threading.Thread.Sleep(40*(attempt+1));
    }
   }
  }finally{if(File.Exists(temp))File.Delete(temp);}
 }
 public static bool Test(string path){
  var jobs=new List<Job>{new Job("sample01","720"),new Job("sample02","best")};
  var errors=new List<Job>{new Job("sample03","480"){reason="test"}};
  Save(path,jobs,errors);
  var restored=Load(path);
  if(restored.pending.Count!=2||restored.pending[0].token!=jobs[0].token||
     restored.pending[1].limit!="best"||restored.failed.Single().reason!="test"||
     Encoding.UTF8.GetString(File.ReadAllBytes(path)).Contains("sample01"))return false;
  Save(path,new List<Job>(),new List<Job>());
  return Load(path).pending.Count==0;
 }
}
