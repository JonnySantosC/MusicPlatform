package com.monkey.music.server

import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import kotlin.concurrent.thread

/**
 * Monkey Music's API and web app inside the phone, on 127.0.0.1 only. Other apps on
 * the phone can reach that address too, so the API also requires the secret
 * cookie that only Monkey Music's own web view has.
 */
/** Search results come a page at a time, up to this many in all. */
private const val QUEUE_MOST = 2000
private const val QUEUE_BYTES = 200_000
private const val SEARCH_PAGE = 20
private const val SEARCH_MOST = 100
private const val ARCHIVE_PAGES = 6
/** The largest copy of the users that is accepted. */
private const val DEVICE_COPY_MOST = 12 * 1024 * 1024
/** The largest book chapter or podcast episode kept. */
private const val KEPT_MOST = 500L * 1024 * 1024

/** What the web view may do with Monkey Music's pages (the same as server/headers.mjs). */
private val PAGE_HEADERS = mapOf(
    "Content-Security-Policy" to listOf(
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:", "media-src 'self' data: blob: https:", "font-src 'self' data:",
        "connect-src 'self' data: blob: https:",
        "worker-src 'self' blob:", "manifest-src 'self'", "object-src 'none'", "frame-src 'none'",
        "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
    ).joinToString("; "),
    "X-Content-Type-Options" to "nosniff",
    "X-Frame-Options" to "DENY",
    "Referrer-Policy" to "same-origin",
    "Cross-Origin-Opener-Policy" to "same-origin",
    "Permissions-Policy" to "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()",
)

