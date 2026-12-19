$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..\..").Path
Set-Location $root
. "$root\bundle.ps1"
$dist=Get-PGoDistDirectory
$work="$root\build\s64"
$tools=Join-Path (Split-Path $root -Parent) 'BiliVideo\.tools'
$env:JAVA_HOME="$env:USERPROFILE\AppData\Local\AndroidTools\jdk-21"
$env:ANDROID_HOME=$env:ANDROID_SDK_ROOT=if($env:PGO_ANDROID_SDK){$env:PGO_ANDROID_SDK}else{"$tools\android-sdk"}
$gradle=$env:PGO_GRADLE
if(!$gradle){$gradle=(Get-Item "$tools\gradle-home\wrapper\dists\gradle-9.5.0-all\*\gradle-9.5.0\bin\gradle.bat"|Select-Object -First 1).FullName}
$env:GRADLE_RO_DEP_CACHE="$tools\gradle-home\caches"
if(Test-Path 'D:\workspace'){
 $env:GRADLE_USER_HOME='D:\workspace\PGoGradle'
 $env:ANDROID_USER_HOME='D:\workspace\PGoAndroid'
}
New-Item -Path "$work\assets" -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\host.html" -Destination "$work\assets\host.html"
New-Item -Path "$work\java" -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot\Probe.java" -Destination "$work\java\Probe.java"
Copy-Item -LiteralPath "$PSScriptRoot\probe.gradle" -Destination "$work\build.gradle"
Copy-Item -LiteralPath "$PSScriptRoot\AndroidManifest.xml" -Destination $work
Copy-Item -LiteralPath "$root\settings.gradle" -Destination $work
& $gradle -p $work --offline --max-workers=4 '-Dorg.gradle.jvmargs=-Xmx3g' assembleDebug
if($LASTEXITCODE){throw 'Probe build failed'}
$apk="$work\build\outputs\apk\debug\PGo-debug.apk"
$bt="$env:ANDROID_HOME\build-tools\36.0.0"
& "$env:JAVA_HOME\bin\java.exe" -jar "$bt\lib\apksigner.jar" verify --verbose $apk
if($LASTEXITCODE){throw 'Signature error'}
$info=& "$bt\aapt.exe" dump badging $apk
if($LASTEXITCODE -or $info[0] -notmatch "name='app.pgo.s64check'" -or !($info -match 'android.permission.INTERNET')){throw 'Unexpected package or permissions'}
$info | Select-String 'package:|uses-permission|launchable-activity:'
Copy-Item -LiteralPath $apk -Destination "$dist\PGo-S6.5-embed-v1.2.apk"
