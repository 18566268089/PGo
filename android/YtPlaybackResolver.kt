package app.pgo.mobile

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException
import java.io.InterruptedIOException
import java.net.URI
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit.MILLISECONDS
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/** One private pipe for playback metadata. Media bytes never pass through Python. */
internal class YtPlaybackResolver(context:Context) {
    companion object {
        const val USER_AGENT="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"
        private const val TTL_MS=60_000L
        private const val IDLE_MS=60_000L
        private const val MAX_KEYS=12
        private const val POLL_MS=60L
    }
    private val app=context.applicationContext
    private data class Key(val site:String,val id:String)
    private data class Entry(val sources:List<Source>,val time:Long)
    private val cache=LinkedHashMap<Key,Entry>(MAX_KEYS,0.75f,true)
    private val trace=ThreadLocal<String>()
    private val foreground=AtomicReference<Key?>()
    private val serial=ReentrantLock(true)
    private val maintenance=ScheduledThreadPoolExecutor(1).apply{
        removeOnCancelPolicy=true
    }
    @Volatile private var epoch=0L
    @Volatile private var destroyed=false
    private var priming=false
    private var idle:ScheduledFuture<*>?=null
    // Only the owner of serial can touch the child, including closing its pipes.
    private var child:Worker?=null

    private class Worker(val process:Process,val epoch:Long,val privateMode:Boolean) {
        val lines=ArrayBlockingQueue<String>(2)
        init {
            // Polling a queue keeps the caller cancellable while the child is on the network.
            Thread({
                try {
                    process.inputStream.bufferedReader(Charsets.UTF_8).use { reader->
                        while(true){
                            val line=reader.readLine()?:break
                            if(line.length !in 2..65536||!lines.offer(line))break
                        }
                    }
                }catch(_:IOException){}finally{lines.offer("")}
            },"PGo-resolver-output").apply{isDaemon=true;start()}
        }
    }
    private fun stop(){
        val old=child?:return
        if(old.process.isAlive)old.process.destroyForcibly()
        runCatching{old.process.outputStream.close()}
        if(old.process.isAlive)runCatching{old.process.waitFor(250L,MILLISECONDS)}
        child=null
    }
    private fun valid(version:Long)=!destroyed&&version==epoch
    private fun checkLive(live:()->Boolean){
        if(!live())throw InterruptedIOException("YT-cancel")
    }
    private fun receive(w:Worker,timeout:Long,live:()->Boolean):JSONObject {
        val end=SystemClock.elapsedRealtime()+timeout
        while(true){
            checkLive(live)
            if(SystemClock.elapsedRealtime()>=end)throw IOException("YT-timeout")
            val line=w.lines.poll(POLL_MS,MILLISECONDS)?:continue
            if(line.isEmpty())throw IOException("YT-exit")
            return JSONObject(line)
        }
    }
    private fun worker(version:Long,privateMode:Boolean,live:()->Boolean):Worker {
        child?.let{
            if(it.epoch==version&&it.privateMode==privateMode&&it.process.isAlive)return it
            stop()
        }
        checkLive(live)
        val pb=YtRuntime.playback(app)
        checkLive(live)
        val w=Worker(pb.start(),version,privateMode)
        child=w
        check(receive(w,12_000L,live).getString("state")=="ready")
        return w
    }
    @Synchronized private fun expireLater(){
        if(destroyed)return
        idle?.cancel(false)
        idle=maintenance.schedule({
            serial.withLock{
                val expired=synchronized(this){
                    // A timer that was already waiting for the lock may have been replaced.
                    if((idle?.getDelay(MILLISECONDS)?:0L)>0L)return@synchronized false
                    cache.clear()
                    true
                }
                if(expired)stop()
            }
        },IDLE_MS,MILLISECONDS)
    }
    @Synchronized fun prime(){
        if(priming||destroyed||serial.isLocked)return
        priming=true
        val version=epoch
        maintenance.execute{
            try{
                serial.withLock{
                    if(!valid(version)||child?.process?.isAlive==true)return@withLock
                    try{worker(version,false){valid(version)};expireLater()}
                    catch(_:Exception){stop()}
                }
            }finally{synchronized(this){priming=false}}
        }
    }
    fun lastTrace():String=trace.get()?:""
    @Synchronized private fun cached(key:Key,version:Long):List<Source>?{
        if(!valid(version))return null
        val entry=cache[key]?:return null
        if(SystemClock.elapsedRealtime()-entry.time>=TTL_MS){
            cache.remove(key)
            return null
        }
        trace.set("CACHE")
        return entry.sources
    }
    @Synchronized fun invalidate(site:String,id:String){cache.remove(Key(site,id))}
    @Synchronized fun clear(){
        if(destroyed)return
        epoch++
        cache.clear()
        idle?.cancel(false)
        maintenance.execute{
            serial.withLock{if(child?.epoch!=epoch)stop()}
        }
    }
    @Synchronized fun destroy(){
        if(destroyed)return
        clear()
        destroyed=true
        maintenance.shutdown()
    }

