package app.pgo.mobile

import android.app.Activity
import android.graphics.Color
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
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.locks.ReentrantLock

// Dedicated per-site keep-alive WebView fetcher for Jable and MissAV.
// Once verified, subsequent same-origin requests use in-page fetch() directly over Chromium's TLS/cookie stack.
internal class JavBrowser(private val activity: Activity, private val host: FrameLayout) {
    private val main = Handler(Looper.getMainLooper())
    private val lock = ReentrantLock()
    private val reqSeq = AtomicInteger(0)
    private val pendingFetches = ConcurrentHashMap<Int, (Int, String, String) -> Unit>()

    private var overlay: LinearLayout? = null
    private var webSlot: FrameLayout? = null
    private var hiddenBin: FrameLayout? = null
    private var titleView: TextView? = null
    private val siteViews = HashMap<String, WebView>()
    private val readyOrigins = HashMap<String, String>()
    private var activeSite = ""

    @Volatile private var visible = false
    @Volatile private var activeCancel: (() -> Unit)? = null
    @Volatile private var destroyed = false

    data class Result(val code: Int, val body: String, val host: String, val error: String = "")

    private inner class FetchBridge {
        @JavascriptInterface
        fun done(id: Int, status: Int, html: String?, finalUrl: String?) {
            val cb = pendingFetches.remove(id) ?: return
            cb(status, html ?: "", finalUrl ?: "")
        }
    }

