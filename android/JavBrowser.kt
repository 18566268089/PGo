package app.pgo.mobile

import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams as LP
import android.webkit.*
import android.widget.*
import org.json.JSONObject
import org.json.JSONTokener
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock

// Dedicated WebView fetcher for Jable and MissAV. Uses real Chromium TLS/cookies and
// shows a visible verification overlay when Cloudflare requires human interaction.
internal class JavBrowser(private val activity: Activity, private val host: FrameLayout) {
    private val main = Handler(Looper.getMainLooper())
    private val lock = ReentrantLock()
    private var panel: LinearLayout? = null
    private var browser: WebView? = null
    private var titleView: TextView? = null
    @Volatile private var visible = false
    @Volatile private var activeCancel: (() -> Unit)? = null
    @Volatile private var destroyed = false

    data class Result(val code: Int, val body: String, val host: String, val error: String = "")

    private fun ensureViews() {
        if (panel != null && browser != null) return
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16, 17, 21))
            visibility = View.INVISIBLE
            alpha = 0f
            isClickable = false
            isFocusable = false
        }
        val bar = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.rgb(24, 26, 33))
            setPadding(24, 14, 16, 14)
        }
        val label = TextView(activity).apply {
            setTextColor(Color.WHITE)
            textSize = 13f
            text = "正在验证访问…"
        }
        val reloadBtn = Button(activity).apply {
            text = "刷新"
            isAllCaps = false
            setOnClickListener { browser?.reload() }
        }
        val cancelBtn = Button(activity).apply {
            text = "取消"
            isAllCaps = false
            setOnClickListener { activeCancel?.invoke() }
        }
        bar.addView(label, LinearLayout.LayoutParams(0, LP.WRAP_CONTENT, 1f))
        bar.addView(reloadBtn, LinearLayout.LayoutParams(LP.WRAP_CONTENT, LP.WRAP_CONTENT))
        bar.addView(cancelBtn, LinearLayout.LayoutParams(LP.WRAP_CONTENT, LP.WRAP_CONTENT))

        val wv = WebView(activity).apply {
            setBackgroundColor(Color.rgb(16, 17, 21))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                javaScriptCanOpenWindowsAutomatically = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                mediaPlaybackRequiresUserGesture = true
                useWideViewPort = true
                loadWithOverviewMode = true
            }
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)
        JavFeed.updateUserAgent(wv.settings.userAgentString)

        root.addView(bar, LinearLayout.LayoutParams(LP.MATCH_PARENT, LP.WRAP_CONTENT))
        root.addView(wv, LinearLayout.LayoutParams(LP.MATCH_PARENT, 0, 1f))
        host.addView(root, FrameLayout.LayoutParams(LP.MATCH_PARENT, LP.MATCH_PARENT))
        panel = root
        browser = wv
        titleView = label
    }

    private fun setOverlayVisible(show: Boolean, siteLabel: String) {
        visible = show
        val root = panel ?: return
        if (show) {
            titleView?.text = "$siteLabel 需要 Cloudflare 验证，请完成验证后自动继续"
            root.visibility = View.VISIBLE
            root.alpha = 1f
            root.isClickable = true
            root.isFocusable = true
            root.bringToFront()
            browser?.requestFocus()
        } else {
            root.alpha = 0f
            root.visibility = View.INVISIBLE
            root.isClickable = false
            root.isFocusable = false
        }
    }

    private fun decodeJsString(raw: String?): String {
        if (raw == null || raw == "null") return ""
        return runCatching { JSONTokener(raw).nextValue()?.toString() ?: "" }.getOrDefault("")
    }

    fun fetchHtml(startUrl: String, siteLabel: String): Result {
        if (destroyed) return Result(0, "", "", "页面已关闭")
        lock.lock()
        try {
            if (destroyed) return Result(0, "", "", "页面已关闭")
            val latch = CountDownLatch(1)
            var out = Result(0, "", "", "请求超时")
            var done = false
            val startedAt = System.currentTimeMillis()
            var cfSeenAt = 0L
            val expectToken = if (startUrl.contains("jable", ignoreCase = true)) "jable" else "missav"
            var pageStarted = false
            var finishedLoad = false
            var lastHttpError = 0
            var lastNetError = ""
            var currentHost = runCatching { URL(startUrl).host }.getOrDefault("")
            var currentUrl = startUrl
            var pollTask: Runnable? = null

            fun hostMatches(href: String): Boolean {
                if (!href.startsWith("https://", ignoreCase = true)) return false
                val h = runCatching { URL(href).host.lowercase() }.getOrDefault("")
                return h.contains(expectToken)
            }

            fun finishOnUi(result: Result) {
                if (done) return
                done = true
                activeCancel = null
                pollTask?.let { main.removeCallbacks(it) }
                setOverlayVisible(false, siteLabel)
                runCatching {
                    browser?.stopLoading()
                    browser?.loadUrl("about:blank")
                }
                out = result
                latch.countDown()
            }

            main.post {
                if (destroyed) {
                    out = Result(0, "", currentHost, "页面已关闭")
                    latch.countDown()
                    return@post
                }
                ensureViews()
                val wv = browser!!
                setOverlayVisible(false, siteLabel)
                activeCancel = { finishOnUi(Result(403, "", currentHost, "$siteLabel 已取消验证")) }

                wv.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, r: WebResourceRequest): Boolean {
                        if (!r.isForMainFrame) return false
                        val scheme = r.url.scheme?.lowercase() ?: ""
                        return scheme != "https" && scheme != "http" && scheme != "about"
                    }

                    override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                        if (hostMatches(url)) {
                            pageStarted = true
                            currentUrl = url
                            runCatching { URL(url).host }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { currentHost = it }
                        }
                    }

                    override fun onPageFinished(view: WebView, url: String) {
                        if (hostMatches(url)) {
                            pageStarted = true
                            finishedLoad = true
                            currentUrl = url
                            runCatching { URL(url).host }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { currentHost = it }
                        }
                    }

                    override fun onReceivedHttpError(view: WebView, r: WebResourceRequest, res: WebResourceResponse) {
                        if (r.isForMainFrame && hostMatches(r.url.toString())) lastHttpError = res.statusCode
                    }

                    override fun onReceivedError(view: WebView, r: WebResourceRequest, error: WebResourceError) {
                        if (!r.isForMainFrame || !hostMatches(r.url.toString())) return
                        if (error.errorCode != ERROR_HOST_LOOKUP && error.errorCode != ERROR_CONNECT) {
                            lastNetError = "网络错误(${error.errorCode})"
                        } else {
                            lastNetError = "无法连接服务器(${error.errorCode})"
                        }
                    }
                }

                val probeJs = """(()=>{
                    var href=location.href||'';
                    var t=(document.title||'').trim();
                    var cf=!!(document.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*="challenges.cloudflare.com"],#turnstile-wrapper,input[name="cf-turnstile-response"]')
                        ||/^(just a moment|attention required|please wait|请稍候|稍等)/i.test(t));
                    var html=document.documentElement?document.documentElement.outerHTML:'';
                    var fast=!cf&&(/\.m3u8|eval\(function\(p,a,c,k,e,[dr]\)/i.test(html)
                        ||document.querySelectorAll('a[href*="/videos/"],.thumbnail,.video-img-box,a[href*="/genres/"],a[href*="/categories/"]').length>=3);
                    return JSON.stringify({ready:document.readyState||'',title:t,cf:cf,fast:fast,len:html.length,url:href});
                })()"""

                val checker = object : Runnable {
                    override fun run() {
                        if (done || destroyed) return
                        val elapsed = System.currentTimeMillis() - startedAt
                        val limit = if (visible) 90_000L else 18_000L
                        if (elapsed > limit) {
                            val msg = if (visible) "$siteLabel Cloudflare 验证超时" else if (lastNetError.isNotEmpty()) "$siteLabel $lastNetError" else "$siteLabel 加载超时"
                            finishOnUi(Result(if (lastHttpError > 0) lastHttpError else 0, "", currentHost, msg))
                            return
                        }
                        if (lastNetError.isNotEmpty() && !visible && elapsed > 3000L) {
                            finishOnUi(Result(0, "", currentHost, "$siteLabel $lastNetError"))
                            return
                        }
                        wv.evaluateJavascript(probeJs) { raw ->
                            if (done || destroyed) return@evaluateJavascript
                            val info = runCatching { JSONObject(decodeJsString(raw)) }.getOrNull()
                            if (info != null) {
                                val cf = info.optBoolean("cf", false)
                                val fast = info.optBoolean("fast", false)
                                val ready = info.optString("ready", "")
                                val len = info.optInt("len", 0)
                                val href = info.optString("url", "")
                                val matched = hostMatches(href)
                                if (matched) {
                                    pageStarted = true
                                    currentUrl = href
                                    runCatching { URL(href).host }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { currentHost = it }
                                }
                                if (matched && cf) {
                                    if (cfSeenAt == 0L) cfSeenAt = System.currentTimeMillis()
                                    if (!visible && System.currentTimeMillis() - cfSeenAt >= 2500L) {
                                        setOverlayVisible(true, siteLabel)
                                    }
                                } else if (matched && pageStarted && !cf && len > 2000 &&
                                    (ready == "complete" || (fast && len > 4000) || (ready == "interactive" && finishedLoad))) {
                                    wv.evaluateJavascript("document.documentElement.outerHTML") { htmlRaw ->
                                        if (done || destroyed) return@evaluateJavascript
                                        val html = decodeJsString(htmlRaw)
                                        if (html.length > 1500) {
                                            runCatching {
                                                CookieManager.getInstance().flush()
                                                val cookie = CookieManager.getInstance().getCookie(currentUrl)
                                                if (!cookie.isNullOrBlank()) JavFeed.saveCookie(currentHost, cookie)
                                                JavFeed.updateUserAgent(wv.settings.userAgentString)
                                            }
                                            finishOnUi(Result(200, html, currentHost))
                                        }
                                    }
                                    return@evaluateJavascript
                                }
                            }
                            main.postDelayed(this, 350)
                        }
                    }
                }
                pollTask = checker
                wv.stopLoading()
                wv.loadUrl(startUrl)
                main.postDelayed(checker, 450)
            }

            if (!latch.await(95, TimeUnit.SECONDS)) {
                main.post { finishOnUi(Result(0, "", currentHost, "$siteLabel 请求超时")) }
            }
            return out
        } finally {
            lock.unlock()
        }
    }

    fun back(): Boolean {
        if (!visible) return false
        activeCancel?.invoke()
        return true
    }

    fun hide() {
        if (visible) activeCancel?.invoke()
    }

    fun destroy() {
        destroyed = true
        activeCancel?.invoke()
        main.post {
            browser?.let {
                it.stopLoading()
                (panel?.parent as? FrameLayout)?.removeView(panel)
                it.destroy()
            }
            browser = null
            panel = null
        }
    }
}
