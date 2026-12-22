function Get-PGoDistDirectory {
 $path=Join-Path $PSScriptRoot 'dist'
 return [IO.Directory]::CreateDirectory($path).FullName
}

function Get-PGoPage([string]$Platform,[switch]$SiteTest){
 $modules=Get-Content "$PSScriptRoot\shared\modules.json" -Raw -Encoding UTF8 | ConvertFrom-Json
 $files=$modules.platform+$modules.sites+$modules.core+$modules.extensions
 $code=($files | ForEach-Object {Get-Content -Raw -Encoding UTF8 -LiteralPath "$PSScriptRoot\shared\$_.js"}) -join "`n"
 $code=(Get-Content "$PSScriptRoot\shared\sites\missav.js" -Raw -Encoding UTF8)+"`n"+$code
 $code=(Get-Content "$PSScriptRoot\shared\sites\jable.js" -Raw -Encoding UTF8)+"`n"+$code
 $code=(Get-Content "$PSScriptRoot\shared\sites\xv.js" -Raw -Encoding UTF8)+"`n"+$code
 $code=(Get-Content "$PSScriptRoot\shared\sites\eporner.js" -Raw -Encoding UTF8)+"`n"+$code
 if($SiteTest){
  if($Platform -ne 'Android'){throw 'Site test is Android only'}
  $fixture=Get-Content "$PSScriptRoot\research\multisite\sample-site.js" -Raw -Encoding UTF8
  $code=$code.Replace('/* SITE_TEST_REGISTRATION */',$fixture)
  if(!$code.Contains("const id='sample'")){throw 'Missing offline site'}
 }
 $style=Get-Content "$PSScriptRoot\shared\style.css" -Raw -Encoding UTF8
 $code+="`n"+(Get-Content "$PSScriptRoot\android\follow-updates.js" -Raw -Encoding UTF8)
 $code+="`n"+(Get-Content "$PSScriptRoot\android\site-follows.js" -Raw -Encoding UTF8)
 if($Platform -eq 'Windows'){
  $code+="`n"+(Get-Content "$PSScriptRoot\windows\desktop.js" -Raw -Encoding UTF8)
  $code+="`n"+(Get-Content "$PSScriptRoot\windows\playback.js" -Raw -Encoding UTF8)
  $code+="`n"+(Get-Content "$PSScriptRoot\windows\site-follows.js" -Raw -Encoding UTF8)
  $style+="`n"+(Get-Content "$PSScriptRoot\windows\desktop.css" -Raw -Encoding UTF8)
  $style+="`n"+(Get-Content "$PSScriptRoot\windows\site-follows.css" -Raw -Encoding UTF8)
 }else{
  $code+="`n"+(Get-Content "$PSScriptRoot\android\mobile.js" -Raw -Encoding UTF8)
  $code+="`n"+(Get-Content "$PSScriptRoot\android\playback.js" -Raw -Encoding UTF8)
  $style+="`n"+(Get-Content "$PSScriptRoot\android\mobile.css" -Raw -Encoding UTF8)
 }
 $page=(Get-Content "$PSScriptRoot\shared\index.html" -Raw -Encoding UTF8).Replace('/*STYLE*/',$style).Replace('/*CODE*/',"'use strict';`n"+$code)

 return $page.Replace('Windows',$Platform)
}

