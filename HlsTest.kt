package app.pgo.mobile

import java.net.URL

// JVM regression tests. Compile alongside android/Hls.kt without Android dependencies.
fun main(){
    val fixtures=mapOf(
        "/main" to """
            #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="other",URI="other"
            #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="default, stereo",DEFAULT=YES,URI="sound/index"
            #EXT-X-STREAM-INF:BANDWIDTH=500,RESOLUTION=1920x1080,AUDIO="a"
            high
            #EXT-X-STREAM-INF:CODECS="avc1,mp4a",BANDWIDTH=200,RESOLUTION=1280x720,AUDIO="a"
            #comment
            nested
        """,
        "/nested" to "#EXT-X-STREAM-INF:BANDWIDTH=120\nvideo/list",
        "/video/list" to "#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MAP:URI=\"init.mp4\"\n#EXTINF:3,\npart.m4s",
        "/sound/index" to "#EXTINF:3,\nsound.aac\n#EXT-X-ENDLIST",
        "/high" to "#EXTINF:3,\npart.ts\n#EXT-X-ENDLIST",
        "/inline" to "#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"a\",NAME=\"stereo\"\n#EXT-X-STREAM-INF:AUDIO=\"a\"\nhigh",
        "/live" to "#EXTINF:5,\nnew.ts",
        "/cycle" to "#EXT-X-STREAM-INF:BANDWIDTH=120\ncycle"
    )
    val resolver=Hls{url->
        val base=if(url.path=="/video/list")URL("https://cdn.example.org/redirect/index") else url
        Manifest(base,fixtures.getValue(url.path).trimIndent().lines())
    }
    fun source(path:String,height:Int)=Source(URL("https://example.org/"+path),height,true)
    val options=resolver.choices(listOf(source("main",1080)))
    check(options.map{it.height}==listOf(1080,720))
    val chosen=resolver.resolve(options,720)
    check(chosen.height==720&&chosen.url.path=="/video/list")
    check(resolver.segments(chosen.url).map{it.path}==listOf("/redirect/init.mp4","/redirect/part.m4s"))
    check(resolver.segments(checkNotNull(chosen.audio)).single().path=="/sound/sound.aac")
    check(resolver.resolve(listOf(source("inline",720)),720).audio==null)
    check(runCatching{resolver.resolve(options,480)}.isFailure)
    check(runCatching{resolver.resolve(listOf(source("live",720)),720)}.isFailure)
    check(runCatching{resolver.resolve(listOf(source("cycle",720)),720)}.isFailure)
    check(resolver.resolve(listOf(source("live",1080),source("high",720)),1080).height==720)
    println("HLS master, nested, audio, VOD, redirect, cap, live, cycle, fallback passed")
}
