package app.pgo.mobile

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.*
import android.widget.FrameLayout
import java.util.concurrent.Executors
import org.json.JSONObject

class MainActivity: Activity() {
    private val connectivity by lazy {getSystemService(android.net.ConnectivityManager::class.java)}
    private val changes=object:android.net.ConnectivityManager.NetworkCallback(){
        private var initial=true
        override fun onAvailable(network:android.net.Network){
            if(initial){initial=false;return}
            runOnUiThread{if(!isDestroyed)playback.networkChanged()}
        }
    }
    private val web by lazy { WebView(this) }
    private lateinit var xv:XvBrowser
    private lateinit var playback:Playback
    private lateinit var jav:JavBrowser
    private val store by lazy { StateStore(filesDir) }
    private val workCache by lazy { StateStore.workCache(filesDir) }
    private val feeds=Executors.newFixedThreadPool(4)
    private val disk=Executors.newSingleThreadExecutor()
    private var port:WebMessagePort?=null
    private val origin=Uri.parse("https://pgo.invalid")
    private val index="$origin/index.html"
    private var picker: ValueCallback<Array<Uri>>?=null
    private var folderReply:((JSONObject)->Unit)?=null
    private var exportPending:Pair<String,(JSONObject)->Unit>?=null
    private fun exportFile(name:String,content:String,reply:(JSONObject)->Unit){
        if(exportPending!=null){reply(failure("正在导出"));return}
        exportPending=content to reply
        try{
            val intent=Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json").putExtra(Intent.EXTRA_TITLE,name)
            startActivityForResult(intent,15)
        }catch(e:Exception){exportPending=null;reply(failure("无法打开保存对话框"))}
    }
    private fun biometricAvailable():Boolean{
        if(android.os.Build.VERSION.SDK_INT<28)return false
        if(android.os.Build.VERSION.SDK_INT>=29){
            val bm=getSystemService(android.hardware.biometrics.BiometricManager::class.java)
            if(bm!=null)return bm.canAuthenticate()==android.hardware.biometrics.BiometricManager.BIOMETRIC_SUCCESS
        }
        return packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_FINGERPRINT)
    }
    private fun biometricAuth(reply:(JSONObject)->Unit){
        if(!biometricAvailable()){reply(JSONObject().put("ok",false).put("error","设备不支持生物识别"));return}
        if(android.os.Build.VERSION.SDK_INT>=28){
            runOnUiThread{
                try{
                    val signal=android.os.CancellationSignal()
                    val prompt=android.hardware.biometrics.BiometricPrompt.Builder(this)
                        .setTitle("解锁 PGo")
                        .setSubtitle("请验证指纹或生物识别")
                        .setNegativeButton("使用密码",mainExecutor){_,_->reply(JSONObject().put("ok",false).put("error","已切换密码解锁"))}
                        .build()
                    prompt.authenticate(signal,mainExecutor,object:android.hardware.biometrics.BiometricPrompt.AuthenticationCallback(){
                        override fun onAuthenticationSucceeded(result:android.hardware.biometrics.BiometricPrompt.AuthenticationResult){
                            reply(JSONObject().put("ok",true))
                        }
                        override fun onAuthenticationError(errorCode:Int,errString:CharSequence){
                            reply(JSONObject().put("ok",false).put("error",errString.toString()))
                        }
                        override fun onAuthenticationFailed(){}
                    })
                }catch(e:Exception){reply(JSONObject().put("ok",false).put("error","生物识别启动失败"))}
            }
        }
    }
    private fun chooseFolder(reply:(JSONObject)->Unit){
        if(folderReply!=null){reply(failure("请选择目录"));return}
        folderReply=reply
        try{startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),13)}
        catch(e:Exception){folderReply=null;reply(failure("无法打开目录选择器"))}
    }
    private var full:View?=null
    private var exitFull:WebChromeClient.CustomViewCallback?=null

    private fun connect(){
        port?.close()
        val pair=web.createWebMessageChannel()
        port=pair[0]
        pair[0].setWebMessageCallback(object:WebMessagePort.WebMessageCallback(){
            override fun onMessage(channel:WebMessagePort,message:WebMessage){
                if(port!==pair[0])return
                val req=runCatching{JSONObject(message.data ?: return)}.getOrNull() ?: return
                val id=req.optInt("id")
                val op=req.optString("op")
                val args=req.optJSONObject("args") ?: return
                if(op=="copyDiagnostic"){
                    val copied=runCatching{
                        val report=args.getString("report")
                        require(web.url==index&&hasWindowFocus()&&report.startsWith("PGo ")&&report.length<=100000)
                        val clip=android.content.ClipData.newPlainText("PGo 诊断",report)
                        clip.description.extras=android.os.PersistableBundle().apply{
                            putBoolean("android.content.extra.IS_SENSITIVE",true)
                        }
                        getSystemService(android.content.ClipboardManager::class.java).setPrimaryClip(clip)
                    }.isSuccess
                    channel.postMessage(WebMessage(JSONObject().put("id",id).put("result",JSONObject().put("copied",copied)).toString()))
                    return
                }
                if(op=="xvBrowse"){
                    val opened=runCatching{
                        require(web.url==index&&full==null&&hasWindowFocus())
                        xv.open(args.getString("kind"),args.optString("value"),args.optBoolean("allowFollow",false))
                    }.isSuccess
                    channel.postMessage(WebMessage(JSONObject().put("id",id).put("result",JSONObject().put("opened",opened)).toString()))
                    return
                }
                if(op=="playback"){
                    if(args.optString("action")=="vprefs"&&args.optBoolean("bgPlay",false)&&android.os.Build.VERSION.SDK_INT>=33&&
                        checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED&&
                        !getPreferences(0).getBoolean("asked_bg_notif",false)){
                        getPreferences(0).edit().putBoolean("asked_bg_notif",true).apply()
                        requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),16)
                    }
                    val result=runCatching{playback.command(args)}.getOrElse{failure("playback")}
                    channel.postMessage(WebMessage(JSONObject().put("id",id).put("result",result).toString()))
                    return
                }
                if(op=="battery"){
                    val sub=args.optString("op","status")
                    val pm=getSystemService(android.os.PowerManager::class.java)
                    val ignoring=pm?.isIgnoringBatteryOptimizations(packageName)==true
                    if(sub=="open"){
                        val opened=runCatching{
                            startActivity(Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                            true
                        }.getOrDefault(false)
                        channel.postMessage(WebMessage(JSONObject().put("id",id).put("result",JSONObject().put("ignoring",ignoring).put("opened",opened)).toString()))
                    }else{
                        channel.postMessage(WebMessage(JSONObject().put("id",id).put("result",JSONObject().put("ignoring",ignoring)).toString()))
                    }
                    return
                }
                if(op=="biometric"){
                    val sub=args.optString("op")
                    if(sub=="available"){
                        channel.postMessage(WebMessage(JSONObject().put("id",id).put("result",JSONObject().put("available",biometricAvailable())).toString()))
                    }else{
                        biometricAuth{res->
                            runOnUiThread{if(port===pair[0]&&!isDestroyed)pair[0].postMessage(WebMessage(JSONObject().put("id",id).put("result",res).toString()))}
                        }
                    }
                    return
                }
                if(op=="exportFile"){
                    exportFile(args.optString("name","PGo-backup.json"),args.optString("content")){res->
                        runOnUiThread{if(port===pair[0]&&!isDestroyed)pair[0].postMessage(WebMessage(JSONObject().put("id",id).put("result",res).toString()))}
                    }
                    return
                }
                if(op=="download"&&args.optString("op")=="choose"){
                    chooseFolder { result->
                        if(port===pair[0]&&!isDestroyed)pair[0].postMessage(WebMessage(JSONObject().put("id",id).put("result",result).toString()))
                    }
                    return
                }
                if(op=="download"&&args.optString("op")=="start"&&android.os.Build.VERSION.SDK_INT>=33 &&
                    checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED &&
                    !getPreferences(0).getBoolean("asked",false)){
                    getPreferences(0).edit().putBoolean("asked",true).apply()
                    requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),14)
                }
                // Read WebView settings on the UI thread before dispatching the network task.
                val xvAgent=if(op=="feed"&&args.optString("site")=="xv")web.settings.userAgentString else ""
                val executor=if(op=="feed"||op=="update"||op=="cloudSync")feeds else disk
                executor.execute {
                    val result=try {
                        when(op){
                            "clearCovers"->JSONObject().put("ok",Covers.clear())
                            "read"->store.access(null)
                            "save"->store.access(args)
                            "readWorkCache"->workCache.access(null)
                            "saveWorkCache"->workCache.access(args)
                            "feed"->Feed.load(args,xvAgent)
                            "sync"->LanSync.handle(args)
                            "download"->Downloads.request(this@MainActivity,args)
                            "update"->AppUpdater.handle(this@MainActivity,args)
                            "cloudSync"->CloudSync.handle(args)
                            else->failure("input")
                        }
                    }catch(e:java.net.SocketTimeoutException){failure("Timeout")}
                     catch(e:javax.net.ssl.SSLException){failure("SecureChannelFailure")}
                     catch(e:java.net.UnknownHostException){failure("NameResolutionFailure")}
                     catch(e:Exception){failure(when(op){"feed"->"network";"download"->"操作失败，请检查存储空间、目录权限和后台运行权限";else->"storage"})}
                    val reply=WebMessage(JSONObject().put("id",id).put("result",result).toString())
                    runOnUiThread { if(port===pair[0]&&!isDestroyed)pair[0].postMessage(reply) }
                }
            }
        })
        web.postWebMessage(WebMessage("pgo-v1",arrayOf(pair[1])),origin)
    }
    override fun onCreate(saved:Bundle?){
        super.onCreate(saved)
        EpRemovalJob.attach(this)
        Covers.initDisk(cacheDir)
        val frame=FrameLayout(this)
        frame.setBackgroundColor(0xff101115.toInt())
        frame.setOnApplyWindowInsetsListener { view,insets ->
            @Suppress("DEPRECATION")
            view.setPadding(insets.systemWindowInsetLeft,insets.systemWindowInsetTop,insets.systemWindowInsetRight,insets.systemWindowInsetBottom)
            insets
        }
        frame.addView(web)
        xv=XvBrowser(this,frame,{
            if(web.url==index)web.evaluateJavascript("window.siteUI?.xvHub?.()",null)
        },{url->
            if(web.url==index)web.evaluateJavascript("window.siteUI?.xvFollow?.(${JSONObject.quote(url)})",null)
        }){id->
            if(web.url==index)web.evaluateJavascript("window.siteUI?.xvSelect?.(${JSONObject.quote(id)})",null)
        }
        playback=Playback(this,frame,web)
        jav=JavBrowser(this,frame)
        JavFeed.init(applicationContext)
        JavFeed.attachBrowser(jav)
        runCatching{connectivity.registerDefaultNetworkCallback(changes)}
        setContentView(frame)
        web.setBackgroundColor(0xff101115.toInt())
        web.settings.apply{
            javaScriptEnabled=true
            domStorageEnabled=true
            // The separate site browser keeps its own gesture requirement.
            mediaPlaybackRequiresUserGesture=false
            setSupportZoom(false)
            builtInZoomControls=false
            displayZoomControls=false
            allowFileAccess=false
            allowContentAccess=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically=false
        }
        web.webViewClient=object:WebViewClient(){
            override fun shouldInterceptRequest(view:WebView,r:WebResourceRequest):WebResourceResponse?{
                if(r.url.host!="pgo.invalid")return null
                if(!r.isForMainFrame && r.method=="GET" && r.url.scheme=="https" && r.url.path=="/cover" &&
                    r.requestHeaders.any{it.key.equals("X-PGo-Cover",true)&&it.value=="1"})
                    return Covers.get(r.url.getQueryParameter("url")?:"",r.url.getQueryParameter("disk")=="1")
                if(!r.isForMainFrame && r.method=="GET" && r.url.scheme=="https" && r.url.path=="/offlineThumb")
                    return Downloads.thumbnail(this@MainActivity,r.url.getQueryParameter("token")?:"")
                if(r.isForMainFrame && r.url.toString()==index)
                    return WebResourceResponse("text/html","utf-8",200,"OK",mapOf(
                        "Cache-Control" to "no-store","Referrer-Policy" to "no-referrer","X-Frame-Options" to "DENY",
                        "Permissions-Policy" to """autoplay=(self "https://www.eporner.com" "https://www.xvideos.com")"""
                    ),assets.open("index.html"))
                return WebResourceResponse("text/plain","utf-8",404,"Not found",emptyMap(),null)
            }
            override fun shouldOverrideUrlLoading(view:WebView,r:WebResourceRequest):Boolean{
                val url=r.url
                if(!r.isForMainFrame)return url.scheme!="https"&&url.scheme!="about"
                if(url.toString()==index)return false
                val host=url.host?:""
                if(r.hasGesture()&&url.scheme=="https"&&url.userInfo==null&&(host=="pornhub.com"||host.endsWith(".pornhub.com")||host in listOf("www.eporner.com","www.xvideos.com","jable.tv","www.jable.tv","missav.ws","missav.ai","missav.com","missav123.com")&&url.port in listOf(-1,443)))
                    runCatching{startActivity(Intent(Intent.ACTION_VIEW,url))}
                return true
            }
            private fun embedFailure(view:WebView,r:WebResourceRequest,message:String){
                if(view.url!=index||r.isForMainFrame)return
                val url=r.url.toString()
                if(!Regex("""https://www[.](?:xvideos[.]com/embedframe/[a-zA-Z0-9_-]{1,80}|eporner[.]com/embed/[a-zA-Z0-9]{1,80}/)(?:\?autoplay=1)?""").matches(url))return
                view.evaluateJavascript("window.embedFailure?.(${JSONObject.quote(url)},${JSONObject.quote(message)})",null)
            }
            override fun onReceivedHttpError(view:WebView,r:WebResourceRequest,res:WebResourceResponse){
                embedFailure(view,r,"HTTP ${res.statusCode}")
            }
            override fun onReceivedError(view:WebView,r:WebResourceRequest,error:WebResourceError){
                embedFailure(view,r,"网络错误 ${error.errorCode}")
            }
            override fun onPageFinished(view:WebView,url:String){
                if(url==index&&view.url==index)connect()
            }
        }
        web.webChromeClient=object:WebChromeClient(){
            override fun onShowCustomView(view:View,callback:CustomViewCallback){
                if(full!=null){callback.onCustomViewHidden();return}
                full=view;exitFull=callback
                requestedOrientation=android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                frame.addView(view,ViewGroup.LayoutParams(-1,-1));web.visibility=View.INVISIBLE
            }
            override fun onHideCustomView(){
                requestedOrientation=android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                full?.let{frame.removeView(it)};full=null;web.visibility=View.VISIBLE
                val callback=exitFull;exitFull=null;callback?.onCustomViewHidden()
            }
            override fun onShowFileChooser(view:WebView,cb:ValueCallback<Array<Uri>>,params:FileChooserParams):Boolean{
                picker?.onReceiveValue(null);picker=cb
                val accepts=params.acceptTypes?.joinToString(",")?:""
                val isJson=accepts.contains("json",true)
                return try {
                    val intent=Intent(Intent.ACTION_OPEN_DOCUMENT).setType(if(isJson)"*/*" else "video/*").addCategory(Intent.CATEGORY_OPENABLE)
                    if(isJson)intent.putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("application/json","text/plain","application/octet-stream"))
                    startActivityForResult(intent,12)
                    true
                }catch(e:Exception){picker=null;false}
            }
        }
        web.loadUrl(index)
    }
    override fun onActivityResult(request:Int,result:Int,data:Intent?){
        super.onActivityResult(request,result,data)
        if(request==13){
            val reply=folderReply?:return
            folderReply=null
            val uri=data?.data?.takeIf{result==RESULT_OK&&it.scheme=="content"}
            disk.execute{
                val response=try{
                    if(uri!=null){
                        contentResolver.takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                        Downloads.setFolder(this,uri)
                    }
                    Downloads.request(this,JSONObject().put("op","location"))
                }catch(e:Exception){failure("无法保存目录授权，请选择其他目录")}
                runOnUiThread{reply(response)}
            }
        }
        if(request==15){
            val pending=exportPending?:return
            exportPending=null
            val uri=data?.data?.takeIf{result==RESULT_OK&&it.scheme=="content"}
            if(uri==null){pending.second(JSONObject().put("ok",false));return}
            disk.execute{
                val ok=runCatching{
                    contentResolver.openOutputStream(uri,"wt")?.use{it.write(pending.first.toByteArray(Charsets.UTF_8))}!=null
                }.getOrDefault(false)
                runOnUiThread{pending.second(JSONObject().put("ok",ok))}
            }
        }
        if(request==12){
            val uri=data?.data?.takeIf {result==RESULT_OK&&it.scheme=="content"}
            picker?.onReceiveValue(uri?.let{arrayOf(it)});picker=null
        }
    }
    @Deprecated("Activity back handling")
    override fun onBackPressed(){
        if(jav.back()||xv.back()||playback.back())return
        if(full!=null){web.webChromeClient?.onHideCustomView();return}
        web.evaluateJavascript("""(()=>{if(document.body.classList.contains('locked'))return false;const d=document.querySelector('dialog[open]');if(d){d.close();return true}
            if(window.mobileBack)return window.mobileBack()
            if(typeof playing!=='undefined'&&playing&&!mini){document.querySelector('#back').click();return true}
            if(typeof section!=='undefined'&&section!=='discover'){document.querySelector('#discover').click();return true}
            return false})()"""){ if(it!="true")moveTaskToBack(true) }
    }
    override fun onUserLeaveHint(){
        super.onUserLeaveHint()
        if(playback.shouldAutoPip())playback.enterPip(true)
    }
    override fun onPictureInPictureModeChanged(pip:Boolean,config:android.content.res.Configuration){
        super.onPictureInPictureModeChanged(pip,config);playback.pip(pip)
    }
    override fun onStop(){jav.hide();xv.close();playback.background();web.evaluateJavascript("window.pgoLock?.onBackground?.();window.embedBackground?.()",null);super.onStop()}
    override fun onStart(){super.onStart();playback.foreground();web.evaluateJavascript("window.pgoLock?.onForeground?.()",null)}
    override fun onPause(){if(!playback.keepsBackgroundAudio())web.onPause();super.onPause()}
    override fun onResume(){super.onResume();web.onResume()}
    override fun onDestroy(){
        runCatching{connectivity.unregisterNetworkCallback(changes)}
        LanSync.stop()
        JavFeed.attachBrowser(null);jav.destroy()
        xv.close();playback.destroy()
        picker?.onReceiveValue(null);picker=null;port?.close();port=null
        feeds.shutdownNow();disk.shutdown();web.destroy();EpRemovalJob.detach();super.onDestroy()
    }
}

