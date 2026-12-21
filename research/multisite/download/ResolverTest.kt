package app.pgo.mobile

import android.content.Context
import android.os.SystemClock
import java.io.File
import java.io.InterruptedIOException
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit.SECONDS

// Standalone JVM fixture. Run with resolver-jvm.ps1, no device or network.
private val events=File("build/yt-playback-jvm/events.txt")
private val fixture="""
import contextlib, pathlib, sys, time
sys.path.insert(0, 'research/multisite/download')
import runner_test as t
work=pathlib.Path('build/yt-playback-jvm').resolve()
case=t.TestRunner()
with t.patch('tempfile.TemporaryDirectory', lambda: contextlib.nullcontext(work)):
    case.setUp()
case.formats['hls']={'auto': {'src':t.EP+'/master.m3u8'}}
orig=t.runner.run
def controlled(site, video_id, quality, mode, report):
    with open('events.txt','a') as stream:
        print(video_id,file=stream)
    if video_id.startswith('slow'):
        time.sleep(25)
    if video_id=='shared':
        time.sleep(0.3)
    if video_id=='bad':
        return report(state='done',userAgent=t.runner.PLAYER_UA,
                      formats=[dict(url='https://other.invalid/movie.mp4?private=token',height=720)])
    if video_id=='blocked':
        return report(state='error',code='blocked')
    orig(site,video_id,quality,mode,report)
t.runner.run=controlled
sys.exit(t.runner.main(['serve']))
"""

internal object YtRuntime{
    fun playback(context:Context)=ProcessBuilder("python","-u","-B","-c",fixture)
        .redirectError(ProcessBuilder.Redirect.INHERIT)
}

fun main(){
    events.writeText("")
    val r=YtPlaybackResolver(Context())
    fun get(id:String,site:String="eporner",privateMode:Boolean=false,refresh:Boolean=false,preload:Boolean=false)=
        r.resolve(site,id,privateMode,refresh,preload){true}
    fun waiting(id:String,preload:Boolean):FutureTask<Throwable?>{
        val f=FutureTask{runCatching{get(id,preload=preload)}.exceptionOrNull()}
        Thread(f).start()
        val start=System.nanoTime()
        while(id !in events.readLines()){
            check(System.nanoTime()-start<SECONDS.toNanos(12))
            Thread.sleep(20)
        }
        return f
    }
    try{
        check(runCatching{get("invalid","ph")}.isFailure)
        check(runCatching{get("xv_bad","xv")}.isFailure)
        check(runCatching{get("skip",privateMode=true,preload=true)}.exceptionOrNull() is InterruptedIOException)
        r.prime()
        val first=get("ab12")
        check(first.map{it.height}==listOf(1080,720,360,0)&&first.last().hls)
        check(get("ab12")==first&&r.lastTrace()=="CACHE")
        check(get("ab12","xv").single().height==0&&r.lastTrace()=="WARM")
        r.invalidate("xv","ab12")
        get("ab12","xv")
        check(r.lastTrace()=="WARM")
        get("ab12",refresh=true)
        check(r.lastTrace()=="WARM")
        SystemClock.offset+=61_000L
        get("ab12")
        check(r.lastTrace()=="WARM")
        repeat(13){get("new"+it)}
        get("ab12")
        check(r.lastTrace()=="WARM")
        check(events.readLines().count{it=="ab12"}==6)
        check(runCatching{get("blocked")}.exceptionOrNull()?.message=="YT-blocked")
        val same=waiting("shared",true)
        get("shared")
        check(same.get(2,SECONDS)==null&&r.lastTrace()=="CACHE")
        check(events.readLines().count{it=="shared"}==1)
        val slow=waiting("slowone",true)
        get("ab12")
        check(r.lastTrace()=="CACHE"&&!slow.isDone)
        get("fast")
        check(slow.get(2,SECONDS) is InterruptedIOException)
        val cancelled=waiting("slowtwo",false)
        r.clear()
        check(cancelled.get(2,SECONDS) is InterruptedIOException)
        get("fast")
        check(r.lastTrace()=="COLD")
        val timeout=waiting("slowthree",true)
        SystemClock.offset+=10_000L
        check(timeout.get(10,SECONDS)?.message=="YT-timeout")
        check(runCatching{get("bad")}.exceptionOrNull()?.message=="YT-protocol")
        repeat(2){get("private",privateMode=true)}
        get("private")
        check(events.readLines().count{it=="private"}==3)
    }finally{r.destroy()}
    check(runCatching{get("afterdestroy")}.exceptionOrNull() is InterruptedIOException)
    println("PASS resolver process, preload preemption, cache expiry, isolation, HLS and protocol")
}
