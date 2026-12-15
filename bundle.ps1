function Get-PGoPage([string]$Platform){
 $files='platform','data','browse','player','app','settings','discovery','profiles','downloads','layout','collection','covers','credits','recommend','watch','warm','manage'
 $code=($files | ForEach-Object {Get-Content -Raw -Encoding UTF8 -LiteralPath "$PSScriptRoot\shared\$_.js"}) -join "`n"
 $style=Get-Content "$PSScriptRoot\shared\style.css" -Raw -Encoding UTF8
 if($Platform -eq 'Windows'){
  $code+="`n"+(Get-Content "$PSScriptRoot\windows\desktop.js" -Raw -Encoding UTF8)
  $code+="`n"+(Get-Content "$PSScriptRoot\windows\playback.js" -Raw -Encoding UTF8)
  $style+="`n"+(Get-Content "$PSScriptRoot\windows\desktop.css" -Raw -Encoding UTF8)
 }else{
  $code+="`n"+(Get-Content "$PSScriptRoot\android\mobile.js" -Raw -Encoding UTF8)
  $code+="`n"+(Get-Content "$PSScriptRoot\android\playback.js" -Raw -Encoding UTF8)
  $style+="`n"+(Get-Content "$PSScriptRoot\android\mobile.css" -Raw -Encoding UTF8)
 }
 $page=(Get-Content "$PSScriptRoot\shared\index.html" -Raw -Encoding UTF8).Replace('/*STYLE*/',$style).Replace('/*CODE*/',"'use strict';`n"+$code)

 return $page.Replace('Windows',$Platform)
}

