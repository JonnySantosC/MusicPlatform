package com.monkey.music.server

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore
import java.util.concurrent.locks.Condition
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

val SAFE_ID = Regex("^[A-Za-z0-9_-]{1,64}$")
val CACHE_EXTENSIONS = listOf("m4a", "mp4", "mp3", "webm", "opus", "ogg")

/** Accepts only real YouTube and YouTube Music playlist links. */
fun playlistId(raw: String): String? {
    val url = try {
        URI(raw.trim())
    } catch (_: Exception) {
        return null
    }
    val hosts = setOf("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be")
    if (url.scheme !in listOf("http", "https") || url.host !in hosts) return null
    val list = url.rawQuery?.split("&")?.firstOrNull { it.startsWith("list=") }?.removePrefix("list=")
    return list?.takeIf { Regex("^[A-Za-z0-9_-]{2,64}$").matches(it) }
}

private val GONE = Regex(
    "video unavailable|private video|video is private|has been removed|been terminated|not available in your country|" +
        "not made this video available|video is not available|confirm your age|age.restricted|members.only|" +
        "join this channel|premium members|copyright",
    RegexOption.IGNORE_CASE,
)

/** Whether yt-dlp was told this one video will not be served, however often it is asked. */
fun isGone(message: String?) = message != null && GONE.containsMatchIn(message)

/** yt-dlp entries without repeats or anything unsafe to use in a file name. */
/** The id in a link to one YouTube video, or null. */
fun videoId(raw: String): String? {
    val uri = try { URI(raw.trim().trimEnd { it in ".,;:!?)]}>\"'’”" }.trimStart { it in "(<[\"'‘“" }) } catch (_: Exception) { return null }
    val hosts = listOf("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be")
    if (uri.scheme !in listOf("http", "https") || uri.host !in hosts) return null
    val path = uri.path.orEmpty()
    val id = if (uri.host == "youtu.be") {
        path.removePrefix("/").substringBefore('/')
    } else {
        uri.rawQuery.orEmpty().split('&').firstOrNull { it.startsWith("v=") }?.substring(2)
            ?: Regex("^/(?:shorts|live)/([^/]+)").find(path)?.groupValues?.get(1)
    }
    return id?.takeIf { Regex("[A-Za-z0-9_-]{11}").matches(it) }
}

fun entries(json: JSONObject): List<JSONObject> {
    val list = json.optJSONArray("entries") ?: return emptyList()
    val seen = HashSet<String>()
    return (0 until list.length()).mapNotNull { list.optJSONObject(it) }.filter {
        val id = it.optString("id")
        SAFE_ID.matches(id) && seen.add(id)
    }
}

private fun JSONObject.textOr(name: String, fallback: String): String =
    if (isNull(name)) fallback else optString(name).ifBlank { fallback }

/** A limit on work at once where the newest request is served first. */
class NewestFirst(private var free: Int) {
    private val lock = ReentrantLock()
    private val waiting = ArrayDeque<Condition>()

    /** How many are waiting their turn. */
    internal val queued: Int get() = lock.withLock { waiting.size }

    fun <T> run(task: () -> T): T {
        lock.withLock {
            if (free > 0) {
                free--
            } else {
                val turn = lock.newCondition()
                waiting.addLast(turn)
                while (turn in waiting) turn.awaitUninterruptibly()
            }
        }
        try {
            return task()
        } finally {
            lock.withLock {
                // The one asked for last is the one being waited for: songs
                // skipped past can come after it.
                val next = waiting.removeLastOrNull()
                if (next == null) free++ else next.signal()
            }
        }
    }
}

/** What is asked for normally: the best sound there is without paying. */
internal const val BEST = "bestaudio[acodec^=opus]/bestaudio[ext=m4a]/bestaudio/best"

/** With the data saver on: about half as much to download. */
internal const val LIGHT = "bestaudio[acodec^=opus][abr<=80]/bestaudio[abr<=80]/worstaudio/bestaudio/best"

/** The picture only, up to 480p: the sound stays with the song already playing. */
internal const val VIDEO = "bestvideo[ext=mp4][vcodec^=avc1][height<=480]/best[ext=mp4][height<=480][protocol^=https]/18"

class Youtube(private val downloader: Downloader, private val dataDir: File) {
    val streamDir = File(dataDir, "stream-cache")
    val offlineDir = File(dataDir, "offline-cache")
    /** Small versions, fetched while saving mobile data. */
    val lightDir = File(streamDir, "low")
    val videoDir = File(streamDir, "video")

