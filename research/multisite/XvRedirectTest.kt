package app.pgo.mobile

fun main(){
    val start="https://www.xvideos.com/"
    val latest=XvRedirects(start,allowLatest=true)
    check(latest.follow("http://www.xvideos.com/")==null)
    check(latest.usedLatest&&latest.current.toString()==start+"new/1")
    check(latest.follow("http://www.xvideos.com/")?.contains("循环")==true)
    check(latest.count==1)
    val disabled=XvRedirects(start)
    check(disabled.follow("http://www.xvideos.com/")?.contains("循环")==true)
    val external=XvRedirects(start,allowLatest=true)
    check(external.follow("http://outside.invalid/")!=null&&!external.usedLatest)
    val secure=XvRedirects(start,allowLatest=true)
    check(secure.follow(start)!=null&&!secure.usedLatest)
    val redacted=XvRedirects(start)
    check(redacted.follow("https://www.xvideos.com/?k=private-query")==null)
    check("private-query" !in redacted.destination&&"private-query" !in redacted.describe())
    check(redacted.follow("http://www.xvideos.com/")?.contains("循环")==true)
    check(redacted.destination=="HTTP www.xvideos.com/首页")
    val chain=XvRedirects(start)
    for(code in listOf(301,302,303,307,308))check(chain.isRedirect(code))
    for(code in listOf(200,300,304,403,404,429))check(!chain.isRedirect(code))
    check(chain.follow("//www.xvideos2.com/new")==null)
    check(chain.follow("?p=2")==null)
    check(chain.current.toString()=="https://www.xvideos2.com/new?p=2")
    check(chain.follow("/c/Demo-23")==null)
    check(chain.follow("Demo-23#fragment")?.contains("循环")==true)
    check(chain.follow("https://xvideos.com:443/")==null)
    val upgrade=XvRedirects(start)
    check(upgrade.follow("http://www.xvideos2.com:80/new?p=2&k=a%2Bb#top")==null)
    check(upgrade.current.toString()=="https://www.xvideos2.com/new?p=2&k=a%2Bb")
    check(upgrade.upgrades==1)
    check(upgrade.follow("http://www.xvideos2.com/new?p=2&k=a%2Bb")?.contains("循环")==true)
    val same=XvRedirects(start)
    val issued=listOf("session=example; Secure; Path=/")
    check(same.follow("http://www.xvideos.com/",issued)==null)
    check(same.current.toString()==start&&same.cookie()=="session=example")
    check(same.follow(start,issued)?.contains("循环")==true)
    check(same.follow("https://xvideos2.com/")==null&&same.cookie().isEmpty())
    check(XvRedirects(start).cookie().isEmpty())
    check(chain.follow("/new")?.contains("4")==true)
    for(location in listOf(null,"","http://www.xvideos.com/","https://www.xvideos.com.invalid/",
        "http://www.xvideos.com:8080/","http://www.xvideos.com.invalid/","http://user@www.xvideos.com/",
        "https://user@www.xvideos.com/","//www.xvideos.com:8443/","///outside.invalid/",
        "https://xvideos2.com@outside.invalid/","javascript:alert(1)","//xvideos2.com.invalid/","%zz","#fragment")){
        val blocked=XvRedirects(start)
        check(blocked.follow(location)!=null)
        check(blocked.count==0&&blocked.current.toString()==start)
    }
    println("PASS XV redirects, pagination, cycle detection, limit, invalid and untrusted destinations")
}
