package com.monkey.music.server

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.io.RandomAccessFile
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Semaphore
import java.util.concurrent.locks.Condition
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.thread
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

/** What yt-dlp is asked to say just before it starts writing. As server/arriving.mjs. */
private val ANNOUNCE = listOf("--print", "before_dl:MONKEY %(filesize)s %(ext)s %(protocol)s", "--no-simulate")
private val PARTIAL = Regex("\\.(part|ytdl)(-|$)")
private val SAID = Regex("^MONKEY (\\d+) webm https?\\s*$")

/** The size of what is coming, when it can be sent on as it arrives. */
fun announced(line: String): Long? = SAID.find(line)?.groupValues?.get(1)?.toLongOrNull()?.takeIf { it > 0 }

/** A download under way. */
class Download(val file: File) {
    /** Opens once the size is known, or the download is over. */
    val told = CountDownLatch(1)
    /** Opens once it is over. */
    val over = CountDownLatch(1)
    /** More than zero when it can be sent on as it arrives. */
    @Volatile var size = 0L
    @Volatile var ended = false
    @Volatile var failure: Exception? = null
}

/** Reads a file that is still being written, waiting for what is not there yet. */
class ArrivingStream(private val download: Download) : InputStream() {
    private val part = File(download.file.path + ".part")
    private var at = 0L
    @Volatile private var closed = false

    override fun skip(n: Long): Long = n.coerceAtLeast(0).also { at += it }

    override fun read(): Int {
        val one = ByteArray(1)
        return if (read(one, 0, 1) < 0) -1 else one[0].toInt() and 0xff
    }

    override fun read(b: ByteArray, off: Int, len: Int): Int {
        if (len == 0) return 0
        while (!closed && at < download.size) {
            // Looked at before reading: what landed just before the end is not missed.
            val ended = download.ended
            val want = minOf(len.toLong(), download.size - at).toInt()
            var count = readAt(part, b, off, want)
            if (count <= 0) count = readAt(download.file, b, off, want)
            if (count > 0) {
                at += count
                return count
            }
            if (ended) throw IOException("The download ended short")
            Thread.sleep(60)
        }
        return -1
    }

    override fun close() {
        closed = true
    }

    private fun readAt(file: File, b: ByteArray, off: Int, len: Int): Int = try {
        RandomAccessFile(file, "r").use {
            if (it.length() <= at) return 0
            it.seek(at)
            it.read(b, off, len)
        }
    } catch (_: FileNotFoundException) {
        0
    }
}

class Youtube(private val downloader: Downloader, private val dataDir: File) {
    private val WARM_MOST = 4

    val streamDir = File(dataDir, "stream-cache")
    val offlineDir = File(dataDir, "offline-cache")
    /** Small versions, fetched while saving mobile data. */
    val lightDir = File(streamDir, "low")
    val videoDir = File(streamDir, "video")

    private val searches = ConcurrentHashMap<String, Pair<Long, List<JSONObject>>>()
    private val videoChapters = ConcurrentHashMap<String, Pair<Long, List<Part>>>()
    // One at a time: chapters never hold up a search or a song.
    private val chapterSlot = Semaphore(1)
    private val searchSlots = Semaphore(3)
    private val downloadSlots = NewestFirst(3)
    private val locks = Gates()
    private val downloads = ConcurrentHashMap<String, Download>()

