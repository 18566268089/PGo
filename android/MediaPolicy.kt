package app.pgo.mobile

import java.net.URL

// Keep the Kotlin PH resolver (also used by Downloads) separate from Media3 eligibility.
internal object MediaPolicy {
    private val idPattern=Regex("[a-zA-Z0-9_-]{4,100}")
    private val epId=Regex("[a-zA-Z0-9]{1,80}")
    private val xvId=Regex("[a-z0-9]{1,80}")
    private val domains=mapOf(
        "ph" to listOf("pornhub.com","phncdn.com","phprcdn.com","pornhub.org"),
        "eporner" to listOf("eporner.com"),
        "xv" to listOf("xvideos.com","xvideos2.com","xvideos-cdn.com")
    )
    fun native(site:String,id:String)=site=="ph"&&idPattern.matches(id)
    fun playback(site:String,id:String)=when(site){
        "eporner"->epId.matches(id)
        "xv"->xvId.matches(id)
        "jable","missav"->JavFeed.validId(site,id)
        else->native(site,id)
    }
    fun reference(site:String,id:String):String {
        require(playback(site,id))
        return when(site){
            "eporner"->"https://www.eporner.com/video-$id/"
            "xv"->"https://www.xvideos.com/video"+(if(id.all{it.isDigit()})"" else ".")+id+"/_"
            "jable","missav"->JavFeed.page(site,id)
            else->"https://www.pornhub.com/view_video.php?viewkey=$id"
        }
    }
    fun key(site:String,id:String)="$site:$id"
    fun allowed(site:String,url:URL,page:Boolean=false):Boolean {
        if(site=="jable"||site=="missav")return JavFeed.allowedMedia(site,url)
        val origins=domains[site]?:return false
        val uri=runCatching{url.toURI()}.getOrNull()?:return false
        val host=uri.host?.lowercase()?:return false
        if(uri.scheme!="https"||uri.port !in listOf(-1,443)||uri.rawUserInfo!=null)return false
        if(page)return site=="ph"&&host=="www.pornhub.com"&&(uri.path=="/view_video.php"||uri.path.startsWith("/embed/"))
        return origins.any{host==it||host.endsWith("."+it)}
    }
}
