package app.pgo.mobile

import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.webkit.*
import android.widget.*
import android.view.ViewGroup.LayoutParams as LP

// Only opened by an explicit user action. No bridge, DOM access or media extraction.
internal class XvBrowser(private val activity:Activity, private val host:FrameLayout,
                        private val hub:()->Unit, private val follow:(String)->Unit,
                        private val select:(String)->Unit) {
    private var panel:LinearLayout?=null
    private var browser:WebView?=null
    private val video=Regex("/(?:video[.]([a-zA-Z0-9_-]{1,80})|video([0-9]{1,20})|embedframe/([a-zA-Z0-9_-]{1,80}))(?:/[^/]+)?/?")
    private fun trusted(u:Uri)=u.scheme=="https" && u.encodedAuthority=="www.xvideos.com"
    fun open(kind:String,value:String,allowFollow:Boolean){
        val path=when(kind){
            "home"->"/"
            "fresh"->xvFreshPath(1)
            "best"->"/best"
            "verified"->"/verified/videos"
            "search"->{require(value.isNotBlank()&&value.length<=200);"/?k="+Uri.encode(value)}
            "category"->{require(Regex("[a-zA-Z0-9_-]{1,80}").matches(value));"/c/"+value}
            else->error("Invalid XV page")
        }
        close()
        val root=LinearLayout(activity).apply{
            orientation=LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16,17,21))
        }
        val bar=LinearLayout(activity)
        val page=WebView(activity)
        val status=TextView(activity).apply{setTextColor(Color.WHITE);setPadding(24,12,24,12)}
        fun action(title:String,run:()->Unit){
            bar.addView(Button(activity).apply{
                text=title;isAllCaps=false;setOnClickListener{run()}
            },LinearLayout.LayoutParams(0,LP.WRAP_CONTENT,1f))
        }
        action("返回"){back()}
        action("刷新"){page.reload()}
        action("分类"){close();hub()}
        if(allowFollow)action("关注"){
            // Only the user-selected location is handed off. Never forward parameters or cookies.
            val uri=page.url?.let{Uri.parse(it)}
            val path=uri?.encodedPath.orEmpty()
            if(browser===page&&uri!=null&&trusted(uri)&&
                Regex("/(?:(?:profiles|channels|models)/)?[a-zA-Z0-9_-]{1,128}/?").matches(path)&&
                !video.matches(path)&&path.trim('/') !in setOf("new","best","categories","account","login")){
                close()
                follow("https://www.xvideos.com"+path)
            }else status.text="请先进入发布者或频道主页，再点关注"
        }
        action("关闭"){close()}
        root.addView(bar);root.addView(status)
        root.addView(page,LinearLayout.LayoutParams(LP.MATCH_PARENT,0,1f))
        page.settings.apply{
            javaScriptEnabled=true;domStorageEnabled=true
            allowFileAccess=false;allowContentAccess=false
            javaScriptCanOpenWindowsAutomatically=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture=true
            cacheMode=WebSettings.LOAD_NO_CACHE
            setSupportMultipleWindows(true)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(page,false)
        fun handOff(uri:Uri):Boolean{
            if(browser!==page||!trusted(uri))return false
            val match=video.matchEntire(uri.encodedPath.orEmpty())?:return false
            val id=match.groupValues.drop(1).first{it.isNotEmpty()}
            page.post{if(browser===page){close();select(id)}}
            return true
        }
        page.webViewClient=object:WebViewClient(){
            override fun shouldOverrideUrlLoading(view:WebView,r:WebResourceRequest):Boolean{
                if(!r.isForMainFrame)return r.url.scheme !in listOf("https","about")
                if(view!==browser)return true
                if(!trusted(r.url)){
                    status.text="已阻止跳转到其他站点"
                    return true
                }
                return r.hasGesture()&&handOff(r.url)
            }
            override fun onPageStarted(view:WebView,url:String,icon:android.graphics.Bitmap?){
                status.text="正在加载 www.xvideos.com …"
            }
            override fun onPageFinished(view:WebView,url:String){
                if(status.text.startsWith("正在加载"))status.text="www.xvideos.com · 点选视频在 PGo 播放"
            }
            override fun onReceivedError(view:WebView,r:WebResourceRequest,e:WebResourceError){
                if(r.isForMainFrame)status.text="官网访问失败，检查网络后刷新"
            }
            override fun onReceivedHttpError(view:WebView,r:WebResourceRequest,res:WebResourceResponse){
                if(r.isForMainFrame)status.text="官网 HTTP ${res.statusCode} · 可返回或刷新"
            }
        }
        page.webChromeClient=object:WebChromeClient(){
            override fun onCreateWindow(view:WebView,dialog:Boolean,gesture:Boolean,msg:android.os.Message):Boolean{
                // Never create a popup. Accept only a tapped, validated video anchor.
                val hit=view.hitTestResult
                if(gesture&&hit.type in listOf(WebView.HitTestResult.SRC_ANCHOR_TYPE,WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE)){
                    val url=hit.extra
                    if(url!=null&&handOff(Uri.parse(url)))return false
                }
                status.text="已阻止新窗口，请在当前页面浏览"
                return false
            }
        }
        panel=root;browser=page
        host.addView(root,FrameLayout.LayoutParams(-1,-1))
        page.requestFocus()
        page.loadUrl("https://www.xvideos.com"+path)
    }
    fun back():Boolean{
        val page=browser?:return false
        if(page.canGoBack())page.goBack() else close()
        return true
    }
    fun close(){
        val page=browser?:return
        browser=null
        host.removeView(panel);panel?.removeView(page);panel=null
        page.stopLoading();page.destroy()
    }
}
