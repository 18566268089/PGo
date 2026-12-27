param([switch]$CheckOnly)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$version=[regex]::Match((Get-Content build.gradle -Raw),"versionName '([0-9.]+)'").Groups[1].Value
if(!$version -or !(Get-Content windows/Launcher.cs -Raw).Contains("AssemblyVersion(""$version.0"")")){
 throw 'Android and Windows versions must match'
}
. .\bundle.ps1
$dist=Get-PGoDistDirectory
foreach($platform in 'Windows','Android'){
 $html=Get-PGoPage $platform
 foreach($marker in "PGo $version",'const sites=','function createPhSite(','function createEpSite(','function createXvSite(','function createJableSite(','function createMissavSite(','window.siteUI=','window.pgoSiteFollows=','window.pgoRecs=','window.pgoTopicSources=','window.pgoTopicMeta=','window.pgoCovers=','window.pgoCredits=','const watchLog=','window.pgoVideo='){
  if(!$html.Contains($marker)){throw "$platform missing $marker"}
 }
}
if($CheckOnly){Write-Host "Versions and shared modules checked: $version";return}
& .\build.ps1 -IntegrationTest
& .\build-android.ps1 -KeepPrevious
if(!(Test-Path -LiteralPath "$dist\PGo-v$version.apk")){throw 'Missing APK'}
Write-Host "Both platforms built and checked: $version"
