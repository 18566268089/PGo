package app.pgo.mobile

import java.net.URL

fun main(){
    check(MediaPolicy.native("ph","same123"))
    check(!MediaPolicy.native("eporner","same123"))
    check(!MediaPolicy.native("xv","same123"))
    val sites=listOf("ph","eporner","xv")
    check(sites.map{MediaPolicy.key(it,"same123")}.distinct().size==3)
    check(sites.all{MediaPolicy.playback(it,"same123")})
    check(MediaPolicy.playback("eporner","AbCD")&&!MediaPolicy.playback("xv","AbCD"))
    check(!MediaPolicy.playback("demo","same123"))
    check(!MediaPolicy.playback("xv","abc-def"))
    check(!MediaPolicy.playback("eporner","../id"))
    check(!MediaPolicy.playback("eporner","a".repeat(81)))
    check(MediaPolicy.reference("eporner","AbCd")=="https://www.eporner.com/video-AbCd/")
    check(MediaPolicy.reference("xv","abc")=="https://www.xvideos.com/video.abc/_")
    check(MediaPolicy.reference("xv","123")=="https://www.xvideos.com/video123/_")
    check(runCatching{MediaPolicy.reference("demo","abc")}.isFailure)
    for((site,hosts) in mapOf("eporner" to listOf("static.eporner.com"),"xv" to listOf("edge.xvideos-cdn.com","xvideos.com","www.xvideos2.com"))){
        for(host in hosts){
            val url=URL("https://$host/media.mp4?token=test")
            check(MediaPolicy.allowed(site,url))
            check(sites.filter{it!=site}.none{MediaPolicy.allowed(it,url)})
            check(!MediaPolicy.allowed(site,url,true))
            for(bad in listOf("https://$host.bad.net/","http://$host/","https://a@$host/","https://$host:81/","https://evil.test/")){
                check(!MediaPolicy.allowed(site,URL(bad)))
            }
        }
    }
    check(!MediaPolicy.native("ph","../bad"))
    val page=URL("https://www.pornhub.com/view_video.php?viewkey=same123")
    val media=URL("https://video.phncdn.com/item/playlist.m3u8")
    check(MediaPolicy.allowed("ph",page,true))
    check(!MediaPolicy.allowed("ph",media,true))
    check(MediaPolicy.allowed("ph",media))
    check(MediaPolicy.allowed("ph",URL(media,"part.ts")))
    check(!MediaPolicy.allowed("eporner",media))
    for(next in listOf("http://video.phncdn.com/x","//phncdn.com.invalid/x",
        "//evil@video.phncdn.com/x","//video.phncdn.com:8080/x","//localhost/x","file:///tmp/x")){
        check(!MediaPolicy.allowed("ph",URL(media,next))){next}
    }
    println("PASS native source, page, CDN, redirect and segment policy")
}
