package app.pgo.mobile

import java.net.URL

// Only PH has a native resolver. Unknown sources must never fall through to it.
internal object MediaPolicy {
    private val idPattern=Regex("[a-zA-Z0-9_-]{4,100}")
    fun native(site:String,id:String)=site=="ph"&&idPattern.matches(id)
    fun allowed(site:String,url:URL,page:Boolean=false):Boolean {
        if(site!="ph")return false
        val uri=runCatching{url.toURI()}.getOrNull()?:return false
        val host=uri.host?.lowercase()?:return false
        if(uri.scheme!="https"||uri.port !in listOf(-1,443)||uri.rawUserInfo!=null)return false
        if(page)return host=="www.pornhub.com"&&(uri.path=="/view_video.php"||uri.path.startsWith("/embed/"))
        return listOf("pornhub.com","phncdn.com","phprcdn.com","pornhub.org").any{host==it||host.endsWith("."+it)}
    }
}
