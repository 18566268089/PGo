# Native runtime inputs. Pack both binaries in the executable so copying just
# PGo.exe works. Caches in build/ are disposable and checked on every rebuild.
function Get-PGoRuntimeFile([string]$Directory,[string]$Name,[string]$Uri,[string]$Digest) {
 $file=Join-Path $Directory $Name
 if(!(Test-Path -LiteralPath $file) -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $Digest){
  $pending=Join-Path $Directory ([Guid]::NewGuid().ToString('N')+'.tmp')
  try {
   Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $pending -TimeoutSec 180
   if((Get-FileHash -LiteralPath $pending -Algorithm SHA256).Hash -ne $Digest){ throw "Wrong SHA-256 for $Name" }
   Move-Item -LiteralPath $pending -Destination $file -Force
  } finally {if(Test-Path -LiteralPath $pending){Remove-Item -LiteralPath $pending}}
 }
 return $file
}
function Get-PGoWindowsRuntime {
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $dir=(New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot 'build/native-mpv')).FullName
 $mpv='libmpv-v0.42.0-x86_64-w64-mingw32-lgpl.zip'
 $player=Get-PGoRuntimeFile $dir $mpv "https://github.com/mpv-player/mpv/releases/download/v0.42.0/$mpv" '8E5F77430EFC53EF175804BA6618527E3AF0448A0DCABF04D3CC72659D1A6FCE'
 $sdk=Get-PGoRuntimeFile $dir 'webview.nupkg' 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3124.44/microsoft.web.webview2.1.0.3124.44.nupkg' '31D61A59A5D5AE2EF5DCB9F175B626C1D64218217F879701EC73ED8FD74B65AE'
 $archive=[IO.Compression.ZipFile]::OpenRead($sdk)
 try{
  $loader=Join-Path $dir 'WebView2Loader.dll'
  $license=Join-Path $dir 'WebView2-LICENSE.txt'
  [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry('build/native/x64/WebView2Loader.dll'),$loader,$true)
  [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry('LICENSE.txt'),$license,$true)
 } finally {$archive.Dispose()}
 return @("/resource:$player,libmpv.zip","/resource:$loader,WebView2Loader.dll","/resource:$license,WebView2-LICENSE.txt")
}
