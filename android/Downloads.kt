package app.pgo.mobile

import android.app.*
import android.content.*
import android.net.Uri
import android.os.*
import android.provider.DocumentsContract as Docs
import android.widget.*
import org.json.*
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

object Downloads {
    private lateinit var store:StateStore
    private lateinit var root:File
    private var rev=""
    private var tree=""
    private val queue=mutableListOf<JSONObject>()
    private val files=mutableListOf<JSONObject>()
    private val failed=mutableListOf<JSONObject>()
    private data class ActiveSlot(val job:JSONObject,val transfer:Transfer,@Volatile var message:String="正在连接…")
    private val activeSlots=mutableListOf<ActiveSlot>()
    private var maxConcurrent=2
    private var active:JSONObject?=null
    private var transfer:Transfer?=null
    private var paused=true
    private var probing=false
    private var key=""
    private var heights=JSONArray()
    @Volatile var message="就绪"
    @Volatile var working=false
    private val executor=Executors.newFixedThreadPool(3)
    private var currentService:DownloadService?=null
    @Synchronized private fun init(c:Context){
        if(rev.isNotEmpty())return
        root=File(c.filesDir,"offline").apply{mkdirs()}
        store=StateStore(c.filesDir,"downloads.bin")
        val record=store.access(null)
        val data=record.getJSONObject("data")
        tree=data.optString("tree")
        fun restore(name:String,list:MutableList<JSONObject>){
            val rows=data.optJSONArray(name)?:return
            for(i in 0 until rows.length())list.add(rows.getJSONObject(i))
        }
        restore("queue",queue);restore("failed",failed);restore("files",files)
        rev=record.getString("revision")
    }
    private fun save(){
        val data=JSONObject().put("tree",tree).put("files",JSONArray(files)).put("failed",JSONArray(failed)).put("queue",JSONArray(queue))
        rev=store.access(JSONObject().put("revision",rev).put("body",data.toString())).getString("revision")
    }
    private fun folder()=if(tree.isEmpty())"应用内离线目录 · 卸载时删除" else Docs.getTreeDocumentId(Uri.parse(tree))
    @Synchronized fun setFolder(c:Context,uri:Uri?){
        init(c);tree=uri?.toString()?:"";save()
    }
    private fun dir(job:JSONObject)=File(root,job.getString("token"))
    private fun status():JSONObject{
        val activeJobs=activeSlots.map{it.job}.toSet()
        val waiting=queue.filter{it !in activeJobs && it!==active}
        val primary=activeSlots.firstOrNull()?.job?:active
        val activesArr=JSONArray()
        for(s in activeSlots){
            activesArr.put(JSONObject().put("id",s.job.getString("id")).put("limit",s.job.getString("limit"))
                .put("token",s.job.getString("token")).put("title",s.job.optString("title"))
                .put("phase","download").put("message",s.message))
        }
        val summaryMsg=if(activeSlots.size>1)"同时下载 ${activeSlots.size} 个任务 · ${activeSlots[0].message}" else activeSlots.firstOrNull()?.message?:message
        return JSONObject().put("engine",true).put("canInstall",false).put("folder",folder())
            .put("busy",activeSlots.isNotEmpty()||active!=null||(!paused&&queue.isNotEmpty())).put("paused",paused&&queue.isNotEmpty()).put("message",summaryMsg)
            .put("phase",if(probing)"probe" else if(activeSlots.isNotEmpty()||active!=null)"download" else "idle")
            .put("active",primary).put("actives",activesArr).put("concurrency",maxConcurrent).put("pending",JSONArray(waiting)).put("failed",JSONArray(failed))
            .put("key",key).put("heights",heights).put("files",JSONArray(files.map{
                JSONObject().put("name",it.getString("name")).put("size",it.getLong("size")).put("token",it.getString("token"))
            }))
    }
    @Synchronized fun request(c:Context,a:JSONObject):JSONObject{
        init(c)
        val op=a.optString("op")
        val token=a.optString("token")
        when(op){
            "location","status"->Unit
            "concurrency"->{
                val n=a.optString("value").toIntOrNull()
                if(n!=null&&n in 1..3){maxConcurrent=n;if(!paused&&queue.isNotEmpty())currentService?.let{dispatchNext(it)}}
            }
            "resetFolder"->setFolder(c,null)
            "play","delete"->{
                val file=files.find{it.optString("token")==token}?:return failure("文件不存在")
                val uri=Uri.parse(file.getString("uri"))
                if(op=="play"){
                    c.startActivity(Intent(c,OfflineActivity::class.java).putExtra("uri",uri.toString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }else{
                    if(uri.scheme=="content"){
                        try{if(!Docs.deleteDocument(c.contentResolver,uri))return failure("删除失败")}
                        catch(_:java.io.FileNotFoundException){}
                    }else{
                        val local=File(root,token+".mp4")
                        if(local.exists()&&!local.delete())return failure("删除失败")
                    }
                    files.remove(file);save()
                }
            }
            "start","probe"->{
                val id=a.optString("id")
                val limit=a.optString("quality","best")
                if(!id.matches(Regex("[a-zA-Z0-9_-]{4,100}"))||!(limit=="best"||limit.toIntOrNull() in 1..8640))return failure("视频编号或清晰度无效")
                val job=JSONObject().put("id",id).put("limit",limit).put("token",UUID.randomUUID().toString())
                if(op=="probe"){
                    if(active!=null||working)return failure("当前有任务正在执行")
                    active=job;probing=true;message="检测中…";key="";heights=JSONArray()
                    val task=Transfer(id){if(!Thread.currentThread().isInterrupted)message=it}
                    transfer=task
                    executor.execute{
                        val result=runCatching{task.sources().map{it.height}.filter{it>0}.distinct().sortedDescending()}
                        synchronized(this){
                            if(active===job){
                                key=id;heights=JSONArray(result.getOrDefault(emptyList()))
                                message=result.fold({if(it.isEmpty())"视频未标注清晰度" else "可用清晰度："+it.joinToString(" / ")+"p"},{reason(it)})
                                active=null;transfer=null;probing=false
                            }
                        }
                    }
                }else{
                    if(queue.any{it.optString("id")==id})return failure("该视频已在队列中")
                    if(queue.size+failed.size>=300)return failure("请先移除部分任务")
                    val retry=failed.find{it.optString("id")==id}
                    if(retry!=null){job.put("token",retry.getString("token"));failed.remove(retry)}
                    job.put("title",a.optString("title").ifBlank{id}.take(180)).put("tree",tree)
                    queue.add(job);save()
                    if(queue.size==1||!paused)launch(c)
                }
            }
            "pause","cancel"->{
                if(op=="pause"){
                    if(activeSlots.isEmpty()&&active==null)return failure("任务已变化，请刷新")
                    paused=true
                    for(s in activeSlots.toList())s.transfer.stop()
                    activeSlots.clear()
                    transfer?.stop();transfer=null;active=null;probing=false
                    message="已暂停";save()
                }else{
                    val slot=activeSlots.find{it.job.optString("token")==token}
                    if(slot!=null){
                        activeSlots.remove(slot);slot.transfer.stop()
                        queue.remove(slot.job);executor.execute{dir(slot.job).deleteRecursively()}
                        message="已取消";save()
                        currentService?.let{dispatchNext(it)}
                    }else{
                        val job=active
                        if(job==null||job.optString("token")!=token)return failure("任务已变化，请刷新")
                        transfer?.stop();transfer=null;active=null;probing=false
                        queue.remove(job);executor.execute{dir(job).deleteRecursively()}
                        message="已取消";save()
                    }
                }
            }
            "remove","clear"->{
                val activeJobs=activeSlots.map{it.job}.toSet()
                val remove=if(op=="clear")queue.filter{it !in activeJobs && it!==active} else (queue+failed).filter{it !in activeJobs && it!==active&&it.optString("token")==token}
                queue.removeAll(remove);failed.removeAll(remove);save()
                executor.execute{remove.forEach{dir(it).deleteRecursively()}}
            }
            "resume"->if(queue.isNotEmpty())launch(c)
            else->return failure("不支持此操作")
        }
        return status()
    }
    private fun launch(c:Context){
        paused=false
        if(!working){
            try{c.startForegroundService(Intent(c,DownloadService::class.java))}
            catch(e:Exception){paused=true;throw e}
        }
    }
    private fun reason(e:Throwable)=when(e){
        is java.net.SocketTimeoutException->"连接超时，请重试"
        is java.net.UnknownHostException->"无法连接来源，请检查网络"
        is java.io.IOException->"网络或存储异常，请检查空间后重试"
        is SecurityException->"目录授权已失效，请重新选择"
        is IllegalArgumentException,is IllegalStateException->e.message?.takeIf{it.length<=90&&!it.contains("://")}?: "不支持此媒体格式"
        else->"无法解析或保存该视频"
    }
    @Synchronized fun run(service:DownloadService){
        init(service)
        currentService=service
        working=true
        dispatchNext(service)
    }
    @Synchronized private fun dispatchNext(service:DownloadService){
        if(paused||queue.isEmpty()){
            if(activeSlots.isEmpty()){working=false;currentService=null;service.finishJobs()}
            return
        }
        val activeJobs=activeSlots.map{it.job}.toSet()
        while(!paused&&activeSlots.size<maxConcurrent){
            val job=queue.firstOrNull{it !in activeJobs && activeSlots.none{s->s.job===it}}?:break
            lateinit var slot:ActiveSlot
            val task=Transfer(job.getString("id")){msg->slot.message=msg;message=if(activeSlots.size>1)"同时下载 ${activeSlots.size} 个任务 · $msg" else msg}
            slot=ActiveSlot(job,task)
            activeSlots.add(slot)
            executor.execute{runSlot(service,slot)}
        }
    }
    private fun runSlot(service:DownloadService,slot:ActiveSlot){
        val job=slot.job;val task=slot.transfer
        val temp=dir(job).apply{mkdirs()}
        try{
            val video=task.download(temp,job.getString("limit"))
            val folder=job.optString("tree")
            val name=job.getString("token")+".mp4"
            val length=video.length()
            require(length>0){"视频为空"}
            val uri=if(folder.isEmpty()){
                val target=File(root,name)
                check(video.renameTo(target)){"保存失败"}
                Uri.fromFile(target)
            }else{
                slot.message="正在写入所选目录…"
                val treeUri=Uri.parse(folder)
                val parent=Docs.buildDocumentUriUsingTree(treeUri,Docs.getTreeDocumentId(treeUri))
                val resolver=service.contentResolver
                val dest=Docs.createDocument(resolver,parent,"video/mp4","PGo-"+name)?:error("无法创建文件")
                try{
                    resolver.openOutputStream(dest,"w")!!.use{out->video.inputStream().use{input->
                        val buf=ByteArray(131072)
                        while(true){task.checkActive();val n=input.read(buf);if(n<0)break;out.write(buf,0,n)}
                    }}
                }catch(e:Exception){runCatching{Docs.deleteDocument(resolver,dest)};throw e}
                dest
            }
            synchronized(this){
                if(activeSlots.contains(slot)){
                    files.add(0,JSONObject().put("token",job.getString("token")).put("uri",uri.toString())
                        .put("name",job.getString("title")).put("size",length))
                    queue.remove(job);message="下载完成";temp.deleteRecursively()
                }else if(uri.scheme=="content")runCatching{Docs.deleteDocument(service.contentResolver,uri)}
                else File(root,name).delete()
            }
        }catch(e:Exception){
            synchronized(this){
                if(activeSlots.contains(slot)){
                    message=reason(e);queue.remove(job);failed.add(job.put("reason",message))
                }
            }
        }finally{
            synchronized(this){
                activeSlots.remove(slot)
                runCatching{save()}.onFailure{paused=true;message="任务保存失败，请检查可用空间"}
                dispatchNext(service)
            }
        }
    }
    @Synchronized fun timeout(){paused=true;for(s in activeSlots.toList())s.transfer.stop();activeSlots.clear();transfer?.stop();active=null;transfer=null}
}

class DownloadService:Service(){
    private val handler=Handler(Looper.getMainLooper())
    private val manager by lazy{getSystemService(NotificationManager::class.java)}
    private var lock:android.os.PowerManager.WakeLock?=null
    private fun notification():Notification{
        val value=Downloads.message
        val percent=Regex("(\\d+)%").find(value)?.groupValues?.get(1)?.toIntOrNull()
        val intent=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this,"offline").setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("PGo · 离线下载").setContentText(value).setContentIntent(intent)
            .setOnlyAlertOnce(true).setOngoing(true).setProgress(100,percent?:0,percent==null).build()
    }
    private val tick=object:Runnable{
        override fun run(){manager.notify(44,notification());handler.postDelayed(this,1000)}
    }
    override fun onBind(intent:Intent?)=null
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        manager.createNotificationChannel(NotificationChannel("offline","离线下载",NotificationManager.IMPORTANCE_LOW))
        startForeground(44,notification())
        if(lock?.isHeld!=true)lock=getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"PGo:offline").apply{acquire(6*3600000L)}
        handler.removeCallbacks(tick);handler.post(tick)
        Downloads.run(this)
        return START_NOT_STICKY
    }
    fun finishJobs(){handler.post{if(!Downloads.working){stopForeground(STOP_FOREGROUND_REMOVE);stopSelf()}}}
    override fun onTimeout(startId:Int,fgsType:Int){Downloads.timeout();stopSelf()}
    override fun onDestroy(){handler.removeCallbacks(tick);lock?.let{if(it.isHeld)it.release()};super.onDestroy()}
}
class OfflineActivity:Activity(){
    private lateinit var video:VideoView
    private var position=0
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        val box=FrameLayout(this)
        video=VideoView(this)
        box.addView(video,FrameLayout.LayoutParams(-1,-1,android.view.Gravity.CENTER))
        setContentView(box)
        video.setMediaController(MediaController(this).apply{setAnchorView(video)})
        video.setOnErrorListener{_,_,_->Toast.makeText(this,"无法打开视频，请检查文件和目录权限",Toast.LENGTH_LONG).show();finish();true}
        video.setVideoURI(Uri.parse(intent.getStringExtra("uri")!!))
    }
    override fun onPause(){position=video.currentPosition;video.pause();super.onPause()}
    override fun onResume(){super.onResume();if(position>0)video.seekTo(position);video.start()}
}
