// Free audiobooks and the talking parts of music videos, as server/books.mjs and
// server/segments.mjs on the computer.
package com.monkey.music.server

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

val BOOK_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")

private const val ARCHIVE = "https://archive.org"

/** A downloaded chapter's name among the downloads. */
val CHAPTER_ID = Regex("^book-[a-z0-9]{1,13}$")

private fun one(value: Any?): String =
    (if (value is JSONArray) value.opt(0) else value)?.takeUnless { it == JSONObject.NULL }?.toString()?.trim().orEmpty()

private fun words(value: Any?, max: Int) =
    one(value).replace(Regex("<[^>]*>"), " ").replace(Regex("\\s+"), " ").trim().take(max)

/** "65:06" or "3906.74" become seconds. */
fun chapterLength(value: String): Long {
    val parts = value.split(":").map { it.toDoubleOrNull() ?: return 0 }
    return Math.round(parts.fold(0.0) { total, part -> total * 60 + part })
}

/** Words only: nothing that means something to the search engine. */
fun bookSearch(q: String, language: String): String {
    val words = q.replace(Regex("[^\\p{L}\\p{N}' ]+"), " ").replace(Regex("\\b(AND|OR|NOT)\\b"), " ").trim().take(80)
    var query = "collection:librivoxaudio"
    if (words.isNotEmpty()) query += " AND (title:($words) OR creator:($words))"
    if (language == "en") query += " AND language:(eng OR English)"
    if (language == "es") query += " AND language:(spa OR Spanish)"
    val fields = listOf("identifier", "title", "creator", "runtime").joinToString("&") { "fl[]=$it" }
    return "$ARCHIVE/advancedsearch.php?q=${encode(query)}&$fields&sort[]=downloads+desc&rows=40&output=json"
}

class Books(private val web: Web) {
    private val cache = ConcurrentHashMap<String, Pair<Long, Any>>()

    @Suppress("UNCHECKED_CAST")
    private fun <T : Any> cached(key: String, life: Long, load: () -> T): T {
        cache[key]?.let { (at, value) -> if (System.currentTimeMillis() - at < life) return value as T }
        val value = load()
        if (cache.size > 200) cache.clear()
        cache[key] = System.currentTimeMillis() to value
        return value
    }

    private fun json(url: String): JSONObject {
        val reply = web.get(url, emptyMap())
        check(reply.status == 200) { "$url ${reply.status}" }
        return JSONObject(reply.text())
    }

    private fun JSONArray?.objects() = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

    fun search(q: String, language: String): JSONArray {
        val address = bookSearch(q, language)
        return cached(address, 30 * 60_000L) {
            val docs = json(address).optJSONObject("response")?.optJSONArray("docs").objects()
            JSONArray(docs.filter { BOOK_ID.matches(it.optString("identifier")) }.map {
                val id = it.getString("identifier")
                JSONObject()
                    .put("id", id)
                    .put("title", words(it.opt("title"), 200).ifEmpty { id })
                    .put("author", words(it.opt("creator"), 120).ifEmpty { "Unknown author" })
                    .put("runtime", one(it.opt("runtime")).take(20))
                    .put("artwork", "$ARCHIVE/services/img/$id")
            })
        }
    }

    fun book(id: String): JSONObject = cached("book:$id", 30 * 60_000L) {
        val data = json("$ARCHIVE/metadata/$id")
        val info = data.optJSONObject("metadata")
        val files = data.optJSONArray("files").objects()
        // One file per chapter: the small one where there is one.
        val chapters = listOf("64Kbps MP3", "VBR MP3", "128Kbps MP3")
            .map { format -> files.filter { it.optString("format") == format && it.optString("name").isNotEmpty() } }
            .firstOrNull { it.isNotEmpty() }
            .orEmpty()
            .sortedWith(compareBy(NumberedNames) { it.getString("name") })
            .take(400)
        val collection = info?.opt("collection")
        val librivox = if (collection is JSONArray) (0 until collection.length()).any { collection.optString(it) == "librivoxaudio" }
        else collection == "librivoxaudio"
        check(info != null && librivox && chapters.isNotEmpty()) { "Not an audiobook" }
        JSONObject()
            .put("id", id)
            .put("title", words(info.opt("title"), 200).ifEmpty { id })
            .put("author", words(info.opt("creator"), 120).ifEmpty { "Unknown author" })
            .put("description", words(info.opt("description"), 600))
            .put("artwork", "$ARCHIVE/services/img/$id")
            .put("chapters", JSONArray(chapters.map {
                JSONObject()
                    .put("file", it.getString("name"))
                    .put("title", words(it.opt("title"), 200).ifEmpty { it.getString("name") })
                    .put("duration", chapterLength(it.optString("length")))
            }))
    }

    /** Where a chapter is fetched from, or null when the book has no such file. */
    fun address(id: String, file: String): String? {
        val found = book(id).getJSONArray("chapters").objects().any { it.getString("file") == file }
        return if (found) "$ARCHIVE/download/$id/${file.split("/").joinToString("/") { encode(it) }}" else null
    }

    /** Where a music video is not music, by SponsorBlock (CC BY-NC-SA 4.0). */
    fun segments(id: String): JSONObject = cached("segments:$id", 6 * 60 * 60_000L) {
        // Only the start of a scrambled form of the id is sent.
        val hash = MessageDigest.getInstance("SHA-256").digest(id.toByteArray()).joinToString("") { "%02x".format(it) }
        val reply = web.get(
            "https://sponsor.ajay.app/api/skipSegments/${hash.take(4)}?service=YouTube" +
                "&categories=${encode("""["music_offtopic"]""")}&actionTypes=${encode("""["skip"]""")}",
            emptyMap(),
        )
        check(reply.status == 200 || reply.status == 404) { "sponsor.ajay.app ${reply.status}" }
        val videos = if (reply.status == 200) JSONArray(reply.text()).objects() else emptyList()
        val mine = videos.firstOrNull { it.optString("videoID") == id }?.optJSONArray("segments").objects()
        var duration = 0.0
        val parts = mine.mapNotNull { s ->
            val span = s.optJSONArray("segment")
            val start = span?.optDouble(0) ?: -1.0
            val end = span?.optDouble(1) ?: -1.0
            if (s.optString("category") != "music_offtopic" || !(start >= 0) || !(end - start >= 1)) return@mapNotNull null
            s.optDouble("videoDuration").takeIf { it > 0 }?.let { duration = it }
            start to end
        }.sortedBy { it.first }.take(20)
        JSONObject().put("duration", duration).put("parts", JSONArray(parts.map { JSONArray().put(it.first).put(it.second) }))
    }
}

/** "chapter_2" before "chapter_10". */
private object NumberedNames : Comparator<String> {
    private val runs = Regex("\\d+|\\D+")
    override fun compare(a: String, b: String): Int {
        val left = runs.findAll(a.lowercase()).map { it.value }.toList()
        val right = runs.findAll(b.lowercase()).map { it.value }.toList()
        for (i in 0 until minOf(left.size, right.size)) {
            val x = left[i].toBigIntegerOrNull()
            val y = right[i].toBigIntegerOrNull()
            val order = if (x != null && y != null) x.compareTo(y) else left[i].compareTo(right[i])
            if (order != 0) return order
        }
        return left.size - right.size
    }
}
