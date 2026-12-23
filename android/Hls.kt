package app.pgo.mobile

import java.net.URL

data class Source(val url:URL,val height:Int,val hls:Boolean,val audio:URL?=null,val bandwidth:Long=0)
data class Manifest(val base:URL,val lines:List<String>)
data class HlsSegment(val url:URL,val keyUrl:URL?=null,val iv:ByteArray?=null,val sequence:Long=0L)

class Hls(private val fetch:(URL)->Manifest){
    private val attributes=Regex("""([A-Z0-9-]+)=("[^"]*"|[^,]*)""")
    private fun fields(line:String)=attributes.findAll(line.substringAfter(':')).associate {
        it.groupValues[1] to it.groupValues[2].removeSurrounding("\"")
    }
    private val cache=mutableMapOf<String,Manifest>()
    private fun load(url:URL)=cache.getOrPut(url.toString()){fetch(url)}
    private fun variants(src:Source,m:Manifest):List<Source>{
        val groups=m.lines.filter{it.startsWith("#EXT-X-MEDIA:")}.map(::fields)
            .filter{it["TYPE"]=="AUDIO"}.groupBy{it["GROUP-ID"]}
        val result=mutableListOf<Source>()
        var pending:Map<String,String>?=null
        for(line in m.lines){
            if(line.startsWith("#EXT-X-STREAM-INF:")){pending=fields(line);continue}
            val attrs=pending?:continue
            if(line.startsWith("#"))continue
            pending=null
            val group=attrs["AUDIO"]
            val rendition=group?.let{groups[it]}?.maxByOrNull{
                when{"YES"==it["DEFAULT"]->2;"YES"==it["AUTOSELECT"]->1;else->0}
            }
            // An audio rendition without a URI is carried by the video stream.
            val audio=if(group==null)src.audio else rendition?.get("URI")?.takeIf{it.isNotBlank()}?.let{URL(m.base,it)}
            val h=attrs["RESOLUTION"]?.substringAfter('x')?.toIntOrNull()?:src.height
            result.add(Source(URL(m.base,line),h,true,audio,attrs["BANDWIDTH"]?.toLongOrNull()?:0))
        }
        require(result.isNotEmpty()||m.lines.none{it.startsWith("#EXT-X-STREAM-INF:")}){"主播放列表缺少视频地址"}
        return result
    }
    private val order=compareByDescending<Source>{it.height}.thenBy{it.hls}.thenByDescending{it.bandwidth}
    fun choices(inputs:List<Source>):List<Source>{
        val result=mutableListOf<Source>()
        var last:Exception?=null
        for(src in inputs){
            if(!src.hls){result.add(src);continue}
            try{
                val children=variants(src,load(src.url))
                if(children.isEmpty())result.add(src) else result.addAll(children)
            }catch(e:Exception){last=e}
        }
        if(result.isEmpty()&&last!=null)throw last
        return result.distinctBy{Triple(it.url.toString(),it.height,it.audio?.toString())}.sortedWith(order)
    }
    fun resolve(inputs:List<Source>,limit:Int,depth:Int=0):Source{
        require(depth<6){"播放列表嵌套过深"}
        var last:Exception?=null
        for(src in inputs.sortedWith(order)){
            if(src.height>limit)continue
            if(!src.hls)return src
            try{
                val m=load(src.url)
                val children=variants(src,m)
                if(children.isNotEmpty())return resolve(children,limit,depth+1)
                segments(src.url)
                val audio=src.audio?.let{resolve(listOf(Source(it,0,true)),Int.MAX_VALUE,depth+1).url}
                return src.copy(audio=audio)
            }catch(e:Exception){last=e}
        }
        throw last?:IllegalArgumentException("没有符合清晰度上限的格式")
    }
    private fun parseHexIv(raw:String?):ByteArray?{
        val s=raw?.trim()?.removePrefix("0x")?.removePrefix("0X")?:return null
        if(s.isEmpty()||s.length>32||!s.all{it in '0'..'9'||it in 'a'..'f'||it in 'A'..'F'})return null
        val padded=s.padStart(32,'0')
        return ByteArray(16){i->padded.substring(i*2,i*2+2).toInt(16).toByte()}
    }
    fun segmentItems(url:URL):List<HlsSegment>{
        val m=load(url)
        val lines=m.lines
        require(lines.contains("#EXT-X-ENDLIST")||lines.contains("#EXT-X-PLAYLIST-TYPE:VOD")){
            "播放列表未标记为已结束的点播，暂不支持直播或更新中的视频"
        }
        val segments=mutableListOf<HlsSegment>()
        var mediaSeq=0L
        var keyUrl:URL?=null
        var keyIv:ByteArray?=null
        for(line in lines){
            if(line.startsWith("#EXT-X-MEDIA-SEQUENCE:")){
                mediaSeq=line.substringAfter(':').trim().toLongOrNull()?:0L
            }else if(line.startsWith("#EXT-X-KEY:")){
                val info=fields(line)
                when(info["METHOD"]?.uppercase()){
                    "NONE"->{keyUrl=null;keyIv=null}
                    "AES-128"->{
                        val uri=info["URI"]?.takeIf{it.isNotBlank()}?:error("缺少加密密钥地址")
                        keyUrl=URL(m.base,uri)
                        keyIv=parseHexIv(info["IV"])
                    }
                    else->error("不支持的加密方式")
                }
            }else if(line.startsWith("#EXT-X-MAP:")){
                val info=fields(line)
                require("BYTERANGE" !in info){"不支持字节范围分片"}
                segments.add(HlsSegment(URL(m.base,info["URI"]?:error("初始化分片缺失")),null,null,mediaSeq))
            }else if(!line.startsWith("#")){
                segments.add(HlsSegment(URL(m.base,line),keyUrl,keyIv,mediaSeq))
                mediaSeq++
            }
        }
        require(segments.isNotEmpty()){"未找到分片"}
        return segments
    }
    fun segments(url:URL):List<URL> = segmentItems(url).map{it.url}
}
