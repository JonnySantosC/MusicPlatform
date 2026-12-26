package com.monkey.music

import com.monkey.music.server.Gates
import com.monkey.music.server.MonkeyServer
import com.monkey.music.server.PHONE_MOST
import com.monkey.music.server.Song
import com.monkey.music.server.MediaFile
import com.monkey.music.server.DeviceMusic
import com.monkey.music.server.dropOldest
import com.monkey.music.server.Translator
import com.monkey.music.server.NewestFirst
import com.monkey.music.server.isGone
import com.monkey.music.server.SafeStreams
import com.monkey.music.server.Streams
import com.monkey.music.server.Upstream
import com.monkey.music.server.albumOfSong
import com.monkey.music.server.isPublic
import com.monkey.music.server.parseFeed
import com.monkey.music.server.HttpReply
import com.monkey.music.server.captionTrack
import com.monkey.music.server.captionsToLrc
import com.monkey.music.server.chooseLyrics
import com.monkey.music.server.cleanTitle
import com.monkey.music.server.songFrom
import com.monkey.music.server.playlistId
import com.monkey.music.server.splitArtist
import com.monkey.music.server.videoId
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.net.URL

class ServerTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val tone = ByteArray(5000) { (it % 200).toByte() }
    private val downloader = FakeDownloader(tone)
    @Volatile private var signal = true
    private val web = FakeWeb { url ->
        if (!signal) throw java.io.IOException("no signal")
        when {
            "mymemory" in url -> {
                val text = java.net.URLDecoder.decode(url.substringAfter("q=").substringBefore("&"), "UTF-8")
                reply(JSONObject().put("responseStatus", 200).put("responseData", JSONObject().put("translatedText", text.uppercase())).toString())
            }
            "rss/topsongs" in url -> reply("""{"feed":{"entry":{"im:name":{"label":"Hit"},"im:artist":{"label":"Band"},"im:image":[{"label":"https://x/55x55bb.png"}]}}}""")
            "entity=album" in url -> reply("""{"results":[{"wrapperType":"collection","collectionId":7,"collectionName":"LP","artistName":"Band","releaseDate":"2001-02-03T00:00:00Z","trackCount":1}]}""")
            "entity=song" in url -> reply("""{"results":[{"wrapperType":"collection","collectionId":7,"collectionName":"LP","artistName":"Band"},{"wrapperType":"track","kind":"song","trackName":"One","artistName":"Band","trackNumber":1,"trackTimeMillis":61000}]}""")
            "radio-browser" in url -> reply("""[{"stationuuid":"s-1","name":" Jazz ","url_resolved":"https://radio.example/live","hls":0},{"stationuuid":"s-2","url_resolved":"x","hls":1}]""")
            "media=podcast" in url -> reply("""{"results":[{"collectionId":9,"collectionName":"Show","artistName":"Host","feedUrl":"https://feeds.example/x"}]}""")
            "entity=podcast" in url -> reply("""{"results":[{"feedUrl":"https://feeds.example/x","artistName":"Host"}]}""")
            "lrclib" in url && "/get?" in url -> reply("""{"id":1,"trackName":"Hola","artistName":"Band","duration":180,"syncedLyrics":"[00:01.00]hola","plainLyrics":"hola"}""")
            "lrclib" in url -> reply("[]")
            "librivoxaudio" in url -> reply("""{"response":{"docs":[{"identifier":"tale_1","title":"A Tale","creator":["Someone"],"runtime":"1:00:00"},{"identifier":"../bad","title":"x"}]}}""")
            "metadata/tale_1" in url -> reply("""{"metadata":{"title":"A Tale","creator":"Someone","collection":["librivoxaudio"]},"files":[{"name":"ch10_64kb.mp3","format":"64Kbps MP3","title":"Ten","length":"1:05"},{"name":"ch2_64kb.mp3","format":"64Kbps MP3","title":"Two","length":"61.4"},{"name":"ch2.mp3","format":"VBR MP3"}]}""")
            "sponsor.ajay.app" in url && "categories=" in url -> reply("""[{"videoID":"dQw4w9WgXcQ","segments":[{"segment":[200,210],"category":"music_offtopic","videoDuration":213.0},{"segment":[0,12.5],"category":"music_offtopic","videoDuration":213.0},{"segment":[20,30],"category":"sponsor"}]}]""")
            "advancedsearch" in url -> reply("""{"response":{"docs":[{"identifier":"gig","title":"Gig","creator":["Band"]}]}}""")
            "metadata" in url -> reply("""{"files":[{"name":"a.mp3","format":"VBR MP3"},{"name":"d 1/b.flac","format":"24bit Flac"}]}""")
            else -> HttpReply(404, ByteArray(0))
        }
    }
    private val streams = Streams { url, headers ->
        if ("feeds.example" in url) {
            val xml = """<rss><channel><title>Show</title><item><title>Ep</title><guid>g 1</guid><enclosure url="https://cdn.example/1.mp3"/></item></channel></rss>"""
            Upstream(200, emptyMap(), xml.byteInputStream())
        } else if ("cdn.example" in url && !headers.containsKey("Range")) {
            Upstream(200, mapOf("content-type" to "audio/mpeg"), "audio".repeat(400).byteInputStream())
        } else if ("/download/tale_1/" in url) {
            Upstream(200, mapOf("content-type" to "audio/mpeg", "content-length" to "${tone.size}"), tone.inputStream())
        } else {
            val partial = headers.containsKey("Range")
            val found = mutableMapOf("content-type" to "text/html", "content-length" to "5")
            if (partial) found["content-range"] = "bytes 0-4/9"
            Upstream(if (partial) 206 else 200, found, "audio".byteInputStream())
        }
    }
    private lateinit var server: MonkeyServer
    private lateinit var base: String

    @Before
    fun start() {
        val pages = mapOf("index.html" to "<title>Monkey Music</title>", "assets/app.js" to "1")
        server = MonkeyServer(0, folder.root, { path -> pages[path]?.let { ByteArrayInputStream(it.toByteArray()) } }, downloader, null, "secret", web, streams)
        server.start()
        base = "http://127.0.0.1:${server.listeningPort}"
    }

    @After
    fun stop() = server.stop()

    private class Got(val status: Int, val body: ByteArray, val range: String?) {
        fun json() = JSONObject(String(body))
    }

    private fun get(path: String, cookie: String? = "monkey=secret", range: String? = null, post: String? = null): Got {
        val connection = URL(base + path).openConnection() as HttpURLConnection
        cookie?.let { connection.setRequestProperty("Cookie", it) }
        range?.let { connection.setRequestProperty("Range", it) }
        if (post != null) {
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(post.toByteArray()) }
        }
        val status = connection.responseCode
        val stream = if (status < 400) connection.inputStream else connection.errorStream
        return Got(status, stream?.readBytes() ?: ByteArray(0), connection.getHeaderField("Content-Range"))
    }

    @Test
    fun closesTheFileWhenThePlayerWalksAway() {
        val kept = java.io.File(folder.root, "offline").apply { mkdirs() }
        val song = java.io.File(kept, "vidLEAKLEAK.m4a").apply { writeBytes(ByteArray(4_000_000)) }
        repeat(12) {
            java.net.Socket("127.0.0.1", server.listeningPort).use { socket ->
                socket.getOutputStream().write(
                    "GET /api/stream/vidLEAKLEAK HTTP/1.1\r\nHost: 127.0.0.1:${server.listeningPort}\r\nCookie: monkey=secret\r\n\r\n".toByteArray()
                )
                val first = ByteArray(64)
                assertTrue(socket.getInputStream().read(first) > 0)
                assertTrue(String(first).startsWith("HTTP/1.1 200"))
            }
        }
        // Open files can only be counted this way on Linux.
        org.junit.Assume.assumeTrue(java.io.File("/proc/self/fd").isDirectory)
        fun held() = java.io.File("/proc/self/fd").listFiles().orEmpty().count {
            runCatching { java.nio.file.Files.readSymbolicLink(it.toPath()).toString() == song.canonicalPath }.getOrDefault(false)
        }
        var waited = 0
        while (held() > 0 && waited < 50) {
            Thread.sleep(100)
            waited++
        }
        assertEquals(0, held())
    }

    @Test
    fun keepsOutTheRangesSetAsideForExamples() {
        fun open(ip: String) = isPublic(java.net.InetAddress.getByName(ip))
        listOf("192.0.2.1", "198.51.100.7", "203.0.113.9", "198.19.0.1", "192.0.0.8").forEach { assertTrue(it, !open(it)) }
        listOf("192.0.3.1", "198.51.101.7", "203.0.114.9", "198.20.0.1", "93.184.216.34").forEach { assertTrue(it, open(it)) }
    }

    @Test
    fun findsTheAlbumASongIsOn() {
        fun hit(id: Long, track: String, artist: String, album: String, by: String = "") = JSONObject()
            .put("kind", "song").put("collectionId", id).put("trackName", track).put("artistName", artist)
            .put("collectionName", album).put("collectionArtistName", by)
        val results = listOf(
            hit(1, "Halo", "Beyonc\u00e9", "Now Hits", "Various Artists"),
            hit(2, "Halo", "Beyonc\u00e9", "Halo - Single"),
            hit(3, "Halo (Remastered)", "Beyonc\u00e9", "I Am... [Deluxe]"),
            hit(4, "Halo", "Somebody Else", "Covers"),
        )
        assertEquals("3", albumOfSong(results, "halo", "Beyonce"))
        assertEquals("", albumOfSong(results, "Halo", "Abba"))
        assertEquals("", albumOfSong(results, "Hal", "Beyonce"))
        assertEquals("", albumOfSong(results, "Halo", ""))
    }

    @Test
    fun keepsLyricsForNoSignal() {
        // The length differs from the one found, so it is asked for again while there is a signal.
        val words = get("/api/lyrics?artist=Band&title=Hola&duration=240").json()
        assertTrue(words.getJSONArray("versions").length() > 0)
        signal = false
        assertEquals(words.toString(), get("/api/lyrics?artist=Band&title=Hola&duration=240").json().toString())
        // Also when the length is not known this time.
        assertEquals(200, get("/api/lyrics?artist=Band&title=Hola&duration=0").status)
        assertTrue(get("/api/lyrics?artist=Band&title=Other&duration=0").status >= 500)
    }

    @Test
    fun keepsAPodcastEpisodeForNoSignal() {
        // The same name the app and the computer give it.
        val name = com.monkey.music.server.episodeId("9", "g 1")
        assertEquals("pod-9-1074rq1", name)
        assertEquals("m4a", com.monkey.music.server.episodeExtension("https://cdn.example/1.m4a?x=1"))
        assertEquals("mp3", com.monkey.music.server.episodeExtension("https://cdn.example/listen"))
        assertEquals(400, get("/api/discover/podcast/save?id=9&guid=g%201&as=pod-9-zzz").status)
        assertEquals(200, get("/api/discover/podcast/save?id=9&guid=g%201&as=$name").status)
        val kept = get("/api/offline/list").json().getJSONArray("files")
        assertEquals(name, kept.getJSONObject(0).getString("id"))
        // Served from the phone even for an episode the feed no longer lists.
        val part = get("/api/discover/podcast/play?id=9&guid=gone&as=$name", range = "bytes=0-2")
        assertEquals(206, part.status)
        assertEquals("aud", String(part.body))
        assertEquals(200, get("/api/offline/delete/$name").status)
        assertEquals(404, get("/api/discover/podcast/play?id=9&guid=gone&as=$name").status)
    }

    @Test
    fun keepsABookChapterForNoSignal() {
        val address = "id=tale_1&file=ch2_64kb.mp3&as=book-abc123"
        assertEquals(400, get("/api/discover/book/save?id=tale_1&file=ch2_64kb.mp3&as=..%2Fbad").status)
        assertEquals(200, get("/api/discover/book/save?$address").status)
        val kept = get("/api/offline/list").json().getJSONArray("files")
        assertEquals("book-abc123", kept.getJSONObject(0).getString("id"))
        // Served from the phone even for a file the book is not known to have.
        assertEquals(206, get("/api/discover/book/play?id=tale_1&file=gone.mp3&as=book-abc123", range = "bytes=0-4").status)
        assertEquals(200, get("/api/cover/book-abc123").status)
        assertEquals(200, get("/api/offline/delete/book-abc123").status)
        assertEquals(404, get("/api/discover/book/play?id=tale_1&file=gone.mp3&as=book-abc123").status)
    }

    @Test
    fun servesAudiobooks() {
        val found = get("/api/discover/books?q=tale").json().getJSONArray("books")
        assertEquals(1, found.length())
        assertEquals("tale_1", found.getJSONObject(0).getString("id"))
        val chapters = get("/api/discover/book?id=tale_1").json().getJSONArray("chapters")
        assertEquals(listOf("Two", "Ten"), (0 until chapters.length()).map { chapters.getJSONObject(it).getString("title") })
        assertEquals(65, chapters.getJSONObject(1).getInt("duration"))
        assertEquals(200, get("/api/discover/book/play?id=tale_1&file=ch2_64kb.mp3").status)
        assertEquals(404, get("/api/discover/book/play?id=tale_1&file=..%2Fsecret").status)
    }

    @Test
    fun knowsTheChaptersOfAVideoAndAnEpisode() {
        val parts = get("/api/chapters/abcdefghijk").json().getJSONArray("chapters")
        assertEquals("Intro", parts.getJSONObject(0).getString("title"))
        assertEquals(600.5, parts.getJSONObject(1).getDouble("time"), 0.01)
        assertEquals(200, get("/api/chapters/abcdefghijk").status)
        assertEquals(1, downloader.calls.count { "%(.{chapters})j" in it })
        assertEquals(0, get("/api/chapters/none0000000").json().getJSONArray("chapters").length())
        assertEquals(400, get("/api/chapters/short").status)
        assertEquals(404, get("/api/discover/podcast/chapters?id=9&guid=nope").status)
        assertEquals(0, get("/api/discover/podcast/chapters?id=9&guid=g%201").json().getJSONArray("chapters").length())
    }

    @Test
    fun knowsTheTalkingPartsOfAVideo() {
        val answer = get("/api/segments/dQw4w9WgXcQ").json()
        assertEquals(213.0, answer.getDouble("duration"), 0.01)
        assertEquals("[[0,12.5],[200,210]]", answer.getJSONArray("parts").toString())
        assertEquals(0, get("/api/segments/aaaaaaaaaaa").json().getJSONArray("parts").length())
        assertEquals(400, get("/api/segments/short").status)
    }

    @Test
    fun theDataSaverFetchesASmallVersionOnce() {
        fun asked() = downloader.calls.filter { call -> call.any { "vid00000002" in it } }
        assertEquals(200, get("/api/stream/vid00000002?quality=low").status)
        assertEquals(200, get("/api/stream/vid00000002?quality=low").status)
        assertEquals(1, asked().size)
        assertTrue(asked()[0][asked()[0].indexOf("-f") + 1].contains("abr<=80"))
        // The full one is a file of its own.
        assertEquals(200, get("/api/stream/vid00000002").status)
        assertEquals(2, asked().size)
        assertTrue(!asked()[1][asked()[1].indexOf("-f") + 1].contains("abr<=80"))
    }

    @Test
    fun servesASongsVideoApartFromItsSound() {
        fun asked() = downloader.calls.filter { call -> call.any { "vid00000003" in it } }
        assertEquals(200, get("/api/video/vid00000003").status)
        assertEquals(200, get("/api/video/vid00000003", range = "bytes=0-99").let { if (it.status == 206) 200 else it.status })
        assertEquals(1, asked().size)
        assertTrue(asked()[0][asked()[0].indexOf("-f") + 1].startsWith("bestvideo"))
        // The sound is still a file of its own.
        assertEquals(200, get("/api/stream/vid00000003").status)
        assertEquals(2, asked().size)
        assertEquals(400, get("/api/video/..%2Fx").status)
    }

    @Test
    fun cutsLyricLinesByBytesNotLetters() {
        val translator = Translator(web)
        assertEquals("a".repeat(300), translator.clipBytes("a".repeat(300)))
        assertEquals("漢".repeat(150), translator.clipBytes("漢".repeat(200)))
        assertEquals("😀".repeat(112), translator.clipBytes("😀".repeat(200)))
    }

    @Test
    fun keepsACopyOfTheUsers() {
        assertEquals(0, get("/api/device/save").json().getJSONObject("items").length())
        val copy = """{"items":{"monkey-profiles":"{}","monkey-music-store-v10":"ñ 中"}}"""
        assertEquals(200, get("/api/device/save", post = copy).status)
        assertEquals("ñ 中", get("/api/device/save").json().getJSONObject("items").getString("monkey-music-store-v10"))
        assertEquals(400, get("/api/device/save", post = """{"items":{"a":1}}""").status)
        assertEquals(400, get("/api/device/save", post = "nonsense").status)
        assertEquals(403, get("/api/device/save", cookie = null).status)
        assertEquals(2, get("/api/device/save").json().getJSONObject("items").length())
    }

    @Test
    fun serves_the_app_but_guards_the_api() {
        assertTrue(String(get("/", cookie = null).body).contains("Monkey Music"))
        assertTrue(String(get("/some/page", cookie = null).body).contains("Monkey Music"))
        assertEquals(404, get("/missing.js").status)
        assertEquals(404, get("/..%2F..%2Fsecret.txt").status)
        assertEquals(200, get("/api/health", cookie = null).status)
        assertEquals(403, get("/api/search?q=x", cookie = null).status)
        assertEquals(403, get("/api/search?q=x", cookie = "monkey=wrong").status)
    }

    @Test
    fun pages_only_run_the_apps_own_scripts() {
        val connection = URL("$base/index.html").openConnection() as HttpURLConnection
        val policy = connection.getHeaderField("Content-Security-Policy")
        assertTrue(policy.contains("script-src 'self';"))
        assertTrue(policy.contains("frame-ancestors 'none'"))
        // Pictures only from this app or over https.
        assertTrue(policy.contains("img-src 'self' data: blob: https:;"))
        assertEquals("nosniff", connection.getHeaderField("X-Content-Type-Options"))
        connection.disconnect()
    }

    private fun open(path: String, range: String? = null): HttpURLConnection {
        val connection = URL(base + path).openConnection() as HttpURLConnection
        connection.setRequestProperty("Cookie", "monkey=secret")
        connection.readTimeout = 10_000
        range?.let { connection.setRequestProperty("Range", it) }
        return connection
    }

    @Test
    fun a_song_is_sent_on_while_it_downloads() {
        val gate = java.util.concurrent.CountDownLatch(1)
        downloader.gate = gate
        val connection = open("/api/stream/vid00000007", range = "bytes=0-")
        assertEquals(206, connection.responseCode)
        assertEquals("bytes 0-4999/5000", connection.getHeaderField("Content-Range"))
        val input = java.io.DataInputStream(connection.inputStream)
        // The first half is here while the download is still held up.
        val first = ByteArray(2500)
        input.readFully(first)
        assertArrayEquals(tone.copyOf(2500), first)
        // Keeping it offline meanwhile waits for this download instead of starting another.
        val kept = java.util.concurrent.CompletableFuture.supplyAsync { get("/api/offline/download/vid00000007").status }
        gate.countDown()
        assertArrayEquals(tone.copyOfRange(2500, 5000), input.readBytes())
        assertEquals(200, kept.get(10, java.util.concurrent.TimeUnit.SECONDS))
        assertEquals(1, downloader.calls.count { "-o" in it })
    }

    @Test
    fun a_download_that_fails_part_way_ends_the_connection() {
        val gate = java.util.concurrent.CountDownLatch(1)
        downloader.gate = gate
        downloader.fails = true
        val connection = open("/api/stream/vid00000008")
        assertEquals(200, connection.responseCode)
        val input = java.io.DataInputStream(connection.inputStream)
        input.readFully(ByteArray(2500))
        gate.countDown()
        val rest = runCatching { input.readBytes().size }
        // Cut off, not left waiting: an error, or fewer bytes than promised.
        assertTrue(rest.isFailure || rest.getOrThrow() < 2500)
        assertFalse(rest.exceptionOrNull() is java.net.SocketTimeoutException)
    }

    @Test
    fun a_song_can_be_fetched_before_it_is_asked_for() {
        val gate = java.util.concurrent.CountDownLatch(1)
        downloader.gate = gate
        assertTrue(get("/api/stream/vid00000009?warm=1").json().getBoolean("warming"))
        var waited = 0
        while (downloader.calls.none { "-o" in it } && waited++ < 50) Thread.sleep(100)
        // One at a time: a second guess waits its turn.
        assertTrue(get("/api/stream/vid00000010?warm=1").json().getBoolean("warming"))
        Thread.sleep(300)
        assertEquals(1, downloader.calls.count { "-o" in it })
        gate.countDown()
        assertArrayEquals(tone, get("/api/stream/vid00000009").body)
        // Then the next in line, without being asked again.
        waited = 0
        while (downloader.calls.count { "-o" in it } < 2 && waited++ < 50) Thread.sleep(100)
        assertEquals(2, downloader.calls.count { "-o" in it })
    }

    @Test
    fun a_list_is_saved_without_being_asked_for_song_by_song() {
        val answer = get("/api/offline/queue", post = """{"add":[{"id":"vid00000001"},{"id":"vid00000002"},{"id":"../bad"}]}""")
        assertEquals(200, answer.status)
        assertEquals(2, answer.json().getInt("queued"))
        var waited = 0
        fun saved() = get("/api/cached/batch?ids=vid00000001,vid00000002").json().getJSONObject("results")
        while (!(saved().getBoolean("vid00000001") && saved().getBoolean("vid00000002")) && waited++ < 50) Thread.sleep(100)
        assertTrue(saved().getBoolean("vid00000001"))
        assertTrue(saved().getBoolean("vid00000002"))
        assertEquals(400, get("/api/offline/queue", post = "nonsense").status)
        assertEquals(405, get("/api/offline/queue").status)
    }

    @Test
    fun a_full_cache_drops_only_the_oldest() {
        val cache = java.util.concurrent.ConcurrentHashMap<String, Pair<Long, Int>>()
        for (i in 1..5) {
            cache["k$i"] = i.toLong() to i
            cache.dropOldest(3)
        }
        assertEquals(setOf("k3", "k4", "k5"), cache.keys.toSet())
    }

    @Test
    fun searches_and_streams_with_seeking() {
        val results = get("/api/search?q=anything").json().getJSONArray("results")
        assertEquals(4, results.length())
        assertEquals("/api/stream/vid00000001", results.getJSONObject(0).getString("audioUrl"))

        val whole = get("/api/stream/vid00000001")
        assertEquals(200, whole.status)
        assertArrayEquals(tone, whole.body)

        val part = get("/api/stream/vid00000001", range = "bytes=100-199")
        assertEquals(206, part.status)
        assertEquals("bytes 100-199/5000", part.range)
        assertArrayEquals(tone.copyOfRange(100, 200), part.body)
        assertEquals(416, get("/api/stream/vid00000001", range = "bytes=9000-").status)
        val last = get("/api/stream/vid00000001", range = "bytes=-100")
        assertEquals("bytes 4900-4999/5000", last.range)
        assertArrayEquals(tone.copyOfRange(4900, 5000), last.body)
        // Several stretches at once: the whole file.
        assertEquals(200, get("/api/stream/vid00000001", range = "bytes=0-1,5-6").status)
        // Downloaded once, however many times it is read.
        assertEquals(1, downloader.calls.count { "-o" in it })
        assertEquals(400, get("/api/stream/..%2Fx").status)
    }

    @Test
    fun a_pasted_link_finds_that_one_song() {
        assertEquals("dQw4w9WgXcQ", videoId("https://youtu.be/dQw4w9WgXcQ?si=x"))
        assertEquals("dQw4w9WgXcQ", videoId("https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD1"))
        assertNull(videoId("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ"))
        assertNull(videoId("some song"))
        assertEquals("dQw4w9WgXcQ", videoId("(https://youtu.be/dQw4w9WgXcQ)."))
        val results = get("/api/search?q=" + java.net.URLEncoder.encode("https://youtu.be/AbCdEfGhIjK", "UTF-8")).json().getJSONArray("results")
        assertEquals(1, results.length())
        // The id keeps its capital letters.
        assertEquals("/api/stream/AbCdEfGhIjK", results.getJSONObject(0).getString("audioUrl"))
    }

    @Test
    fun picks_lyrics_that_fit_the_song_that_plays() {
        fun result(id: Int, title: String, artist: String, seconds: Int) = JSONObject()
            .put("id", id).put("trackName", title).put("artistName", artist).put("duration", seconds)
            .put("syncedLyrics", "[00:0$id.00]words $id")
        val song = songFrom("RickAstleyVEVO", "Rick Astley - Never Gonna Give You Up (Official Music Video)")
        assertEquals("Rick Astley", song.artist)
        assertEquals("Never Gonna Give You Up", song.title)
        val chosen = chooseLyrics(
            listOf(
                result(1, "Never Gonna Give You Up", "Rick Astley", 300),
                result(2, "Never Gonna Give You Up", "Rick Astley", 213),
                result(3, "Never Gonna Give You Up", "Barry White", 290),
            ),
            song, 212.0,
        )
        assertTrue(chosen.getBoolean("exact"))
        assertEquals("2", chosen.getJSONArray("versions").getJSONObject(0).getString("id"))
        assertEquals(2, chosen.getJSONArray("versions").length())

        val info = JSONObject("""{"language":"en","subtitles":{"en":[{"ext":"json3","url":"https://www.youtube.com/api/timedtext?v=x"}]}}""")
        assertEquals("https://www.youtube.com/api/timedtext?v=x", captionTrack(info))
        assertNull(captionTrack(JSONObject("""{"subtitles":{"en":[{"ext":"json3","url":"http://127.0.0.1/x"}]}}""")))
        val events = (0 until 8).joinToString(",") { """{"tStartMs":${61500 + it * 1000},"segs":[{"utf8":"♪ line $it ♪"}]}""" }
        assertTrue(captionsToLrc(JSONObject("""{"events":[$events]}"""))!!.startsWith("[01:01.50] line 0"))
        // A time that is not a number is left out rather than written as "NaN".
        val odd = captionsToLrc(JSONObject("""{"events":[{"tStartMs":"soon","segs":[{"utf8":"skip me"}]},$events]}"""))!!
        assertTrue(!odd.contains("NaN") && !odd.contains("skip me"))

        val served = get("/api/lyrics?artist=Band&title=Hola&duration=180").json()
        assertEquals("[00:01.00]hola", served.getString("syncedLyrics"))
        assertTrue(served.getBoolean("exact"))
        assertEquals(400, get("/api/lyrics/captions?id=../x").status)
    }

    @Test
    fun keeps_downloads_and_deletes_them() {
        assertEquals(200, get("/api/offline/download/vid00000002").status)
        assertEquals("vid00000002", get("/api/offline/list").json().getJSONArray("files").getJSONObject(0).getString("id"))
        assertTrue(get("/api/cached/batch?ids=vid00000002,vid00000003").json().getJSONObject("results").getBoolean("vid00000002"))
        assertTrue(get("/api/offline/delete/vid00000002").json().getBoolean("deleted"))
        assertEquals(0, get("/api/offline/list").json().getJSONArray("files").length())
    }

    @Test
    fun imports_playlists_from_youtube_only() {
        val url = java.net.URLEncoder.encode("https://music.youtube.com/playlist?list=PLabc", "UTF-8")
        val data = get("/api/import/playlist?url=$url").json()
        assertEquals("My Fake Mix", data.getString("name"))
        assertEquals(3, data.getJSONArray("tracks").length())
        assertNull(playlistId("https://youtube.com.evil.example/?list=abc"))
        assertNull(playlistId("file:///etc/passwd?list=abc"))
        assertEquals(400, get("/api/import/playlist?url=nonsense").status)
    }

    @Test
    fun translates_lyrics_and_archive_searches() {
        val translated = get("/api/translate", post = """{"lines":["niño","","sol"],"from":"es","to":"en"}""").json()
        assertEquals("""["NIÑO","","SOL"]""", translated.getJSONArray("lines").toString())
        assertEquals(405, get("/api/translate").status)

        val lyrics = get("/api/lyrics?artist=Band&title=Hola").json()
        assertEquals("[00:01.00]hola", lyrics.getString("syncedLyrics"))

        val track = get("/api/archive/search?q=jazz&lossless=1").json().getJSONArray("results").getJSONObject(0)
        assertEquals("https://archive.org/download/gig/d%201/b.flac", track.getString("audioUrl"))
        assertEquals("FLAC 24-bit", track.getString("quality"))
    }

    @Test
    fun knows_a_withdrawn_video_from_a_passing_fault() {
        assertTrue(isGone("ERROR: [youtube] abc: Video unavailable"))
        assertTrue(isGone("ERROR: Private video. Sign in if you've been granted access"))
        assertTrue(!isGone("Sign in to confirm you're not a bot"))
        assertTrue(!isGone("Unable to download webpage: timed out"))
        assertTrue(!isGone(null))
    }

    @Test
    fun serves_the_newest_request_first() {
        val gate = NewestFirst(1)
        val order = java.util.Collections.synchronizedList(ArrayList<String>())
        val hold = java.util.concurrent.CountDownLatch(1)
        val started = java.util.concurrent.CountDownLatch(1)
        fun start(name: String) = kotlin.concurrent.thread {
            gate.run {
                if (name == "first") {
                    started.countDown()
                    hold.await()
                }
                order.add(name)
            }
        }
        // Each is waited for by what it has done, not by how long it might take.
        fun until(ready: () -> Boolean) {
            var waited = 0
            while (!ready() && waited++ < 1000) Thread.sleep(5)
            assertTrue(ready())
        }
        val first = start("first")
        assertTrue(started.await(5, java.util.concurrent.TimeUnit.SECONDS))
        val older = start("older")
        until { gate.queued == 1 }
        val newer = start("newer")
        until { gate.queued == 2 }
        val threads = listOf(first, older, newer)
        hold.countDown()
        threads.forEach { it.join(5000) }
        assertEquals(listOf("first", "newer", "older"), order.toList())
    }

    /** Puts another server in the place of the usual one; it is stopped the same way. */
    private fun serveWith(device: DeviceMusic? = null, outside: Streams = streams) {
        server.stop()
        server = MonkeyServer(0, folder.root, { null }, downloader, device, "secret", web, outside)
        server.start()
        base = "http://127.0.0.1:${server.listeningPort}"
    }

    @Test
    fun a_redirect_to_nowhere_is_not_played_as_a_station() {
        serveWith(outside = Streams { _, _ -> Upstream(302, emptyMap(), "".byteInputStream()) })
        assertEquals(502, get("/api/discover/radio/play?id=s-1").status)
    }

    @Test
    fun says_when_the_phone_has_more_songs_than_are_listed() {
        for ((count, more) in listOf(PHONE_MOST to false, PHONE_MOST + 1 to true)) {
            serveWith(object : DeviceMusic {
                override fun scan() = List(count) { Song("$it", "t", "a", 1.0, null) }
                override fun file(id: String): MediaFile? = null
                override fun cover(id: String): ByteArray? = null
            })
            val found = get("/api/local/scan?dir=device").json()
            assertEquals(PHONE_MOST, found.getJSONArray("tracks").length())
            assertEquals(more, found.getBoolean("truncated"))
        }
    }

    @Test
    fun explains_what_only_the_computer_can_do() {
        assertEquals(409, get("/api/jam/status").status)
        assertEquals(403, get("/api/local/scan?dir=device").status)
        assertEquals(400, get("/api/concerts?artist=A").status)
    }

    @Test
    fun serves_discover_like_the_computer_does() {
        assertEquals("https://x/600x600bb.png", get("/api/discover/charts?country=us").json().getJSONArray("songs").getJSONObject(0).getString("artwork"))
        assertEquals("7", get("/api/discover/albums?artist=band").json().getJSONArray("albums").getJSONObject(0).getString("id"))
        assertEquals(61L, get("/api/discover/album?id=7").json().getJSONArray("tracks").getJSONObject(0).getLong("duration"))
        assertEquals(0, get("/api/discover/new?artist=Band").json().getJSONArray("albums").length())

        val stations = get("/api/discover/radio?tag=jazz").json().getJSONArray("stations")
        assertEquals(1, stations.length())
        assertEquals("Jazz", stations.getJSONObject(0).getString("name"))
        val live = get("/api/discover/radio/play?id=s-1")
        assertEquals("audio", String(live.body))

        assertEquals("9", get("/api/discover/podcasts?q=show").json().getJSONArray("shows").getJSONObject(0).getString("id"))
        val episodes = get("/api/discover/podcast?id=9").json().getJSONArray("episodes")
        assertEquals("g 1", episodes.getJSONObject(0).getString("guid"))
        assertTrue("stream addresses stay on the server", !episodes.getJSONObject(0).has("url"))
        val part = get("/api/discover/podcast/play?id=9&guid=g%201", range = "bytes=0-4")
        assertEquals(206, part.status)
        assertEquals("bytes 0-4/9", part.range)
        assertEquals(404, get("/api/discover/podcast/play?id=9&guid=nope").status)
        assertEquals(404, get("/api/discover/album?id=../etc").status)
        assertEquals(403, get("/api/discover/charts", cookie = null).status)
    }

    @Test
    fun reads_podcast_feeds_and_guards_outside_addresses() {
        val feed = parseFeed(
            """<?xml version="1.0"?><rss xmlns:itunes="x"><channel><title>Show</title><description>&lt;b&gt;About&lt;/b&gt;</description>
            <item><title>Old</title><guid>g1</guid><pubDate>Mon, 01 Jan 2024 10:00:00 +0000</pubDate><itunes:duration>1:02:03</itunes:duration><enclosure url="https://cdn.example/1.mp3"/></item>
            <item><title>New</title><guid>g2</guid><pubDate>Tue, 02 Jan 2024 10:00:00 +0000</pubDate><enclosure url="https://cdn.example/2.mp3"/></item>
            <item><title>No audio</title></item></channel></rss>""".toByteArray(),
        )
        assertEquals(listOf("New", "Old"), feed.episodes.map { it.title })
        assertEquals(3723L, feed.episodes[1].seconds)
        assertEquals("About", feed.description)

        for (ip in listOf("127.0.0.1", "10.0.0.1", "192.168.1.1", "169.254.1.1", "100.100.0.1", "0.0.0.0", "::1", "fd00::1")) {
            assertEquals(ip, false, isPublic(java.net.InetAddress.getByName(ip)))
        }
        // IPv6 ways of writing a private address.
        for (ip in listOf("64:ff9b::7f00:1", "2002:c0a8:101::", "fc00::1")) {
            assertEquals(ip, false, isPublic(java.net.InetAddress.getByName(ip)))
        }
        assertTrue(isPublic(java.net.InetAddress.getByName("2606:4700::1111")))
        assertTrue(isPublic(java.net.InetAddress.getByName("8.8.8.8")))
        val refused = runCatching { SafeStreams().open("http://127.0.0.1:1/x", emptyMap()) }
        assertTrue(refused.exceptionOrNull() is IllegalArgumentException)
        assertTrue(runCatching { SafeStreams().open("file:///etc/passwd", emptyMap()) }.isFailure)

        // A name that answers with a public address first and this phone next.
        var asked = 0
        val changing = SafeStreams(resolve = { listOf(java.net.InetAddress.getByName(if (asked++ == 0) "93.184.216.34" else "127.0.0.1")) })
        val rebound = runCatching { changing.open("https://rebind.example/x", emptyMap()) }
        assertEquals("Blocked address", rebound.exceptionOrNull()?.message)
        assertEquals(2, asked)
    }

    @Test
    fun tidies_video_titles() {
        assertEquals("Song", cleanTitle("Song (Official Music Video) [Official Audio]"))
        assertEquals("Band" to "Tune", splitArtist("Uploader", "Band - Tune (Lyrics)"))
        assertEquals("Band" to "Tune", splitArtist("Band - Topic", "Tune"))
    }

    @Test
    fun aSongIsHandledOneAtATimeAndThenForgotten() {
        val gates = Gates()
        val inside = java.util.concurrent.atomic.AtomicInteger()
        val most = java.util.concurrent.atomic.AtomicInteger()
        val threads = List(8) {
            Thread {
                repeat(25) {
                    gates.alone("one") {
                        most.accumulateAndGet(inside.incrementAndGet()) { a, b -> maxOf(a, b) }
                        Thread.yield()
                        inside.decrementAndGet()
                    }
                }
            }
        }
        threads.forEach { it.start() }
        threads.forEach { it.join() }
        assertEquals(1, most.get())
        assertEquals(0, gates.size)
        // A failure inside lets the name go as well.
        runCatching { gates.alone("two") { error("broken") } }
        assertEquals(0, gates.size)
    }

}
