package app.pgo.mobile

import java.net.URL

fun main(){
    check(MediaPolicy.native("ph","same123"))
    check(!MediaPolicy.native("eporner","same123"))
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
