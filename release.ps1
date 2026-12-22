param(
 [string]$Notes='',
 [string]$NotesFile='',
 [switch]$Prerelease,
 [switch]$SkipBuild,
 [switch]$DryRun,
 [string]$Repo='18566268089/PGo',
 [string]$Token=$env:GITHUB_TOKEN
)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
. .\bundle.ps1

$version=[regex]::Match((Get-Content build.gradle -Raw),"versionName '([0-9.]+)'").Groups[1].Value
if(!$version){throw 'Failed to read versionName from build.gradle'}
$tag="v$version"
$dist=Get-PGoDistDirectory

if(!$SkipBuild){
 Write-Host "Building both platforms for $tag ..."
 & .\build-both.ps1
}

$apk=Join-Path $dist "PGo-v$version.apk"
$exe=Join-Path $dist 'PGo.exe'
$zip=Join-Path $dist 'PGo-Windows.zip'
foreach($f in @($apk,$exe,$zip)){
 if(!(Test-Path -LiteralPath $f)){throw "Missing release asset: $f"}
}

if(!$Notes -and $NotesFile -and (Test-Path -LiteralPath $NotesFile)){
 $Notes=Get-Content -LiteralPath $NotesFile -Raw -Encoding UTF8
}
if(!$Notes){
 $Notes="PGo $tag 双端发布（Windows x64 + Android ARM64）。"
}

$apkItem=Get-Item -LiteralPath $apk
$exeItem=Get-Item -LiteralPath $exe
$zipItem=Get-Item -LiteralPath $zip
$apkSha=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
$exeSha=(Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
$zipSha=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()

$sumsPath=Join-Path $dist 'SHA256SUMS.txt'
$sumsContent=@(
 "$apkSha  $($apkItem.Name)"
 "$exeSha  $($exeItem.Name)"
 "$zipSha  $($zipItem.Name)"
) -join "`n"
[IO.File]::WriteAllText($sumsPath,$sumsContent+"`n",[Text.UTF8Encoding]::new($false))

$baseDownload="https://github.com/$Repo/releases/download/$tag"
$publishedAt=(Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$meta=[ordered]@{
 version=$version
 tag=$tag
 name="PGo $tag"
 prerelease=[bool]$Prerelease
 publishedAt=$publishedAt
 htmlUrl="https://github.com/$Repo/releases/tag/$tag"
 notes=$Notes.Trim()
 android=[ordered]@{
  name=$apkItem.Name
  size=$apkItem.Length
  sha256=$apkSha
  url="$baseDownload/$($apkItem.Name)"
 }
 windows=[ordered]@{
  name=$exeItem.Name
  size=$exeItem.Length
  sha256=$exeSha
  url="$baseDownload/$($exeItem.Name)"
 }
 windowsZip=[ordered]@{
  name=$zipItem.Name
  size=$zipItem.Length
  sha256=$zipSha
  url="$baseDownload/$($zipItem.Name)"
 }
}
$latestPath=Join-Path $dist 'latest.json'
[IO.File]::WriteAllText($latestPath,($meta | ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))

$assets=@($apk,$exe,$zip,$sumsPath,$latestPath)
Write-Host "Prepared release metadata in $dist :"
Write-Host "  - $($apkItem.Name)  ($apkSha)"
Write-Host "  - $($exeItem.Name)  ($exeSha)"
Write-Host "  - $($zipItem.Name)  ($zipSha)"
Write-Host "  - SHA256SUMS.txt, latest.json"

if($DryRun){
 Write-Host "DryRun completed for $tag (no GitHub upload performed)."
 return
}

$ghCmd=Get-Command gh -ErrorAction SilentlyContinue
$gh=if($ghCmd){$ghCmd.Source}else{
 $parent=Split-Path $PSScriptRoot -Parent
 @("$parent\BiliVideo\.tools\gh\bin\gh.exe","$parent\BookReader\.tools\gh.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if($gh){
 Write-Host "Publishing $tag via GitHub CLI (gh)..."
 $prevErr=$ErrorActionPreference; $ErrorActionPreference='Continue'
 & $gh release view $tag --repo $Repo *> $null
 $exists=$LASTEXITCODE -eq 0
 $ErrorActionPreference=$prevErr
 if($exists){
  & $gh release upload $tag @assets --repo $Repo --clobber
  if($LASTEXITCODE){throw 'gh release upload failed'}
  $editArgs=@('release','edit',$tag,'--repo',$Repo,'--title',"PGo $tag",'--notes',$Notes)
  if($Prerelease){$editArgs+='--prerelease'}else{$editArgs+='--prerelease=false'}
  & $gh @editArgs
  if($LASTEXITCODE){throw 'gh release edit failed'}
 }else{
  $createArgs=@('release','create',$tag)+$assets+@('--repo',$Repo,'--title',"PGo $tag",'--notes',$Notes)
  if($Prerelease){$createArgs+='--prerelease'}
  & $gh @createArgs
  if($LASTEXITCODE){throw 'gh release create failed'}
 }
 Write-Host "Published: https://github.com/$Repo/releases/tag/$tag"
 return
}

if(!$Token){
 throw "未检测到 gh CLI 且未设置 GITHUB_TOKEN。请先安装登录 gh，或传入 -Token / 设置 `$env:GITHUB_TOKEN 后重试。"
}

[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$headers=@{
 Authorization="Bearer $Token"
 Accept='application/vnd.github+json'
 'User-Agent'='PGo-Release-Script/1.0'
}
$apiBase="https://api.github.com/repos/$Repo"

$release=$null
try{
 $release=Invoke-RestMethod -Uri "$apiBase/releases/tags/$tag" -Headers $headers -Method Get
}catch{}

$bodyObj=@{
 tag_name=$tag
 name="PGo $tag"
 body=$Notes
 draft=$false
 prerelease=[bool]$Prerelease
} | ConvertTo-Json -Depth 4

if($release){
 Write-Host "Updating existing GitHub Release $tag ..."
 $release=Invoke-RestMethod -Uri "$apiBase/releases/$($release.id)" -Headers $headers -Method Patch -Body ([Text.Encoding]::UTF8.GetBytes($bodyObj)) -ContentType 'application/json; charset=utf-8'
}else{
 Write-Host "Creating GitHub Release $tag ..."
 $release=Invoke-RestMethod -Uri "$apiBase/releases" -Headers $headers -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($bodyObj)) -ContentType 'application/json; charset=utf-8'
}

$uploadBase=($release.upload_url -replace '\{\?name,label\}$','')
foreach($filePath in $assets){
 $name=[IO.Path]::GetFileName($filePath)
 foreach($existing in @($release.assets)){
  if($existing.name -eq $name){
   Invoke-RestMethod -Uri "$apiBase/releases/assets/$($existing.id)" -Headers $headers -Method Delete | Out-Null
  }
 }
 $mime=switch([IO.Path]::GetExtension($name).ToLowerInvariant()){
  '.apk'{'application/vnd.android.package-archive'}
  '.exe'{'application/vnd.microsoft.portable-executable'}
  '.zip'{'application/zip'}
  '.json'{'application/json'}
  default{'text/plain'}
 }
 Write-Host "Uploading $name ..."
 $uploadUrl=$uploadBase+'?name='+[Uri]::EscapeDataString($name)
 Invoke-RestMethod -Uri $uploadUrl -Headers $headers -Method Post -InFile $filePath -ContentType $mime | Out-Null
}
Write-Host "Published: $($release.html_url)"