    private fun formats(site:String,reply:JSONObject):List<Source>{
        check(reply.getString("state")=="done"&&reply.getString("userAgent")==USER_AGENT)
        val rows=reply.getJSONArray("formats")
        check(rows.length() in 1..12)
        return List(rows.length()){idx->
            val row=rows.getJSONObject(idx)
            val text=row.getString("url")
            check(text.length in 1..4096&&text.startsWith("https://")&&text.none{it<=' '||it=='\\'})
            val url=URI(text).toURL()
            val height=row.getInt("height")
            check(MediaPolicy.allowed(site,url)&&height in 0..8640)
            Source(url,height,row.optBoolean("hls",false))
        }
    }

    /** Blocking, called from the player or preload worker. Never throw a raw URL or child output. */
    fun resolve(site:String,id:String,privateMode:Boolean,refresh:Boolean,preload:Boolean,active:()->Boolean):List<Source>{
        require(site in setOf("eporner","xv")&&MediaPolicy.playback(site,id)){"YT-id"}
        val key=Key(site,id)
        val version=epoch
        trace.set("")
        fun live()=valid(version)&&active()&&(!preload||(!privateMode&&foreground.get().let{it==null||it==key}))
        checkLive(::live)
        // A hit needs no I/O. Leave any unrelated prefetch in flight.
        if(!privateMode&&!refresh)cached(key,version)?.let{return it}
        if(!preload)foreground.set(key)
        try{
            while(!serial.tryLock(POLL_MS,MILLISECONDS))checkLive(::live)
            try{
                checkLive(::live)
                synchronized(this){
                    if(!valid(version))throw InterruptedIOException("YT-cancel")
                    if(privateMode)cache.clear() else if(refresh)cache.remove(key)
                    else cached(key,version)?.let{return it}
                }
                val warm=child?.let{it.epoch==version&&it.privateMode==privateMode&&it.process.isAlive}==true
                trace.set(if(warm)"WARM" else "COLD")
                val reply=try{
                    val w=worker(version,privateMode,::live)
                    checkLive(::live)
                    val request=JSONObject().put("site",site).put("id",id)
                    w.process.outputStream.apply{write((request.toString()+"\n").toByteArray());flush()}
                    receive(w,if(preload)8_000L else 18_000L,::live)
                }catch(e:Exception){
                    // An unanswered request makes the pipe unsafe for the next item.
                    stop()
                    if(e is InterruptedIOException||e is InterruptedException)throw InterruptedIOException("YT-cancel")
                    if(e is IOException&&e.message=="YT-timeout")throw IOException("YT-timeout")
                    throw IllegalStateException("YT-runtime")
                }finally{
                    if(privateMode)stop() else expireLater()
                }
                checkLive(::live)
                if(reply.optString("state")=="error"){
                    when(val code=reply.optString("code")){
                        "network"->throw IOException("YT-network")
                        "invalid","unsupported","format","blocked","unavailable"->error("YT-$code")
                        else->error("YT-runtime")
                    }
                }
                val sources=try{formats(site,reply)}catch(_:Exception){stop();error("YT-protocol")}
                synchronized(this){
                    checkLive(::live)
                    if(!privateMode){
                        cache[key]=Entry(sources,SystemClock.elapsedRealtime())
                        if(cache.size>MAX_KEYS)cache.remove(cache.keys.first())
                    }
                }
                return sources
            }finally{serial.unlock()}
        }catch(_:InterruptedException){
            throw InterruptedIOException("YT-cancel")
        }finally{if(!preload)foreground.compareAndSet(key,null)}
    }
}
