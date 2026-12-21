package app.pgo.mobile

import java.net.URI
import java.net.CookieManager

// The root is the dashboard. Its second page is the first numbered listing.
internal fun xvFreshPath(number:Int):String {
    require(number in 1..999)
    return "/new/$number"
}

// Keep the one-segment channel exclusions in sync with xvReserved in shared/library.js.
private val xvReservedChannel=Regex("videos?(?:[0-9_-].*)?|new|best|search(?:-video)?|embed(?:frame)?|channels?|profiles?(?:list)?|models?|pornstars?(?:-index)?|categories|verified|tags?|c|home|account|login|logout|register|signup|premium|live|playlists?|upload|uploads|favorites|favourites|videos-i-like|subscriptions|settings|users?|members?|api|support|help|terms|legal|privacy|redirect|report|contact|about|rss|feed|index",RegexOption.IGNORE_CASE)
private val xvPublisher=Regex("(?:(?:profiles|channels|models)/)?[A-Za-z0-9_-]{1,128}")
private val xvWorksTab=Regex("/(?:videos|uploads)/?")
private val xvNext=Regex("""(?:/(?:videos|uploads)(?:/(?:latest|new|best))?)?(?:/([1-9][0-9]{0,2})/?|/?\?(?:page|p)=([1-9][0-9]{0,2}))""")
// Only a public profile and a narrowly typed pagination suffix can cross the bridge.
internal fun xvPublisherPath(profile:String,page:Int,suffix:String):String {
    require(xvPublisher.matches(profile)&&page in 1..999)
    if('/' !in profile)require(!xvReservedChannel.matches(profile)&&profile.any{it.isLetter()})
    if(page==1)require(suffix.isEmpty()||xvWorksTab.matches(suffix)) else {
        val match=requireNotNull(xvNext.matchEntire(suffix))
        val number=match.groupValues[1].ifEmpty{match.groupValues[2]}.toInt()
        require(number==page||number==page-1)
    }
    return "/$profile$suffix"
}

// Keep redirect state request-local. Never include path, query or credentials in diagnostics.
internal class XvRedirects(start:String,private val allowLatest:Boolean=false,private val preservePage:Boolean=false) {
    var current:URI=URI(start)
        private set
    // Per-host jars exist only for the lifetime of this single listing request.
    private val jars=mutableMapOf<String,CookieManager>()
    private val visited=mutableSetOf(current to "")
    val count get()=visited.size-1
    var destination="未知"
        private set
    fun describe(uri:URI=current):String {
        val host=uri.host?.lowercase()
        if(host !in hosts)return "其他站点"
        val page=when(uri.path){
            "/"->if(uri.rawQuery==null)"首页" else "查询页"
            "/best"->"热门"
            else->when {
                uri.path.matches(Regex("/new/[1-9][0-9]{0,2}"))->"最新编号 "+uri.path.substringAfterLast('/')
                uri.path.startsWith("/c/")->"分类"
                else->"其他页面"
            }
        }
        return "$host/$page"
    }
    var usedLatest=false
        private set
    var upgrades=0
        private set
    private fun cookieFor(uri:URI):String {
        val headers=jars[uri.host.lowercase()]?.get(uri,emptyMap())?:return ""
        return headers.entries.firstOrNull{it.key.equals("Cookie",true)}?.value?.joinToString("; ").orEmpty()
    }
    fun cookie()=cookieFor(current)
    private val hosts=setOf("www.xvideos.com","xvideos.com","www.xvideos2.com","xvideos2.com")

    fun isRedirect(code:Int)=code in listOf(301,302,303,307,308)

    fun follow(location:String?,setCookies:List<String> = emptyList()):String? {
        destination="无有效目标"
        if(location.isNullOrBlank())return "重定向缺少地址"
        if(count>=4)return "重定向超过 4 次"
        val raw=location.trim().substringBefore('#')
        if(raw.length>4096||raw.startsWith("///")||'\\' in raw)return "重定向地址无效"
        val target=runCatching {
            // URI.resolve("?p=...") drops the last path component on some runtimes.
            when{
                raw.isEmpty()->current
                raw.startsWith('?')->URI(current.toString().substringBefore('?')+raw)
                else->current.resolve(URI(raw))
            }
        }.getOrNull()?:return "重定向地址无效"
        val upgrade=target.scheme.equals("http",true)
        if(!upgrade&&!target.scheme.equals("https",true))return "跳转协议不支持"
        if(target.rawUserInfo!=null)return "跳转地址含用户信息"
        if(target.port!=-1&&target.port!=(if(upgrade)80 else 443))return "跳转端口不受支持"
        val host=target.host?.lowercase()?:return "重定向域名无效"
        if(host !in hosts)return if(host.endsWith(".xvideos.com")||host.endsWith(".xvideos2.com"))
            "暂不支持跳转至 $host" else "已阻止跨站跳转"
        // Rebuild from the validated host and raw components. Never send a cleartext request.
        val path=target.rawPath.orEmpty().ifEmpty{"/"}
        if(!path.startsWith('/'))return "跳转路径无效"
        val next=URI("https://"+host+path+(target.rawQuery?.let{"?"+it}?:""))
        if(preservePage&&(next.rawPath.removeSuffix("/")!=current.rawPath.removeSuffix("/")||
                    next.rawQuery!=current.rawQuery))return "已拒绝更改人物或分页的跳转"
        destination=(if(upgrade)"HTTP " else "HTTPS ")+describe(next)
        if(setCookies.isNotEmpty()){
            val jar=jars.getOrPut(current.host.lowercase()){CookieManager()}
            jar.put(current,mapOf("Set-Cookie" to setCookies))
        }
        if(!visited.add(next to cookieFor(next))){
            // Keep the same visited set so a fallback redirect to / cannot repeat the request.
            if(allowLatest&&!usedLatest&&upgrade&&next.path=="/"&&next.rawQuery==null){
                val latest=next.resolve(xvFreshPath(1))
                if(visited.add(latest to cookieFor(latest))){
                    current=latest
                    usedLatest=true
                    return null
                }
            }
            return if(upgrade)"HTTP 地址升级为 HTTPS 后循环 · $host" else "重定向循环 · $host"
        }
        if(upgrade)upgrades++
        current=next
        return null
    }
}
