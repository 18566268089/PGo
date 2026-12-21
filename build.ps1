$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
. .\bundle.ps1
$dist=Get-PGoDistDirectory
$page=Get-PGoPage 'Windows'
node recommend.test.cjs
if($LASTEXITCODE){throw 'Recommendation tests failed'}
node manage.test.cjs
if($LASTEXITCODE){throw 'Data management tests failed'}
node tests.cjs
if($LASTEXITCODE){throw 'UI regression tests failed'}
# Keep stable release names. Stage and test before replacing the previous build.
$stage = New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot ([guid]::NewGuid().ToString('N')))
$exe = Join-Path $stage.FullName 'PGo.exe'
$zip = Join-Path $stage.FullName 'PGo-Windows.zip'
$html = Join-Path $stage.FullName 'embedded.tmp'
try {
 Set-Content -Encoding UTF8 -LiteralPath $html -Value $page
 & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Web.dll /r:System.Runtime.Serialization.dll /win32icon:windows\pgo.ico /target:winexe /codepage:65001 "/out:$exe" "/resource:$html,page" /r:System.Security.dll /r:System.Web.Extensions.dll /resource:windows\ui-test.js,ui-test /resource:windows\test-clip.mp4,test-clip /platform:x64 windows\*.cs
 if ($LASTEXITCODE) { throw 'Build failed' }
 $test = Start-Process -FilePath $exe -ArgumentList '--test' -WindowStyle Hidden -Wait -PassThru
 if ($test.ExitCode -ne 0) { throw "Self-test failed ($($test.ExitCode))" }
 $sources = @('shared','windows','android','bundle.ps1','build.ps1','tests.cjs','recommend.test.cjs','manage.test.cjs','ARCHITECTURE.md','build.gradle','settings.gradle','build-android.ps1','prepare-yt-runtime.ps1','build-both.ps1')
 Compress-Archive -LiteralPath ($sources + $exe) -DestinationPath $zip
 foreach ($file in @($exe,$zip)) {
  $target = Join-Path $dist ([IO.Path]::GetFileName($file))
  if (Test-Path -LiteralPath $target) { [IO.File]::Replace($file,$target,($file + ".bak")) }
  else { Move-Item -LiteralPath $file -Destination $target }
 }
 Write-Host "Windows: $dist\PGo.exe, $dist\PGo-Windows.zip"
} finally {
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
