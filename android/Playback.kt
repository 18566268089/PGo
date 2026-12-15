package app.pgo.mobile

import android.app.*
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.*
import android.util.Rational
import android.view.*
import android.webkit.WebView
import android.widget.*
import androidx.media3.common.*
import androidx.media3.datasource.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.*
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject
import kotlin.math.*

class Playback(private val host:Activity,frame:FrameLayout,private val web:WebView) {
    private val handler=Handler(Looper.getMainLooper())
    private val worker=Executors.newFixedThreadPool(2)
    private val box=FrameLayout(host).apply{setBackgroundColor(Color.BLACK);visibility=View.GONE}
    private val screen=TextureView(host)
    private val bar=LinearLayout(host).apply{gravity=Gravity.CENTER_VERTICAL;setBackgroundColor(0xb0121319.toInt())}
    private val options=LinearLayout(host).apply{gravity=Gravity.CENTER;setBackgroundColor(0xb0121319.toInt())}
    private val seek=SeekBar(host).apply{max=1000;progressTintList=android.content.res.ColorStateList.valueOf(0xffffad59.toInt())}
    private fun dp(n:Int)=(n*host.resources.displayMetrics.density).roundToInt()
    private fun label(s:String)=TextView(host).apply{
        text=s;setTextColor(Color.WHITE);textSize=13f;gravity=Gravity.CENTER;setPadding(dp(8),0,dp(8),0)
    }
    private val hint=label("").apply{setBackgroundColor(0xa5101115.toInt());visibility=View.GONE}
    private fun showHint(s:String){hint.text=s;hint.visibility=if(s.isEmpty()||mini)View.GONE else View.VISIBLE}
    private val clock=label("00:00")
    private val toggle=label("播放")
    private val quality=label("最佳")
    private val speed=label("1×")
    private val full=label("全屏")
    private val pipButton=label("画中画")
    private var serial=0
    private var player:ExoPlayer?=null
    private var task:Transfer?=null
    private var sources=listOf<Source>()
    private var warming:Transfer?=null
    private var warmed=listOf<Source>()
    private var warmTime=0L
    private var limitHeight=Int.MAX_VALUE
    private var attempts=0
    private var selected:Source?=null
    private var pendingPosition=0L
    private var bufferingAt=0L
    private fun warm(id:String){
        warming?.stop();warming=null;warmed=emptyList()
        if(!id.matches(Regex("[a-zA-Z0-9_-]{4,100}")))return
        val next=Transfer(id){}
        warming=next
        worker.execute{
            val choices=runCatching{next.sources()}.getOrNull()?:return@execute
            handler.post{if(warming===next){warmed=choices;warmTime=SystemClock.elapsedRealtime()}}
        }
    }
    fun networkChanged(){
        warm("")
        if(player?.playbackState==Player.STATE_BUFFERING&&!switched){
            sources=emptyList();recover()
        }
    }
    private fun recover(){
        if(task==null||switched)return
        val p=player
        val pos=p?.currentPosition?.takeIf{it>0}?:pendingPosition
        val play=p?.playWhenReady?:true
        if(++attempts>2){failed();return}
        val bad=selected?.url?.toString()
        sources=sources.filter{it.url.toString()!=bad&&it.height<=limitHeight}
        if(sources.isEmpty()){
            val id=task!!.id
            task?.stop();task=Transfer(id){}
        }
        selected=null
        resolve(limitHeight,pos,play)
    }
    private var generation=0
    private var mini=false
    private var vertical=false
    private var landscape=false
    private var inPip=false
    private var foreground=false
    private var bounds=FrameLayout.LayoutParams(1,1)
    private var visible=false
    private var ratio=16f/9
    private var rate=1f
    private var lastSave=0L
    private var startedAt=0L
    private var played=0L
    private var covered=0L
    private fun sample(now:Long=SystemClock.elapsedRealtime()){
        if(startedAt==0L)return
        val delta=(now-startedAt).coerceAtLeast(0)
        played+=delta
        covered+=(delta*(player?.playbackParameters?.speed?:1f)).toLong()
        startedAt=now
    }
    private var seeking=false
    private var holding=false
    private var switched=false
    private var seekTarget=-1L
    private val hide=Runnable{controls(false)}
    private fun js(code:String){web.evaluateJavascript("window.pgoVideo?."+code,null)}
    private fun time(ms:Long):String{
        val seconds=ms.coerceAtLeast(0)/1000
        return "%02d:%02d".format(seconds/60,seconds%60)
    }
    private fun controls(show:Boolean){
        val display=show&&!mini&&!inPip
        bar.visibility=if(display)View.VISIBLE else View.GONE
        options.visibility=bar.visibility
        handler.removeCallbacks(hide)
        if(display&&!seeking)handler.postDelayed(hide,3500)
    }
    private fun action(view:TextView,fn:()->Unit){
        view.minHeight=dp(42)
        view.setOnClickListener{controls(true);fn()}
    }
    private fun togglePlay(){
        val p=player?:return
        if(p.playbackState==Player.STATE_ENDED){p.seekTo(0);p.play()}
        else p.playWhenReady=!p.playWhenReady
    }
    private fun choose(names:List<String>,selected:(Int)->Unit){
        AlertDialog.Builder(host).setItems(names.toTypedArray()){_,i->selected(i)}.show()
    }
    private val gestures=GestureDetector(host,object:GestureDetector.SimpleOnGestureListener(){
        override fun onDown(e:MotionEvent):Boolean{seekTarget=-1;return true}
        override fun onSingleTapConfirmed(e:MotionEvent):Boolean{
            if(mini)js("expand()") else controls(!bar.isShown)
            return true
        }
        override fun onDoubleTap(e:MotionEvent):Boolean{
            if(mini)return false
            if(vertical){showHint("♥ 已喜欢");handler.postDelayed({showHint("")},900);js("verticalLike()");return true}
            togglePlay();return true
        }
        override fun onFling(e1:MotionEvent?,e2:MotionEvent,vx:Float,vy:Float):Boolean{
            if(!vertical||mini||landscape||e1==null)return false
            val dx=e2.x-e1.x;val dy=e2.y-e1.y
            if(abs(dy)>abs(dx)&&abs(dy)>dp(52)){
                js(if(dy<0)"verticalSwipe('next')" else "verticalSwipe('prev')")
                return true
            }
            if(abs(dx)>abs(dy)&&dx>dp(60)){
                js("verticalSwipe('author')")
                return true
            }
            return false
        }
        override fun onLongPress(e:MotionEvent){
            if(mini||seekTarget>=0||player?.isPlaying!=true)return
            holding=true;player?.setPlaybackSpeed(2f);showHint("2× 快进中")
        }
        override fun onScroll(start:MotionEvent?,e:MotionEvent,dx:Float,dy:Float):Boolean{
            if(start==null||holding||mini||vertical)return false
            val p=player?:return false
            val x=e.x-start.x
            if(!p.isCurrentMediaItemSeekable||p.duration<=0||abs(x)<abs(e.y-start.y))return false
            seekTarget=(p.currentPosition+(x/box.width.coerceAtLeast(1)*min(120000L,p.duration)).toLong()).coerceIn(0,p.duration)
            showHint(time(seekTarget)+" / "+time(p.duration))
            return true
        }
    })
    init{
        frame.addView(box,bounds)
        box.addView(screen,FrameLayout.LayoutParams(-1,-1,Gravity.CENTER))
        box.addView(hint,FrameLayout.LayoutParams(-2,-2,Gravity.CENTER))
        bar.addView(toggle);bar.addView(seek,LinearLayout.LayoutParams(0,-2,1f));bar.addView(clock);bar.addView(full)
        options.addView(quality);options.addView(speed)
        if(host.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE))options.addView(pipButton)
        box.addView(bar,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM))
        box.addView(options,FrameLayout.LayoutParams(-2,-2,Gravity.TOP or Gravity.END))
        box.addOnLayoutChangeListener{_,_,_,_,_,_,_,_,_->resize()}
        box.setOnTouchListener{_,event->
            gestures.onTouchEvent(event)
            if(event.actionMasked==MotionEvent.ACTION_UP||event.actionMasked==MotionEvent.ACTION_CANCEL){
                if(holding)player?.setPlaybackSpeed(rate)
                if(seekTarget>=0&&event.actionMasked==MotionEvent.ACTION_UP)player?.seekTo(seekTarget)
                holding=false;seekTarget=-1;showHint("")
            }
            true
        }
        action(toggle){togglePlay()}
        action(full){fullscreen(!landscape)}
        action(pipButton){
            if(player!=null){
                val params=PictureInPictureParams.Builder().setAspectRatio(Rational(16,9)).build()
                if(!runCatching{host.enterPictureInPictureMode(params)}.getOrDefault(false))
                    Toast.makeText(host,"系统未允许画中画",Toast.LENGTH_SHORT).show()
            }
        }
        action(speed){
            val rates=listOf(0.5f,0.75f,1f,1.25f,1.5f,2f)
            choose(rates.map{"$it×"}){rate=rates[it];speed.text="$rate×";player?.setPlaybackSpeed(rate)}
        }
        action(quality){
            val heights=sources.map{it.height}.filter{it>0}.distinct().sortedDescending()
            if(heights.isNotEmpty())choose(listOf("最佳可用")+heights.map{"${it}p"}){i->
                val pos=player?.currentPosition?:0L
                val play=player?.playWhenReady?:true
                attempts=0
                resolve(heights.getOrNull(i-1)?:Int.MAX_VALUE,pos,play)
            }
        }
        seek.setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener{
            override fun onStartTrackingTouch(s:SeekBar){seeking=true;controls(true)}
            override fun onProgressChanged(s:SeekBar,v:Int,user:Boolean){if(user)clock.text=time((player?.duration?:0)*v/1000)}
            override fun onStopTrackingTouch(s:SeekBar){
                player?.let{if(it.duration>0)it.seekTo(it.duration*s.progress/1000)}
                seeking=false;controls(true)
            }
        })
    }
    private fun resize(){
        val w=box.width;val h=box.height
        if(w<=0||h<=0)return
        val vw=min(w,(h*ratio).roundToInt());val vh=min(h,(w/ratio).roundToInt())
        if(screen.width!=vw||screen.height!=vh)screen.layoutParams=FrameLayout.LayoutParams(vw,vh,Gravity.CENTER)
    }
    private fun layout(){
        val fill=inPip||landscape
        box.visibility=if(task!=null&&(fill||visible))View.VISIBLE else View.GONE
        box.layoutParams=if(fill)FrameLayout.LayoutParams(-1,-1) else bounds
        if(mini||inPip){controls(false);showHint("")}
    }
    private fun fullscreen(on:Boolean){
        landscape=on;full.text=if(on)"退出" else "全屏"
        host.requestedOrientation=if(on)ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        layout()
    }
    fun pip(on:Boolean){
        inPip=on
        if(on&&landscape)fullscreen(false)
        web.visibility=if(on)View.INVISIBLE else View.VISIBLE
        layout();if(!on)js("layout()")
    }
    fun back():Boolean{if(!landscape)return false;fullscreen(false);return true}
    fun command(a:JSONObject){
        val token=a.getInt("serial")
        if(a.getString("action")=="open"){
            val id=a.getString("id")
            require(id.matches(Regex("[a-zA-Z0-9_-]{4,100}")))
            val hot=warming?.id==id&&warmed.isNotEmpty()&&SystemClock.elapsedRealtime()-warmTime<90000
            close();played=0;covered=0;startedAt=0;serial=token
            if(hot){
                task=warming;sources=warmed;warming=null;warmed=emptyList()
            }else{warm("");task=Transfer(id){}}
            val pos=a.optLong("position",0L).coerceAtLeast(0)
            resolve(Int.MAX_VALUE,pos,true);return
        }
        if(token!=serial)return
        if(a.optString("action")=="warm"){if(task!=null||a.optString("id").isEmpty())warm(a.optString("id"));return}
        if(task==null)return
        when(a.optString("action")){
            "layout"->{
                val scale=web.width.toDouble()/a.getDouble("viewport").coerceAtLeast(1.0)
                fun px(k:String)=(a.getDouble(k)*scale).roundToInt()
                bounds=FrameLayout.LayoutParams(px("w").coerceAtLeast(1),px("h").coerceAtLeast(1)).apply{
                    leftMargin=px("x");topMargin=px("y")
                }
                mini=a.optBoolean("mini");vertical=a.optBoolean("vertical");visible=a.optBoolean("visible");layout()
            }
            "toggle"->togglePlay()
            "close"->close()
        }
    }
    private fun resolve(limit:Int,pos:Long,play:Boolean){
        val t=task?:return
        val seq=++generation
        limitHeight=limit;pendingPosition=pos;bufferingAt=0L
        val cached=sources
        showHint(if(attempts==0)"正在解析视频…" else "正在切换来源…");switched=true
        worker.execute{
            try{
                val choices=cached.ifEmpty{t.sources()}
                val source=t.playable(choices,limit)
                handler.post{
                    if(seq==generation){
                        selected=source;sources=choices
                        try{prepare(t,source,pos,play)}catch(_:Exception){switched=false;recover()}
                    }
                }
             }catch(e:Exception){handler.post{
                if(seq==generation){
                    switched=false
                    if(attempts==0&&e is java.io.IOException&&e !is javax.net.ssl.SSLException)recover() else failed()
                }
            }}
        }
    }
    private fun prepare(t:Transfer,src:Source,pos:Long,play:Boolean){
        val http=DefaultHttpDataSource.Factory().setConnectTimeoutMs(8000).setReadTimeoutMs(12000).setUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36")
            .setDefaultRequestProperties(mapOf("Referer" to "https://www.pornhub.com/view_video.php?viewkey="+t.id))
        val factory=DefaultMediaSourceFactory(ResolvingDataSource.Factory(http){spec->
            if(!runCatching{t.allowed(URL(spec.uri.toString()))}.getOrDefault(false))throw java.io.IOException("Unsupported media origin")
            spec
        })
        fun media(url:URL)=factory.createMediaSource(MediaItem.Builder().setUri(url.toString())
            .setMimeType(if(src.hls)MimeTypes.APPLICATION_M3U8 else MimeTypes.VIDEO_MP4).build())
        val video=media(src.url)
        val source=src.audio?.let{MergingMediaSource(true,video,media(it))}?:video
        val p=player?:ExoPlayer.Builder(host).build().also{
            player=it;it.setVideoTextureView(screen)
            it.setAudioAttributes(AudioAttributes.DEFAULT,true)
            it.setHandleAudioBecomingNoisy(true)
            it.addListener(object:Player.Listener{
                override fun onIsPlayingChanged(isPlaying:Boolean){
                    if(player!==it)return
                    js("running($serial,$isPlaying)")
                    sample()
                    startedAt=if(isPlaying)SystemClock.elapsedRealtime() else 0L
                }
                override fun onPlayerError(error:PlaybackException){if(player===it)recover()}
                override fun onVideoSizeChanged(size:VideoSize){
                    if(size.height>0&&size.width>0){ratio=size.width*size.pixelWidthHeightRatio/size.height;resize()}
                }
                override fun onPlaybackStateChanged(state:Int){if(state==Player.STATE_ENDED){save();controls(true)}}
            })
        }
        quality.text=if(src.height>0)"${src.height}p" else "默认"
        p.setMediaSource(source,pos);p.setPlaybackSpeed(rate);p.prepare();p.playWhenReady=play&&(foreground||inPip)
        switched=false;controls(true);handler.removeCallbacks(tick);handler.post(tick)
    }
    private var playingState:Boolean?=null
    private val tick=object:Runnable{
        override fun run(){
            val p=player?:return
            val duration=p.duration
            if(!seeking){
                seek.isEnabled=duration>0&&p.isCurrentMediaItemSeekable
                if(duration>0)seek.progress=(1000*p.currentPosition/duration).toInt()
                clock.text=time(p.currentPosition)+" / "+time(duration)
            }
            val on=p.playWhenReady&&p.playbackState!=Player.STATE_ENDED
            if(playingState!=on){
                playingState=on;toggle.text=if(on)"暂停" else "播放"
                js("state($serial,$on)")
            }
            box.keepScreenOn=p.isPlaying
            if(!switched&&p.playWhenReady&&p.playbackState==Player.STATE_BUFFERING&&foreground){
                val now=SystemClock.elapsedRealtime()
                if(bufferingAt==0L)bufferingAt=now
                if(now-bufferingAt>18000){recover();if(player==null)return}
            }else bufferingAt=0L
            if(!holding&&seekTarget<0&&!switched)showHint(if(!mini&&p.playbackState==Player.STATE_BUFFERING)"缓冲中…" else "")
            if(SystemClock.elapsedRealtime()-lastSave>5000)save()
            handler.postDelayed(this,400)
        }
    }
    private fun save(closing:Boolean=false){
        lastSave=SystemClock.elapsedRealtime()
        val p=player?:return
        if(p.duration<=0)return
        sample()
        val position=if(p.playbackState==Player.STATE_ENDED||p.currentPosition>=p.duration-4000)0L else p.currentPosition
        if(played>0)js("progress($serial,$position,$played,$covered,${p.duration},$closing)")
    }
    private fun failed(){val token=serial;close();js("failed($token)")}
    private fun close(){
        generation++;task?.stop();task=null;save(true)
        handler.removeCallbacks(tick);handler.removeCallbacks(hide)
        val old=player;player=null;old?.release()
        attempts=0;selected=null;pendingPosition=0L;bufferingAt=0L
        sources=emptyList();playingState=null;visible=false;box.keepScreenOn=false
        mini=false;vertical=false;holding=false;seeking=false;seekTarget=-1;seek.progress=0;showHint("")
        if(landscape)fullscreen(false)
        layout();controls(false)
    }
    fun foreground(){foreground=true}
    fun background(){foreground=false;save();player?.pause()}
    fun destroy(){warm("");close();worker.shutdownNow();handler.removeCallbacksAndMessages(null)}
}
