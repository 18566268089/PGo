$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$version=[regex]::Match((Get-Content build.gradle -Raw),"versionName '([0-9.]+)'").Groups[1].Value
if(!$version -or !(Get-Content windows/Launcher.cs -Raw).Contains("AssemblyVersion(""$version.0"")")){
 throw 'Android and Windows versions must match'
}
. .\bundle.ps1
foreach($platform in 'Windows','Android'){
 $html=Get-PGoPage $platform
 foreach($marker in "PGo $version",'window.pgoRecs=','window.pgoCovers=','window.pgoCredits=','const watchLog=','window.pgoVideo='){
  if(!$html.Contains($marker)){throw "$platform missing $marker"}
 }
}
& .\build.ps1
$ui=Start-Process -FilePath "$PSScriptRoot\PGo.exe" -ArgumentList '--integration-test' -WindowStyle Hidden -PassThru -Wait
if($ui.ExitCode -ne 0){throw "Windows integration test failed ($($ui.ExitCode))"}
& .\build-android.ps1
if(!(Test-Path -LiteralPath "PGo-v$version.apk")){throw 'Missing APK'}
Write-Host "Both platforms built and checked: $version"