    fun search(query: String, count: Int = 12): List<JSONObject> {
        videoId(query)?.let { return video(it) }
        val key = "$count:${query.lowercase()}"
        searches[key]?.let { (at, found) -> if (System.currentTimeMillis() - at < 5 * 60_000) return found }
        val found = slot(searchSlots) {
            entries(JSONObject(downloader.run(listOf(
                "ytsearch$count:$query", "--flat-playlist", "--dump-single-json", "--no-warnings",
            ))))
        }
        searches[key] = System.currentTimeMillis() to found
        searches.dropOldest(60)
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

    /** Where the parts of a video begin, as its uploader marked them. */
    fun chapters(id: String): List<Part> = videoChapters[id]?.second ?: slot(chapterSlot) {
        videoChapters[id]?.second ?: run {
            val printed = downloader.run(listOf(
                "--skip-download", "--no-playlist", "--no-warnings", "--print", "%(.{chapters})j",
                "https://www.youtube.com/watch?v=$id",
            ))
            val found = videoParts(JSONObject(printed.lineSequence().lastOrNull { it.startsWith("{") } ?: "{}"))
            videoChapters[id] = System.currentTimeMillis() to found
            videoChapters.dropOldest(100)
            found
        }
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

    /**
     * The download of a song that is not here yet, when it can be sent on while
     * it arrives. Null when there is a whole file to serve instead (see
     * [fetch]). Everyone asking for the same song shares one download.
     */
    fun arriving(id: String, dir: File, format: String = BEST): Download? {
        require(SAFE_ID.matches(id)) { "Invalid id" }
        if (find(dir, id) != null) return null
        val key = "${dir.name}/$id"
        val mine = Download(File(dir, "$id.webm"))
        val running = downloads.putIfAbsent(key, mine)
        if (running == null) thread(isDaemon = true) {
            try {
                fetch(id, dir, format, mine)
            } catch (e: Exception) {
                mine.failure = e
            } finally {
                mine.ended = true
                downloads.remove(key, mine)
                mine.told.countDown()
                mine.over.countDown()
            }
        }
        val download = running ?: mine
        download.told.await()
        download.failure?.let { throw it }
        return download.takeIf { it.size > 0 }
    }

    private class Guess(val id: String, val dir: File, val format: String)

    private val guesses = LinkedHashMap<String, Guess>()
    private var guessing = false

    /**
     * Lines a song up to be fetched before it is asked for: a short line, one at
     * a time, the oldest giving way. False when it is here or on its way.
     */
    fun warm(id: String, dir: File, format: String = BEST): Boolean {
        require(SAFE_ID.matches(id)) { "Invalid id" }
        val key = "${dir.name}/$id"
        if (find(dir, id) != null || downloads.containsKey(key)) return false
        synchronized(guesses) {
            guesses.remove(key)
            guesses[key] = Guess(id, dir, format)
            while (guesses.size > WARM_MOST) guesses.remove(guesses.keys.first())
            if (!guessing) {
                guessing = true
                thread(isDaemon = true) { fetchGuesses() }
            }
        }
        return true
    }

    private fun fetchGuesses() {
        while (true) {
            // What was asked for has the line to itself.
            while (downloads.isNotEmpty()) Thread.sleep(200)
            val next = synchronized(guesses) {
                guesses.keys.firstOrNull()?.let { guesses.remove(it) }.also { if (it == null) guessing = false }
            } ?: return
            runCatching { arriving(next.id, next.dir, next.format) }
        }
    }

    /** A file that is still being fetched, so it must not be cleared away. */
    fun stillArriving(file: File): Boolean =
        downloads.containsKey("${file.parentFile?.name}/${file.name.substringBefore('.')}") ||
            (PARTIAL.containsMatchIn(file.name) && System.currentTimeMillis() - file.lastModified() < 10 * 60_000)

    /** Waits for a download of this song under way, if there is one. */
    fun underWay(dir: File, id: String): File? {
        downloads["${dir.name}/$id"]?.over?.await()
        return find(dir, id)
    }

    /** The audio file for a song, downloading it first if needed. */
    fun fetch(id: String, dir: File, format: String = BEST, download: Download? = null): File {
        require(SAFE_ID.matches(id)) { "Invalid id" }
        find(dir, id)?.let {
            // Marked as just used, so songs played often stay in the cache.
            if (dir == streamDir || dir == lightDir || dir == videoDir) it.setLastModified(System.currentTimeMillis())
            return it
        }
        // Two requests for the same song share one download.
        return locks.alone("${dir.name}/$id") {
            find(dir, id)?.let { return@alone it }
            dir.mkdirs()
            downloadSlots.run {
                val args = (if (download != null) ANNOUNCE else emptyList()) + listOf(
                    "--no-playlist", "--no-warnings", "--socket-timeout", "15", "--retries", "2",
                    "-f", format,
                    "-o", File(dir, "$id.%(ext)s").absolutePath,
                    "https://www.youtube.com/watch?v=$id",
                )
                downloader.run(args) { line ->
                    val size = announced(line)
                    if (download != null && size != null) {
                        download.size = size
                        download.told.countDown()
                    }
                }
            }
            // A song already here starts at once, so a good many are kept.
            if (dir == streamDir || dir == lightDir) prune(dir, keep = 60)
            // Videos are large: only the last few are kept.
            if (dir == videoDir) prune(dir, keep = 4)
            find(dir, id) ?: throw IllegalStateException("Download produced no file")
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
