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
    private class ActiveSlot(val job:JSONObject,val transfer:JobTransfer,@Volatile var message:String="正在连接…")
    private val activeSlots=mutableListOf<ActiveSlot>()
    // Stopped workers own their directories until they actually exit, even on
    // an immediate pause/resume, cancel or source change.
    private val retiring=mutableSetOf<String>()
    private var enabledSites=setOf("ph")
    private var maxConcurrent=2
    private var active:JSONObject?=null
    private var transfer:JobTransfer?=null
    private var paused=true
    private var probing=false
    private var key=""
    private var keySite="ph"
    private var ytDlp=false
    private var heights=JSONArray()
    @Volatile var message="就绪"
    @Volatile var working=false
    private val executor=Executors.newFixedThreadPool(3)
    private var currentService:DownloadService?=null
    private fun supports(site:String,id:String)=MediaPolicy.native(site,id)||((site=="jable"||site=="missav")&&JavFeed.validId(site,id))||YtTransfer.supports(site,id)
    private fun enabled(job:JSONObject)=job.optString("site") in enabledSites
    private fun makeTransfer(c:Context,job:JSONObject,report:(String)->Unit):JobTransfer{
        val site=job.getString("site")
        val id=job.getString("id")
        return if(MediaPolicy.native(site,id))PhTransfer(id,report)
               else if(site=="jable"||site=="missav")JavTransfer(site,id,report)
               else YtTransfer(c.applicationContext,site,id,report)
    }
    private fun validToken(value:String)=runCatching{UUID.fromString(value).toString()==value}.getOrDefault(false)
    private fun validLimit(limit:String)=limit=="best"||limit.toIntOrNull() in 1..8640
    @Synchronized private fun init(c:Context){
        if(rev.isNotEmpty())return
        ytDlp=YtRuntime.available(c)
        root=File(c.filesDir,"offline").apply{mkdirs()}
        store=StateStore(c.filesDir,"downloads.bin")
        val record=store.access(null)
        val data=record.getJSONObject("data")
        tree=data.optString("tree")
        fun restore(name:String,list:MutableList<JSONObject>){
            val rows=data.optJSONArray(name)?:return
            for(i in 0 until rows.length()){
                val row=rows.getJSONObject(i)
                if(!row.has("site"))row.put("site","ph")
                list.add(row)
            }
        }
        restore("queue",queue);restore("failed",failed);restore("files",files)
        rev=record.getString("revision")
        val unsupported=queue.filterNot{supports(it.optString("site"),it.optString("id"))&&
            validToken(it.optString("token"))&&validLimit(it.optString("limit"))}
        queue.removeAll(unsupported.toSet())
        unsupported.forEach{failed.add(it.put("reason","来源或视频编号不支持下载"))}
    }
    private fun save(){
        val data=JSONObject().put("tree",tree).put("files",JSONArray(files)).put("failed",JSONArray(failed)).put("queue",JSONArray(queue))
        rev=store.access(JSONObject().put("revision",rev).put("body",data.toString())).getString("revision")
    }
    private fun folder()=if(tree.isEmpty())"应用内离线目录 · 卸载时删除" else Docs.getTreeDocumentId(Uri.parse(tree))
    @Synchronized fun setFolder(c:Context,uri:Uri?){
        init(c);tree=uri?.toString()?:"";save()
    }
    private fun dir(job:JSONObject):File{
        val token=job.getString("token")
        require(validToken(token)){"无效的任务标识"}
        return File(root,token)
    }
    private fun retire(slot:ActiveSlot){
        activeSlots.remove(slot)
        retiring.add(slot.job.getString("token"))
        slot.transfer.stop()
    }
    private fun cancelProbe(){
        transfer?.stop()
        transfer=null;active=null;probing=false
    }
    private fun updateSites(value:String){
        val next=value.split(',').filter{it=="ph"||it=="eporner"||it=="xv"||it=="jable"||it=="missav"}.toSet()
        if(next==enabledSites)return
        enabledSites=next
        if(active?.let{!enabled(it)}==true){cancelProbe();message="来源已停用，检测已停止"}
        if(keySite !in next){key="";heights=JSONArray()}
        activeSlots.filterNot{enabled(it.job)}.forEach(::retire)
        if(queue.isNotEmpty()&&queue.none(::enabled)){
            paused=true
            message="任务所属站点已停用，重新启用后可继续"
        }
        currentService?.let{dispatchNext(it)}
    }
    private fun status():JSONObject{
        val activeJobs=activeSlots.map{it.job}.toSet()
        val waiting=queue.filter{it !in activeJobs && it!==active}
        val primary=activeSlots.firstOrNull()?.job?:active
        val activesArr=JSONArray()
        for(s in activeSlots){
            activesArr.put(JSONObject().put("site",s.job.getString("site")).put("id",s.job.getString("id")).put("limit",s.job.getString("limit"))
                .put("token",s.job.getString("token")).put("title",s.job.optString("title"))
                .put("private",s.job.optBoolean("private"))
                .put("phase","download").put("message",s.message))
        }
        val summaryMsg=if(activeSlots.size>1)"同时下载 ${activeSlots.size} 个任务 · ${activeSlots[0].message}" else activeSlots.firstOrNull()?.message?:message
        return JSONObject().put("engine",true).put("ytDlp",ytDlp).put("canInstall",false).put("folder",folder())
            .put("busy",activeSlots.isNotEmpty()||active!=null||(!paused&&queue.any(::enabled))).put("paused",paused&&queue.isNotEmpty()).put("message",summaryMsg)
            .put("phase",if(probing)"probe" else if(activeSlots.isNotEmpty()||active!=null)"download" else "idle")
            .put("active",primary).put("actives",activesArr).put("concurrency",maxConcurrent).put("pending",JSONArray(waiting)).put("failed",JSONArray(failed))
            .put("keySite",keySite).put("key",key).put("heights",heights).put("files",JSONArray(files.map{
                JSONObject().put("site",it.getString("site")).put("id",it.optString("id")).put("name",it.getString("name")).put("size",it.getLong("size")).put("token",it.getString("token")).put("private",it.optBoolean("private"))
            }))
    }
    @Synchronized fun request(c:Context,a:JSONObject):JSONObject{
        init(c)
        val op=a.optString("op")
        val token=a.optString("token")
        if(a.has("enabledSites")&&op in listOf("sites","start","probe","resume"))updateSites(a.optString("enabledSites"))
        when(op){
            "location","status","sites"->Unit
            "concurrency"->{
                val n=a.optString("value").toIntOrNull()
                if(n!=null&&n in 1..3){maxConcurrent=n;if(!paused&&queue.isNotEmpty())currentService?.let{dispatchNext(it)}}
            }
            "resetFolder"->setFolder(c,null)
            "play","delete"->{
                val file=files.find{it.optString("token")==token}?:return failure("文件不存在")
                val uri=Uri.parse(file.getString("uri"))
                if(op=="play"){
                    c.startActivity(Intent(c,OfflineActivity::class.java)
                        .putExtra("uri",uri.toString())
                        .putExtra("token",token)
                        .putExtra("title",file.optString("name"))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }else{
                    deleteOne(c,file)
                    save()
                }
            }
            "deleteMany"->{
                val tokens=a.optString("tokens").split(",").map{it.trim()}.filter{it.isNotEmpty()}.toSet()
                val targets=files.filter{it.optString("token") in tokens}
                for(f in targets)deleteOne(c,f)
                save()
            }
            "start","probe"->{
                val id=a.optString("id")
                val site=if(a.has("site"))a.optString("site") else "ph"
                if(!supports(site,id))return failure("来源或视频编号不支持下载")
                if(site !in enabledSites)return failure("来源已停用")
                if(site!="ph"&&site!="jable"&&site!="missav"&&!ytDlp)return failure("当前设备无法使用 yt-dlp 下载引擎")
                val limit=a.optString("quality","best")
                if(!validLimit(limit))return failure("视频编号或清晰度无效")
                val job=JSONObject().put("site",site).put("id",id).put("limit",limit).put("token",UUID.randomUUID().toString())
                val privateJob=a.optString("private")=="1"||a.optBoolean("private")
                job.put("private",privateJob)
                if(op=="probe"){
                    if(active!=null||working)return failure("当前有任务正在执行")
                    active=job;probing=true;message="检测中…";key="";keySite=site;heights=JSONArray()
                    val task=makeTransfer(c,job){s->synchronized(this){if(active===job)message=s}}
                    transfer=task
                    executor.execute{
                        val temp=dir(job)
                        val result=runCatching{task.heights(temp)}
                        temp.deleteRecursively()
                        synchronized(this){
                            if(active===job){
                                key=id;heights=JSONArray(result.getOrDefault(emptyList()))
                                message=result.fold({if(it.isEmpty())"视频未标注清晰度" else "可用清晰度："+it.joinToString(" / ")+"p"},{reason(it)})
                                active=null;transfer=null;probing=false
                            }
                        }
                    }
                }else{
                    if(probing)return failure("请等待清晰度检测完成")
                    if(queue.any{it.optString("site")==site&&it.optString("id")==id})return failure("该视频已在队列中")
                    val retry=failed.find{it.optString("site")==site&&it.optString("id")==id}
                    if(retry==null&&queue.size+failed.size>=300)return failure("请先移除部分任务")
                    if(retry!=null){
                        if(validToken(retry.optString("token")))job.put("token",retry.getString("token"))
                        failed.remove(retry)
                    }
                    val hidden=privateJob||retry?.optBoolean("private")==true
                    val title=if(hidden)"本地视频" else a.optString("title").ifBlank{id}.take(180)
                    job.put("private",hidden).put("title",title).put("tree",tree)
                    val startNow=!paused||queue.none(::enabled)
                    queue.add(job);save()
                    if(startNow)launch(c)
                }
            }
            "pause","cancel"->{
                if(op=="pause"){
                    if(activeSlots.isEmpty()&&active==null)return failure("任务已变化，请刷新")
                    paused=true
                    activeSlots.toList().forEach(::retire)
                    cancelProbe()
                    message="已暂停";save()
                }else{
                    val slot=activeSlots.find{it.job.optString("token")==token}
                    if(slot!=null){
                        retire(slot)
                        queue.remove(slot.job)
                        message="已取消";save()
                        currentService?.let{dispatchNext(it)}
                    }else{
                        val job=active
                        if(job==null||job.optString("token")!=token)return failure("任务已变化，请刷新")
                        cancelProbe()
                        message="已取消";save()
                    }
                }
            }
            "remove","clear"->{
                val activeJobs=activeSlots.map{it.job}.toSet()
                val remove=if(op=="clear")queue.filter{it !in activeJobs && it!==active} else (queue+failed).filter{it !in activeJobs && it!==active&&it.optString("token")==token}
                queue.removeAll(remove);failed.removeAll(remove);save()
                val cleanup=remove.filter{validToken(it.optString("token"))&&it.optString("token") !in retiring}
                executor.execute{cleanup.forEach{dir(it).deleteRecursively()}}
            }
            "resume"->if(queue.isNotEmpty()){
                if(queue.none(::enabled))return failure("请先启用暂停任务所属的来源")
                if(probing)return failure("请等待清晰度检测完成")
                launch(c)
            }
            else->return failure("不支持此操作")
        }
        return status()
    }
    private fun launch(c:Context){
        paused=false
        if(!working){
            try{c.startForegroundService(Intent(c,DownloadService::class.java))}
            catch(e:Exception){paused=true;throw e}
        }else currentService?.let{dispatchNext(it)}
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
        if(currentService!==service)return
        if(paused||queue.none(::enabled)){
            if(queue.isNotEmpty())paused=true
            if(activeSlots.isEmpty()&&retiring.isEmpty()){working=false;currentService=null;service.finishJobs()}
            return
        }
        while(!paused&&activeSlots.size<maxConcurrent){
            val job=queue.firstOrNull{enabled(it)&&it.optString("token") !in retiring&&activeSlots.none{s->s.job===it}}?:break
            lateinit var slot:ActiveSlot
            val task=makeTransfer(service,job){msg->
                synchronized(this){
                    if(slot in activeSlots){
                        slot.message=msg
                        message=if(activeSlots.size>1)"同时下载 ${activeSlots.size} 个任务 · $msg" else msg
                    }
                }
            }
            slot=ActiveSlot(job,task)
            activeSlots.add(slot)
            executor.execute{runSlot(service,slot)}
        }
    }
    private fun runSlot(service:DownloadService,slot:ActiveSlot){
        val job=slot.job;val task=slot.transfer
        val temp=dir(job).apply{mkdirs()}
        try{
            task.checkActive()
            val video=task.download(temp,job.getString("limit"))
            task.checkActive()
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
                    val doneTitle=job.getString("title")
                    files.add(0,JSONObject().put("site",job.getString("site")).put("id",job.getString("id")).put("token",job.getString("token")).put("uri",uri.toString()).put("private",job.optBoolean("private"))
                        .put("name",doneTitle).put("size",length))
                    queue.remove(job);message="下载完成";temp.deleteRecursively()
                    service.notifyComplete(if(job.optBoolean("private"))"" else doneTitle)
                }else if(uri.scheme=="content")runCatching{Docs.deleteDocument(service.contentResolver,uri)}
                else if(job !in queue||!File(root,name).renameTo(video))File(root,name).delete()
            }
        }catch(e:Exception){
            val retryable=e !is java.io.InterruptedIOException&&e !is SecurityException&&e !is IllegalArgumentException&&e !is IllegalStateException
            val retries=job.optInt("retries",0)
            var willRetry=false
            synchronized(this){
                if(activeSlots.contains(slot)){
                    if(retryable&&!paused&&retries<2){
                        job.put("retries",retries+1)
                        message="网络波动，正在自动重试 (${retries+1}/2)…"
                        willRetry=true
                    }else{
                        message=reason(e);queue.remove(job);failed.add(job.put("reason",message))
                    }
                }
            }
            if(willRetry)runCatching{Thread.sleep(2000L*(retries+1))}
        }finally{
            synchronized(this){
                activeSlots.remove(slot)
                if(retiring.remove(job.getString("token"))&&job !in queue)temp.deleteRecursively()
                runCatching{save()}.onFailure{paused=true;message="任务保存失败，请检查可用空间"}
                currentService?.let{dispatchNext(it)}
            }
        }
    }
    @Synchronized fun playlist():List<JSONObject> = files.toList()
    @Synchronized fun timeout(){
        paused=true;activeSlots.toList().forEach(::retire);cancelProbe()
        working=false;currentService=null
    }
    private fun deleteOne(c:Context,file:JSONObject){
        val token=file.optString("token")
        val uri=Uri.parse(file.getString("uri"))
        if(uri.scheme=="content"){
            runCatching{Docs.deleteDocument(c.contentResolver,uri)}
        }else{
            runCatching{File(root,"$token.mp4").delete()}
        }
        runCatching{File(File(c.cacheDir,"offline-thumbs"),"$token.jpg").delete()}
        c.getSharedPreferences("pgo_offline_pos",0).edit().remove(token).apply()
        files.remove(file)
    }
    fun thumbnail(c:Context,token:String):android.webkit.WebResourceResponse{
        val empty=android.webkit.WebResourceResponse("text/plain",null,404,"Not Found",emptyMap(),ByteArray(0).inputStream())
        if(!token.matches(Regex("[a-fA-F0-9-]{8,64}")))return empty
        val cacheDir=File(c.cacheDir,"offline-thumbs").apply{mkdirs()}
        val img=File(cacheDir,"$token.jpg")
        if(img.isFile&&img.length()>0){
            return android.webkit.WebResourceResponse("image/jpeg",null,200,"OK",mapOf("Cache-Control" to "private, max-age=86400"),img.inputStream())
        }
        val uriStr=synchronized(this){init(c);files.find{it.optString("token")==token}?.optString("uri")}?:return empty
        val retriever=android.media.MediaMetadataRetriever()
        return try{
            val uri=Uri.parse(uriStr)
            if(uri.scheme=="content")retriever.setDataSource(c,uri) else retriever.setDataSource(uri.path)
            val bmp=retriever.getFrameAtTime(2000000L,android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC)?:retriever.frameAtTime?:return empty
            val scale=minOf(1f,320f/bmp.width.coerceAtLeast(1))
            val small=if(scale<1f)android.graphics.Bitmap.createScaledBitmap(bmp,(bmp.width*scale).toInt().coerceAtLeast(1),(bmp.height*scale).toInt().coerceAtLeast(1),true) else bmp
            val out=java.io.ByteArrayOutputStream()
            small.compress(android.graphics.Bitmap.CompressFormat.JPEG,78,out)
            val bytes=out.toByteArray()
            runCatching{img.writeBytes(bytes)}
            if(small!==bmp)small.recycle()
            bmp.recycle()
            android.webkit.WebResourceResponse("image/jpeg",null,200,"OK",mapOf("Cache-Control" to "private, max-age=86400"),bytes.inputStream())
        }catch(_:Exception){empty}
        finally{runCatching{retriever.release()}}
    }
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
    fun notifyComplete(title:String){
        handler.post{
            val intent=PendingIntent.getActivity(this,1,Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE)
            val n=Notification.Builder(this,"offline").setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("下载完成").setContentText(title.ifBlank{"离线视频已保存"}).setContentIntent(intent)
                .setAutoCancel(true).build()
            manager.notify((System.currentTimeMillis()%10000).toInt()+100,n)
        }
    }
    fun finishJobs(){handler.post{if(!Downloads.working){stopForeground(STOP_FOREGROUND_REMOVE);stopSelf()}}}
    override fun onTimeout(startId:Int,fgsType:Int){Downloads.timeout();stopSelf()}
    override fun onDestroy(){handler.removeCallbacks(tick);lock?.let{if(it.isHeld)it.release()};super.onDestroy()}
}
class OfflineActivity:Activity(){
    private val handler=Handler(Looper.getMainLooper())
    private var player:androidx.media3.exoplayer.ExoPlayer?=null
    private lateinit var box:FrameLayout
    private lateinit var screen:android.view.TextureView
    private lateinit var bar:LinearLayout
    private lateinit var topBar:LinearLayout
    private lateinit var seek:SeekBar
    private lateinit var clock:TextView
    private lateinit var toggle:TextView
    private lateinit var speedBtn:TextView
    private lateinit var fullBtn:TextView
    private lateinit var hint:TextView
    private lateinit var titleView:TextView
    private var token=""
    private var playlist=listOf<JSONObject>()
    private var playIndex=-1
    private var rate=1f
    private var ratio=16f/9
    private var landscape=false
    private var inPip=false
    private var seeking=false
    private var holding=false
    private var seekTarget=-1L
    private val hide=Runnable{controls(false)}
    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private fun lbl(s:String)=TextView(this).apply{
        text=s;setTextColor(android.graphics.Color.WHITE);textSize=13f;gravity=android.view.Gravity.CENTER;setPadding(dp(10),dp(6),dp(10),dp(6))
    }
    private fun showHint(s:String){hint.text=s;hint.visibility=if(s.isEmpty()||inPip)android.view.View.GONE else android.view.View.VISIBLE}
    private fun time(ms:Long):String{val s=ms.coerceAtLeast(0)/1000;return "%02d:%02d".format(s/60,s%60)}
    private fun controls(show:Boolean){
        val vis=if(show&&!inPip)android.view.View.VISIBLE else android.view.View.GONE
        bar.visibility=vis;topBar.visibility=vis
        handler.removeCallbacks(hide)
        if(show&&!inPip&&!seeking)handler.postDelayed(hide,3500)
    }
    private fun resize(){
        val w=box.width;val h=box.height;if(w<=0||h<=0)return
        val vw=minOf(w,(h*ratio).toInt());val vh=minOf(h,(w/ratio).toInt())
        if(screen.width!=vw||screen.height!=vh)screen.layoutParams=FrameLayout.LayoutParams(vw,vh,android.view.Gravity.CENTER)
    }
    private fun savePos(){
        val p=player?:return
        if(token.isEmpty()||p.duration<=0)return
        val pos=if(p.playbackState==androidx.media3.common.Player.STATE_ENDED||p.currentPosition>=p.duration-4000)0L else p.currentPosition
        getSharedPreferences("pgo_offline_pos",0).edit().putLong(token,pos).apply()
    }
    private val tick=object:Runnable{
        override fun run(){
            val p=player?:return
            val d=p.duration
            if(!seeking&&d>0){
                seek.progress=(1000*p.currentPosition/d).toInt()
                clock.text=time(p.currentPosition)+" / "+time(d)
            }
            toggle.text=if(p.playWhenReady&&p.playbackState!=androidx.media3.common.Player.STATE_ENDED)"暂停" else "播放"
            box.keepScreenOn=p.isPlaying
            handler.postDelayed(this,400)
        }
    }
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        token=intent.getStringExtra("token")?:""
        val title=intent.getStringExtra("title")?:"离线播放"
        val uriStr=intent.getStringExtra("uri")?:run{finish();return}
        box=FrameLayout(this).apply{setBackgroundColor(android.graphics.Color.BLACK)}
        screen=android.view.TextureView(this)
        hint=lbl("").apply{setBackgroundColor(0xa5101115.toInt());visibility=android.view.View.GONE}
        topBar=LinearLayout(this).apply{gravity=android.view.Gravity.CENTER_VERTICAL;setBackgroundColor(0xb0121319.toInt());setPadding(dp(8),dp(8),dp(8),dp(8))}
        val back=lbl("‹ 返回").apply{setOnClickListener{finish()}}
        titleView=lbl(title).apply{maxLines=1;ellipsize=android.text.TextUtils.TruncateAt.END;gravity=android.view.Gravity.START}
        speedBtn=lbl("1×")
        val pipBtn=lbl("画中画")
        topBar.addView(back)
        topBar.addView(titleView,LinearLayout.LayoutParams(0,-2,1f))
        topBar.addView(speedBtn)
        if(packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_PICTURE_IN_PICTURE))topBar.addView(pipBtn)
        bar=LinearLayout(this).apply{gravity=android.view.Gravity.CENTER_VERTICAL;setBackgroundColor(0xb0121319.toInt());setPadding(dp(6),dp(6),dp(6),dp(6))}
        playlist=Downloads.playlist()
        playIndex=playlist.indexOfFirst{it.optString("token")==token}
        val prevBtn=lbl("⏮")
        toggle=lbl("暂停")
        val nextBtn=lbl("⏭")
        seek=SeekBar(this).apply{max=1000;progressTintList=android.content.res.ColorStateList.valueOf(0xffffad59.toInt())}
        clock=lbl("00:00")
        fullBtn=lbl("横屏")
        if(playlist.size>1)bar.addView(prevBtn)
        bar.addView(toggle)
        if(playlist.size>1)bar.addView(nextBtn)
        bar.addView(seek,LinearLayout.LayoutParams(0,-2,1f));bar.addView(clock);bar.addView(fullBtn)
        box.addView(screen,FrameLayout.LayoutParams(-1,-1,android.view.Gravity.CENTER))
        box.addView(hint,FrameLayout.LayoutParams(-2,-2,android.view.Gravity.CENTER))
        box.addView(topBar,FrameLayout.LayoutParams(-1,-2,android.view.Gravity.TOP))
        box.addView(bar,FrameLayout.LayoutParams(-1,-2,android.view.Gravity.BOTTOM))
        box.addOnLayoutChangeListener{_,_,_,_,_,_,_,_,_->resize()}
        setContentView(box)

        fun openOfflineIndex(idx:Int){
            if(idx<0||idx>=playlist.size)return
            savePos()
            playIndex=idx
            val item=playlist[idx]
            token=item.optString("token")
            titleView.text=item.optString("name","离线播放")
            val nextUri=item.optString("uri")
            val savedPos=if(token.isNotEmpty())getSharedPreferences("pgo_offline_pos",0).getLong(token,0L) else 0L
            player?.let{p->
                p.setMediaItem(androidx.media3.common.MediaItem.fromUri(Uri.parse(nextUri)))
                if(savedPos>2000)p.seekTo(savedPos)
                p.prepare();p.playWhenReady=true
            }
            showHint("离线连播 (${idx+1}/${playlist.size})")
            handler.postDelayed({showHint("")},1100)
        }
        prevBtn.setOnClickListener{controls(true);if(playIndex>0)openOfflineIndex(playIndex-1) else showHint("已是第一部")}
        nextBtn.setOnClickListener{controls(true);if(playIndex+1<playlist.size)openOfflineIndex(playIndex+1) else showHint("已是最后一部")}
        val gestures=android.view.GestureDetector(this,object:android.view.GestureDetector.SimpleOnGestureListener(){
            override fun onDown(e:android.view.MotionEvent):Boolean{seekTarget=-1;return true}
            override fun onSingleTapConfirmed(e:android.view.MotionEvent):Boolean{controls(bar.visibility!=android.view.View.VISIBLE);return true}
            override fun onDoubleTap(e:android.view.MotionEvent):Boolean{player?.let{it.playWhenReady=!it.playWhenReady};return true}
            override fun onFling(e1:android.view.MotionEvent?,e2:android.view.MotionEvent,vx:Float,vy:Float):Boolean{
                if(landscape||inPip||playlist.size<=1||e1==null)return false
                val dx=e2.x-e1.x;val dy=e2.y-e1.y
                if(kotlin.math.abs(dy)>kotlin.math.abs(dx)&&kotlin.math.abs(dy)>dp(56)){
                    if(dy<0&&playIndex+1<playlist.size)openOfflineIndex(playIndex+1)
                    else if(dy>0&&playIndex>0)openOfflineIndex(playIndex-1)
                    return true
                }
                return false
            }
            override fun onLongPress(e:android.view.MotionEvent){if(player?.isPlaying==true){holding=true;player?.setPlaybackSpeed(2f);showHint("2× 快进中")}}
            override fun onScroll(s:android.view.MotionEvent?,e:android.view.MotionEvent,dx:Float,dy:Float):Boolean{
                val p=player?:return false
                if(s==null||holding||p.duration<=0)return false
                val x=e.x-s.x
                if(kotlin.math.abs(x)<kotlin.math.abs(e.y-s.y))return false
                seekTarget=(p.currentPosition+(x/box.width.coerceAtLeast(1)*minOf(120000L,p.duration)).toLong()).coerceIn(0,p.duration)
                showHint(time(seekTarget)+" / "+time(p.duration))
                return true
            }
        })
        box.setOnTouchListener{_,ev->
            gestures.onTouchEvent(ev)
            if(ev.actionMasked==android.view.MotionEvent.ACTION_UP||ev.actionMasked==android.view.MotionEvent.ACTION_CANCEL){
                if(holding)player?.setPlaybackSpeed(rate)
                if(seekTarget>=0&&ev.actionMasked==android.view.MotionEvent.ACTION_UP)player?.seekTo(seekTarget)
                holding=false;seekTarget=-1;showHint("")
            }
            true
        }
        toggle.setOnClickListener{controls(true);player?.let{if(it.playbackState==androidx.media3.common.Player.STATE_ENDED){it.seekTo(0);it.play()}else it.playWhenReady=!it.playWhenReady}}
        speedBtn.setOnClickListener{
            controls(true)
            val rates=listOf(0.5f,0.75f,1f,1.25f,1.5f,2f)
            AlertDialog.Builder(this).setItems(rates.map{"$it×"}.toTypedArray()){_,i->rate=rates[i];speedBtn.text="$rate×";player?.setPlaybackSpeed(rate)}.show()
        }
        fullBtn.setOnClickListener{
            landscape=!landscape;fullBtn.text=if(landscape)"竖屏" else "横屏"
            requestedOrientation=if(landscape)android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            controls(true)
        }
        pipBtn.setOnClickListener{
            val params=PictureInPictureParams.Builder().setAspectRatio(android.util.Rational(16,9)).build()
            runCatching{enterPictureInPictureMode(params)}
        }
        seek.setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener{
            override fun onStartTrackingTouch(s:SeekBar){seeking=true;controls(true)}
            override fun onProgressChanged(s:SeekBar,v:Int,user:Boolean){if(user)clock.text=time((player?.duration?:0)*v/1000)}
            override fun onStopTrackingTouch(s:SeekBar){player?.let{if(it.duration>0)it.seekTo(it.duration*s.progress/1000)};seeking=false;controls(true)}
        })

        val saved=if(token.isNotEmpty())getSharedPreferences("pgo_offline_pos",0).getLong(token,0L) else 0L
        player=androidx.media3.exoplayer.ExoPlayer.Builder(this).build().also{p->
            p.setVideoTextureView(screen)
            p.setAudioAttributes(androidx.media3.common.AudioAttributes.DEFAULT,true)
            p.setHandleAudioBecomingNoisy(true)
            p.addListener(object:androidx.media3.common.Player.Listener{
                override fun onVideoSizeChanged(size:androidx.media3.common.VideoSize){
                    if(size.width>0&&size.height>0){ratio=size.width*size.pixelWidthHeightRatio/size.height;resize()}
                }
                override fun onPlaybackStateChanged(state:Int){
                    if(state==androidx.media3.common.Player.STATE_ENDED){
                        savePos()
                        if(playIndex>=0&&playIndex+1<playlist.size)openOfflineIndex(playIndex+1)
                        else controls(true)
                    }
                }
                override fun onPlayerError(error:androidx.media3.common.PlaybackException){
                    Toast.makeText(this@OfflineActivity,"无法打开离线视频，请检查文件和目录权限",Toast.LENGTH_LONG).show();finish()
                }
            })
            p.setMediaItem(androidx.media3.common.MediaItem.fromUri(Uri.parse(uriStr)))
            if(saved>2000)p.seekTo(saved)
            p.prepare();p.playWhenReady=true
        }
        controls(true);handler.post(tick)
    }
    override fun onPictureInPictureModeChanged(pip:Boolean,config:android.content.res.Configuration){
        super.onPictureInPictureModeChanged(pip,config);inPip=pip;controls(!pip)
    }
    override fun onPause(){savePos();if(!inPip)player?.pause();super.onPause()}
    override fun onDestroy(){savePos();handler.removeCallbacksAndMessages(null);player?.release();player=null;super.onDestroy()}
}
