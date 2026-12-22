package app.pgo.mobile

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// While the UI is alive its in-memory library owns writes. The job only commits
// against the revision it read and never sends local video identifiers.
class EpRemovalJob:JobService(){
    companion object {
        private const val JOB=3908
        private const val INTERVAL=12*60*60*1000L
        @Volatile private var activities=0
        fun attach(ctx:Context){
            synchronized(StateStore::class.java){activities++}
            val scheduler=ctx.getSystemService(JobScheduler::class.java)
            if(scheduler.getPendingJob(JOB)==null){
                scheduler.schedule(JobInfo.Builder(JOB,ComponentName(ctx,EpRemovalJob::class.java))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(INTERVAL).build())
            }
        }
        fun detach(){synchronized(StateStore::class.java){activities--}}
    }
    @Volatile private var current:JobParameters?=null
    override fun onStartJob(p:JobParameters):Boolean {
        current=p
        Thread{
            val retry=runCatching{sync(p)}.getOrDefault(true)
            if(current===p)jobFinished(p,retry)
        }.start()
        return true
    }
    override fun onStopJob(p:JobParameters):Boolean {current=null;return true}
    private fun pruneCachedWorks(cache:JSONObject?,removed:Set<String>):Boolean {
        if(cache==null||cache.optInt("v")!=1)return false
        val authors=cache.optJSONArray("authors")?:return false
        var changed=false
        for(i in 0 until authors.length()){
            val author=authors.optJSONObject(i)?:continue
            if(author.optString("site")!="eporner")continue
            val items=author.optJSONArray("items")?:continue
            for(j in items.length()-1 downTo 0){
                val item=items.optJSONObject(j)?:continue
                if(item.optString("site")=="eporner"&&item.optString("siteId") in removed){
                    items.remove(j);changed=true
                }
            }
        }
        return changed
    }
    private fun sync(p:JobParameters):Boolean {
        val store=StateStore(filesDir)
        val state=store.access(null)
        val data=state.getJSONObject("data")
        val prefs=data.optJSONObject("prefs")?:return false
        val sites=prefs.optJSONArray("enabledSites")?:return false
        if(prefs.optBoolean("private")||(0 until sites.length()).none{sites.optString(it)=="eporner"})return false
        val now=System.currentTimeMillis()
        val stamp=prefs.optLong("epChecked")
        if(stamp>0&&now-stamp in 0 until INTERVAL)return false
        val folders=data.optJSONArray("folders")?:JSONArray()
        val groups=mutableListOf(data.optJSONArray("recent"),data.optJSONArray("queue"))
        for(i in 0 until folders.length())groups.add(folders.getJSONObject(i).optJSONArray("items"))
        val workStore=StateStore.workCache(filesDir)
        val work by lazy {runCatching{workStore.access(null)}.getOrNull()}
        var workChanged=false
        val query=JSONObject().put("kind","removed").put("since",(if(stamp in 1..now)stamp else now-2*INTERVAL)/1000)
        val seen=mutableSetOf<String>()
        while(current===p){
            if(activities>0)return false
            val result=EpFeed.load(query)
            val rows=result.getJSONArray("removed")
            val removed=(0 until rows.length()).map{rows.getJSONObject(it).getString("id")}.toSet()
            if(removed.isNotEmpty()&&pruneCachedWorks(work?.optJSONObject("data"),removed))workChanged=true
            val urls=mutableSetOf<String>()
            for(group in groups.filterNotNull()){
                for(i in group.length()-1 downTo 0){
                    val item=group.getJSONObject(i)
                    if(item.optString("site")=="eporner"&&item.optString("siteId") in removed){
                        urls.add(item.optString("url"));group.remove(i)
                    }
                }
            }
            for(i in 0 until folders.length()){
                val folder=folders.getJSONObject(i)
                if(folder.optString("cover") in urls)folder.remove("cover")
            }
            if(!result.getBoolean("has_more"))break
            val next=result.getString("next")
            if(!seen.add(next))return true
            query.put("after",next)
        }
        synchronized(StateStore::class.java){
            if(activities>0||current!==p)return false
            // A missing or damaged derived cache must not block collection maintenance.
            if(workChanged)work?.let{snapshot->
                runCatching{workStore.access(JSONObject().put("revision",snapshot.getString("revision"))
                    .put("body",snapshot.getJSONObject("data").toString()))}
            }
            prefs.put("epChecked",now)
            return store.access(JSONObject().put("revision",state.getString("revision")).put("body",data.toString())).has("error")
        }
    }
}
