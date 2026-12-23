package app.pgo.mobile

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.SystemClock
import org.json.JSONObject
import java.io.DataInputStream
import java.io.File
import java.io.IOException
import java.io.InterruptedIOException
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

// Download policy is independent from native playback. Keep the original PH
// resolver (including its redirect and segment checks) isolated from yt-dlp.
internal interface JobTransfer {
    fun stop()
    fun checkActive()
    fun heights(dir:File):List<Int>
    fun download(dir:File,limit:String):File
}

internal class PhTransfer(id:String,report:(String)->Unit):JobTransfer {
    private val task=Transfer(id,"ph",report)
    override fun stop()=task.stop()
    override fun checkActive()=task.checkActive()
    override fun heights(dir:File)=task.sources().map{it.height}.filter{it>0}.distinct().sortedDescending()
    override fun download(dir:File,limit:String)=task.download(dir,limit)
}

internal class JavTransfer(site:String,id:String,report:(String)->Unit):JobTransfer {
    private val task=Transfer(id,site,report)
    override fun stop()=task.stop()
    override fun checkActive()=task.checkActive()
    override fun heights(dir:File)=task.sources().map{it.height}.filter{it>0}.distinct().sortedDescending()
    override fun download(dir:File,limit:String)=task.download(dir,limit)
}

internal class YtTransfer(
    private val context:Context,private val site:String,private val id:String,
    private val report:(String)->Unit
):JobTransfer {
    companion object {
        private val timer=Executors.newSingleThreadScheduledExecutor()
        fun supports(site:String,id:String)=site!="ph"&&MediaPolicy.playback(site,id)
    }
    init { require(supports(site,id)){"来源或视频编号不支持下载"} }
    @Volatile private var stopped=false
    @Volatile private var child:Process?=null
    @Volatile private var lastTick=0L
    @Volatile private var timedOut=false

    override fun stop(){
        stopped=true
        // Never wait on a child process on the UI or download scheduler thread.
        child?.let{p->timer.execute{if(p.isAlive)p.destroyForcibly()}}
    }
    override fun checkActive(){if(stopped)throw InterruptedIOException()}
    override fun heights(dir:File)=execute(dir,"best",true)

    override fun download(dir:File,limit:String):File{
        require(limit=="best"||limit.toIntOrNull() in 1..8640){"清晰度无效"}
        // Never append bytes downloaded at a different requested resolution.
        val work=File(dir,"yt-$limit")
        execute(work,limit,false)
        checkActive()
        val output=File(work,"result.mp4")
        report("正在核对音视频轨道…")
        val media=MediaExtractor()
        try{
            require(output.isFile&&output.length()>=16&&output.canonicalFile==File(work.canonicalFile,output.name))
            DataInputStream(output.inputStream()).use{input->
                val size=input.readInt()
                // ISO base media file, first box must be a complete file type box.
                require(size>=16&&size.toLong()<=output.length()&&input.readInt()==0x66747970)
            }
            media.setDataSource(output.absolutePath)
            if(media.drmInitData!=null)fail("blocked")
            var sound=false
            var picture=false
            val max=limit.toIntOrNull()
            for(i in 0 until media.trackCount){
                val f=media.getTrackFormat(i)
                val type=f.getString(MediaFormat.KEY_MIME).orEmpty()
                if(type.startsWith("audio/"))sound=true
                if(type.startsWith("video/")){
                    if(max!=null&&(!f.containsKey(MediaFormat.KEY_HEIGHT)||f.getInteger(MediaFormat.KEY_HEIGHT) !in 1..max))fail("format")
                    picture=true
                }
            }
            if(!picture||!sound)fail("format")
        }catch(e:Exception){
            output.delete()
            if(e is EngineError)throw e
            fail("invalid")
        }finally{media.release()}
        checkActive()
        return output
    }

    // Only fixed codes and numeric progress cross the bridge. Never echo URLs,
    // remote titles, subprocess diagnostics or exception text to notifications.
    private class EngineError(message:String):IllegalStateException(message)
    private fun fail(code:String):Nothing=when(code){
        "network"->throw IOException()
        "space"->throw EngineError("设备剩余空间不足，请清理后重试")
        "unsupported"->throw EngineError("下载引擎暂不支持此视频")
        "format"->throw EngineError("没有符合要求的音视频一体 MP4，可尝试最佳清晰度")
        "unavailable"->throw EngineError("视频暂不可用或来源未提供公开下载")
        "blocked"->throw EngineError("来源限制访问或视频受保护，无法下载")
        "invalid"->throw EngineError("未获得有效的音视频文件")
        else->throw EngineError("下载引擎无法运行，请检查设备支持与剩余空间")
    }
    private fun progress(row:JSONObject):String{
        val bytes=row.optLong("downloaded",0L).coerceAtLeast(0)
        val total=row.optLong("total",0L)
        val speed=row.optLong("speed",0L)
        fun mb(n:Long)=String.format(Locale.ROOT,"%.1f MB",n/1048576.0)
        val percent=if(total>0)"${(100.0*bytes/total).toInt().coerceIn(0,99)}% · " else ""
        return percent+mb(bytes)+(if(speed>0)" · ${mb(speed)}/s" else "")
    }
    private fun execute(dir:File,limit:String,probe:Boolean):List<Int>{
        checkActive()
        check(dir.mkdirs()||dir.isDirectory){"无法创建下载目录"}
        require(dir.canonicalFile==File(dir.parentFile!!.canonicalFile,dir.name)){"下载目录无效"}
        report("正在准备下载引擎…")
        val p=try{
            val builder=YtRuntime.command(context,site,id,limit,dir,probe)
            checkActive()
            builder.redirectErrorStream(false).redirectError(File("/dev/null")).start()
        }catch(e:Exception){checkActive();fail("runtime")}
        child=p
        lastTick=SystemClock.elapsedRealtime()
        val watchdog=timer.scheduleWithFixedDelay({
            if(p.isAlive&&SystemClock.elapsedRealtime()-lastTick>120000){
                timedOut=true
                p.destroyForcibly()
            }
        },30,30,TimeUnit.SECONDS)
        try{
            checkActive()
            p.outputStream.close()
            report(if(probe)"正在检测清晰度…" else "正在读取可用格式…")
            var done=false
            var code:String?=null
            val heights=mutableSetOf<Int>()
            p.inputStream.bufferedReader(Charsets.UTF_8).useLines{lines->
                for(line in lines){
                    checkActive()
                    if(line.length !in 2..8192||!line.startsWith('{'))continue
                    val row=runCatching{JSONObject(line)}.getOrNull()?:continue
                    when(row.optString("state")){
                        "progress"->{lastTick=SystemClock.elapsedRealtime();report(progress(row))}
                        "done"->{
                            val values=row.optJSONArray("heights")
                            if(values!=null)for(i in 0 until values.length()){
                                val h=values.optInt(i)
                                if(h in 1..8640)heights.add(h)
                            }
                            done=true
                        }
                        "error"->code=row.optString("code")
                    }
                }
            }
            val exit=p.waitFor()
            checkActive()
            if(timedOut)fail("network")
            code?.let{fail(it)}
            if(!done||exit!=0)fail("runtime")
            return heights.sortedDescending()
        }finally{
            watchdog.cancel(false)
            if(p.isAlive){p.destroyForcibly();p.waitFor()}
            child=null
        }
    }
}
