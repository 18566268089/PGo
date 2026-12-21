param(
 [string]$Sdk=$env:PGO_ANDROID_SDK,
 [string]$Gradle=$env:PGO_GRADLE,
 [string]$JavaHome="$env:USERPROFILE\AppData\Local\AndroidTools\jdk-21",
 [switch]$Online,
 [switch]$SiteTest,
 [switch]$KeepPrevious
)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
. .\bundle.ps1
$dist=Get-PGoDistDirectory
$tools=Join-Path (Split-Path $PSScriptRoot -Parent) 'BiliVideo\.tools'
if(!$Sdk){$Sdk=if(Test-Path "$tools\android-sdk\platforms\android-36"){"$tools\android-sdk"}else{$env:ANDROID_HOME}}
$env:JAVA_HOME=$JavaHome
$env:ANDROID_HOME=$env:ANDROID_SDK_ROOT=$Sdk
if(!$Gradle){
 $Gradle=(Get-Item "$tools\gradle-home\wrapper\dists\gradle-9.5.0-all\*\gradle-9.5.0\bin\gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
 if(!$Gradle){$Gradle='gradle'}
}
if(Test-Path "$tools\gradle-home\caches\modules-2"){$env:GRADLE_RO_DEP_CACHE="$tools\gradle-home\caches"}
if(Test-Path 'D:\workspace'){
 $env:GRADLE_USER_HOME='D:\workspace\PGoGradle'
 $env:ANDROID_USER_HOME='D:\workspace\PGoAndroid'
}
$bt="$Sdk\build-tools\36.0.0"
$java="$JavaHome\bin\java.exe"
$assetName=if($SiteTest){'pgoSiteTest'}else{'pgo'}
$assets=New-Item -Path "$PSScriptRoot\build\generated\$assetName" -ItemType Directory -Force
[IO.File]::WriteAllText("$assets\index.html",(Get-PGoPage 'Android' -SiteTest:$SiteTest),[Text.UTF8Encoding]::new($false))
& "$PSScriptRoot/prepare-yt-runtime.ps1" -Online:$Online
$options=@('--max-workers=4','-Pandroid.useAndroidX=true','-Dorg.gradle.jvmargs=-Xmx3g','assembleRelease','-x','lintVitalRelease')
if($SiteTest){$options+='-PpgoSiteTest=true'}
if(!$Online){$options+='--offline'}
& $Gradle @options
if($LASTEXITCODE){throw 'Android Gradle build failed'}
$unsigned="$PSScriptRoot\build\outputs\apk\release\PGo-release-unsigned.apk"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($unsigned)
try{
 $reader=[IO.StreamReader]::new($zip.GetEntry('assets/index.html').Open())
 try{if($reader.ReadToEnd() -cne (Get-PGoPage 'Android' -SiteTest:$SiteTest)){throw 'Unexpected WebView assets'}}finally{$reader.Dispose()}
 $classes=foreach($entry in $zip.Entries){
  if($entry.Name -match '^classes\d*\.dex$'){
   $reader=[IO.StreamReader]::new($entry.Open(),[Text.Encoding]::ASCII)
   try{$reader.ReadToEnd()}finally{$reader.Dispose()}
  }
 }
 foreach($class in @('app/pgo/mobile/MainActivity','app/pgo/mobile/Playback','app/pgo/mobile/YtTransfer','app/pgo/mobile/YtRuntime','app/pgo/mobile/YtPlaybackResolver','app/pgo/mobile/CheckedMediaDataSource','androidx/media3/exoplayer/ExoPlayer','androidx/media3/exoplayer/hls/HlsMediaSource')){
  if(!($classes -match "L$class;")){throw "Missing class $class"}
 }
 foreach($entry in $zip.Entries){
  if($entry.FullName -cmatch '^lib/([^/]+)/' -and $Matches[1] -cne 'arm64-v8a'){
   throw "Unexpected APK architecture in $($entry.FullName). Only arm64-v8a is supported."
  }
 }
 foreach($name in 'libpython.so','libpython.zip.so'){
  if(!$zip.GetEntry("lib/arm64-v8a/$name")){throw "Missing arm64-v8a/$name"}
 }
 foreach($name in 'ytdlp','ytdlp_runner.py','build-id','NOTICE.txt','cpython-LICENSE.txt','yt-dlp-LICENSE.txt','youtubedl-android-LICENSE.txt'){
  if(!$zip.GetEntry("assets/yt/$name")){throw "Missing yt/$name"}
 }
}finally{$zip.Dispose()}

$stage=New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot ([guid]::NewGuid().ToString('N')))
$work=$stage.FullName
function Invoke-PGoBuildTool($exe){
 & $exe @args
 if($LASTEXITCODE){throw "$exe exited with $LASTEXITCODE"}
}
try{
 $key="$PSScriptRoot\.pgo-debug.jks"
 if(!(Test-Path -LiteralPath $key)){
  Invoke-PGoBuildTool "$JavaHome\bin\keytool.exe" -genkeypair -keystore $key -storepass android -keypass android -alias androiddebugkey -dname 'CN=Android Debug,O=Android,C=US' -validity 10000 -keyalg RSA -keysize 2048
 }
 Invoke-PGoBuildTool $java -jar "$bt\lib\apksigner.jar" sign --ks $key --ks-pass pass:android --out "$work\PGo.apk" $unsigned
 Invoke-PGoBuildTool $java -jar "$bt\lib\apksigner.jar" verify --verbose "$work\PGo.apk"
 $badging=Invoke-PGoBuildTool "$bt\aapt.exe" dump badging "$work\PGo.apk"
 $badging | Select-String 'package:|sdkVersion:|launchable-activity:|native-code:'
 $packageLine=$badging | Where-Object { $_ -like 'package:*' } | Select-Object -First 1
 $expected=if($SiteTest){'app.pgo.mobile.sitetest'}else{'app.pgo.mobile'}
 if(!$packageLine.StartsWith("package: name='$expected' ") -or $packageLine -notmatch "versionName='(\d+(?:\.\d+)+)'"){
  throw 'Unexpected APK package or version name'
 }
 $name=if($SiteTest){"PGo-S6-test-v$($Matches[1]).apk"}else{"PGo-v$($Matches[1]).apk"}
 $target=Join-Path $dist $name
 if([IO.File]::Exists($target)){
  [IO.File]::Replace("$work\PGo.apk",$target,"$work\previous.apk")
 }else{
  [IO.File]::Move("$work\PGo.apk",$target)
 }
 if(!$KeepPrevious -and !$SiteTest){
  Get-ChildItem -LiteralPath $dist -File -Filter 'PGo*.apk' |
  Where-Object { $_.Name -ne $name -and $_.Name -match '^PGo(?:-v\d+(?:\.\d+)+)?\.apk$' } |
  ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
 }
 Write-Host "APK: $target"
}finally{
 $resolved=(Resolve-Path -LiteralPath $work).Path
 if((Split-Path $resolved -Parent) -eq $PSScriptRoot -and (Split-Path $resolved -Leaf) -match '^[a-f0-9]{32}$' -and !($stage.Attributes -band [IO.FileAttributes]::ReparsePoint)){
  Remove-Item -LiteralPath $resolved -Recurse -Force
 }
}

