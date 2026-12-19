# Run from the PGo root with PowerShell 7. Builds only, no device changes.
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..\..").Path
Set-Location $root
. "$root\bundle.ps1"
$dist=Get-PGoDistDirectory
$dir=New-Item -ItemType Directory build/s04-android -Force
$checksum='579B5FB480892B1ABC2B218C2089699D52759CC8D7BA256BF876453F0365FAEF'
if(!(Test-Path "$dir/lib.aar")){
    $url='https://repo.maven.apache.org/maven2/io/github/junkfood02/youtubedl-android/library/0.18.1/library-0.18.1.aar'
    Invoke-WebRequest $url -OutFile "$dir/lib.aar"
}
if((Get-FileHash "$dir/lib.aar").Hash -ne $checksum){throw 'AAR hash mismatch'}
$tools=(Resolve-Path '../BiliVideo/.tools').Path
$env:JAVA_HOME="$env:USERPROFILE/AppData/Local/AndroidTools/jdk-21"
$env:ANDROID_HOME=$env:ANDROID_SDK_ROOT="$tools/android-sdk"
$env:GRADLE_RO_DEP_CACHE="$tools/gradle-home/caches"
$gradle=(Get-Item "$tools/gradle-home/wrapper/dists/gradle-9.5.0-all/*/gradle-9.5.0/bin/gradle.bat").FullName
$source=$PSScriptRoot
New-Item -ItemType Directory -Path "$dir/java","$dir/assets","$dir/native/arm64-v8a" -Force | Out-Null
Copy-Item "$source/AndroidManifest.xml","$source/build.gradle",'settings.gradle' -Destination $dir
Copy-Item "$source/Probe.java" "$dir/java/"
Copy-Item "$source/probe.py" "$dir/assets/"
Copy-Item windows/test-clip.mp4 "$dir/assets/clip.mp4"
Push-Location $dir
try {
tar -xf lib.aar jni/arm64-v8a res/raw/ytdlp
Copy-Item jni/arm64-v8a/libpython.so native/arm64-v8a/
Copy-Item jni/arm64-v8a/libpython.zip.so assets/python.zip
Copy-Item res/raw/ytdlp assets/
& $gradle --offline --max-workers=4 '-Dorg.gradle.jvmargs=-Xmx3g' assembleDebug *> build.log
Get-Content build.log -Tail 15
if($LASTEXITCODE){throw "Build failed"}
Copy-Item -LiteralPath 'build/outputs/apk/debug/PGo-debug.apk' -Destination "$dist\PGo-S0.4-download.apk" -PassThru | Select-Object FullName,Length
} finally { Pop-Location }
