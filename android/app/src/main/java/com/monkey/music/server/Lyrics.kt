// Choosing the right lyrics for the song that is actually playing, as on the
// computer (server/lyrics.mjs): same title, same artist and the same length.
package com.monkey.music.server

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.text.Normalizer
import java.util.Locale
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private val NOISE = Regex("""official|video|audio|lyrics?|letra|visuali[sz]er|remaster|\b4k\b|\bhd\b|\bmv\b|m/v|color coded|sub(titulado| español)|explicit""", RegexOption.IGNORE_CASE)
private val EDITS = listOf("remix", "live", "acoustic", "instrumental", "karaoke", "sped up", "slowed", "nightcore", "demo")
private const val SAME_LENGTH = 3.0

private fun tidyTitle(raw: String): String = raw
    .replace(Regex("""[(\[{【][^)\]}】]*[)\]}】]""")) {
        if (NOISE.containsMatchIn(it.value) || Regex("""\b(feat|ft)\b\.?""", RegexOption.IGNORE_CASE).containsMatchIn(it.value)) " " else it.value
    }
    .replace(Regex("""\s\|.*$"""), "")
    .replace(Regex("""\s(feat|ft)\.?\s[^-–—(\[{]*""", RegexOption.IGNORE_CASE), " ")
    .replace(Regex("""\s[-–—]\s(official|remaster)[^-–—]*$""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""["“”]"""), "")
    .replace(Regex("""\s+"""), " ")
    .trim()

private fun tidyArtist(raw: String): String = raw
    .replace(Regex("""\s*-\s*topic$""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""vevo$""", RegexOption.IGNORE_CASE), "")
    .replace(Regex("""\s*\bofficial\b\s*""", RegexOption.IGNORE_CASE), " ")
    .trim()

data class SongName(val artist: String, val title: String, val channel: String)

/** Video titles are often "Artist - Song"; channel names often are not the artist. */
fun songFrom(rawArtist: String, rawTitle: String): SongName {
    val artist = tidyArtist(rawArtist)
    // K-pop style: Artist 'Song' Official MV
    if (Regex("""\bMV\b|M/V""", RegexOption.IGNORE_CASE).containsMatchIn(rawTitle)) {
        Regex("""^(.+?)\s['‘"“「『](.{2,}?)['’"”」』](?=\s|$)""").find(rawTitle)?.let {
            return SongName(it.groupValues[1].replace(Regex("""\([^)]*\)"""), "").trim(), it.groupValues[2].trim(), artist)
        }
    }
    val title = tidyTitle(rawTitle)
    val split = Regex("""^(.+?)\s[-–—]\s(.+)$""").find(title)
    if (split == null || split.groupValues[2].trim().length < 2) return SongName(artist, title, artist)
    return SongName(split.groupValues[1].trim(), split.groupValues[2].trim(), artist)
}

private fun plain(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFKD)
    .replace(Regex("""\p{M}"""), "")
    .lowercase(Locale.ROOT)
    .replace("&", " and ")
    .replace(Regex("""[^\p{L}\p{N}]+"""), " ")
    .trim()

private fun bare(s: String) = plain(s.replace(Regex("""[(\[{][^)\]}]*[)\]}]"""), " "))
private fun has(text: String, words: String) = " $text ".contains(" $words ")

private fun titleFit(found: String, wanted: String): Double {
    val a = bare(found)
    val b = bare(wanted)
    if (a.isEmpty() || b.isEmpty()) return 0.0
    if (a == b) return 3.0
    if (min(a.length, b.length) >= 4 && (has(a, b) || has(b, a))) return 1.5
    val want = b.split(" ").toSet()
    val words = a.split(" ")
    return if (words.count { it in want }.toDouble() / max(want.size, words.size) >= 0.6) 1.0 else 0.0
}

private fun artistFits(found: String, song: SongName): Boolean {
    val wanted = plain("${song.artist} ${song.channel}")
    if (wanted.isEmpty()) return false
    return found.split(Regex(""",|&|;|\bfeat\.?|\bft\.?|\band\b| x """, RegexOption.IGNORE_CASE))
        .map(::plain)
        .filter { it.isNotEmpty() }
        .any { has(wanted, it) || (it.length >= 5 && wanted.replace(" ", "").contains(it.replace(" ", ""))) }
}

private fun editsIn(s: String) = EDITS.filter { has(plain(s), it) }.toSet()

private fun JSONObject.str(name: String): String? = if (isNull(name)) null else optString(name).ifEmpty { null }

