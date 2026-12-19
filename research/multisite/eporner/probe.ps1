# PowerShell 7. Only aggregate metadata leaves this process.
$ErrorActionPreference='Stop'
function Read-EpApi([string]$path) {
    $r=Invoke-WebRequest "https://www.eporner.com/api/v2/$path" -TimeoutSec 15 -MaximumRedirection 0 -SkipHttpErrorCheck
    if($r.StatusCode -ne 200 -or $r.Headers['Content-Type'] -notmatch 'application/json'){throw "HTTP $($r.StatusCode) or unexpected type"}
    return ($r.Content | ConvertFrom-Json)
}
$out=[ordered]@{time=(Get-Date -Format o)}
$ids=@()
foreach($test in 'weekly','page2','search','latest','rating','detail','categories','people','removed','oembed','cover','frame'){
    try {
        $entry=switch($test){
            'detail' {
                if(!$id){throw 'no id'}
                $d=Read-EpApi "video/id/?id=$id&thumbsize=big&format=json"
                @{fields=@($d.psobject.Properties.Name);match=($d.id -ceq $id);sameUrl=($d.url -ceq $v.url)}
            }
            'categories' { $c=Read-EpApi 'categories/'; @{count=@($c.categories).Count;fields=@($c.psobject.Properties.Name)} }
            'people' { $p=Read-EpApi 'pornstars/?per_page=2'; @{fields=@($p.psobject.Properties.Name);count=@($p.pornstars).Count} }
            'removed' {
                $since=[DateTimeOffset]::UtcNow.AddDays(-1).ToUnixTimeSeconds()
                $m=Read-EpApi "video/removed/?since=$since&per_page=1"
                @{fields=@($m.psobject.Properties.Name);count=$m.count}
            }
            'oembed' {
                if(!$id){throw 'no id'}
                $o=Read-EpApi ('oembed/?url='+[uri]::EscapeDataString($v.url))
                @{type=$o.type;matches=$o.html.Contains("https://www.eporner.com/embed/$id/")}
            }
            {$_ -in 'frame','cover'} {
                if(!$id){throw 'no id'}
                $u=if($test -eq 'frame'){"https://www.eporner.com/embed/$id/"}else{$v.default_thumb.src}
                if($u -cnotmatch '^https://([A-Za-z0-9-]+\.)*eporner\.com/'){throw 'unapproved host'}
                $h=Invoke-WebRequest $u -Method Head -SkipHttpErrorCheck -MaximumRedirection 0 -TimeoutSec 15
                @{status=[int]$h.StatusCode;type=($h.Headers['Content-Type'] -join '');framePolicy=($h.Headers['X-Frame-Options'] -join '')}
            }
            default {
                $page=if($test -eq 'page2'){2}else{1}
                $q=if($test -eq 'search'){'yoga'}else{'all'}
                $sort=switch($test){'latest'{'latest'} 'rating'{'top-rated'} default{'top-weekly'}}
                $data=Read-EpApi "video/search/?query=$q&per_page=3&page=$page&order=$sort&thumbsize=big&lq=1&format=json"
                $row=@{count=$data.videos.Count;page=$data.page;unique=@($data.videos.id | Sort-Object -Unique).Count}
                if($test -eq 'weekly'){
                    $v=$data.videos[0];$ids=$data.videos.id
                    if($v.id -cnotmatch '^[a-zA-Z0-9_-]{1,80}$' -or $v.url -cnotmatch '^https://www\.eporner\.com/'){throw 'invalid metadata'}
                    $id=$v.id
                    $row.fields=@($v.psobject.Properties.Name)
                    $row.embedMatches=($v.embed -ceq "https://www.eporner.com/embed/$id/")
                }
                if($test -eq 'page2'){$row.overlap=@($data.videos.id | Where-Object {$_ -cin $ids}).Count}
                $row
            }
        }
        $out[$test]=$entry
    } catch {
        $out[$test]=@{error=$_.Exception.GetType().Name;line=$_.InvocationInfo.ScriptLineNumber;status=$_.Exception.Response.StatusCode.value__;reason=if($_.Exception.Message -match '^HTTP [0-9]+|^no id|^unapproved host'){$Matches[0]}else{'request or schema'}}
    }
}
$out | ConvertTo-Json -Depth 5