class MonkeyServer(
    port: Int,
    dataDir: File,
    private val files: WebFiles,
    downloader: Downloader,
    private val device: DeviceMusic?,
    private val token: String?,
    private val web: Web = UrlWeb(),
    private val streams: Streams = SafeStreams(),
    /** Told how many songs are still to be saved, so the phone can stay awake for them. */
    private val onSaving: (Int) -> Unit = {},
) : NanoHTTPD("127.0.0.1", port) {
    private val discover = Discover(web)
    val youtube = Youtube(downloader, dataDir)
    private val lyrics = Lyrics(web, downloader)
    private val translator = Translator(web)
    private val credits = Credits(web)
    private val archive = Archive(web)
    private val books = Books(web)
    private val savedLyrics by lazy { SavedLyrics(File(youtube.offlineDir.absoluteFile.parentFile, "lyrics-saved")) }

    private class Status(private val code: Int, private val text: String) : Response.IStatus {
        override fun getRequestStatus() = code
        override fun getDescription() = "$code $text"
    }

    private class ApiError(val status: Int, message: String) : Exception(message)

    override fun serve(session: IHTTPSession): Response {
        val host = session.headers["host"] ?: ""
        if (host != "127.0.0.1:$listeningPort" && host != "localhost:$listeningPort") {
            return error(403, "Blocked")
        }
        return try {
            val path = session.uri
            if (path.startsWith("/api/")) api(session, path.removePrefix("/api/")) else page(path)
        } catch (e: ApiError) {
            error(e.status, e.message ?: "Failed")
        } catch (e: Exception) {
            System.err.println("monkey: ${session.uri}: $e")
            // 410 tells the player to look for another copy of the song.
            if (session.uri.startsWith("/api/stream/") && isGone(e.message)) error(410, "YouTube will not play this video.")
            else error(502, "That did not work. Check your internet connection.")
        }
    }

    private fun api(session: IHTTPSession, route: String): Response {
        if (route == "health") {
            return json(JSONObject().put("ok", true).put("service", "monkey-music-api").put("pid", 0).put("platform", "android"))
        }
        if (token != null && session.cookies.read("monkey") != token) throw ApiError(403, "Blocked: not from Monkey Music.")
        fun query(name: String) = session.parameters[name]?.firstOrNull()?.trim().orEmpty()
        fun id(prefix: String): String {
            val id = route.removePrefix(prefix)
            if (!SAFE_ID.matches(id)) throw ApiError(400, "Invalid id")
            return id
        }

        return when {
            route == "info" -> json(JSONObject().put("lanUrl", JSONObject.NULL))
            route == "device/save" -> deviceSave(session)
            route.startsWith("discover/") -> discover(session, route.removePrefix("discover/"))
            route.startsWith("chapters/") -> {
                val video = id("chapters/")
                if (video.length != 11) throw ApiError(400, "Invalid video id")
                json(JSONObject().put("chapters", partsJson(youtube.chapters(video))))
            }
            route.startsWith("segments/") -> {
                val video = id("segments/")
                if (video.length != 11) throw ApiError(400, "Invalid video id")
                json(books.segments(video))
            }
            route == "search" -> {
                val q = query("q").ifEmpty { throw ApiError(400, "Missing query") }
                val limit = (query("limit").toIntOrNull() ?: SEARCH_PAGE).coerceIn(SEARCH_PAGE, SEARCH_MOST)
                val found = youtube.search(q, limit)
                // A pasted link has one answer. Otherwise more is likely if this helping added to the last.
                val more = videoId(q) == null && limit < SEARCH_MOST && found.size > limit - SEARCH_PAGE
                json(JSONObject().put("results", youtube.tracks(found, "Unknown Artist")).put("more", more))
            }
            route == "radio" -> {
                val seed = query("seed").ifEmpty { "chill electronic music" }
                json(JSONObject().put("results", youtube.tracks(youtube.search("${seed.replace(Regex("(\\s+(mix|radio))+$", RegexOption.IGNORE_CASE), "")} mix radio", 25), "Radio")))
            }
            route == "import/playlist" -> {
                val list = playlistId(query("url"))
                    ?: throw ApiError(400, "Paste a YouTube or YouTube Music playlist link (it contains list=...).")
                val (name, songs, more) = youtube.playlist(list)
                json(JSONObject().put("name", name).put("tracks", youtube.tracks(songs, "Unknown Artist")).put("more", more))
            }
            route == "stream/cleanup" -> {
                var bytes = 0L
                youtube.streamDir.walkBottomUp().filter { it != youtube.streamDir }.forEach { file ->
                    if (!file.isFile) {
                        file.delete() // only goes once empty
                    } else if (!youtube.stillArriving(file)) {
                        val size = file.length()
                        if (file.delete()) bytes += size
                    }
                }
                json(JSONObject().put("ok", true).put("bytes", bytes))
            }
            route.startsWith("stream/") -> {
                val song = id("stream/")
                // Data saver: a copy already on the phone costs nothing, so it
                // is used; otherwise the small version is fetched.
                // As server/backend.mjs: "as" is the video a song's own audio plays for.
                // Only when that download really is this audio, not the video.
                val kept = query("as").takeIf { SAFE_ID.matches(it) && File(youtube.offlineDir, "$it.from").let { mark -> mark.isFile && mark.readText() == song } }
                    ?.let { youtube.find(youtube.offlineDir, it) }
                val light = query("quality") == "low"
                val dir = if (light) youtube.lightDir else youtube.streamDir
                val format = if (light) LIGHT else BEST
                val ready = kept ?: youtube.find(youtube.offlineDir, song)
                    ?: if (light) youtube.find(youtube.streamDir, song) else null
                if (query("warm") == "1") {
                    json(JSONObject().put("warming", ready == null && youtube.warm(song, dir, format)))
                } else {
                    // Sent on as it arrives, when what arrives allows that.
                    val coming = if (ready == null) youtube.arriving(song, dir, format) else null
                    if (coming != null) serveArriving(session, coming)
                    else serveFile(session, fileSource(ready ?: youtube.fetch(song, dir, format)))
                }
            }
            route.startsWith("video/") -> {
                val file = youtube.fetch(id("video/"), youtube.videoDir, VIDEO)
                serveFile(session, fileSource(file).let { MediaFile(it.length, "video/mp4", it.tag, it.open) })
            }
            route.startsWith("cover/") -> cover(id("cover/"))
            route == "cached/batch" -> {
                val result = JSONObject()
                // One look at the folder for the whole list, not five per song.
                val names = youtube.offlineDir.list()?.toHashSet().orEmpty()
                query("ids").split(",").map { it.trim() }.filter { SAFE_ID.matches(it) }.take(500).forEach { id ->
                    result.put(id, CACHE_EXTENSIONS.any { "$id.$it" in names && File(youtube.offlineDir, "$id.$it").length() > 1000 })
                }
                json(JSONObject().put("results", result))
            }
            route.startsWith("cached/") ->
                json(JSONObject().put("cached", youtube.find(youtube.offlineDir, id("cached/")) != null))
            route == "offline/list" -> {
                val list = youtube.offlineDir.listFiles().orEmpty()
                    .filter { it.isFile && it.extension in CACHE_EXTENSIONS }
                    .sortedByDescending { it.lastModified() }
                    .map { JSONObject().put("id", it.nameWithoutExtension).put("fileName", it.name).put("size", it.length()).put("modified", it.lastModified()) }
                json(JSONObject().put("files", JSONArray(list)))
            }
            route == "offline/queue" -> queueOffline(session)
            route.startsWith("offline/download/") -> {
                val song = id("offline/download/")
                val saved = saveForOffline(song, query("audio"))
                json(JSONObject().put("id", song).put("size", saved.length()))
            }
            route.startsWith("offline/delete/") -> {
                val song = id("offline/delete/")
                synchronized(queue) { queue.remove(song) }
                var deleted = false
                CACHE_EXTENSIONS.forEach { if (File(youtube.offlineDir, "$song.$it").delete()) deleted = true }
                coverFile(song).delete()
                File(youtube.offlineDir, "$song.from").delete()
                json(JSONObject().put("deleted", deleted))
            }
            route == "archive/search" ->
            {
                val page = (query("page").toIntOrNull() ?: 1).coerceIn(1, ARCHIVE_PAGES)
                val (results, full) = archive.search(query("q").ifEmpty { "music" }, query("lossless") == "1", page)
                json(JSONObject().put("results", results).put("more", full && page < ARCHIVE_PAGES))
            }
            route == "lyrics" -> {
                if (songFrom(query("artist"), query("title")).title.isEmpty()) throw ApiError(400, "Missing title")
                val duration = query("duration").toDoubleOrNull() ?: 0.0
                val song = songFrom(query("artist").take(200), query("title").take(200))
                val loose = JSONArray(listOf(song.artist, song.title, song.channel)).toString()
                json(savedLyrics.keep("$loose${Math.round(duration)}", loose, { it.optBoolean("exact") }, { it.getJSONArray("versions").length() > 0 }) {
                    lyrics.find(query("artist"), query("title"), duration)
                })
            }
            route == "lyrics/captions" -> {
                val song = query("id")
                if (!Regex("[A-Za-z0-9_-]{11}").matches(song)) throw ApiError(400, "Invalid id")
                // Video ids are case sensitive; the store is not.
                val key = "captions:" + song.toByteArray().joinToString("") { "%02x".format(it) }
                val timed = { found: JSONObject -> !found.isNull("syncedLyrics") }
                json(savedLyrics.keep(key, key, timed, timed) { lyrics.captions(song) })
            }
            route == "credits" -> {
                val (artist, title) = splitArtist(query("artist"), query("title"))
                if (title.isEmpty()) throw ApiError(400, "Missing title")
                json(JSONObject().put("credits", credits.find(artist, title) ?: JSONObject.NULL))
            }
            route == "translate" -> translate(session)
            route == "concerts" -> {
                val artist = query("artist")
                val key = session.headers["x-monkey-ticketmaster"].orEmpty().trim()
                if (artist.isEmpty() || !Regex("^[A-Za-z0-9]{10,64}$").matches(key)) {
                    throw ApiError(400, "Add your Ticketmaster key in Settings.")
                }
                try {
                    json(JSONObject().put("events", concerts(web, artist, key)))
                } catch (_: BadKeyException) {
                    throw ApiError(401, "Ticketmaster did not accept that key.")
                }
            }
            route == "local/scan" -> {
                val songs = device?.scan() ?: throw ApiError(403, "Allow Monkey Music to read your music, then scan again.")
                val tracks = songs.take(PHONE_MOST).map {
                    JSONObject().put("id", "local-${it.id}").put("title", it.title).put("artist", it.artist)
                        .put("duration", it.seconds).put("quality", it.quality ?: JSONObject.NULL)
                        .put("coverUrl", "/api/local/cover?path=${it.id}").put("audioUrl", "/api/local/stream?path=${it.id}")
                        .put("source", "local")
                }
                json(JSONObject().put("tracks", JSONArray(tracks)).put("truncated", songs.size > PHONE_MOST))
            }
            route == "local/stream" -> serveFile(session, device?.file(query("path")) ?: throw ApiError(404, "File not found"))
            route == "local/cover" -> {
                val image = device?.cover(query("path")) ?: throw ApiError(404, "No cover")
                bytes(image, "image/jpeg")
            }
            route.startsWith("jam/") -> throw ApiError(409, "A Jam runs on the computer version of Monkey Music.")
            else -> throw ApiError(404, "Not found")
        }
    }

    private fun discover(session: IHTTPSession, what: String): Response {
        fun param(name: String) = session.parameters[name]?.firstOrNull()?.trim().orEmpty().take(100)
        val id = param("id")
        val validId = Regex("^[A-Za-z0-9-]{1,64}$").matches(id)
        return when {
            what == "books" -> json(JSONObject().put("books", books.search(param("q"), param("language").take(2))))
            what == "book" && BOOK_ID.matches(id) -> json(books.book(id))
            (what == "book/play" || what == "book/save") && BOOK_ID.matches(id) -> {
                val file = session.parameters["file"]?.firstOrNull().orEmpty()
                val chapter = param("as")
                val named = CHAPTER_ID.matches(chapter)
                val saved = if (named) youtube.find(youtube.offlineDir, chapter) else null
                // A downloaded chapter needs no signal, so nothing is looked up first.
                if (what == "book/play") {
                    if (saved != null) serveFile(session, fileSource(saved))
                    else relay(session, books.address(id, file) ?: throw ApiError(404, "Chapter not found"))
                } else {
                    if (!named) throw ApiError(400, "Invalid chapter")
                    val target = saved ?: File(youtube.offlineDir, "$chapter.mp3").also {
                        val address = books.address(id, file) ?: throw ApiError(404, "Chapter not found")
                        youtube.offlineDir.mkdirs()
                        // The cover first: a chapter on disk counts as complete.
                        runCatching { keepFile("https://archive.org/services/img/$id", coverFile(chapter)) }
                        keepFile(address, it)
                    }
                    json(JSONObject().put("id", chapter).put("size", target.length()))
                }
            }
            what == "charts" -> {
                val country = param("country").takeIf { Regex("^[a-z]{2}$").matches(it) } ?: "us"
                json(JSONObject().put("songs", discover.charts(country)))
            }
            what == "albums" -> {
                val artist = param("artist").ifEmpty { throw ApiError(400, "Missing artist") }
                json(JSONObject().put("albums", discover.albums(artist)))
            }
            what == "song-album" -> {
                val title = param("title")
                val artist = param("artist")
                if (title.isEmpty() || artist.isEmpty()) throw ApiError(400, "Missing song")
                json(JSONObject().put("id", discover.songAlbum(title, artist).ifEmpty { JSONObject.NULL }))
            }
            what == "album" && validId -> json(discover.albumDetail(id))
            what == "new" -> {
                val artists = session.parameters["artist"].orEmpty().map { it.trim().take(100) }.filter { it.isNotEmpty() }
                json(JSONObject().put("albums", discover.newReleases(artists)))
            }
            what == "radio" -> {
                val country = param("country").takeIf { Regex("^[A-Z]{2}$").matches(it) } ?: ""
                json(JSONObject().put("stations", discover.stations(param("q"), param("tag").take(40), country)))
            }
            what == "radio/play" && validId ->
                relay(session, discover.stationAddress(id) ?: throw ApiError(404, "Station not found"))
            what == "podcasts" -> {
                val q = param("q").ifEmpty { throw ApiError(400, "Missing query") }
                json(JSONObject().put("shows", discover.podcasts(q)))
            }
            what == "podcast" && validId -> json(discover.feed(id, streams).first)
            what == "podcast/chapters" && validId -> {
                val guid = session.parameters["guid"]?.firstOrNull().orEmpty()
                val parts = discover.chapters(id, guid, streams) ?: throw ApiError(404, "Episode not found")
                json(JSONObject().put("chapters", partsJson(parts)))
            }
            (what == "podcast/play" || what == "podcast/save") && validId -> {
                val guid = session.parameters["guid"]?.firstOrNull().orEmpty()
                val name = param("as")
                val named = name.startsWith("pod-") && SAFE_ID.matches(name)
                val saved = if (named) youtube.find(youtube.offlineDir, name) else null
                // A downloaded episode needs no signal, so nothing is looked up first.
                if (what == "podcast/play" && saved != null) return serveFile(session, fileSource(saved))
                // The name must be this very episode's, so none can be saved over another.
                if (what == "podcast/save" && (!named || name != episodeId(id, guid))) throw ApiError(400, "Invalid episode")
                if (saved != null) return json(JSONObject().put("id", name).put("size", saved.length()))
                val (show, feed) = discover.feed(id, streams)
                val episode = feed.episodes.firstOrNull { it.guid == guid } ?: throw ApiError(404, "Episode not found")
                if (what == "podcast/play") relay(session, episode.url)
                else {
                    youtube.offlineDir.mkdirs()
                    // The cover first: an episode on disk counts as complete.
                    val artwork = show.optString("artwork")
                    if (artwork.isNotEmpty()) runCatching { keepFile(artwork, coverFile(name)) }
                    val target = File(youtube.offlineDir, "$name.${episodeExtension(episode.url)}")
                    keepFile(episode.url, target)
                    json(JSONObject().put("id", name).put("size", target.length()))
                }
            }
            else -> throw ApiError(404, "Not found")
        }
    }

    /** Passes a radio station or episode through to the player. */
    private fun relay(session: IHTTPSession, address: String): Response {
        val range = session.headers["range"]?.let { mapOf("Range" to it) } ?: emptyMap()
        val upstream = streams.open(address, range)
        // A redirect with nowhere to go is no more a station than an error page is.
        if (upstream.status !in 200..299) {
            upstream.body.close()
            throw IllegalStateException("stream ${upstream.status}")
        }
        // Never let a stream be shown as a web page from Monkey Music's own address.
        val type = upstream.headers["content-type"].orEmpty()
        val mime = if (Regex("^(audio|video|application/(ogg|octet-stream))", RegexOption.IGNORE_CASE).containsMatchIn(type)) type else "audio/mpeg"
        val status = if (upstream.status == 206) Response.Status.PARTIAL_CONTENT else Response.Status.OK
        val length = upstream.headers["content-length"]?.toLongOrNull()
        val response = if (length != null) newFixedLengthResponse(status, mime, upstream.body, length)
        else newChunkedResponse(status, mime, upstream.body)
        upstream.headers["content-range"]?.let { response.addHeader("Content-Range", it) }
        upstream.headers["accept-ranges"]?.let { response.addHeader("Accept-Ranges", it) }
        response.addHeader("Cache-Control", "no-store")
        response.addHeader("X-Content-Type-Options", "nosniff")
        return response
    }

    /** Copies all of it, and gives up on a file that never ends. */
    private fun copyAtMost(input: java.io.InputStream, out: java.io.OutputStream, most: Long): Long {
        val buffer = ByteArray(65536)
        var total = 0L
        while (true) {
            val read = input.read(buffer)
            if (read < 0) return total
            total += read
            check(total <= most) { "file too large" }
            out.write(buffer, 0, read)
        }
    }

    /** Downloads a file from outside: all of it, or nothing. */
    private fun keepFile(address: String, target: File) {
        val upstream = streams.open(address, emptyMap())
        check(upstream.status == 200) { "download ${upstream.status}" }
        val part = File.createTempFile("saving", ".part", target.parentFile)
        try {
            val copied = upstream.body.use { input -> part.outputStream().use { copyAtMost(input, it, KEPT_MOST) } }
            val expected = upstream.headers["content-length"]?.toLongOrNull()
            check(expected == null || copied == expected) { "download cut off" }
            check(part.renameTo(target)) { "could not keep the file" }
        } finally {
            part.delete()
        }
    }

    private fun translate(session: IHTTPSession): Response {
        if (session.method != Method.POST) throw ApiError(405, "Use POST.")
        val length = session.headers["content-length"]?.toIntOrNull() ?: 0
        if (length !in 1..20_000) throw ApiError(400, "Nothing to translate.")
        // Read the bytes directly: the library's own parser assumes ASCII,
        // which would damage lyrics in other languages.
        val data = ByteArray(length)
        var read = 0
        while (read < length) {
            val count = session.inputStream.read(data, read, length - read)
            if (count < 0) break
            read += count
        }
        val body = JSONObject(String(data, 0, read, Charsets.UTF_8))
        val list = body.optJSONArray("lines") ?: JSONArray()
        val lines = (0 until minOf(list.length(), 120)).map { list.optString(it).take(300) }
        val language = Regex("^[a-z]{2,3}(-[A-Za-z]{2,4})?$|^Autodetect$")
        val from = body.optString("from")
        val to = body.optString("to")
        if (lines.isEmpty() || !language.matches(from) || !language.matches(to)) throw ApiError(400, "Nothing to translate.")
        return try {
            json(JSONObject().put("lines", JSONArray(translator.translate(lines, from, to))))
        } catch (_: QuotaException) {
            throw ApiError(429, "The free translation allowance for today is used up.")
        }
    }

    // ---- the second copy of the users (see src/deviceCopy.ts) ----

    private val deviceCopy get() = File(youtube.offlineDir.absoluteFile.parentFile, "device-save.json")

    @Synchronized
    private fun deviceSave(session: IHTTPSession): Response {
        if (session.method == Method.GET) {
            val saved = runCatching { JSONObject(deviceCopy.readText()) }.getOrNull()
            return json(saved ?: JSONObject().put("items", JSONObject()))
        }
        if (session.method != Method.POST) throw ApiError(405, "Use GET or POST.")
        val length = session.headers["content-length"]?.toIntOrNull() ?: 0
        if (length !in 1..DEVICE_COPY_MOST) throw ApiError(400, "The copy could not be saved.")
        val data = ByteArray(length)
        var read = 0
        while (read < length) {
            val count = session.inputStream.read(data, read, length - read)
            if (count < 0) break
            read += count
        }
        val items = runCatching { JSONObject(String(data, 0, read, Charsets.UTF_8)).getJSONObject("items") }.getOrNull()
        if (read < length || items == null || items.keys().asSequence().any { items.opt(it) !is String }) {
            throw ApiError(400, "The copy could not be saved.")
        }
        // Whole or not at all.
        val next = File(deviceCopy.path + ".new")
        FileOutputStream(next).use {
            it.write(JSONObject().put("items", items).toString().toByteArray())
            // On the disk before it takes the old one's place, in case the power goes.
            it.fd.sync()
        }
        if (!next.renameTo(deviceCopy)) throw ApiError(500, "The copy could not be saved.")
        return json(JSONObject().put("ok", true))
    }

    private val saving = Gates()

    /** Saves a song to keep. "audio" is the song's own upload, saved under the video's name. */
    private fun saveForOffline(song: String, asked: String): File {
        val audio = asked.takeIf { SAFE_ID.matches(it) && it != song }
        // One save of a song at a time: two at once would undo each other's work.
        val saved = saving.alone(song) {
            if (audio != null) {
                val source = youtube.underWay(youtube.streamDir, audio) ?: youtube.fetch(audio, youtube.streamDir)
                youtube.offlineDir.mkdirs()
                CACHE_EXTENSIONS.forEach { File(youtube.offlineDir, "$song.$it").delete() }
                File(youtube.offlineDir, "$song.from").delete()
                // Marked only once the copy is there.
                keep(source, File(youtube.offlineDir, "$song.${source.extension}"))
                    .also { File(youtube.offlineDir, "$song.from").writeText(audio) }
            } else youtube.find(youtube.offlineDir, song) ?: run {
                File(youtube.offlineDir, "$song.from").delete() // this is the video itself
                null
            } ?: youtube.underWay(youtube.streamDir, song)?.let {
                youtube.offlineDir.mkdirs()
                keep(it, File(youtube.offlineDir, it.name))
            } ?: youtube.fetch(song, youtube.offlineDir)
        }
        saveCover(song)
        return saved
    }

    // Songs still to be saved, in the order asked. The app hands over the whole
    // list, so that it goes on with the screen off or the app left.
    private val queue = LinkedHashMap<String, String>()
    private var queueRunning = false

    private fun queueOffline(session: IHTTPSession): Response {
        if (session.method != Method.POST) throw ApiError(405, "Use POST.")
        val body = body(session, QUEUE_BYTES) ?: throw ApiError(400, "Nothing to save.")
        val drop = body.optJSONArray("drop") ?: JSONArray()
        val add = body.optJSONArray("add") ?: JSONArray()
        val left = synchronized(queue) {
            for (i in 0 until drop.length()) queue.remove(drop.optString(i))
            for (i in 0 until add.length()) {
                val song = add.optJSONObject(i) ?: continue
                val id = song.optString("id")
                if (queue.size < QUEUE_MOST && SAFE_ID.matches(id)) queue[id] = song.optString("audio")
            }
            if (queue.isNotEmpty() && !queueRunning) {
                queueRunning = true
                thread(isDaemon = true) { runQueue() }
            }
            queue.size
        }
        onSaving(left)
        return json(JSONObject().put("queued", left))
    }

    private fun runQueue() {
        while (true) {
            val next = synchronized(queue) {
                queue.entries.firstOrNull()?.let { it.key to it.value }.also { if (it == null) queueRunning = false }
            } ?: break
            // One that fails is left to the next time it is asked for.
            runCatching { saveForOffline(next.first, next.second) }
                .onFailure { System.err.println("monkey: could not save ${next.first}: $it") }
            val left = synchronized(queue) {
                queue.remove(next.first)
                queue.size
            }
            onSaving(left)
        }
    }

    /** A posted JSON body, read byte for byte: the library's own parser assumes ASCII. */
    private fun body(session: IHTTPSession, most: Int): JSONObject? {
        val length = session.headers["content-length"]?.toIntOrNull() ?: 0
        if (length !in 1..most) return null
        val data = ByteArray(length)
        var read = 0
        while (read < length) {
            val count = session.inputStream.read(data, read, length - read)
            if (count < 0) break
            read += count
        }
        return runCatching { JSONObject(String(data, 0, read, Charsets.UTF_8)) }.getOrNull()
    }

    /** Copies under another name first: a half-written file must never play. */
    private fun keep(source: File, target: File): File {
        val part = File(target.path + ".saving")
        try {
            source.copyTo(part, overwrite = true)
            check(part.renameTo(target)) { "could not keep the file" }
        } finally {
            part.delete()
        }
        return target
    }

    // ---- covers ----

    private fun coverFile(id: String) = File(youtube.offlineDir, "$id.jpg")

    private fun saveCover(id: String) {
        runCatching {
            val reply = web.get("https://i.ytimg.com/vi/$id/hqdefault.jpg", emptyMap())
            if (reply.status == 200) coverFile(id).writeBytes(reply.body)
        }
    }

    private fun cover(id: String): Response {
        val saved = coverFile(id)
        if (saved.isFile) return bytes(saved.readBytes(), "image/jpeg")
        val reply = web.get("https://i.ytimg.com/vi/$id/hqdefault.jpg", emptyMap())
        return if (reply.status == 200) bytes(reply.body, "image/jpeg") else error(reply.status, "No cover")
    }

    // ---- files ----

    private fun fileSource(file: File): MediaFile {
        val mime = when (file.extension) {
            "m4a", "mp4" -> "audio/mp4"
            "webm" -> "audio/webm"
            "mp3" -> "audio/mpeg"
            "ogg", "opus" -> "audio/ogg"
            else -> "application/octet-stream"
        }
        // Says which copy this is, so a file that was replaced is never mixed with the old one.
        val tag = "\"${file.length().toString(16)}-${file.lastModified().toString(16)}\""
        return MediaFile(file.length(), mime, tag) { FileInputStream(file) }
    }

    /** A song sent on to the player while it is still being downloaded. */
    private fun serveArriving(session: IHTTPSession, download: Download): Response =
        serveFile(session, MediaFile(download.size, "audio/webm", null) { ArrivingStream(download) }).apply {
            addHeader("Cache-Control", "no-store")
            // A download that fails part way must end the connection, not leave it waiting.
            closeConnection(true)
        }

    /** Serves audio, including the partial requests that seeking needs. */
    private fun serveFile(session: IHTTPSession, media: MediaFile): Response {
        // One stretch is served. A request for several is answered with the whole file,
        // and so is a stretch asked of an older copy.
        val since = session.headers["if-range"]
        val range = session.headers["range"]?.takeIf { ',' !in it && (since == null || since == media.tag) }
            ?.let { Regex("bytes=(\\d*)-(\\d*)").find(it) }
            ?.takeIf { it.groupValues[1].isNotEmpty() || it.groupValues[2].isNotEmpty() }
        var start = range?.groupValues?.get(1)?.toLongOrNull() ?: 0L
        var end = range?.groupValues?.get(2)?.toLongOrNull() ?: (media.length - 1)
        // "bytes=-500" asks for the last 500.
        if (range != null && range.groupValues[1].isEmpty()) {
            start = media.length - end
            end = media.length - 1
        }
        if (end >= media.length) end = media.length - 1
        if (start < 0) start = 0
        if (start > end) {
            return newFixedLengthResponse(Status(416, "Range Not Satisfiable"), media.mime, "").apply {
                addHeader("Content-Range", "bytes */${media.length}")
            }
        }
        if (range == null && media.tag != null && session.headers["if-none-match"] == media.tag) {
            return newFixedLengthResponse(Response.Status.NOT_MODIFIED, media.mime, "").apply { addHeader("ETag", media.tag) }
        }
        val stream = media.open()
        skipFully(stream, start)
        val status = if (range != null) Response.Status.PARTIAL_CONTENT else Response.Status.OK
        return newFixedLengthResponse(status, media.mime, stream, end - start + 1).apply {
            addHeader("Accept-Ranges", "bytes")
            if (media.tag != null) {
                addHeader("ETag", media.tag)
                addHeader("Cache-Control", "no-cache")
            }
            if (range != null) addHeader("Content-Range", "bytes $start-$end/${media.length}")
        }
    }

    private fun skipFully(stream: InputStream, count: Long) {
        var left = count
        while (left > 0) {
            val skipped = stream.skip(left)
            if (skipped <= 0) {
                if (stream.read() < 0) return
                left -= 1
            } else left -= skipped
        }
    }

    private fun page(path: String): Response {
        val clean = path.trimStart('/').ifEmpty { "index.html" }
        if (clean.split("/").any { it == ".." }) return error(404, "Not found")
        // Opened once: a page of the app (no dot) is served by index.html.
        var name = clean
        var stream = files.open(name)
        if (stream == null && !clean.contains('.')) {
            name = "index.html"
            stream = files.open(name)
        }
        val data = stream?.use { it.readBytes() } ?: return error(404, "Not found")
        val mime = when (name.substringAfterLast('.')) {
            "html" -> "text/html; charset=utf-8"
            "js" -> "text/javascript; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "json" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "ico" -> "image/x-icon"
            "woff2" -> "font/woff2"
            else -> "application/octet-stream"
        }
        return bytes(data, mime).apply {
            addHeader("Cache-Control", "no-cache")
            PAGE_HEADERS.forEach { (header, value) -> addHeader(header, value) }
        }
    }

    private fun bytes(data: ByteArray, mime: String): Response =
        newFixedLengthResponse(Response.Status.OK, mime, ByteArrayInputStream(data), data.size.toLong())
            .apply { addHeader("X-Content-Type-Options", "nosniff") }

    private fun json(value: JSONObject): Response = bytes(value.toString().toByteArray(), "application/json; charset=utf-8")

    private fun error(status: Int, message: String): Response {
        val body = JSONObject().put("error", message).toString().toByteArray()
        return newFixedLengthResponse(Status(status, "Error"), "application/json", ByteArrayInputStream(body), body.size.toLong())
    }
}