private class Rated(val found: JSONObject, val score: Double, var exact: Boolean, val gap: Double, val artist: Boolean) {
    /** Seconds into the song when its first words come. */
    val start: Double? = Regex("""\[(\d+):(\d+(?:\.\d+)?)][^\S\n]*\S""").find(found.str("syncedLyrics").orEmpty())
        ?.let { it.groupValues[1].toDouble() * 60 + it.groupValues[2].toDouble() }
    val length = found.optDouble("duration", 0.0)
    var agree = 0
}

private fun rate(found: JSONObject, song: SongName, duration: Double): Rated? {
    val name = found.str("trackName").orEmpty()
    val title = titleFit(name, song.title)
    if (title == 0.0) return null
    val artist = artistFits(found.str("artistName").orEmpty(), song)
    val length = found.optDouble("duration", 0.0)
    val gap = if (duration > 5 && length > 0) abs(length - duration) else null
    // Without the artist, only an equal title of the very same length will do.
    if (!artist && !(title == 3.0 && gap != null && gap <= 2)) return null
    val sameEdit = editsIn(song.title) == editsIn(name)
    val synced = found.str("syncedLyrics") != null
    val exact = synced && sameEdit && (gap == null || gap <= SAME_LENGTH)
    var score = title + (if (artist) 3 else 0) + (if (synced) 1 else 0) - (if (sameEdit) 0 else 3)
    if (gap != null) score += if (gap <= 2) 3.0 else if (gap <= SAME_LENGTH) 2.0 else if (gap <= 10) 0.5 else 0.0
    return Rated(found, score, exact, gap ?: 0.0, artist)
}

private fun close(a: Double?, b: Double?, by: Double) = a != null && b != null && abs(a - b) <= by

/** How many results put the first words at about the same moment. */
private fun agreeing(list: List<Rated>, item: Rated) =
    list.count { close(it.start, item.start, 1.5) && close(it.length, item.length, SAME_LENGTH) }

/** The best lyrics among search results, and the others the listener can try. */
fun chooseLyrics(results: List<JSONObject>, song: SongName, duration: Double): JSONObject {
    val all = results
        .filter { it.str("syncedLyrics") != null || it.str("plainLyrics") != null }
        .mapNotNull { rate(it, song, duration) }
    // The recording most people have, usually the album's.
    val timed = all.filter { it.start != null }
    val common = timed.maxWithOrNull(
        compareBy<Rated> { item -> timed.count { close(it.length, item.length, 2.0) } }.thenBy { agreeing(timed, it) },
    )
    all.forEach {
        // A much longer video whose words start where the album's do has most likely been given the album's timing.
        if (it.exact && common != null && it.length - common.length > 45 && close(it.start, common.start, 2.0)) it.exact = false
        it.agree = if (it.start == null) 0 else agreeing(all, it)
    }
    val sorted = all.sortedWith(
        compareByDescending<Rated> { it.exact }.thenByDescending { it.artist }.thenByDescending { it.agree }
            .thenByDescending { it.score }.thenBy { it.gap },
    )
    fun words(found: JSONObject) =
        plain((found.str("plainLyrics") ?: found.str("syncedLyrics").orEmpty()).replace(Regex("""\[[^\]\n]*]"""), " "))
    // Offer only versions that really differ: in words, or in when they start.
    val rated = ArrayList<Rated>()
    for (item in sorted) {
        val same = rated.any { kept ->
            if (item.start == null) {
                words(kept.found) == words(item.found)
            } else {
                close(kept.start, item.start, 1.5) && close(kept.length, item.length, 4.0)
            }
        }
        if (!same) rated.add(item)
        if (rated.size == 4) break
    }
    val versions = JSONArray()
    rated.forEach {
        versions.put(
            JSONObject()
                .put("id", it.found.optString("id"))
                .put("label", "${it.found.optString("trackName")} · ${it.found.optString("artistName")}")
                .put("duration", it.found.optDouble("duration", 0.0).roundToInt())
                .put("exact", it.exact)
                .put("syncedLyrics", it.found.str("syncedLyrics") ?: JSONObject.NULL)
                .put("plainLyrics", it.found.str("plainLyrics") ?: JSONObject.NULL),
        )
    }
    val best = rated.firstOrNull()
    return JSONObject()
        .put("syncedLyrics", best?.found?.str("syncedLyrics") ?: JSONObject.NULL)
        .put("plainLyrics", best?.found?.str("plainLyrics") ?: JSONObject.NULL)
        .put("exact", best?.exact ?: false)
        .put("versions", versions)
}

