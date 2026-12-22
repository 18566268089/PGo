package app.pgo.mobile

import android.app.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.Icon
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.*
import android.text.TextUtils
import android.util.Rational
import android.view.*
import android.webkit.WebView
import android.widget.*
import androidx.media3.common.*
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.*
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.*
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import java.io.File
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject
import kotlin.math.*

class Playback(private val host:Activity,frame:FrameLayout,private val web:WebView) {
    companion object {
        @Volatile private var sharedCache:SimpleCache?=null
        fun cache(ctx:Context):SimpleCache?=synchronized(this){
            sharedCache?:runCatching{
                val dir=File(ctx.applicationContext.cacheDir,"pgo_media_cache").apply{mkdirs()}
                SimpleCache(dir,LeastRecentlyUsedCacheEvictor(200L*1024*1024),StandaloneDatabaseProvider(ctx.applicationContext))
            }.getOrNull()?.also{sharedCache=it}
        }
    }
    private val handler=Handler(Looper.getMainLooper())
    private val worker=Executors.newFixedThreadPool(2)
    private val preloadWorker=Executors.newFixedThreadPool(2)
    private val portalPreloader=Executors.newSingleThreadExecutor()
    private val resolver=YtPlaybackResolver(host.applicationContext)
    private var enabledSites=setOf("ph")
    private var warmNext=true
    private var launchMode="resolve"
    private val box=FrameLayout(host).apply{setBackgroundColor(Color.BLACK);visibility=View.GONE}
    private val vPoster=ImageView(host).apply{scaleType=ImageView.ScaleType.FIT_CENTER;visibility=View.GONE;setBackgroundColor(Color.BLACK)}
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
    private var vertLoop=false
    private val loopModeBtn=label("连播").apply{visibility=View.GONE}
    private fun vecIcon(kind:()->Int):ImageView=ImageView(host).apply{
        scaleType=ImageView.ScaleType.CENTER
        setPadding(dp(8),dp(8),dp(8),dp(8))
        setImageDrawable(object:Drawable(){
            private val p=Paint(Paint.ANTI_ALIAS_FLAG).apply{
                color=Color.WHITE;style=Paint.Style.STROKE;strokeWidth=dp(2).toFloat()
                strokeCap=Paint.Cap.ROUND;strokeJoin=Paint.Join.ROUND
            }
            override fun draw(c:Canvas){
                val s=min(bounds.width(),bounds.height()).toFloat().coerceAtLeast(1f)
                val ox=bounds.left+(bounds.width()-s)/2f;val oy=bounds.top+(bounds.height()-s)/2f
                fun x(v:Float)=ox+v*s
                fun y(v:Float)=oy+v*s
                when(kind()){
                    0->{ // Fullscreen enter (4 outward corners)
                        c.drawLines(floatArrayOf(x(0.15f),y(0.36f),x(0.15f),y(0.15f), x(0.15f),y(0.15f),x(0.36f),y(0.15f),
                            x(0.64f),y(0.15f),x(0.85f),y(0.15f), x(0.85f),y(0.15f),x(0.85f),y(0.36f),
                            x(0.85f),y(0.64f),x(0.85f),y(0.85f), x(0.85f),y(0.85f),x(0.64f),y(0.85f),
                            x(0.36f),y(0.85f),x(0.15f),y(0.85f), x(0.15f),y(0.85f),x(0.15f),y(0.64f)),p)
                    }
                    1->{ // Fullscreen exit (4 inward corners)
                        c.drawLines(floatArrayOf(x(0.15f),y(0.36f),x(0.36f),y(0.36f), x(0.36f),y(0.36f),x(0.36f),y(0.15f),
                            x(0.64f),y(0.15f),x(0.64f),y(0.36f), x(0.64f),y(0.36f),x(0.85f),y(0.36f),
                            x(0.85f),y(0.64f),x(0.64f),y(0.64f), x(0.64f),y(0.64f),x(0.64f),y(0.85f),
                            x(0.36f),y(0.85f),x(0.36f),y(0.64f), x(0.36f),y(0.64f),x(0.15f),y(0.64f)),p)
                    }
                    2->{ // Immersive clean-screen icon (rounded frame + center dot)
                        c.drawRoundRect(x(0.14f),y(0.2f),x(0.86f),y(0.8f),s*0.16f,s*0.16f,p)
                        c.drawCircle(x(0.5f),y(0.5f),s*0.08f,p)
                    }
                    3->{ // Exit vertical mode icon (exit door + outward arrow)
                        c.drawLines(floatArrayOf(
                            x(0.52f),y(0.18f),x(0.22f),y(0.18f),
                            x(0.22f),y(0.18f),x(0.22f),y(0.82f),
                            x(0.22f),y(0.82f),x(0.52f),y(0.82f),
                            x(0.46f),y(0.50f),x(0.86f),y(0.50f),
                            x(0.68f),y(0.32f),x(0.86f),y(0.50f),
                            x(0.68f),y(0.68f),x(0.86f),y(0.50f)
                        ),p)
                    }
                }
            }
            override fun setAlpha(a:Int){p.alpha=a}
            override fun setColorFilter(cf:ColorFilter?){p.colorFilter=cf}
            @Suppress("OVERRIDE_DEPRECATION") override fun getOpacity()=PixelFormat.TRANSLUCENT
            override fun getIntrinsicWidth()=dp(20)
            override fun getIntrinsicHeight()=dp(20)
        })
    }
    private val immersiveBtn=vecIcon{2}.apply{visibility=View.GONE;contentDescription="沉浸模式"}
    private val exitVertBtn=vecIcon{3}.apply{visibility=View.GONE;contentDescription="退出竖屏"}
    private val full=vecIcon{if(landscape)1 else 0}.apply{contentDescription="全屏"}
    private var tapSeekMs=10_000L
    private var dblSeekMs=30_000L
    private var bgPlay=false
    private var bgMask="follow" // follow | always | off
    private var bgNoisyPause=true
    private var bgAudioFocus=true
    private var autoPip=false
    private var metaTitle=""
    private var metaAuthor=""
    private var metaCover:Bitmap?=null
    private var mediaSession:MediaSession?=null
    private var pipReceiverRegistered=false
    private var headsetClicks=0
    private val headsetClickCommit=Runnable{
        val n=headsetClicks;headsetClicks=0
        when(n){
            1->togglePlay()
            2->js("mediaNav('next')")
            else->if(n>=3)js("mediaNav('prev')")
        }
    }
    private val pipReceiver=object:BroadcastReceiver(){
        override fun onReceive(context:Context?,intent:Intent?){
            when(intent?.action){
                "app.pgo.mobile.PIP_TOGGLE"->{togglePlay();updatePipParams()}
                "app.pgo.mobile.PIP_NEXT"->js("mediaNav('next')")
            }
        }
    }
    private fun isNotificationMasked():Boolean=when(bgMask){
        "always"->true
        "off"->false
        else->privateMode
    }
    private fun ensureMediaSession():MediaSession{
        mediaSession?.let{return it}
        val s=MediaSession(host,"PGoMediaSession")
        s.setCallback(object:MediaSession.Callback(){
            override fun onPlay(){handler.post{player?.play();syncMediaSession()}}
            override fun onPause(){handler.post{player?.pause();syncMediaSession()}}
            override fun onSeekTo(pos:Long){handler.post{player?.seekTo(pos.coerceAtLeast(0));syncMediaSession()}}
            override fun onFastForward(){handler.post{seekBy(tapSeekMs);syncMediaSession()}}
            override fun onRewind(){handler.post{seekBy(-tapSeekMs);syncMediaSession()}}
            override fun onSkipToNext(){handler.post{js("mediaNav('next')")}}
            override fun onSkipToPrevious(){handler.post{js("mediaNav('prev')")}}
            override fun onStop(){handler.post{stopBackgroundPlayback()}}
            override fun onMediaButtonEvent(mediaButtonIntent:Intent):Boolean{
                val ke=if(Build.VERSION.SDK_INT>=33)mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT,KeyEvent::class.java)
                else @Suppress("DEPRECATION") mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
                if(ke!=null&&ke.action==KeyEvent.ACTION_DOWN&&ke.repeatCount==0){
                    when(ke.keyCode){
                        KeyEvent.KEYCODE_HEADSETHOOK,KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE->{
                            headsetClicks++
                            handler.removeCallbacks(headsetClickCommit)
                            if(headsetClicks>=3)handler.post(headsetClickCommit)
                            else handler.postDelayed(headsetClickCommit,380)
                            return true
                        }
                        KeyEvent.KEYCODE_MEDIA_NEXT->{handler.post{js("mediaNav('next')")};return true}
                        KeyEvent.KEYCODE_MEDIA_PREVIOUS->{handler.post{js("mediaNav('prev')")};return true}
                    }
                }
                return super.onMediaButtonEvent(mediaButtonIntent)
            }
        })
        mediaSession=s
        MediaPlaybackService.sessionToken=s.sessionToken
        MediaPlaybackService.actionListener={act->
            handler.post{
                when(act){
                    MediaPlaybackService.ACTION_TOGGLE->{togglePlay();syncMediaSession()}
                    MediaPlaybackService.ACTION_REW->{seekBy(-tapSeekMs);syncMediaSession()}
                    MediaPlaybackService.ACTION_FWD->{seekBy(tapSeekMs);syncMediaSession()}
                    MediaPlaybackService.ACTION_NEXT->js("mediaNav('next')")
                    MediaPlaybackService.ACTION_PREV->js("mediaNav('prev')")
                    MediaPlaybackService.ACTION_STOP->stopBackgroundPlayback()
                }
            }
        }
        return s
    }
    private fun syncMediaSession(forceNotify:Boolean=false){
        val p=player
        if(p==null||task==null){
            mediaSession?.isActive=false
            MediaPlaybackService.stop(host)
            return
        }
        val s=ensureMediaSession()
        val masked=isNotificationMasked()
        val playingNow=p.playWhenReady&&p.playbackState!=Player.STATE_ENDED
        val actions=PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SEEK_TO or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or
            PlaybackState.ACTION_FAST_FORWARD or PlaybackState.ACTION_REWIND or PlaybackState.ACTION_STOP
        val st=PlaybackState.Builder()
            .setActions(actions)
            .setState(
                when{
                    p.playbackState==Player.STATE_BUFFERING->PlaybackState.STATE_BUFFERING
                    playingNow->PlaybackState.STATE_PLAYING
                    else->PlaybackState.STATE_PAUSED
                },
                p.currentPosition.coerceAtLeast(0),
                if(playingNow)p.playbackParameters.speed else 0f
            ).build()
        s.setPlaybackState(st)
        val md=MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE,if(masked)"黑猫正在喵喵叫" else metaTitle.ifBlank{"PGo 播放中"})
            .putString(MediaMetadata.METADATA_KEY_ARTIST,if(masked)"点击投喂小零食" else metaAuthor.ifBlank{"PGo"})
            .putLong(MediaMetadata.METADATA_KEY_DURATION,p.duration.coerceAtLeast(0))
        if(!masked)metaCover?.let{md.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,it)}
        s.setMetadata(md.build())
        s.isActive=bgPlay||!foreground||playingNow
        MediaPlaybackService.currentTitle=metaTitle
        MediaPlaybackService.currentAuthor=metaAuthor
        MediaPlaybackService.currentCover=if(masked)null else metaCover
        MediaPlaybackService.isPlaying=playingNow
        MediaPlaybackService.privacyMasked=masked
        MediaPlaybackService.tapSeekSec=(tapSeekMs/1000L).toInt().coerceAtLeast(1)
        if((forceNotify||MediaPlaybackService.running)&&bgPlay){
            MediaPlaybackService.startOrUpdate(host)
        }else if(!bgPlay&&MediaPlaybackService.running){
            MediaPlaybackService.stop(host)
        }
    }
    private fun stopBackgroundPlayback(){
        player?.pause()
        mediaSession?.isActive=false
        MediaPlaybackService.stop(host)
    }
    private fun loadMetaCover(url:String){
        if(url.isBlank()||isNotificationMasked()){metaCover=null;return}
        val seq=generation
        preloadWorker.execute{
            val bmp=runCatching{
                Covers.get(url,false).data.use{BitmapFactory.decodeStream(it)}
            }.getOrNull()?:return@execute
            handler.post{if(seq==generation){metaCover=bmp;if(MediaPlaybackService.running||!foreground)syncMediaSession()}}
        }
    }
    private fun buildPipParams():PictureInPictureParams{
        val clamped=ratio.coerceIn(0.42f,2.39f)
        val r=Rational((clamped*1000).roundToInt(),1000)
        val playingNow=player?.playWhenReady==true&&player?.playbackState!=Player.STATE_ENDED
        val piFlags=PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val togglePi=PendingIntent.getBroadcast(host,201,Intent("app.pgo.mobile.PIP_TOGGLE").setPackage(host.packageName),piFlags)
        val nextPi=PendingIntent.getBroadcast(host,202,Intent("app.pgo.mobile.PIP_NEXT").setPackage(host.packageName),piFlags)
        val actions=listOf(
            RemoteAction(Icon.createWithResource(host,if(playingNow)android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play),if(playingNow)"暂停" else "播放",if(playingNow)"暂停" else "播放",togglePi),
            RemoteAction(Icon.createWithResource(host,android.R.drawable.ic_media_next),"下一部","下一部",nextPi)
        )
        return PictureInPictureParams.Builder().setAspectRatio(r).setActions(actions).build()
    }
    private fun updatePipParams(){
        if(inPip&&Build.VERSION.SDK_INT>=26){
            runCatching{host.setPictureInPictureParams(buildPipParams())}
        }
    }
    fun enterPip(silent:Boolean=false):Boolean{
        if(player==null||task==null||!host.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE))return false
        if(Build.VERSION.SDK_INT<26)return false
        val ok=runCatching{host.enterPictureInPictureMode(buildPipParams())}.getOrDefault(false)
        if(!ok&&!silent)Toast.makeText(host,"系统未允许画中画",Toast.LENGTH_SHORT).show()
        return ok
    }
    fun shouldAutoPip():Boolean=autoPip&&player?.playWhenReady==true&&player?.playbackState!=Player.STATE_ENDED&&!inPip&&!mini
    private var vLiked=false
    private fun seekBy(deltaMs:Long){
        val p=player?:return
        if(!p.isCurrentMediaItemSeekable||p.duration<=0)return
        val target=(p.currentPosition+deltaMs).coerceIn(0L,p.duration)
        p.seekTo(target)
        val sec=abs(deltaMs)/1000
        tapHintUntil=SystemClock.elapsedRealtime()+950
        showHint((if(deltaMs>=0)"⏩ +${sec}s" else "⏪ -${sec}s")+" · "+time(target))
    }
    private val pipButton=label("画中画")
    private val lockButton=label("锁屏")
    private val unlockButton=label("🔓 解锁").apply{setBackgroundColor(0xb0141620.toInt());visibility=View.GONE}
    private val vRail=LinearLayout(host).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER_HORIZONTAL;visibility=View.GONE}
    private fun circleBg(color:Int,stroke:Int=0)=android.graphics.drawable.GradientDrawable().apply{
        shape=android.graphics.drawable.GradientDrawable.OVAL;setColor(color)
        if(stroke!=0)setStroke(dp(1),stroke)
    }
    private fun vBtn(text:String,bg:Int=0x88141620.toInt(),fg:Int=Color.WHITE)=TextView(host).apply{
        this.text=text;setTextColor(fg);textSize=17f;gravity=Gravity.CENTER;background=circleBg(bg)
    }
    private val vAvatar=vBtn("P",0xd8ffad59.toInt(),0xff181410.toInt())
    private val vLike=vBtn("♡")
    private val vStar=vBtn("☆")
    private val vNope=vBtn("✕",0x88141620.toInt(),0xffff9b82.toInt())
    private val vDown=vBtn("↓")
    private val vInfoBox=LinearLayout(host).apply{
        orientation=LinearLayout.VERTICAL;visibility=View.GONE
        background=GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,intArrayOf(0x0007080c,0x5807080c.toInt(),0x8c07080c.toInt()))
        setPadding(dp(14),dp(14),dp(68),dp(6))
    }
    private val vAuthorText=TextView(host).apply{
        setTextColor(0xd8ffffff.toInt());textSize=15f;setTypeface(null,Typeface.BOLD)
        maxLines=1;ellipsize=TextUtils.TruncateAt.END
    }
    private val vTitleText=TextView(host).apply{
        setTextColor(0xb8eceef5.toInt());textSize=13f;maxLines=2;ellipsize=TextUtils.TruncateAt.END
        setPadding(0,dp(3),0,0)
    }
    private val vTagsText=TextView(host).apply{
        setTextColor(0xb8ffad59.toInt());textSize=11.5f;maxLines=1;ellipsize=TextUtils.TruncateAt.END
        setPadding(0,dp(3),0,0)
    }
    private val vHintText=TextView(host).apply{
        text="↑↓ 切视频 · ← 左滑作者主页 · 双击喜欢"
        setTextColor(0x88cfd3e0.toInt());textSize=10.5f;maxLines=1
        setPadding(0,dp(2),0,0)
    }
    private class WarmEntry(val task:Transfer,val sources:List<Source>,val resolved:Source,val time:Long){
        val id=task.key
        fun fresh(now:Long)=now-time<(if(task.site=="ph")120000L else 60000L)&&!task.stopped
    }
    private val diagLogs=ArrayDeque<String>()
    private var openAt=0L
    private var prepareAt=0L
    private var firstFrameLogged=false
    private var preBufStartAt=0L
    private fun shortId(id:String)=if(id.length>4)".."+id.takeLast(4) else id
    private fun logDiag(msg:String){
        val t=java.text.SimpleDateFormat("HH:mm:ss.SSS",java.util.Locale.US).format(java.util.Date())
        synchronized(diagLogs){
            diagLogs.addLast("[$t] $msg")
            while(diagLogs.size>30)diagLogs.removeFirst()
        }
    }
    private fun diagReport():String{
        val preSt=when(prePlayer?.playbackState){
            Player.STATE_READY->"READY"
            Player.STATE_BUFFERING->"BUFFERING"
            Player.STATE_IDLE->"IDLE"
            Player.STATE_ENDED->"ENDED"
            else->"NONE"
        }
        val preBuf=prePlayer?.bufferedPosition?:0L
        val cacheMb=(cache(host)?.cacheSpace?:0L)/1048576.0
        val head=listOf(
            "状态: vertical=$vertical portfolio=$portfolio limitHeight=${if(limitHeight==Int.MAX_VALUE)"MAX" else "${limitHeight}p"}",
            "磁盘缓存: %.1f MB / 200 MB (SimpleCache %s)".format(cacheMb,if(privateMode||task?.site!="ph")"本次不写盘" else "已启用"),
            "预加载池: warmPool=${warmPool.size} [${warmPool.keys.joinToString(","){shortId(it)}}]",
            "预缓冲器: preId=${if(preId.isEmpty())"无" else shortId(preId)} state=$preSt buffered=${preBuf}ms",
            "--- 最近起播与预加载时间线 ---"
        ).joinToString("\n")
        val lines=synchronized(diagLogs){diagLogs.toList()}
        return head+"\n"+(if(lines.isEmpty())"(暂无记录，请先在竖屏模式下滑动几个视频再导出)" else lines.joinToString("\n"))
    }
    private fun trackSelector(fastVert:Boolean)=DefaultTrackSelector(host).apply{
        if(fastVert)parameters=buildUponParameters().setMaxVideoSize(1280,720).setMaxVideoBitrate(1_600_000).build()
    }
    private fun fastLoadControl(pre:Boolean=false)=DefaultLoadControl.Builder()
        .setBufferDurationsMs(if(pre)2500 else 5000,if(pre)9000 else 16000,if(pre)400 else 450,if(pre)1000 else 1200)
        .build()
    private var serial=0
    private var player:ExoPlayer?=null
    private var task:Transfer?=null
    private var sources=listOf<Source>()
    private val warmPool=LinkedHashMap<String,WarmEntry>()
    private var prePlayer:ExoPlayer?=null
    private var preId=""
    private var preSource:Source?=null
    @Volatile private var preloadSeq=0
    private val preparing=mutableSetOf<Transfer>()
    private var limitHeight=Int.MAX_VALUE
    private var attempts=0
    private var selected:Source?=null
    private var pendingPosition=0L
    private var resumeResolution=false
    private var bufferingAt=0L
    private fun releasePrePlayer(){
        val old=prePlayer;prePlayer=null;preId="";preSource=null;old?.release()
    }
    private fun cancelPreloadJobs(keepKey:String?=null){
        ++preloadSeq
        preparing.filterNot{it.key==keepKey&&it.site!="ph"}.forEach{it.stop()}
        preparing.clear()
    }
    private fun clearPreload(){
        cancelPreloadJobs();releasePrePlayer()
        for(e in warmPool.values)e.task.stop()
        warmPool.clear()
    }
    private fun preload(site:String,ids:List<String>){
        if(privateMode||!warmNext||site !in enabledSites||!foreground||task==null){clearPreload();return}
        val targets=ids.filter{MediaPolicy.playback(site,it)&&MediaPolicy.key(site,it)!=task?.key}
            .distinct().take(3).associateBy{MediaPolicy.key(site,it)}
        if(targets.isEmpty()){clearPreload();return}
        val firstId=targets.keys.first()
        cancelPreloadJobs()
        val seq=preloadSeq
        val now=SystemClock.elapsedRealtime()
        if(preId.isNotEmpty()&&(preId!=firstId||warmPool[preId]?.fresh(now)!=true))releasePrePlayer()
        val it=warmPool.entries.iterator()
        while(it.hasNext()){
            val entry=it.next()
            if(entry.key !in targets||!entry.value.fresh(now)){entry.value.task.stop();it.remove()}
        }
        val targetHeight=if(vertical)720 else limitHeight
        for((id,videoId) in targets){
            val existing=warmPool[id]
            if(existing!=null){
                if(id==firstId&&preId!=id)prebufferNext(seq,existing)
                continue
            }
            val t=Transfer(videoId,site){}
            preparing.add(t)
            // A single portal queue keeps the very next item ahead of the others.
            val executor=if(site=="ph")preloadWorker else portalPreloader
            executor.execute{
                if(seq!=preloadSeq)return@execute
                val t0=SystemClock.elapsedRealtime()
                val resolved=runCatching{
                    if(site=="ph"){
                        val src=t.fastSources()
                        src to t.pickFast(src,targetHeight)
                    }else if(site=="jable"||site=="missav"){
                        val src=JavFeed.resolveSources(site,videoId)
                        src to src.first()
                    }else{
                        // When the user opens this exact item mid-request the foreground
                        // resolver can consume the reply without restarting Python.
                        val raw=resolver.resolve(site,videoId,false,false,true){!t.stopped}
                        if(seq!=preloadSeq)return@execute
                        t.portalSource(raw,targetHeight)
                    }
                }.getOrNull()
                val cost=SystemClock.elapsedRealtime()-t0
                handler.post{
                    preparing.remove(t)
                    if(seq!=preloadSeq||task?.key==id||site !in enabledSites||privateMode){t.stop();return@post}
                    if(resolved==null){
                        t.stop();logDiag("PRELOAD-FAIL $site ${shortId(id)} ${cost}ms");return@post
                    }
                    val (choices,best)=resolved
                    val entry=WarmEntry(t,choices,best,SystemClock.elapsedRealtime())
                    warmPool.put(id,entry)?.task?.stop()
                    logDiag("PRELOAD-OK $site ${shortId(id)} parse=${cost}ms pick=${best.height}p/${if(best.hls)"HLS" else "MP4"}")
                    if(id==firstId&&preId!=id)prebufferNext(seq,entry)
                }
            }
        }
    }
    private fun prebufferNext(seq:Int,entry:WarmEntry){
        if(seq!=preloadSeq||task?.key==entry.id||preId==entry.id)return
        val src=entry.resolved
        releasePrePlayer()
        val p=runCatching{ExoPlayer.Builder(host).setTrackSelector(trackSelector(vertical)).setLoadControl(fastLoadControl(true)).build()}.getOrNull()?:return
        prePlayer=p;preId=entry.id;preSource=src;preBufStartAt=SystemClock.elapsedRealtime()
        p.volume=0f
        p.addListener(object:Player.Listener{
            override fun onPlaybackStateChanged(state:Int){
                if(prePlayer===p&&state==Player.STATE_READY){
                    logDiag("PREBUF-READY ${shortId(entry.id)} ${SystemClock.elapsedRealtime()-preBufStartAt}ms buf=${p.bufferedPosition}ms")
                }
            }
            override fun onPlayerError(error:PlaybackException){
                if(prePlayer===p){logDiag("PREBUF-ERR ${shortId(entry.id)} ${error.errorCodeName}");releasePrePlayer()}
            }
        })
        runCatching{
            p.setMediaSource(buildMediaSource(entry.task,src))
            p.prepare();p.playWhenReady=false
            logDiag("PREBUF-START ${shortId(entry.id)} ${src.height}p/${if(src.hls)"HLS" else "MP4"}")
        }.onFailure{releasePrePlayer()}
    }
    fun networkChanged(){
        clearPreload()
        resolver.clear()
        if(player?.playbackState==Player.STATE_BUFFERING&&!switched){
            sources=emptyList();recover()
        }
    }
    private fun recover(){
        if(task==null||switched)return
        val current=task!!
        if(current.site!="ph")resolver.invalidate(current.site,current.id)
        val p=player
        val pos=p?.currentPosition?.takeIf{it>0}?:pendingPosition
        val play=p?.playWhenReady?:true
        if(++attempts>2){failed("media");return}
        val bad=selected?.url?.toString()
        sources=sources.filter{it.url.toString()!=bad&&it.height<=limitHeight}
        if(sources.isEmpty()){
            val previous=task!!
            previous.stop();task=Transfer(previous.id,previous.site){}
        }
        selected=null
        resolve(limitHeight,pos,play)
    }
    @Volatile private var generation=0
    private var mini=false
    private var vertical=false
    private var portfolio=0
    private var immersive=false
    private var suspended=false
    private var privateMode=false
    private var screenLocked=false
    private var adjustMode=0 // 0=none, 1=seek, 2=brightness, 3=volume
    private var startBrightness=0.5f
    private var startVolume=0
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
    private var tapHintUntil=0L
    private var swipeDir=0
    private var vDragAxis=0
    private var vDragDx=0f
    private var vDragDy=0f
    private var vSwipeHandled=false
    private fun applyVertDrag(tx:Float,ty:Float){
        val h=box.height.coerceAtLeast(1).toFloat()
        val w=box.width.coerceAtLeast(1).toFloat()
        val p=if(vDragAxis==1)(abs(ty)/h).coerceIn(0f,0.6f) else (abs(tx)/w).coerceIn(0f,0.6f)
        val sc=1f-p*0.09f
        val al=(1f-p*0.65f).coerceIn(0.35f,1f)
        for(v in listOf(screen,vPoster)){
            v.animate().cancel();v.translationX=tx;v.translationY=ty;v.scaleX=sc;v.scaleY=sc;v.alpha=al
        }
        for(v in listOf(vInfoBox,vRail)){
            v.animate().cancel();v.translationX=tx*0.85f;v.translationY=ty*0.85f;v.alpha=(1f-p*1.1f).coerceIn(0.15f,1f)
        }
    }
    private fun resetVertDrag(animated:Boolean=true){
        val interp=android.view.animation.DecelerateInterpolator(1.8f)
        for(v in listOf(screen,vPoster,vInfoBox,vRail)){
            v.animate().cancel()
            if(animated)v.animate().translationX(0f).translationY(0f).scaleX(1f).scaleY(1f).alpha(1f).setDuration(210).setInterpolator(interp).start()
            else{v.translationX=0f;v.translationY=0f;v.scaleX=1f;v.scaleY=1f;v.alpha=1f}
        }
    }
    private fun triggerVertSwipe(kind:String){
        vSwipeHandled=true
        val h=box.height.coerceAtLeast(dp(400)).toFloat()
        val w=box.width.coerceAtLeast(dp(300)).toFloat()
        val interp=android.view.animation.AccelerateInterpolator(1.4f)
        when(kind){
            "next"->{
                swipeDir=-1
                for(v in listOf(screen,vPoster,vInfoBox,vRail))v.animate().translationY(-h*0.38f).alpha(0.15f).scaleX(0.94f).scaleY(0.94f).setDuration(130).setInterpolator(interp).start()
                js("verticalSwipe('next')")
            }
            "prev"->{
                swipeDir=1
                for(v in listOf(screen,vPoster,vInfoBox,vRail))v.animate().translationY(h*0.38f).alpha(0.15f).scaleX(0.94f).scaleY(0.94f).setDuration(130).setInterpolator(interp).start()
                js("verticalSwipe('prev')")
            }
            "author"->{
                for(v in listOf(screen,vPoster,vInfoBox,vRail))v.animate().translationX(-w*0.22f).alpha(0.6f).setDuration(140).setInterpolator(interp).withEndAction{resetVertDrag(true)}.start()
                js("verticalSwipe('author')")
            }
            "exitPortfolio"->{
                for(v in listOf(screen,vPoster))v.animate().translationX(w*0.22f).alpha(0.75f).setDuration(140).setInterpolator(interp).withEndAction{resetVertDrag(true)}.start()
                js("verticalPortfolio('exit')")
            }
        }
    }
    private val hide=Runnable{controls(false)}
    private fun js(code:String){web.evaluateJavascript("window.pgoVideo?."+code,null)}
    private fun time(ms:Long):String{
        val seconds=ms.coerceAtLeast(0)/1000
        return "%02d:%02d".format(seconds/60,seconds%60)
    }
    private fun setImmersive(on:Boolean){
        if(immersive==on)return
        immersive=on
        js("verticalImmersive($on)")
        layout()
        if(on){tapHintUntil=SystemClock.elapsedRealtime()+900;showHint("沉浸模式 · 任意操作退出")}
    }
    private fun controls(show:Boolean){
        if(screenLocked){
            bar.visibility=View.GONE;options.visibility=View.GONE
            unlockButton.visibility=if(show&&!mini&&!inPip)View.VISIBLE else View.GONE
            handler.removeCallbacks(hide)
            if(show)handler.postDelayed(hide,3000)
            return
        }
        unlockButton.visibility=View.GONE
        val vDocked=vertical&&portfolio!=1&&!mini&&!inPip&&!landscape&&task!=null
        if(vDocked&&immersive){
            bar.setBackgroundColor(0x2808090e.toInt())
            bar.visibility=View.VISIBLE
            toggle.visibility=View.GONE;immersiveBtn.visibility=View.GONE;exitVertBtn.visibility=View.GONE;full.visibility=View.GONE
            options.visibility=View.GONE
            handler.removeCallbacks(hide)
            return
        }
        toggle.visibility=View.VISIBLE;full.visibility=View.VISIBLE
        immersiveBtn.visibility=if(vDocked&&portfolio==0)View.VISIBLE else View.GONE
        exitVertBtn.visibility=if(vDocked&&portfolio==0)View.VISIBLE else View.GONE
        loopModeBtn.visibility=if(!mini&&!inPip&&(!vertical||portfolio==0))View.VISIBLE else View.GONE
        val display=show&&!mini&&!inPip&&!(vertical&&portfolio==1)
        val vTopAlways=vDocked&&portfolio==0
        bar.setBackgroundColor(if(vDocked)0x6608090e.toInt() else 0xb0121319.toInt())
        bar.visibility=if(vDocked||display)View.VISIBLE else View.GONE
        options.visibility=if(vTopAlways||display)View.VISIBLE else View.GONE
        options.setBackgroundColor(if(vTopAlways)0x6608090e.toInt() else 0xb0121319.toInt())
        handler.removeCallbacks(hide)
        if(display&&!vTopAlways&&!seeking)handler.postDelayed(hide,3500)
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
        override fun onDown(e:MotionEvent):Boolean{seekTarget=-1;adjustMode=0;vDragAxis=0;vDragDx=0f;vDragDy=0f;vSwipeHandled=false;return true}
        override fun onSingleTapConfirmed(e:MotionEvent):Boolean{
            if(mini){js("expand()");return true}
            if(screenLocked){controls(!unlockButton.isShown);return true}
            if(vertical&&!landscape&&portfolio==1)js("verticalPortfolio('collapse')")
            else if(vertical&&!landscape){
                val edgeW=box.width*0.25f
                when{
                    e.x<edgeW -> seekBy(-tapSeekMs)
                    e.x>box.width-edgeW -> seekBy(tapSeekMs)
                    else -> {
                        togglePlay()
                        val playingNow=player?.playWhenReady==true
                        tapHintUntil=SystemClock.elapsedRealtime()+850
                        showHint(if(playingNow)"▶ 继续播放" else "⏸ 已暂停")
                        controls(!playingNow)
                    }
                }
            }
            else controls(!bar.isShown)
            return true
        }
        override fun onDoubleTap(e:MotionEvent):Boolean{
            if(mini||screenLocked)return false
            if(vertical&&!landscape&&portfolio==0){
                val edgeW=box.width*0.25f
                when{
                    e.x<edgeW -> seekBy(-dblSeekMs)
                    e.x>box.width-edgeW -> seekBy(dblSeekMs)
                    else -> {
                        val nextLiked=!vLiked
                        vLiked=nextLiked
                        tapHintUntil=SystemClock.elapsedRealtime()+900
                        showHint(if(nextLiked)"♥ 已喜欢" else "♡ 已取消喜欢")
                        js("verticalLike()")
                    }
                }
                return true
            }
            togglePlay();return true
        }
        override fun onFling(e1:MotionEvent?,e2:MotionEvent,vx:Float,vy:Float):Boolean{
            if(!vertical||mini||landscape||screenLocked||e1==null||adjustMode==2||adjustMode==3||vSwipeHandled)return false
            val dx=e2.x-e1.x;val dy=e2.y-e1.y
            if(portfolio>0){
                if(abs(dx)>abs(dy)&&dx>dp(55)){
                    triggerVertSwipe("exitPortfolio")
                    return true
                }
                return false
            }
            if(abs(dy)>abs(dx)&&abs(dy)>dp(48)){
                triggerVertSwipe(if(dy<0)"next" else "prev")
                return true
            }
            if(abs(dx)>abs(dy)&&dx<-dp(55)){
                triggerVertSwipe("author")
                return true
            }
            return false
        }
        override fun onLongPress(e:MotionEvent){
            if(mini||screenLocked||seekTarget>=0||vDragAxis!=0||player?.isPlaying!=true)return
            holding=true
            val fastRate=if(rate>=2f)3f else 2f
            box.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            player?.setPlaybackSpeed(fastRate)
            showHint("⏩ ${fastRate.toInt()}× 倍速播放中")
        }
        override fun onScroll(start:MotionEvent?,e:MotionEvent,dx:Float,dy:Float):Boolean{
            if(start==null||holding||mini||screenLocked)return false
            if(vertical&&!landscape){
                val totalX=e.x-start.x;val totalY=e.y-start.y
                if(portfolio>0){
                    if(vDragAxis==0&&abs(totalX)>abs(totalY)&&totalX>dp(12))vDragAxis=2
                    if(vDragAxis==2&&totalX>0){
                        vDragDx=totalX
                        applyVertDrag((totalX*0.55f).coerceIn(0f,box.width*0.35f),0f)
                        showHint(if(totalX>dp(68))"→ 松手返回竖屏播放" else "→ 右滑返回竖屏")
                        return true
                    }
                    return false
                }
                val edgeW=box.width*0.25f
                val onLeftEdge=start.x<edgeW
                val onRightEdge=start.x>box.width-edgeW
                if(adjustMode==0&&vDragAxis==0){
                    val yUp=start.y-e.y
                    if((onLeftEdge||onRightEdge)&&abs(yUp)>abs(totalX)&&abs(yUp)>dp(12)){
                        adjustMode=if(onLeftEdge)2 else 3
                        if(adjustMode==2){
                            val cur=host.window.attributes.screenBrightness
                            startBrightness=if(cur<0f)0.5f else cur
                        }else{
                            val am=host.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                            startVolume=am.getStreamVolume(AudioManager.STREAM_MUSIC)
                        }
                    }else if(abs(totalY)>abs(totalX)&&abs(totalY)>dp(10)){
                        vDragAxis=1
                    }else if(abs(totalX)>abs(totalY)&&totalX<-dp(10)){
                        vDragAxis=2
                    }else return false
                }
                val y=start.y-e.y
                if(adjustMode==2){
                    val next=(startBrightness+y/(box.height.coerceAtLeast(1)*0.65f)).coerceIn(0.04f,1f)
                    val lp=host.window.attributes;lp.screenBrightness=next;host.window.attributes=lp
                    showHint("☀ 亮度 ${(next*100).roundToInt()}%")
                    return true
                }
                if(adjustMode==3){
                    val am=host.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                    val maxV=am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
                    val next=(startVolume+(y/(box.height.coerceAtLeast(1)*0.65f)*maxV).roundToInt()).coerceIn(0,maxV)
                    am.setStreamVolume(AudioManager.STREAM_MUSIC,next,0)
                    showHint("🔊 音量 ${(next*100/maxV)}%")
                    return true
                }
                if(vDragAxis==1){
                    vDragDy=totalY
                    val maxD=box.height.coerceAtLeast(dp(300))*0.42f
                    applyVertDrag(0f,(totalY*0.62f).coerceIn(-maxD,maxD))
                    showHint(when{
                        totalY<-dp(68)->"↑ 松手切换下一部"
                        totalY>dp(68)->"↓ 松手切换上一部"
                        totalY<0->"↑ 上滑下一部"
                        else->"↓ 下滑上一部"
                    })
                    return true
                }
                if(vDragAxis==2){
                    vDragDx=totalX
                    val tx=(totalX*0.52f).coerceIn(-box.width*0.32f,0f)
                    applyVertDrag(tx,0f)
                    showHint(if(totalX<-dp(68))"← 松手查看作者作品集" else "← 左滑作品集")
                    return true
                }
                return false
            }
            val x=e.x-start.x;val y=start.y-e.y
            if(adjustMode==0){
                if(abs(y)>abs(x)&&abs(y)>dp(10)){
                    adjustMode=if(start.x<box.width/2f)2 else 3
                    if(adjustMode==2){
                        val cur=host.window.attributes.screenBrightness
                        startBrightness=if(cur<0f)0.5f else cur
                    }else{
                        val am=host.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                        startVolume=am.getStreamVolume(AudioManager.STREAM_MUSIC)
                    }
                }else if(abs(x)>abs(y)&&abs(x)>dp(10)){
                    adjustMode=1
                }else return false
            }
            if(adjustMode==2){
                val next=(startBrightness+y/(box.height.coerceAtLeast(1)*0.65f)).coerceIn(0.04f,1f)
                val lp=host.window.attributes;lp.screenBrightness=next;host.window.attributes=lp
                showHint("亮度 ${(next*100).roundToInt()}%")
                return true
            }
            if(adjustMode==3){
                val am=host.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val maxV=am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
                val next=(startVolume+(y/(box.height.coerceAtLeast(1)*0.65f)*maxV).roundToInt()).coerceIn(0,maxV)
                am.setStreamVolume(AudioManager.STREAM_MUSIC,next,0)
                showHint("音量 ${(next*100/maxV)}%")
                return true
            }
            val p=player?:return false
            if(!p.isCurrentMediaItemSeekable||p.duration<=0)return false
            seekTarget=(p.currentPosition+(x/box.width.coerceAtLeast(1)*min(120000L,p.duration)).toLong()).coerceIn(0,p.duration)
            showHint(time(seekTarget)+" / "+time(p.duration))
            return true
        }
    })
    private fun showPoster(url:String){
        if(url.isBlank()||privateMode){vPoster.setImageDrawable(null);vPoster.visibility=View.GONE;return}
        val seq=generation
        vPoster.visibility=View.VISIBLE
        preloadWorker.execute{
            val bmp=runCatching{
                Covers.get(url,false).data.use{BitmapFactory.decodeStream(it)}
            }.getOrNull()?:return@execute
            handler.post{if(seq==generation&&!firstFrameLogged){vPoster.setImageBitmap(bmp);vPoster.visibility=View.VISIBLE}}
        }
    }
    init{
        frame.addView(box,bounds)
        box.addView(vPoster,FrameLayout.LayoutParams(-1,-1,Gravity.CENTER))
        box.addView(screen,FrameLayout.LayoutParams(-1,-1,Gravity.CENTER))
        box.addView(hint,FrameLayout.LayoutParams(-2,-2,Gravity.CENTER))
        bar.addView(toggle);bar.addView(seek,LinearLayout.LayoutParams(0,-2,1f));bar.addView(clock)
        bar.addView(immersiveBtn,LinearLayout.LayoutParams(dp(38),dp(38)))
        bar.addView(exitVertBtn,LinearLayout.LayoutParams(dp(38),dp(38)))
        bar.addView(full,LinearLayout.LayoutParams(dp(38),dp(38)))
        options.addView(loopModeBtn);options.addView(quality);options.addView(speed);options.addView(lockButton)
        if(host.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE))options.addView(pipButton)
        box.addView(bar,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM))
        box.addView(options,FrameLayout.LayoutParams(-2,-2,Gravity.TOP or Gravity.END))
        box.addView(unlockButton,FrameLayout.LayoutParams(-2,-2,Gravity.END or Gravity.BOTTOM).apply{rightMargin=dp(16);bottomMargin=dp(18)})
        vInfoBox.addView(vAuthorText);vInfoBox.addView(vTitleText);vInfoBox.addView(vTagsText);vInfoBox.addView(vHintText)
        box.addView(vInfoBox,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM).apply{bottomMargin=dp(42)})
        vAuthorText.setOnClickListener{js("verticalAction('author')")}
        val vlp=LinearLayout.LayoutParams(dp(42),dp(42)).apply{topMargin=dp(10)}
        for(b in listOf(vAvatar,vLike,vStar,vNope,vDown))vRail.addView(b,LinearLayout.LayoutParams(vlp))
        box.addView(vRail,FrameLayout.LayoutParams(-2,-2,Gravity.END or Gravity.BOTTOM).apply{rightMargin=dp(10);bottomMargin=dp(52)})
        vAvatar.setOnClickListener{js("verticalAction('author')")}
        vLike.setOnClickListener{js("verticalAction('like')")}
        vStar.setOnClickListener{js("verticalAction('star')")}
        vNope.setOnClickListener{js("verticalAction('nope')")}
        vDown.setOnClickListener{js("verticalAction('download')")}
        box.addOnLayoutChangeListener{_,_,_,_,_,_,_,_,_->resize()}
        box.setOnTouchListener{_,event->
            if(immersive&&event.actionMasked==MotionEvent.ACTION_DOWN){
                setImmersive(false)
                return@setOnTouchListener true
            }
            gestures.onTouchEvent(event)
            if(event.actionMasked==MotionEvent.ACTION_UP||event.actionMasked==MotionEvent.ACTION_CANCEL){
                if(holding)player?.setPlaybackSpeed(rate)
                if(seekTarget>=0&&event.actionMasked==MotionEvent.ACTION_UP)player?.seekTo(seekTarget)
                if(vDragAxis!=0&&!vSwipeHandled){
                    val committed=event.actionMasked==MotionEvent.ACTION_UP&&when{
                        vDragAxis==1&&vDragDy<-dp(68)->{triggerVertSwipe("next");true}
                        vDragAxis==1&&vDragDy>dp(68)->{triggerVertSwipe("prev");true}
                        vDragAxis==2&&portfolio==0&&vDragDx<-dp(68)->{triggerVertSwipe("author");true}
                        vDragAxis==2&&portfolio>0&&vDragDx>dp(68)->{triggerVertSwipe("exitPortfolio");true}
                        else->false
                    }
                    if(!committed)resetVertDrag(true)
                }
                holding=false;seekTarget=-1;adjustMode=0;vDragAxis=0;vDragDx=0f;vDragDy=0f;vSwipeHandled=false
                if(SystemClock.elapsedRealtime()>=tapHintUntil)showHint("")
            }
            true
        }
        action(toggle){togglePlay()}
        action(loopModeBtn){
            vertLoop=!vertLoop
            loopModeBtn.text=if(vertLoop)"循环" else "连播"
            tapHintUntil=SystemClock.elapsedRealtime()+950
            showHint(if(vertLoop)"↻ 单曲循环" else "⏭ 播完自动连播")
        }
        immersiveBtn.setOnClickListener{setImmersive(true)}
        exitVertBtn.setOnClickListener{js("verticalExit()")}
        full.setOnClickListener{controls(true);fullscreen(!landscape)}
        action(lockButton){screenLocked=true;controls(true);tapHintUntil=SystemClock.elapsedRealtime()+900;showHint("已锁定屏幕")}
        unlockButton.minHeight=dp(40)
        unlockButton.setOnClickListener{screenLocked=false;controls(true);tapHintUntil=SystemClock.elapsedRealtime()+800;showHint("已解锁")}
        action(pipButton){enterPip(false)}
        runCatching{
            val f=IntentFilter().apply{addAction("app.pgo.mobile.PIP_TOGGLE");addAction("app.pgo.mobile.PIP_NEXT")}
            if(Build.VERSION.SDK_INT>=33)host.registerReceiver(pipReceiver,f,Context.RECEIVER_NOT_EXPORTED)
            else @Suppress("DEPRECATION") host.registerReceiver(pipReceiver,f)
            pipReceiverRegistered=true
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
                val chosen=heights.getOrNull(i-1)?:Int.MAX_VALUE
                (player?.trackSelector as? DefaultTrackSelector)?.let{ts->
                    ts.parameters=ts.buildUponParameters().clearVideoSizeConstraints().setMaxVideoBitrate(Int.MAX_VALUE).build()
                }
                resolve(chosen,pos,play)
            }
        }
        seek.setOnSeekBarChangeListener(object:SeekBar.OnSeekBarChangeListener{
            private var startPos=0L
            override fun onStartTrackingTouch(s:SeekBar){if(immersive)setImmersive(false);startPos=player?.currentPosition?:0L;seeking=true;controls(true)}
            override fun onProgressChanged(s:SeekBar,v:Int,user:Boolean){
                if(!user)return
                val dur=player?.duration?:0L
                val target=dur*v/1000
                clock.text=time(target)+" / "+time(dur)
                if(dur>0){
                    val delta=(target-startPos)/1000
                    val sign=if(delta>=0)"+" else "-"
                    showHint("${time(target)} / ${time(dur)}  ($sign${abs(delta)}s)")
                }
            }
            override fun onStopTrackingTouch(s:SeekBar){
                player?.let{if(it.duration>0)it.seekTo(it.duration*s.progress/1000)}
                seeking=false;showHint("");controls(true)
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
        box.visibility=if(task!=null&&!suspended&&(fill||visible))View.VISIBLE else View.GONE
        box.layoutParams=if(fill)FrameLayout.LayoutParams(-1,-1) else bounds
        val showVert=vertical&&portfolio==0&&!immersive&&!screenLocked&&!suspended&&!mini&&!fill&&task!=null
        val showDockedBar=vertical&&portfolio!=1&&!suspended&&!mini&&!fill&&task!=null
        vRail.visibility=if(showVert)View.VISIBLE else View.GONE
        vInfoBox.visibility=if(showVert)View.VISIBLE else View.GONE
        if(showDockedBar)controls(false)
        else if(mini||inPip||suspended||(vertical&&portfolio==1)){controls(false);showHint("")}
    }
    private fun fullscreen(on:Boolean){
        if(on&&immersive)setImmersive(false)
        landscape=on;full.invalidate()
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
    private fun syncPrivacy(value:Boolean){
        if(privateMode==value)return
        privateMode=value
        clearPreload()
        resolver.clear()
        synchronized(diagLogs){diagLogs.clear()}
    }
    private fun syncSites(a:JSONObject){
        val enabled=a.optJSONArray("enabledSites")?:return
        val next=(0 until enabled.length()).mapNotNull{enabled.optString(it).takeIf{s->s in listOf("ph","eporner","xv","jable","missav")}}.toSet()
        val disabled=enabledSites-next
        enabledSites=next
        val site=a.optString("site")
        warmNext=a.optBoolean("warmNext",true)
        syncPrivacy(a.optBoolean("private",false))
        if(disabled.isNotEmpty()){
            if(task?.site in disabled)close()
            clearPreload()
            if(disabled.any{it!="ph"})resolver.clear()
        }else if(!warmNext)clearPreload()
        if(!privateMode&&warmNext&&foreground&&site in setOf("eporner","xv")&&site in next)resolver.prime()
    }
    fun command(a:JSONObject):JSONObject{
        if(a.optString("action")=="prime"){syncSites(a);return JSONObject()}
        if(a.optString("action")=="vdiag")return JSONObject().put("report",diagReport())
        if(a.optString("action")=="vprefs"){
            val tSec=a.optInt("tapSeekSec",10).coerceIn(1,120)
            val dSec=a.optInt("dblSeekSec",30).coerceIn(1,300)
            tapSeekMs=tSec*1000L;dblSeekMs=dSec*1000L
            if(a.has("bgPlay")){
                bgPlay=a.optBoolean("bgPlay",false)
                player?.setWakeMode(if(bgPlay)C.WAKE_MODE_NETWORK else C.WAKE_MODE_NONE)
            }
            if(a.has("bgMask"))bgMask=a.optString("bgMask","follow")
            if(a.has("bgNoisyPause")){
                bgNoisyPause=a.optBoolean("bgNoisyPause",true)
                player?.setHandleAudioBecomingNoisy(bgNoisyPause)
            }
            if(a.has("bgAudioFocus")){
                bgAudioFocus=a.optBoolean("bgAudioFocus",true)
                player?.setAudioAttributes(AudioAttributes.DEFAULT,bgAudioFocus)
            }
            if(a.has("autoPip"))autoPip=a.optBoolean("autoPip",false)
            if(a.has("private"))syncPrivacy(a.optBoolean("private",false))
            if(player!=null)syncMediaSession()
            return JSONObject()
        }
        val token=a.getInt("serial")
        if(a.getString("action")=="open"){
            val id=a.getString("id")
            val site=a.optString("site","ph")
            if(site !in enabledSites||!MediaPolicy.playback(site,id))return failure("此来源不支持原生播放")
            val key=MediaPolicy.key(site,id)
            val isVert=a.optBoolean("vertical",false)
            syncPrivacy(a.optBoolean("private",false))
            if(a.has("tapSeekSec"))tapSeekMs=a.optInt("tapSeekSec",10).coerceIn(1,120)*1000L
            if(a.has("dblSeekSec"))dblSeekMs=a.optInt("dblSeekSec",30).coerceIn(1,300)*1000L
            if(a.has("bgPlay"))bgPlay=a.optBoolean("bgPlay",false)
            if(a.has("bgMask"))bgMask=a.optString("bgMask","follow")
            if(a.has("bgNoisyPause"))bgNoisyPause=a.optBoolean("bgNoisyPause",true)
            if(a.has("bgAudioFocus"))bgAudioFocus=a.optBoolean("bgAudioFocus",true)
            if(a.has("autoPip"))autoPip=a.optBoolean("autoPip",false)
            metaTitle=a.optString("title","")
            metaAuthor=a.optString("author","")
            metaCover=null
            val coverUrl=a.optString("cover","")
            val hitPre=if(preId==key&&prePlayer!=null&&preSource!=null)Pair(prePlayer!!,preSource!!) else null
            if(hitPre!=null){prePlayer=null;preId="";preSource=null}
            else releasePrePlayer()
            val entry=warmPool.remove(key)
            val hitWarm=entry?.takeIf{it.fresh(SystemClock.elapsedRealtime())}
            if(hitWarm==null)entry?.task?.stop()
            cancelPreloadJobs(key)
            close(keepWarm=true);played=0;covered=0;startedAt=0;serial=token;vertical=isVert
            launchMode="resolve"
            if(coverUrl.isNotEmpty())loadMetaCover(coverUrl)
            openAt=SystemClock.elapsedRealtime();prepareAt=openAt;firstFrameLogged=false
            if(isVert){
                val dir=if(swipeDir==0)-1 else swipeDir
                swipeDir=0
                val startY=if(dir<0)dp(170).toFloat() else -dp(170).toFloat()
                val interp=android.view.animation.DecelerateInterpolator(1.7f)
                for(v in listOf(screen,vPoster,vInfoBox,vRail)){
                    v.animate().cancel()
                    v.translationX=0f;v.translationY=startY;v.scaleX=0.94f;v.scaleY=0.94f;v.alpha=0.25f
                    v.animate().translationY(0f).scaleX(1f).scaleY(1f).alpha(1f).setDuration(240).setInterpolator(interp).start()
                }
                if(hitPre==null&&coverUrl.isNotEmpty())showPoster(coverUrl)
            }else resetVertDrag(false)
            val pos=a.optLong("position",0L).coerceAtLeast(0)
            val initialLimit=if(isVert)720 else Int.MAX_VALUE
            if(hitPre!=null&&hitWarm!=null){
                val stName=when(hitPre.first.playbackState){Player.STATE_READY->"READY";Player.STATE_BUFFERING->"BUF";else->"IDLE"}
                logDiag("OPEN ${shortId(id)} HIT-PRE state=$stName buf=${hitPre.first.bufferedPosition}ms ${hitPre.second.height}p")
                task=hitWarm.task;sources=hitWarm.sources;selected=hitPre.second;limitHeight=initialLimit
                launchMode="prebuffer"
                adoptPrePlayer(hitPre.first,hitPre.second,pos,true);return JSONObject()
            }
            hitPre?.first?.release()
            if(hitWarm!=null){
                task=hitWarm.task;sources=hitWarm.sources
                logDiag("OPEN $site ${shortId(id)} HIT-WARM ${hitWarm.resolved.height}p/${if(hitWarm.resolved.hls)"HLS" else "MP4"}")
                selected=hitWarm.resolved;limitHeight=initialLimit
                launchMode="warm"
                try{prepare(hitWarm.task,hitWarm.resolved,pos,true);return JSONObject()}catch(_:Exception){selected=null}
            }else{
                logDiag("OPEN ${shortId(id)} MISS (vert=$isVert)")
                task=Transfer(id,site){}
            }
            resolve(initialLimit,pos,true);return JSONObject()
        }
        if(token!=serial)return JSONObject()
        if(a.optString("action")=="close"){
            close(keepWarm=a.optBoolean("keepWarm",false))
            return JSONObject()
        }
        val site=a.optString("site","ph")
        if(a.optString("action")=="warm"){
            if(!vertical)preload(site,listOf(a.optString("id")))
            return JSONObject()
        }
        if(a.optString("action")=="preload"){
            val arr=a.optJSONArray("ids")
            val list=if(arr!=null)(0 until arr.length()).mapNotNull{arr.optString(it).takeIf{s->s.isNotEmpty()}} else emptyList()
            preload(site,list);return JSONObject()
        }
        if(task==null)return JSONObject()
        when(a.optString("action")){
            "layout"->{
                val scale=web.width.toDouble()/a.getDouble("viewport").coerceAtLeast(1.0)
                fun px(k:String)=(a.getDouble(k)*scale).roundToInt()
                bounds=FrameLayout.LayoutParams(px("w").coerceAtLeast(1),px("h").coerceAtLeast(1)).apply{
                    leftMargin=px("x");topMargin=px("y")
                }
                mini=a.optBoolean("mini");vertical=a.optBoolean("vertical");portfolio=a.optInt("portfolio",0);visible=a.optBoolean("visible");layout()
            }
            "vmeta"->{
                val initial=a.optString("author","P").ifBlank{"P"}.take(1)
                val liked=a.optBoolean("liked")
                vLiked=liked
                val starred=a.optBoolean("starred")
                val priv=a.optBoolean("private")
                vAvatar.text=initial
                vAuthorText.text=a.optString("authorLine","")
                vTitleText.text=a.optString("title","")
                val tags=a.optString("tags","")
                if(a.optString("title","").isNotBlank())metaTitle=a.optString("title","")
                if(a.optString("author","").isNotBlank())metaAuthor=a.optString("author","")
                vTagsText.text=tags
                vTagsText.visibility=if(tags.isEmpty())View.GONE else View.VISIBLE
                vLike.visibility=if(priv)View.GONE else View.VISIBLE
                vNope.visibility=if(priv)View.GONE else View.VISIBLE
                vLike.text=if(liked)"♥" else "♡"
                vLike.setTextColor(if(liked)0xffff6b8b.toInt() else Color.WHITE)
                vLike.background=circleBg(if(liked)0xb8341724.toInt() else 0x88141620.toInt(),if(liked)0xffff6b8b.toInt() else 0)
                vStar.text=if(starred)"★" else "☆"
                vStar.setTextColor(if(starred)0xffffad59.toInt() else Color.WHITE)
            }
            "toggle"->togglePlay()
            "suspend"->{suspended=true;player?.pause();layout()}
            "resume"->{suspended=false;layout();if(foreground||inPip||bgPlay)player?.play()}
        }
        return JSONObject()
    }
    private fun resolve(limit:Int,pos:Long,play:Boolean){
        val t=task?:return
        val seq=++generation
        limitHeight=limit;pendingPosition=pos;bufferingAt=0L
        if(t.site!="ph"&&!foreground&&!inPip&&!bgPlay){
            resumeResolution=true
            switched=false
            return
        }
        val cached=sources
        val retry=attempts>0
        val privateRequest=privateMode
        showHint(if(attempts==0)"正在解析视频…" else "正在切换来源…");switched=true
        worker.execute{
            if(seq!=generation)return@execute
            try{
                val t0=SystemClock.elapsedRealtime()
                var trace="FAST"
                val (choices,source)=if(t.site=="ph"){
                    val inputs=cached.ifEmpty{
                        if(!retry)runCatching{t.fastSources()}.getOrElse{trace="FULL";t.sources()} else {trace="FULL";t.sources()}
                    }
                    val pick=if(!retry&&trace=="FAST")runCatching{t.pickFast(inputs,limit)}.getOrElse{t.playable(inputs,limit)} else t.playable(inputs,limit)
                    inputs to pick
                }else if(t.site=="jable"||t.site=="missav"){
                    trace="JAV"
                    val inputs=cached.ifEmpty{JavFeed.resolveSources(t.site,t.id)}
                    inputs to inputs.first()
                }else{
                    trace="SELECT"
                    val inputs=cached.ifEmpty{
                        resolver.resolve(t.site,t.id,privateRequest,retry,false){seq==generation&&!t.stopped}
                            .also{trace=resolver.lastTrace()}
                    }
                    t.portalSource(inputs,limit)
                }
                val parseMs=SystemClock.elapsedRealtime()-t0
                handler.post{
                    if(seq==generation){
                        if(!firstFrameLogged&&(retry||trace.startsWith("CACHE")))launchMode=if(retry)"resolve" else "cache"
                        logDiag("PARSE ${t.site} ${shortId(t.id)} ${parseMs}ms $trace -> ${source.height}p/${if(source.hls)"HLS" else "MP4"}")
                        selected=source;sources=choices
                        try{prepare(t,source,pos,play)}catch(_:Exception){switched=false;recover()}
                    }
                }
             }catch(e:Exception){handler.post{
                if(seq==generation){
                    val code=e.message?.takeIf{Regex("YT-[a-z-]{1,24}").matches(it)}
                        ?:if(e is java.io.IOException)"network" else "source"
                    logDiag("PARSE-ERR ${t.site} ${shortId(t.id)} ${e.javaClass.simpleName} $code")
                    switched=false
                    if(attempts==0&&e is java.io.IOException&&e !is javax.net.ssl.SSLException)recover() else failed(code)
                }
            }}
        }
    }
    private fun buildMediaSource(t:Transfer,src:Source):MediaSource{
        val upstream=DataSource.Factory{CheckedMediaDataSource(t)}
        // Portal URLs can contain temporary query tokens. Do not persist them
        // in SimpleCache's on-disk index. The next player buffers in memory.
        val dsFactory:DataSource.Factory=if(!privateMode&&t.site=="ph"){
            val c=cache(host)
            if(c!=null)CacheDataSource.Factory().setCache(c).setUpstreamDataSourceFactory(upstream).setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR) else upstream
        }else upstream
        val factory=DefaultMediaSourceFactory(dsFactory)
        fun media(url:URL)=factory.createMediaSource(MediaItem.Builder().setUri(url.toString())
            .setMimeType(if(src.hls)MimeTypes.APPLICATION_M3U8 else MimeTypes.VIDEO_MP4).build())
        val video=media(src.url)
        return src.audio?.let{MergingMediaSource(true,video,media(it))}?:video
    }
    private fun attachPlayer(it:ExoPlayer){
        player=it;it.setVideoTextureView(screen);it.volume=1f
        it.setAudioAttributes(AudioAttributes.DEFAULT,bgAudioFocus)
        it.setHandleAudioBecomingNoisy(bgNoisyPause)
        it.setWakeMode(if(bgPlay)C.WAKE_MODE_NETWORK else C.WAKE_MODE_NONE)
        it.addListener(object:Player.Listener{
            override fun onIsPlayingChanged(isPlaying:Boolean){
                if(player!==it)return
                js("running($serial,$isPlaying)")
                sample()
                startedAt=if(isPlaying)SystemClock.elapsedRealtime() else 0L
            }
            override fun onRenderedFirstFrame(){
                if(player!==it||firstFrameLogged)return
                firstFrameLogged=true
                vPoster.visibility=View.GONE;vPoster.setImageDrawable(null)
                val now=SystemClock.elapsedRealtime()
                val sz=it.videoSize
                js("firstFrame($serial,${now-openAt},'${launchMode}')")
                logDiag("FIRST-FRAME ${shortId(task?.id?:"")} total=${now-openAt}ms buf=${now-prepareAt}ms ${sz.width}x${sz.height}")
            }
            override fun onPlayerError(error:PlaybackException){
                if(player===it){logDiag("PLAY-ERR ${shortId(task?.id?:"")} ${error.errorCodeName}");recover()}
            }
            override fun onVideoSizeChanged(size:VideoSize){
                if(size.height>0&&size.width>0){ratio=size.width*size.pixelWidthHeightRatio/size.height;resize()}
            }
            override fun onPlaybackStateChanged(state:Int){
                if(player!==it)return
                if(state==Player.STATE_ENDED){
                    save()
                    if(!mini){
                        if(vertLoop){it.seekTo(0);it.play()}
                        else if(vertical)js("verticalSwipe('next')")
                        else js("mediaNav('next')")
                    }else controls(true)
                }
            }
        })
    }
    private fun adoptPrePlayer(p:ExoPlayer,src:Source,pos:Long,play:Boolean){
        attachPlayer(p)
        val sz=p.videoSize
        if(sz.height>0&&sz.width>0){ratio=sz.width*sz.pixelWidthHeightRatio/sz.height;resize()}
        quality.text=if(src.height>0)"${src.height}p" else "默认"
        if(pos>=5000L){tapHintUntil=SystemClock.elapsedRealtime()+1600;showHint("已续播至 "+time(pos))}
        if(pos>0)p.seekTo(pos)
        p.setPlaybackSpeed(rate)
        p.playWhenReady=play&&!suspended&&(foreground||inPip||bgPlay)
        switched=false;if(pos<5000L)showHint("");controls(false);layout();syncMediaSession();handler.removeCallbacks(tick);handler.post(tick)
    }
    private fun prepare(t:Transfer,src:Source,pos:Long,play:Boolean){
        prepareAt=SystemClock.elapsedRealtime()
        val source=buildMediaSource(t,src)
        val p=player?:ExoPlayer.Builder(host).setTrackSelector(trackSelector(vertical)).setLoadControl(fastLoadControl(false)).build().also{attachPlayer(it)}
        quality.text=if(src.height>0)"${src.height}p" else "默认"
        if(pos>=5000L){tapHintUntil=SystemClock.elapsedRealtime()+1600;showHint("已续播至 "+time(pos))}
        p.setMediaSource(source,pos);p.setPlaybackSpeed(rate);p.prepare();p.playWhenReady=play&&!suspended&&(foreground||inPip||bgPlay)
        switched=false;controls(!vertical);syncMediaSession();handler.removeCallbacks(tick);handler.post(tick)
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
                syncMediaSession()
                updatePipParams()
            }
            box.keepScreenOn=p.isPlaying
            if(!switched&&p.playWhenReady&&p.playbackState==Player.STATE_BUFFERING&&foreground){
                val now=SystemClock.elapsedRealtime()
                if(bufferingAt==0L)bufferingAt=now
                if(now-bufferingAt>18000){recover();if(player==null)return}
            }else bufferingAt=0L
            if(!holding&&seekTarget<0&&!switched&&SystemClock.elapsedRealtime()>=tapHintUntil)showHint(if(!mini&&p.playbackState==Player.STATE_BUFFERING)"缓冲中…" else "")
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
    private fun failed(code:String){
        val token=serial
        task?.takeIf{it.site!="ph"}?.let{resolver.invalidate(it.site,it.id)}
        close()
        js("failed($token,${JSONObject.quote(code)})")
    }
    private fun close(keepWarm:Boolean=false){
        generation++;task?.stop();task=null;save(true)
        if(!keepWarm)clearPreload()
        if(privateMode)resolver.clear()
        handler.removeCallbacks(tick);handler.removeCallbacks(hide)
        val old=player;player=null;old?.release()
        attempts=0;selected=null;pendingPosition=0L;bufferingAt=0L;switched=false;resumeResolution=false
        sources=emptyList();playingState=null;visible=false;box.keepScreenOn=false
        mini=false;vertical=false;portfolio=0;if(immersive){immersive=false;js("verticalImmersive(false)")};suspended=false;screenLocked=false;holding=false;seeking=false;seekTarget=-1;adjustMode=0;seek.progress=0;showHint("")
        vPoster.visibility=View.GONE;vPoster.setImageDrawable(null);unlockButton.visibility=View.GONE
        if(landscape)fullscreen(false)
        if(!keepWarm){mediaSession?.isActive=false;MediaPlaybackService.stop(host)}
        layout();controls(false)
    }
    fun keepsBackgroundAudio():Boolean=bgPlay&&player?.playWhenReady==true
    fun foreground(){
        foreground=true
        player?.setVideoTextureView(screen)
        if(resumeResolution){
            resumeResolution=false
            resolve(limitHeight,pendingPosition,false)
        }
        if(MediaPlaybackService.running&&!bgPlay)MediaPlaybackService.stop(host)
    }
    fun background(){
        foreground=false;save()
        clearPreload()
        if(!inPip&&!bgPlay){
            // Do not let cancellation spawn a retry or autoplay behind the lock screen.
            if(switched&&task?.site in setOf("eporner","xv")){
                generation++
                switched=false
                resumeResolution=true
            }
            resolver.clear()
        }
        if(bgPlay&&player?.playWhenReady==true&&player?.playbackState!=Player.STATE_ENDED){
            if(!inPip)player?.clearVideoTextureView(screen)
            syncMediaSession(forceNotify=true)
        }else if(!inPip){
            player?.pause()
            MediaPlaybackService.stop(host)
        }
    }
    fun destroy(){
        clearPreload();close()
        if(pipReceiverRegistered){runCatching{host.unregisterReceiver(pipReceiver)};pipReceiverRegistered=false}
        handler.removeCallbacks(headsetClickCommit)
        MediaPlaybackService.actionListener=null
        MediaPlaybackService.stop(host)
        mediaSession?.release();mediaSession=null
        resolver.destroy()
        worker.shutdownNow();preloadWorker.shutdownNow();portalPreloader.shutdownNow();handler.removeCallbacksAndMessages(null)
    }
}
