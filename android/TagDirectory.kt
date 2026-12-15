package app.pgo.mobile

import android.util.JsonReader
import android.util.JsonToken
import java.io.Reader

internal object TagDirectory {
    const val pageSize = 120
    data class Index(val names: List<String>, val partial: Boolean)
    private const val maxNames = 100000

    private fun entry(json: JsonReader): String? {
        if (json.peek() == JsonToken.STRING) return json.nextString()
        if (json.peek() != JsonToken.BEGIN_OBJECT) {
            json.skipValue()
            return null
        }
        json.beginObject()
        var name: String? = null
        while (json.hasNext()) {
            val key = json.nextName()
            if (key in listOf("tag_name", "name", "tag") && json.peek() == JsonToken.STRING) {
                val value = json.nextString()
                if (key == "tag_name" || name == null) name = value
            } else json.skipValue()
        }
        json.endObject()
        return name
    }

    fun read(input: Reader): Index {
        val names = linkedSetOf<String>()
        var chars = 0
        val limited = object : java.io.FilterReader(input) {
            override fun read(buf: CharArray, off: Int, len: Int): Int {
                if (chars >= 48000000) return -1
                val n = super.read(buf, off, minOf(len, 48000000 - chars))
                if (n > 0) chars += n
                return n
            }
        }
        JsonReader(limited).use { json ->
            try {
                if (json.peek() == JsonToken.BEGIN_OBJECT) {
                    json.beginObject()
                    while (json.hasNext() && json.nextName() != "tags") json.skipValue()
                }
                json.beginArray()
                while (json.hasNext()) {
                    if (names.size >= maxNames) return Index(names.toList(), true)
                    val name = entry(json)?.trim() ?: continue
                    if (name.length in 1..200) names.add(name)
                }
                json.endArray()
            } catch (e: Exception) {
                if (chars >= 48000000 && names.isNotEmpty()) return Index(names.toList(), true)
                throw e
            }
        }
        return Index(names.toList(), false)
    }
}
