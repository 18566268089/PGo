package org.json

// Minimal JVM test double for the Android JSONObject methods used by XvFeed.
class JSONObject {
    private val values=mutableMapOf<String,Any>()
    fun getInt(key:String)=values[key] as Int
    fun getString(key:String)=values[key] as String
    fun optString(key:String)=values[key] as? String ?: ""
    fun put(key:String,value:Any)=apply { values[key]=value }
}
