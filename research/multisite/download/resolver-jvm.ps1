# Run from the repository root after preparing the Android yt-dlp assets.
param([string]$GradleLib,[string]$JavaHome="$env:USERPROFILE/AppData/Local/AndroidTools/jdk-21")
$ErrorActionPreference='Stop'
if(!$GradleLib){
 $tools=Join-Path (Split-Path $PWD -Parent) 'BiliVideo/.tools'
 $GradleLib=(Get-Item "$tools/gradle-home/wrapper/dists/gradle-9.5.0-all/*/gradle-9.5.0/lib").FullName
}
$kotlin=(Get-Item "$GradleLib/kotlin-stdlib-*.jar").FullName
$gson=(Get-Item "$GradleLib/gson-*.jar").FullName
$d='build/yt-playback-jvm'
New-Item -ItemType Directory -Path $d -Force | Out-Null
@'
package android.content
class Context{val applicationContext get()=this}
'@ | Set-Content -Encoding utf8 -LiteralPath "$d/Context.kt"
@'
package android.os
object SystemClock{
    var offset=0L
    fun elapsedRealtime()=System.nanoTime()/1000000L+offset
}
'@ | Set-Content -Encoding utf8 -LiteralPath "$d/SystemClock.kt"
@'
package org.json
import com.google.gson.*
class JSONObject(private val o:JsonObject=JsonObject()){
    constructor(raw:String):this(JsonParser.parseString(raw).asJsonObject)
    fun getString(k:String)=o[k].asString
    fun optString(k:String)=o[k]?.asString.orEmpty()
    fun getInt(k:String)=o[k].asInt
    fun optBoolean(k:String,b:Boolean)=o[k]?.asBoolean?:b
    fun getJSONArray(k:String)=JSONArray(o[k].asJsonArray)
    fun put(k:String,v:String)=apply{o.addProperty(k,v)}
    override fun toString()=o.toString()
}
class JSONArray(private val a:JsonArray){
    fun length()=a.size()
    fun getJSONObject(i:Int)=JSONObject(a[i].asJsonObject)
}
'@ | Set-Content -Encoding utf8 -LiteralPath "$d/Json.kt"
$src=@('android/YtPlaybackResolver.kt','android/MediaPolicy.kt','android/Hls.kt',
 "$PSScriptRoot/ResolverTest.kt","$d/Context.kt","$d/SystemClock.kt","$d/Json.kt")
$java="$JavaHome/bin/java.exe"
& $java -cp "$GradleLib/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -classpath "$kotlin;$gson" -no-stdlib -no-reflect -jvm-target 17 -d "$d/test.jar" @src
if($LASTEXITCODE){throw 'Resolver test compilation failed'}
& $java -cp "$d/test.jar;$kotlin;$gson" app.pgo.mobile.ResolverTestKt
if($LASTEXITCODE){throw 'Resolver test failed'}