    private val searches = ConcurrentHashMap<String, Pair<Long, List<JSONObject>>>()
    private val searchSlots = Semaphore(3)
    private val downloadSlots = NewestFirst(3)
    private val locks = ConcurrentHashMap<String, Any>()

    fun search(query: String, count: Int = 12): List<JSONObject> {
        videoId(query)?.let { return video(it) }
        val key = "$count:${query.lowercase()}"
        searches[key]?.let { (at, found) -> if (System.currentTimeMillis() - at < 5 * 60_000) return found }
        val found = slot(searchSlots) {
            entries(JSONObject(downloader.run(listOf(
                "ytsearch$count:$query", "--flat-playlist", "--dump-single-json", "--no-warnings",
            ))))
        }
        if (searches.size > 60) searches.clear()
        searches[key] = System.currentTimeMillis() to found
        return found
    }

    /** The details of the one video a pasted link points at. */
    private fun video(id: String): List<JSONObject> = slot(searchSlots) {
        val json = JSONObject(downloader.run(listOf(
            "--dump-single-json", "--no-playlist", "--skip-download", "--no-warnings",
            "https://www.youtube.com/watch?v=$id",
        )))
        entries(JSONObject().put("entries", JSONArray().put(json)))
    }

    /** A playlist's name, its first 500 songs, and whether it goes on. */
    fun playlist(id: String): Triple<String, List<JSONObject>, Boolean> = slot(searchSlots) {
        val json = JSONObject(downloader.run(listOf(
            // One more than is taken, to know whether the list goes on.
            "--flat-playlist", "--dump-single-json", "--no-warnings", "--playlist-end", "501",
            "https://www.youtube.com/playlist?list=$id",
        )))
        val songs = entries(json).filter { it.optString("title") !in listOf("[Private video]", "[Deleted video]") }
        val more = (json.optJSONArray("entries")?.length() ?: 0) > 500
        Triple(json.textOr("title", "Imported playlist"), songs.take(500), more)
    }

    fun track(entry: JSONObject, fallbackArtist: String): JSONObject {
        val id = entry.getString("id")
        // A linked video often names the song and artist itself.
        val named = entry.textOr("track", "")
        val uploader = entry.textOr("uploader", entry.textOr("channel", fallbackArtist))
        return JSONObject()
            .put("id", id)
            .put("title", named.ifEmpty { entry.textOr("title", "Untitled") })
            .put("artist", if (named.isEmpty()) uploader else entry.optJSONArray("artists")?.optString(0)?.ifBlank { null } ?: entry.textOr("artist", uploader))
            .put("duration", entry.optDouble("duration", 0.0).let { if (it.isNaN()) 0.0 else it })
            .put("coverUrl", "/api/cover/$id")
            .put("audioUrl", "/api/stream/$id")
            .put("source", "youtube")
            .put("cached", find(offlineDir, id) != null)
    }

    fun tracks(list: List<JSONObject>, fallbackArtist: String) = JSONArray(list.map { track(it, fallbackArtist) })

    fun find(dir: File, id: String): File? =
        CACHE_EXTENSIONS.map { File(dir, "$id.$it") }.firstOrNull { it.isFile && it.length() > 1000 }

    /** The audio file for a song, downloading it first if needed. */
    fun fetch(id: String, dir: File, format: String = BEST): File {
        require(SAFE_ID.matches(id)) { "Invalid id" }
        find(dir, id)?.let {
            // Marked as just used, so songs played often stay in the cache.
            if (dir == streamDir || dir == lightDir || dir == videoDir) it.setLastModified(System.currentTimeMillis())
            return it
        }
        // Two requests for the same song share one download.
        synchronized(locks.getOrPut("${dir.name}/$id") { Any() }) {
            find(dir, id)?.let { return it }
            dir.mkdirs()
            downloadSlots.run {
                downloader.run(listOf(
                    "--no-playlist", "--no-warnings", "--socket-timeout", "15", "--retries", "2",
                    "-f", format,
                    "-o", File(dir, "$id.%(ext)s").absolutePath,
                    "https://www.youtube.com/watch?v=$id",
                ))
            }
            if (dir == streamDir || dir == lightDir) prune(dir, keep = 30)
            // Videos are large: only the last few are kept.
            if (dir == videoDir) prune(dir, keep = 4)
            return find(dir, id) ?: throw IllegalStateException("Download produced no file")
        }
    }

    private fun prune(dir: File, keep: Int) {
        dir.listFiles()?.filter { it.isFile }?.sortedByDescending { it.lastModified() }?.drop(keep)?.forEach { it.delete() }
    }

    private fun <T> slot(slots: Semaphore, task: () -> T): T {
        slots.acquire()
        try {
            return task()
        } finally {
            slots.release()
        }
    }
}
