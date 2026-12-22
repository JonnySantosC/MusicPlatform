// The free online services, as on the computer version (server/*.mjs).
package com.aura.music.server

import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.Callable
import java.util.concurrent.Executors

fun encode(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")

private fun JSONObject.text(name: String): String? = if (isNull(name)) null else optString(name).ifEmpty { null }
private fun JSONArray.objects() = (0 until length()).mapNotNull { optJSONObject(it) }

fun cleanTitle(raw: String): String = raw
    .replace(Regex("""\(official\s*(music\s*)?(video|audio|lyric video|visualizer)[^)]*\)""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""\[official\s*(music\s*)?(video|audio)[^\]]*]""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""\(shortened version\)""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""\(lyrics?\)""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""\s+"""), " ")
    .trim()

/** Video titles are often "Artist - Song". */
fun splitArtist(artist: String, title: String): Pair<String, String> {
    val clean = cleanTitle(title)
    val dash = clean.indexOf(" - ")
    val who = artist.replace(Regex("""\s*-\s*topic$""", RegexOption.IGNORE_CASE), "")
    if (dash <= 0 || clean.substring(dash + 3).trim().length < 2) return who to clean
    return clean.substring(0, dash).trim() to clean.substring(dash + 3).trim()
}

class Lyrics(private val web: Web) {
    private val pool = Executors.newCachedThreadPool { Thread(it).apply { isDaemon = true } }

    fun find(rawArtist: String, rawTitle: String, duration: Double): JSONObject {
        val (artist, title) = splitArtist(rawArtist, rawTitle)
        val base = "https://lrclib.net/api"
        fun best(body: String): JSONObject? {
            val list = JSONArray(body).objects()
            return list.firstOrNull { it.text("syncedLyrics") != null } ?: list.firstOrNull()
        }
        val lookups = listOf(
            Callable {
                if (artist.isEmpty()) return@Callable null
                val extra = if (duration > 5) "&duration=${Math.round(duration)}" else ""
                get("$base/get?artist_name=${encode(artist)}&track_name=${encode(title)}$extra")?.let { JSONObject(it) }
            },
            Callable { get("$base/search?track_name=${encode(title)}&artist_name=${encode(artist)}")?.let(::best) },
            Callable { get("$base/search?q=${encode("$artist $title".trim())}")?.let(::best) },
        )
        val results = pool.invokeAll(lookups).map { future -> runCatching { future.get() } }
        val hits = results.mapNotNull { it.getOrNull() }
        if (hits.isEmpty() && results.any { it.isFailure }) throw IllegalStateException("Lyrics service unreachable")
        return JSONObject()
            .put("syncedLyrics", hits.firstNotNullOfOrNull { it.text("syncedLyrics") } ?: JSONObject.NULL)
            .put("plainLyrics", hits.firstNotNullOfOrNull { it.text("plainLyrics") } ?: JSONObject.NULL)
    }

    private fun get(url: String): String? {
        val reply = web.get(url, emptyMap())
        if (reply.status == 404) return null
        check(reply.status < 400) { "lrclib ${reply.status}" }
        return reply.text()
    }
}

class QuotaException : Exception("limit reached")

class Translator(private val web: Web) {
    fun translate(lines: List<String>, from: String, to: String): List<String> {
        var total = 0
        val clipped = lines.map {
            total += it.length
            if (total <= 4000) it.take(150) else ""
        }
        val out = ArrayList<String>()
        for (chunk in chunks(clipped)) {
            val url = "https://api.mymemory.translated.net/get?q=${encode(chunk.joinToString("\n"))}&langpair=$from%7C$to"
            val reply = web.get(url, emptyMap())
            val data = runCatching { JSONObject(reply.text()) }.getOrNull()
            val status = data?.optString("responseStatus")?.toIntOrNull() ?: reply.status
            if (status == 429 || data?.optBoolean("quotaFinished") == true) throw QuotaException()
            val text = data?.optJSONObject("responseData")?.text("translatedText")
            check(status == 200 && text != null) { "translate $status" }
            val translated = text.split("\n")
            chunk.forEachIndexed { i, line -> out.add(if (line.isEmpty()) "" else translated.getOrElse(i) { "" }) }
        }
        return out
    }

    fun chunks(lines: List<String>, maxBytes: Int = 450): List<List<String>> {
        val result = ArrayList<List<String>>()
        var current = ArrayList<String>()
        var size = 0
        for (line in lines) {
            val bytes = line.toByteArray().size + 1
            if (current.isNotEmpty() && size + bytes > maxBytes) {
                result.add(current)
                current = ArrayList()
                size = 0
            }
            current.add(line)
            size += bytes
        }
        if (current.isNotEmpty()) result.add(current)
        return result
    }
}

/** MusicBrainz credits, at most one request a second. */
class Credits(private val web: Web, private val gapMs: Long = 1100) {
    private var last = 0L

    @Synchronized
    private fun get(path: String): JSONObject {
        val wait = last + gapMs - System.currentTimeMillis()
        if (wait > 0) Thread.sleep(wait)
        last = System.currentTimeMillis()
        var reply = web.get("https://musicbrainz.org/ws/2/$path", mapOf("Accept" to "application/json"))
        // When busy it answers 503 and asks to be tried again shortly.
        var attempt = 1
        while (reply.status == 503 && attempt <= 3) {
            Thread.sleep(gapMs * attempt++)
            reply = web.get("https://musicbrainz.org/ws/2/$path", mapOf("Accept" to "application/json"))
        }
        check(reply.status == 200) { "MusicBrainz ${reply.status}" }
        return JSONObject(reply.text())
    }

    fun find(artist: String, title: String): JSONObject? {
        fun quote(value: String) = "\"" + value.replace("\"", " ").replace("\\", " ").trim() + "\""
        val query = "recording:${quote(title)}" + if (artist.isEmpty()) "" else " AND artist:${quote(artist)}"
        val found = get("recording?query=${encode(query)}&fmt=json&limit=50")
        val match = pick(found.optJSONArray("recordings")?.objects().orEmpty(), title) ?: return null
        val id = match.getString("id")
        return summarise(get("recording/${encode(id)}?inc=artist-credits+releases+artist-rels+work-rels+work-level-rels&fmt=json"))
    }

    /** The original: not marked live or remixed, and on the most releases. */
    fun pick(recordings: List<JSONObject>, title: String): JSONObject? {
        val other = Regex("\\b(live|remix|demo|karaoke|instrumental|acoustic|edit|mix)\\b", RegexOption.IGNORE_CASE)
        val wanted = other.containsMatchIn(title)
        return recordings.filter { it.optInt("score") >= 80 }.maxWithOrNull(
            compareBy<JSONObject> { if (!wanted && other.containsMatchIn(it.optString("disambiguation"))) 0 else 1 }
                .thenBy { it.optJSONArray("releases")?.length() ?: 0 }
                .thenBy { it.optInt("score") },
        )
    }

    fun summarise(recording: JSONObject): JSONObject {
        val roles = LinkedHashMap<String, LinkedHashSet<String>>()
        fun add(role: String?, name: String?) {
            if (!role.isNullOrEmpty() && !name.isNullOrEmpty()) roles.getOrPut(role) { LinkedHashSet() }.add(name)
        }
        for (relation in recording.optJSONArray("relations")?.objects().orEmpty()) {
            val type = relation.optString("type")
            val attributes = relation.optJSONArray("attributes")
            val label = if ((type == "instrument" || type == "vocal") && attributes != null && attributes.length() > 0) {
                (0 until attributes.length()).joinToString(", ") { attributes.optString(it) }
            } else type
            relation.optJSONObject("artist")?.let { add(label, it.text("name")) }
            for (inner in relation.optJSONObject("work")?.optJSONArray("relations")?.objects().orEmpty()) {
                inner.optJSONObject("artist")?.let { add(inner.optString("type"), it.text("name")) }
            }
        }
        val release = recording.optJSONArray("releases")?.objects().orEmpty()
            .filter { it.text("title") != null }
            .minByOrNull { it.text("date") ?: "9999" }
        return JSONObject()
            .put("title", recording.optString("title"))
            .put("artists", JSONArray(recording.optJSONArray("artist-credit")?.objects().orEmpty().mapNotNull { it.text("name") }))
            .put("album", release?.text("title") ?: JSONObject.NULL)
            .put("released", recording.text("first-release-date") ?: release?.text("date") ?: JSONObject.NULL)
            .put("roles", JSONArray(roles.map { (role, names) -> JSONObject().put("role", role).put("names", JSONArray(names.toList())) }))
            .put("url", "https://musicbrainz.org/recording/${recording.optString("id")}")
    }
}

/** Internet Archive search, preferring FLAC when lossless is asked for. */
class Archive(private val web: Web) {
    private val pool = Executors.newFixedThreadPool(5) { Thread(it).apply { isDaemon = true } }
    private val audio = Regex("""\.(mp3|ogg|flac|m4a|opus|wav|aac)$""", RegexOption.IGNORE_CASE)

    fun pick(files: List<JSONObject>, lossless: Boolean): JSONObject? {
        val playable = files.filter { audio.containsMatchIn(it.optString("name")) }
        if (!lossless) return playable.firstOrNull()
        val flac = playable.filter { it.optString("name").endsWith(".flac", ignoreCase = true) }
        return flac.firstOrNull { Regex("24.?bit", RegexOption.IGNORE_CASE).containsMatchIn(it.optString("format")) }
            ?: flac.firstOrNull()
    }

    fun search(query: String, lossless: Boolean): JSONArray {
        val terms = "($query) AND mediatype:(audio)" + if (lossless) " AND format:(Flac)" else ""
        val reply = web.get(
            "https://archive.org/advancedsearch.php?q=${encode(terms)}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&rows=10&output=json" +
                if (lossless) "&sort%5B%5D=downloads+desc" else "",
            emptyMap(),
        )
        check(reply.status == 200) { "archive ${reply.status}" }
        val docs = JSONObject(reply.text()).getJSONObject("response").getJSONArray("docs").objects()
        val found = pool.invokeAll(docs.map { doc -> Callable { runCatching { item(doc, lossless) }.getOrNull() } })
        return JSONArray(found.mapNotNull { it.get() })
    }

    private fun item(doc: JSONObject, lossless: Boolean): JSONObject? {
        val id = doc.getString("identifier")
        val reply = web.get("https://archive.org/metadata/${encode(id)}", emptyMap())
        if (reply.status != 200) return null
        val files = JSONObject(reply.text()).optJSONArray("files")?.objects().orEmpty()
        val file = pick(files, lossless) ?: return null
        val name = file.getString("name")
        val creator = doc.opt("creator")
        val artist = if (creator is JSONArray) creator.optString(0) else creator?.toString()
        val track = JSONObject()
            .put("id", "ia-$id")
            .put("title", doc.text("title") ?: id)
            .put("artist", artist?.ifEmpty { null } ?: "Internet Archive")
            .put("coverUrl", "https://archive.org/services/img/$id")
            .put("audioUrl", "https://archive.org/download/${encode(id)}/" + name.split("/").joinToString("/") { encode(it) })
            .put("source", "archive")
            .put("cached", false)
        if (name.endsWith(".flac", ignoreCase = true)) {
            val deep = Regex("24.?bit", RegexOption.IGNORE_CASE).containsMatchIn(file.optString("format"))
            track.put("quality", if (deep) "FLAC 24-bit" else "FLAC")
        }
        return track
    }
}

class BadKeyException : Exception("bad key")

fun concerts(web: Web, artist: String, key: String): JSONArray {
    val url = "https://app.ticketmaster.com/discovery/v2/events.json?apikey=${encode(key)}" +
        "&keyword=${encode(artist)}&classificationName=music&size=10&sort=date,asc"
    val reply = web.get(url, emptyMap())
    if (reply.status == 401) throw BadKeyException()
    check(reply.status == 200) { "ticketmaster ${reply.status}" }
    val events = JSONObject(reply.text()).optJSONObject("_embedded")?.optJSONArray("events")?.objects().orEmpty()
    return JSONArray(events.map { event ->
        val venue = event.optJSONObject("_embedded")?.optJSONArray("venues")?.optJSONObject(0)
        val city = listOfNotNull(venue?.optJSONObject("city")?.text("name"), venue?.optJSONObject("country")?.text("countryCode"))
        JSONObject()
            .put("name", event.optString("name"))
            .put("date", event.optJSONObject("dates")?.optJSONObject("start")?.text("localDate") ?: JSONObject.NULL)
            .put("venue", venue?.text("name") ?: "")
            .put("city", city.joinToString(", "))
            .put("url", event.text("url")?.takeIf { it.startsWith("https://") } ?: JSONObject.NULL)
    })
}
