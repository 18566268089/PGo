package app.pgo.mobile

import java.net.URLEncoder
import java.time.YearMonth
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

// Public HTML only. Each redirect is checked before opening a connection.
internal object XvFeed {
    fun address(args:JSONObject):String {
        val n=args.getInt("page").also{require(it in 1..999)}
        val value=args.optString("value")
        val path=when(args.getString("kind")){
            "home","categories"->if(n==1)"/" else xvFreshPath(n-1)
            "fresh"->xvFreshPath(n)
            "best"->if(n==1)"/best" else "/best/${YearMonth.now()}/$n"
            "search"->{
                require(value.isNotBlank()&&value.length<=200)
                "/?k="+URLEncoder.encode(value,"UTF-8")+(if(n>1)"&p=${n-1}" else "")
            }
            "category"->{
                require(Regex("[A-Za-z0-9_-]{1,80}").matches(value))
                "/c/$value"+(if(n>1)"/${n-1}" else "")
            }
            "detail"->{
                require(n==1&&args.optString("strictPage")=="1")
                return MediaPolicy.reference("xv",value)
            }
            "publisher"->xvPublisherPath(value,n,args.optString("suffix"))
            else->error("Unknown XV listing")
        }
        return "https://www.xvideos.com"+path
    }
    fun load(args:JSONObject,webAgent:String):JSONObject{
        val allowLatest=args.getInt("page")==1&&args.getString("kind") in listOf("home","categories")
        val strict=args.getString("kind")=="publisher"||args.optString("strictPage")=="1"
        val detail=args.getString("kind")=="detail"
        val chain=XvRedirects(address(args),allowLatest&&!strict,preservePage=strict&&!detail)
        // A canonical redirect may replace the placeholder slug but never the video ID.
        val detailPath=if(detail)chain.current.rawPath.removeSuffix("_") else ""
        val numbered=chain.current.path.startsWith("/new/")
        val agent=webAgent.trim().takeIf{it.isNotEmpty()&&it.all{ch->ch in ' '..'~'}}
        val client=if(agent==null)"PGo" else "WebView + PGo"
        val trace=mutableListOf("XV 客户端 $client")
        fun failed(reason:String):JSONObject{
            val message=if(chain.usedLatest)"XV 首页跳转循环 · 最新页也未能加载 · $reason" else reason
            return failure(message).put("trace",trace.joinToString(" · "))
        }
        while(true){
            val source=chain.describe()
            val started=System.nanoTime()
            fun elapsed()=(System.nanoTime()-started)/1000000
            val c=chain.current.toURL().openConnection() as HttpsURLConnection
            try{
                c.connectTimeout=5000;c.readTimeout=9000
                c.instanceFollowRedirects=false;c.useCaches=false
                c.setRequestProperty("Accept","text/html,application/xhtml+xml;q=0.9,*/*;q=0.8")
                c.setRequestProperty("Accept-Language",java.util.Locale.getDefault().toLanguageTag()+",en;q=0.7")
                c.setRequestProperty("Upgrade-Insecure-Requests","1")
                c.setRequestProperty("User-Agent",listOfNotNull(agent,"PGo/0.53.0 (Android)").joinToString(" "))
                chain.cookie().takeIf{it.isNotEmpty()}?.let{c.setRequestProperty("Cookie",it)}
                val code=c.responseCode
                val summary="$source HTTP $code ${elapsed()}ms"
                if(chain.isRedirect(code)){
                    val cookies=c.headerFields.entries.firstOrNull{it.key.equals("Set-Cookie",true)}?.value.orEmpty()
                    val reason=chain.follow(c.getHeaderField("Location"),cookies)
                    trace.add("$summary → ${chain.destination}")
                    if(reason!=null)return failed("XV HTTP $code · $reason")
                    if(detail&&(chain.current.rawQuery!=null||!chain.current.rawPath.startsWith(detailPath)||
                            !chain.current.rawPath.removePrefix(detailPath).matches(Regex("[^/]{0,512}/?"))))
                        return failed("XV 详情跳转与请求不符")
                    if(numbered&&chain.current.path=="/"&&chain.current.rawQuery.isNullOrEmpty())
                        return failed("XV HTTP $code · 分页跳回首页")
                    continue
                }
                trace.add(summary)
                if(strict&&(code==429||code==503)){
                    val delay=c.getHeaderField("Retry-After")?.toIntOrNull()?.coerceIn(1,86400)?:60
                    return failed("XV HTTP $code · 请稍后再试").put("retryAfter",delay)
                }
                if(code!=200)return failed("XV HTTP $code")
                if(c.contentType?.substringBefore(';')?.trim()?.lowercase()!="text/html")return failed("XV 返回格式异常")
                val limit=4*1024*1024
                val html=StringBuilder()
                c.inputStream.bufferedReader(Charsets.UTF_8).use{reader->
                    val buf=CharArray(8192)
                    while(true){
                        val size=reader.read(buf)
                        if(size<0)break
                        if(html.length+size>limit)return failed("XV 列表过大")
                        html.append(buf,0,size)
                    }
                }
                return JSONObject().put("site","xv").put("html",html.toString())
                    .put("trace",trace.joinToString(" · ")).put("usedLatest",chain.usedLatest).put("upgrades",chain.upgrades).put("redirects",chain.count).put("host",chain.current.host)
            }catch(e:java.io.IOException){
                val kind=when(e){
                    is java.net.SocketTimeoutException->"请求超时"
                    is javax.net.ssl.SSLException->"TLS 连接失败"
                    is java.net.UnknownHostException->"域名解析失败"
                    else->"网络连接失败"
                }
                trace.add("$source $kind ${elapsed()}ms")
                return failed("XV $kind")
            }finally{c.disconnect()}
        }
    }
}
