param([switch]$IntegrationTest)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
. .\bundle.ps1
. .\prepare-win-runtime.ps1
$runtime=Get-PGoWindowsRuntime
$dist=Get-PGoDistDirectory
$page=Get-PGoPage 'Windows'
node recommend.test.cjs
if($LASTEXITCODE){throw 'Recommendation tests failed'}
node research/multisite/topic-tabs.test.cjs
if($LASTEXITCODE){throw 'Custom topic tests failed'}
node manage.test.cjs
if($LASTEXITCODE){throw 'Data management tests failed'}
node research/multisite/work-cache.test.cjs
if($LASTEXITCODE){throw 'Verified works cache tests failed'}
node tests.cjs
if($LASTEXITCODE){throw 'UI regression tests failed'}
node research/multisite/windows-media.test.cjs
if($LASTEXITCODE){throw 'Windows media regression tests failed'}
# Keep stable release names. Stage and test before replacing the previous build.
$stage = New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot ([guid]::NewGuid().ToString('N')))
$exe = Join-Path $stage.FullName 'PGo.exe'
$zip = Join-Path $stage.FullName 'PGo-Windows.zip'
$html = Join-Path $stage.FullName 'embedded.tmp'
$previousRuntime=$env:PGO_TEST_RUNTIME
$env:PGO_TEST_RUNTIME=$stage.FullName
try {
 Set-Content -Encoding UTF8 -LiteralPath $html -Value $page
 & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Web.dll /r:System.Runtime.Serialization.dll /r:System.IO.Compression.dll @runtime /win32icon:windows\pgo.ico /target:winexe /codepage:65001 "/out:$exe" "/resource:$html,page" /r:System.Security.dll /r:System.Web.Extensions.dll /resource:windows\ui-test.js,ui-test /resource:windows\test-clip.mp4,test-clip /resource:windows\test-seek.mp4,test-seek /platform:x64 windows\*.cs
 if ($LASTEXITCODE) { throw 'Build failed' }
 $test = Start-Process -FilePath $exe -ArgumentList '--test' -WindowStyle Hidden -Wait -PassThru
 if ($test.ExitCode -ne 0) { throw "Self-test failed ($($test.ExitCode))" }
 if ($IntegrationTest) {
  $log=Join-Path $stage.FullName 'integration.log'
  try {
   $ui=Start-Process -FilePath $exe -ArgumentList '--integration-test' -WindowStyle Hidden -RedirectStandardError $log -PassThru -Wait
   if ($ui.ExitCode -ne 0) { throw "Windows integration test failed ($($ui.ExitCode)) $(Get-Content -LiteralPath $log -Raw)" }
   Write-Host 'Windows WebView2 integration test passed'
  } finally { if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log } }
 }
 $sources = @('shared','windows','android','bundle.ps1','build.ps1','prepare-win-runtime.ps1','tests.cjs','recommend.test.cjs','manage.test.cjs','ARCHITECTURE.md','build.gradle','settings.gradle','build-android.ps1','prepare-yt-runtime.ps1','build-both.ps1')
 Compress-Archive -LiteralPath ($sources + $exe) -DestinationPath $zip
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $archive=[IO.Compression.ZipFile]::Open($zip,'Update')
 try {
  foreach ($entry in @('research/multisite/topic-tabs.test.cjs','research/multisite/topic-metadata.test.cjs','research/multisite/windows-media.test.cjs','research/multisite/windows-mpv.test.cjs','research/multisite/windows-tools.test.cjs','research/multisite/windows-follows.test.cjs','research/multisite/work-cache.test.cjs','research/multisite/work-cache-ui.test.cjs','research/multisite/infinite-scroll.test.cjs','research/multisite/discover-parity.test.cjs','design/PGo-v0510-S12-Windows-Checklist.md','design/adr/004-android-downloads.md')){
   [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $PSScriptRoot $entry),$entry) | Out-Null
  }
 } finally { $archive.Dispose() }
 foreach ($file in @($exe,$zip)) {
  $target = Join-Path $dist ([IO.Path]::GetFileName($file))
  if (Test-Path -LiteralPath $target) {
   # A just-built executable or ZIP can briefly be held by the local scanner.
   for ($attempt=0;;$attempt++){
    try { [IO.File]::Replace($file,$target,($file + ".bak")); break }
    catch [IO.IOException] {
     if (($_.Exception.HResult -band 0xffff) -notin 32,33,1175 -or $attempt -ge 8) { throw }
     Start-Sleep -Milliseconds 350
    }
   }
  }
  else { Move-Item -LiteralPath $file -Destination $target }
 }
 Write-Host "Windows: $dist\PGo.exe, $dist\PGo-Windows.zip"
} finally {
 $env:PGO_TEST_RUNTIME=$previousRuntime
 foreach($name in 'WebView2Loader.dll','WebView2-LICENSE.txt','libmpv-2.dll','LICENSE.LGPL'){
  $runtimeFile=Join-Path $stage.FullName $name
  if(Test-Path -LiteralPath $runtimeFile){Remove-Item -LiteralPath $runtimeFile}
 }
 foreach ($file in @($html,$exe,$zip,($exe + ".bak"),($zip + ".bak"))) {
  if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue }
 }
 if (!(Get-ChildItem -LiteralPath $stage.FullName -Force)) { Remove-Item -LiteralPath $stage.FullName }
}

# Windows may keep the previously running executable locked after replacement.
foreach ($dir in Get-ChildItem -LiteralPath $PSScriptRoot -Directory) {
 if ($dir.Name -notmatch '^[0-9a-f]{32}$' -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {continue}
 $backup=Join-Path $dir.FullName 'PGo.exe.bak'
 if (!(Test-Path -LiteralPath $backup -PathType Leaf)) {continue}
 Remove-Item -LiteralPath $backup -ErrorAction SilentlyContinue
 if (!(Get-ChildItem -Force -LiteralPath $dir.FullName)) {Remove-Item -LiteralPath $dir.FullName}
}
# Retry cleanup of the legacy build once Windows releases it.
if (Test-Path -LiteralPath '.\PGo-0.8.0.exe') {
 Remove-Item -LiteralPath '.\PGo-0.8.0.exe' -ErrorAction SilentlyContinue
}