    private fun ensureShell() {
        if (overlay != null && webSlot != null && hiddenBin != null) return
        val bin = FrameLayout(activity).apply {
            visibility = View.INVISIBLE
            alpha = 0f
            isClickable = false
            isFocusable = false
        }
        host.addView(bin, FrameLayout.LayoutParams(LP.MATCH_PARENT, LP.MATCH_PARENT))

        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16, 17, 21))
            visibility = View.GONE
            isClickable = true
            isFocusable = true
        }
        val dp = activity.resources.displayMetrics.density
        fun px(n: Int) = (n * dp).toInt()
        fun pillBg(fill: Int, stroke: Int) = android.graphics.drawable.GradientDrawable().apply {
            setColor(fill)
            cornerRadius = px(18).toFloat()
            setStroke(px(1), stroke)
        }
        val bar = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.rgb(20, 22, 30))
            setPadding(px(14), px(12), px(12), px(12))
            setOnApplyWindowInsetsListener { v, insets ->
                val top = if (android.os.Build.VERSION.SDK_INT >= 30) {
                    insets.getInsets(android.view.WindowInsets.Type.statusBars()).top
                } else {
                    @Suppress("DEPRECATION") insets.systemWindowInsetTop
                }
                v.setPadding(px(14), maxOf(px(12), top + px(8)), px(12), px(12))
                insets
            }
        }
        val dot = View(activity).apply {
            background = android.graphics.drawable.GradientDrawable().apply {
                shape = android.graphics.drawable.GradientDrawable.OVAL
                setColor(Color.rgb(255, 173, 89))
            }
        }
        val label = TextView(activity).apply {
            setTextColor(Color.WHITE)
            textSize = 13.5f
            setTypeface(null, android.graphics.Typeface.BOLD)
            text = "正在验证访问…"
            setPadding(px(8), 0, px(8), 0)
        }
        val reloadBtn = TextView(activity).apply {
            text = "刷新"
            setTextColor(Color.rgb(232, 236, 245))
            textSize = 12.5f
            gravity = Gravity.CENTER
            background = pillBg(Color.rgb(34, 38, 50), Color.rgb(58, 63, 82))
            setPadding(px(14), px(7), px(14), px(7))
            setOnClickListener { siteViews[activeSite]?.reload() }
        }
        val cancelBtn = TextView(activity).apply {
            text = "取消"
            setTextColor(Color.rgb(255, 146, 132))
            textSize = 12.5f
            gravity = Gravity.CENTER
            background = pillBg(Color.rgb(46, 28, 34), Color.rgb(92, 48, 56))
            setPadding(px(14), px(7), px(14), px(7))
            setOnClickListener { activeCancel?.invoke() }
        }
        bar.addView(dot, LinearLayout.LayoutParams(px(8), px(8)))
        bar.addView(label, LinearLayout.LayoutParams(0, LP.WRAP_CONTENT, 1f))
        bar.addView(reloadBtn, LinearLayout.LayoutParams(LP.WRAP_CONTENT, LP.WRAP_CONTENT).apply { marginEnd = px(8) })
        bar.addView(cancelBtn, LinearLayout.LayoutParams(LP.WRAP_CONTENT, LP.WRAP_CONTENT))
        val divider = View(activity).apply { setBackgroundColor(Color.rgb(38, 41, 54)) }

        val slot = FrameLayout(activity).apply { setBackgroundColor(Color.rgb(16, 17, 21)) }
        root.addView(bar, LinearLayout.LayoutParams(LP.MATCH_PARENT, LP.WRAP_CONTENT))
        root.addView(divider, LinearLayout.LayoutParams(LP.MATCH_PARENT, px(1)))
        root.addView(slot, LinearLayout.LayoutParams(LP.MATCH_PARENT, 0, 1f))
        host.addView(root, FrameLayout.LayoutParams(LP.MATCH_PARENT, LP.MATCH_PARENT))

        hiddenBin = bin
        overlay = root
        webSlot = slot
        titleView = label
    }

    private fun getSiteWebView(siteKey: String): WebView {
        ensureShell()
        siteViews[siteKey]?.let { return it }
        val wv = WebView(activity).apply {
            setBackgroundColor(Color.rgb(16, 17, 21))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                javaScriptCanOpenWindowsAutomatically = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                mediaPlaybackRequiresUserGesture = true
                useWideViewPort = true
                loadWithOverviewMode = true
            }
            addJavascriptInterface(FetchBridge(), "__pgoJavBridge")
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)
        JavFeed.updateUserAgent(wv.settings.userAgentString)
        hiddenBin!!.addView(wv, FrameLayout.LayoutParams(LP.MATCH_PARENT, LP.MATCH_PARENT))
        siteViews[siteKey] = wv
        return wv
    }

    private fun attachToOverlay(siteKey: String, show: Boolean, siteLabel: String) {
        ensureShell()
        val wv = siteViews[siteKey] ?: return
        val parent = wv.parent as? FrameLayout
        val target = if (show) webSlot!! else hiddenBin!!
        if (parent !== target) {
            parent?.removeView(wv)
            target.addView(wv, FrameLayout.LayoutParams(LP.MATCH_PARENT, LP.MATCH_PARENT))
        }
        visible = show
        if (show) {
            activeSite = siteKey
            titleView?.text = "$siteLabel 需要 Cloudflare 验证，请完成验证后自动继续"
            overlay?.visibility = View.VISIBLE
            overlay?.bringToFront()
            wv.requestFocus()
        } else {
            overlay?.visibility = View.GONE
        }
    }

    private fun decodeJsString(raw: String?): String {
        if (raw == null || raw == "null") return ""
        return runCatching { JSONTokener(raw).nextValue()?.toString() ?: "" }.getOrDefault("")
    }

    private fun looksLikeCfBody(code: Int, body: String): Boolean {
        if (code == 403 || code == 503) return true
        if (body.length < 400) return true
        return body.contains("cf-browser-verification", ignoreCase = true) ||
            body.contains("challenges.cloudflare.com", ignoreCase = true) ||
            body.contains("id=\"challenge-form\"", ignoreCase = true) ||
            Regex("<title[^>]*>\\s*(?:Just a moment|Attention Required|Please wait|请稍候|稍等)", RegexOption.IGNORE_CASE).containsMatchIn(body)
    }

    private fun trySameOriginFetch(siteKey: String, startUrl: String): Result? {
        val targetUri = runCatching { URL(startUrl) }.getOrNull() ?: return null
        val targetOrigin = "${targetUri.protocol}://${targetUri.host}"
        var canUse = false
        val checkLatch = CountDownLatch(1)
        main.post {
            canUse = !destroyed && siteViews.containsKey(siteKey) && readyOrigins[siteKey] == targetOrigin
            checkLatch.countDown()
        }
        if (!checkLatch.await(2, TimeUnit.SECONDS) || !canUse) return null

        val reqId = reqSeq.incrementAndGet()
        val latch = CountDownLatch(1)
        var out: Result? = null
        pendingFetches[reqId] = { status, html, finalUrl ->
            val finalHost = runCatching { URL(finalUrl).host }.getOrNull()?.takeIf { it.isNotEmpty() } ?: targetUri.host
            if (status == 200 && html.length > 1500 && !looksLikeCfBody(status, html)) {
                runCatching {
                    val ck = CookieManager.getInstance().getCookie(finalUrl.ifEmpty { startUrl })
                    if (!ck.isNullOrBlank()) JavFeed.saveCookie(finalHost, ck)
                }
                out = Result(200, html, finalHost)
            }
            latch.countDown()
        }

        val js = """(async()=>{
            try{
                const r=await fetch(${JSONObject.quote(startUrl)},{credentials:'include',cache:'no-store',headers:{'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'}});
                const t=await r.text();
                window.__pgoJavBridge.done($reqId,r.status,t,r.url||${JSONObject.quote(startUrl)});
            }catch(e){
                window.__pgoJavBridge.done($reqId,0,'',${JSONObject.quote(startUrl)});
            }
        })()"""

        main.post {
            val wv = siteViews[siteKey]
            if (destroyed || wv == null) {
                pendingFetches.remove(reqId)
                latch.countDown()
            } else {
                wv.evaluateJavascript(js, null)
            }
        }
        if (!latch.await(12, TimeUnit.SECONDS)) {
            pendingFetches.remove(reqId)
            return null
        }
        return out
    }

    fun fetchHtml(startUrl: String, siteLabel: String): Result {
        if (destroyed) return Result(0, "", "", "页面已关闭")
        val siteKey = if (startUrl.contains("jable", ignoreCase = true)) "jable" else "missav"
        lock.lock()
        try {
            if (destroyed) return Result(0, "", "", "页面已关闭")
            // Fast path: reuse verified same-origin Chromium session via in-page fetch().
            trySameOriginFetch(siteKey, startUrl)?.let { return it }

            val latch = CountDownLatch(1)
            var out = Result(0, "", "", "请求超时")
            var done = false
            val startedAt = System.currentTimeMillis()
            var cfSeenAt = 0L
            val expectToken = siteKey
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

            fun finishOnUi(result: Result, keepOrigin: Boolean) {
                if (done) return
                done = true
                activeCancel = null
                pollTask?.let { main.removeCallbacks(it) }
                attachToOverlay(siteKey, false, siteLabel)
                runCatching { siteViews[siteKey]?.stopLoading() }
                if (keepOrigin && result.code == 200 && result.host.isNotEmpty()) {
                    readyOrigins[siteKey] = "https://${result.host}"
                } else if (!keepOrigin) {
                    readyOrigins.remove(siteKey)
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
                val wv = getSiteWebView(siteKey)
                attachToOverlay(siteKey, false, siteLabel)
                readyOrigins.remove(siteKey)
                activeCancel = { finishOnUi(Result(403, "", currentHost, "$siteLabel 已取消验证"), false) }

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
                        lastNetError = if (error.errorCode != ERROR_HOST_LOOKUP && error.errorCode != ERROR_CONNECT)
                            "网络错误(${error.errorCode})" else "无法连接服务器(${error.errorCode})"
                    }
                }

                val probeJs = """(()=>{
                    var href=location.href||'';
                    var t=(document.title||'').trim();
                    var cf=!!(document.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*="challenges.cloudflare.com"],#turnstile-wrapper,input[name="cf-turnstile-response"]')
                        ||/^(just a moment|attention required|please wait|请稍候|稍等)/i.test(t));
                    var html=document.documentElement?document.documentElement.outerHTML:'';
                    var fast=!cf&&(/\.m3u8|eval\(function\(p,a,c,k,e,[dr]\)/i.test(html)
                        ||document.querySelectorAll('a[href*="/videos/"],.thumbnail,.video-img-box,a[href*="/genres/"],a[href*="/categories/"],a[href*="/models/"],a[href*="/actresses/"],a[href*="/makers/"]').length>=3);
                    return JSON.stringify({ready:document.readyState||'',title:t,cf:cf,fast:fast,len:html.length,url:href});
                })()"""

                val checker = object : Runnable {
                    override fun run() {
                        if (done || destroyed) return
                        val elapsed = System.currentTimeMillis() - startedAt
                        val limit = if (visible) 90_000L else 18_000L
                        if (elapsed > limit) {
                            val msg = if (visible) "$siteLabel Cloudflare 验证超时" else if (lastNetError.isNotEmpty()) "$siteLabel $lastNetError" else "$siteLabel 加载超时"
                            finishOnUi(Result(if (lastHttpError > 0) lastHttpError else 0, "", currentHost, msg), false)
                            return
                        }
                        if (lastNetError.isNotEmpty() && !visible && elapsed > 3000L) {
                            finishOnUi(Result(0, "", currentHost, "$siteLabel $lastNetError"), false)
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
                                        attachToOverlay(siteKey, true, siteLabel)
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
                                            finishOnUi(Result(200, html, currentHost), true)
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
                main.post { finishOnUi(Result(0, "", currentHost, "$siteLabel 请求超时"), false) }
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
        pendingFetches.clear()
        main.post {
            for (wv in siteViews.values) {
                runCatching {
                    wv.stopLoading()
                    (wv.parent as? FrameLayout)?.removeView(wv)
                    wv.destroy()
                }
            }
            siteViews.clear()
            readyOrigins.clear()
            overlay?.let { (it.parent as? FrameLayout)?.removeView(it) }
            hiddenBin?.let { (it.parent as? FrameLayout)?.removeView(it) }
            overlay = null
            hiddenBin = null
            webSlot = null
        }
    }
}