/** The caption track the uploader wrote, in the video's language. */
fun captionTrack(info: JSONObject): String? {
    val subtitles = info.optJSONObject("subtitles") ?: return null
    val tracks = subtitles.keys().asSequence().filter { it != "live_chat" }.toList()
    val language = info.str("language")?.substringBefore('-')
    val found = if (language != null) {
        tracks.firstOrNull { it.substringBefore('-') == language }
    } else {
        tracks.firstOrNull { it.startsWith("en") } ?: tracks.singleOrNull()
    } ?: return null
    val formats = subtitles.optJSONArray(found) ?: return null
    val url = (0 until formats.length()).mapNotNull { formats.optJSONObject(it) }
        .firstOrNull { it.optString("ext") == "json3" }?.str("url") ?: return null
    val uri = try { URI(url) } catch (_: Exception) { return null }
    return url.takeIf { uri.scheme == "https" && uri.host == "www.youtube.com" }
}

/** YouTube's caption format turned into timed lyrics, or null if too thin. */
fun captionsToLrc(data: JSONObject): String? {
    val events = data.optJSONArray("events") ?: return null
    val lines = ArrayList<String>()
    for (i in 0 until events.length()) {
        val event = events.optJSONObject(i) ?: continue
        val segments = event.optJSONArray("segs") ?: continue
        val text = (0 until segments.length()).joinToString("") { segments.optJSONObject(it)?.optString("utf8").orEmpty() }
            .replace(Regex("""\[[^\]]*]|^\s*\([^)]*\)\s*$|[♪♫♬]"""), " ")
            .replace(Regex("""\s+"""), " ")
            .trim()
        if (text.isEmpty() || !event.has("tStartMs")) continue
        val start = event.optDouble("tStartMs")
        if (!start.isFinite()) continue
        val total = max(0.0, start / 1000)
        val minutes = (total / 60).toInt()
        lines.add(String.format(Locale.ROOT, "[%02d:%05.2f] %s", minutes, total - minutes * 60, text))
    }
    return if (lines.size >= 8) lines.joinToString("\n") else null
}

class Lyrics(private val web: Web, private val downloader: Downloader) {
    private val pool = Executors.newCachedThreadPool { Thread(it).apply { isDaemon = true } }
    /** Kept for an hour: captions can be added or corrected. */
    private val captioned = ConcurrentHashMap<String, Pair<Long, JSONObject>>()

    fun find(rawArtist: String, rawTitle: String, duration: Double): JSONObject {
        val song = songFrom(rawArtist.take(200), rawTitle.take(200))
        val base = "https://lrclib.net/api"
        val addresses = ArrayList<String>()
        if (song.artist.isNotEmpty()) {
            val length = if (duration > 5) "&duration=${Math.round(duration)}" else ""
            addresses.add("$base/get?artist_name=${encode(song.artist)}&track_name=${encode(song.title)}$length")
            addresses.add("$base/search?track_name=${encode(song.title)}&artist_name=${encode(song.artist)}")
        }
        addresses.add("$base/search?q=${encode("${song.artist} ${song.title}".trim())}")
        if (song.channel.isNotEmpty() && plain(song.channel) != plain(song.artist)) {
            addresses.add("$base/search?track_name=${encode(song.title)}&artist_name=${encode(song.channel)}")
        }
        val replies = pool.invokeAll(addresses.map { address -> Callable { get(address) } })
            .map { future -> runCatching { future.get() } }
        val results = replies.mapNotNull { it.getOrNull() }.flatMap { body ->
            runCatching {
                if (body.trimStart().startsWith("[")) {
                    val list = JSONArray(body)
                    (0 until list.length()).mapNotNull { list.optJSONObject(it) }
                } else {
                    listOf(JSONObject(body))
                }
            }.getOrDefault(emptyList())
        }
        val chosen = chooseLyrics(results, song, duration)
        if (chosen.getJSONArray("versions").length() == 0 && replies.any { it.isFailure }) {
            throw IllegalStateException("Lyrics service unreachable")
        }
        return chosen
    }

    /** Lyrics written by the uploader as captions: timed to this very video. */
    fun captions(id: String): JSONObject {
        captioned[id]?.let { (at, found) -> if (System.currentTimeMillis() - at < 60 * 60_000) return found }
        val info = JSONObject(downloader.run(listOf(
            "--dump-single-json", "--no-playlist", "--skip-download", "--no-warnings",
            "https://www.youtube.com/watch?v=$id",
        )))
        val words = captionTrack(info)?.let { address -> get(address)?.let { captionsToLrc(JSONObject(it)) } }
        val found = JSONObject().put("syncedLyrics", words ?: JSONObject.NULL)
        if (captioned.size > 100) captioned.clear()
        captioned[id] = System.currentTimeMillis() to found
        return found
    }

    private fun get(url: String): String? {
        val reply = web.get(url, emptyMap())
        if (reply.status == 404) return null
        check(reply.status < 400) { "${reply.status} from the lyrics service" }
        return reply.text()
    }
}
