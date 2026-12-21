param([switch]$Online)
$ErrorActionPreference='Stop'
# Reuse the exact Android runtime tested by the S0.4 probe. Only the packaged
# interpreter and extractor archive are needed, never the probe or its HTTP server.
$sha256='579B5FB480892B1ABC2B218C2089699D52759CC8D7BA256BF876453F0365FAEF'
$aar=Join-Path $PSScriptRoot 'build/s04-android/lib.aar'
if(!(Test-Path -LiteralPath $aar)){
 if(!$Online){throw 'Missing yt-dlp runtime. Run build-android.ps1 -Online once to populate the pinned Maven cache.'}
 New-Item -ItemType Directory -Path (Split-Path $aar -Parent) -Force | Out-Null
 $url='https://repo.maven.apache.org/maven2/io/github/junkfood02/youtubedl-android/library/0.18.1/library-0.18.1.aar'
 Invoke-WebRequest -Uri $url -OutFile "$aar.part"
 if((Get-FileHash -LiteralPath "$aar.part").Hash -ne $sha256){throw 'Android yt-dlp runtime checksum mismatch'}
 Move-Item -LiteralPath "$aar.part" -Destination $aar
}
if((Get-FileHash -LiteralPath $aar).Hash -ne $sha256){throw 'Android yt-dlp runtime checksum mismatch'}
$dest=Join-Path $PSScriptRoot 'build/generated/ytRuntime'
$assets=New-Item -ItemType Directory -Path "$dest/assets/yt" -Force
$runner=Join-Path $PSScriptRoot 'android/ytdlp_runner.py'
$version=$sha256+'-'+(Get-FileHash -LiteralPath $runner).Hash
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($aar)
try{
 $folder=New-Item -ItemType Directory -Path "$dest/jni/arm64-v8a" -Force
 foreach($file in 'libpython.so','libpython.zip.so'){
  $entry=$zip.GetEntry("jni/arm64-v8a/$file")
  [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,"$folder/$file",$true)
 }
 [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('res/raw/ytdlp'),"$assets/ytdlp",$true)
}finally{$zip.Dispose()}
Copy-Item -LiteralPath $runner -Destination "$assets/ytdlp_runner.py" -Force
Copy-Item -LiteralPath "$PSScriptRoot/android/yt-NOTICE.txt" -Destination "$assets/NOTICE.txt" -Force
foreach($component in 'cpython','yt-dlp','youtubedl-android'){
 Copy-Item -LiteralPath "$PSScriptRoot/android/yt-licenses/$component-LICENSE.txt" -Destination "$assets/$component-LICENSE.txt" -Force
}
[IO.File]::WriteAllText("$assets/build-id",$version,[Text.Encoding]::ASCII)
