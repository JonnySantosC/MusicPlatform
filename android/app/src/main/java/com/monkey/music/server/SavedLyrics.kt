// Lyrics already found are kept on the phone, so downloaded songs still have
// their words with no signal. As server/saved-lyrics.mjs on the computer.
package com.monkey.music.server

import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

class SavedLyrics(private val dir: File, private val max: Int = 3000, private val now: () -> Long = System::currentTimeMillis) {
    private var writes = 0

    private fun file(key: String): File {
        val name = MessageDigest.getInstance("SHA-1").digest(key.lowercase().toByteArray()).joinToString("") { "%02x".format(it) }
        return File(dir, "$name.json")
    }

    private fun read(key: String): Pair<Long, JSONObject>? = runCatching {
        val saved = JSONObject(file(key).readText())
        saved.getLong("at") to saved.getJSONObject("data")
    }.getOrNull()

    @Synchronized
    private fun write(key: String, data: JSONObject) {
        runCatching {
            dir.mkdirs()
            file(key).writeText(JSONObject().put("at", now()).put("data", data).toString())
            if (writes++ % 50 == 0) {
                val files = dir.listFiles().orEmpty()
                if (files.size > max) files.sortedBy { it.lastModified() }.take(files.size - max).forEach { it.delete() }
            }
        }
    }

    /**
     * The answer for [key]. A saved one that is [good] is used straight away; any
     * saved one is used when [load] cannot reach the service.
     */
    fun keep(
        key: String,
        loose: String,
        good: (JSONObject) -> Boolean,
        worthKeeping: (JSONObject) -> Boolean,
        load: () -> JSONObject,
    ): JSONObject {
        val saved = read(key)
        if (saved != null && good(saved.second) && now() - saved.first < MONTH) return saved.second
        return try {
            val found = load()
            if (!worthKeeping(found)) return saved?.second ?: found
            write(key, found)
            if (loose != key) write(loose, found)
            found
        } catch (e: Exception) {
            (saved ?: read(loose))?.second ?: throw e
        }
    }

    private companion object {
        const val MONTH = 30L * 24 * 60 * 60 * 1000
    }
}
