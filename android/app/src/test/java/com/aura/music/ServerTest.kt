package com.aura.music

import com.aura.music.server.AuraServer
import com.aura.music.server.SafeStreams
import com.aura.music.server.Upstream
import com.aura.music.server.isPublic
import com.aura.music.server.parseFeed
import com.aura.music.server.HttpReply
import com.aura.music.server.cleanTitle
import com.aura.music.server.playlistId
import com.aura.music.server.splitArtist
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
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
    private val web = FakeWeb { url ->
        when {
            "mymemory" in url -> {
                val text = java.net.URLDecoder.decode(url.substringAfter("q=").substringBefore("&"), "UTF-8")
                reply(JSONObject().put("responseStatus", 200).put("responseData", JSONObject().put("translatedText", text.uppercase())).toString())
            }
            "lrclib" in url && "/get?" in url -> reply("""{"syncedLyrics":"[00:01.00]hola","plainLyrics":"hola"}""")
            "lrclib" in url -> reply("[]")
            "advancedsearch" in url -> reply("""{"response":{"docs":[{"identifier":"gig","title":"Gig","creator":["Band"]}]}}""")
            "metadata" in url -> reply("""{"files":[{"name":"a.mp3","format":"VBR MP3"},{"name":"d 1/b.flac","format":"24bit Flac"}]}""")
            else -> HttpReply(404, ByteArray(0))
        }
    }
    private lateinit var server: AuraServer
    private lateinit var base: String

    @Before
    fun start() {
        val pages = mapOf("index.html" to "<title>Aura Music</title>", "assets/app.js" to "1")
        server = AuraServer(0, folder.root, { path -> pages[path]?.let { ByteArrayInputStream(it.toByteArray()) } }, downloader, null, "secret", web)
        server.start()
        base = "http://127.0.0.1:${server.listeningPort}"
    }

    @After
    fun stop() = server.stop()

    private class Got(val status: Int, val body: ByteArray, val range: String?) {
        fun json() = JSONObject(String(body))
    }

    private fun get(path: String, cookie: String? = "aura=secret", range: String? = null, post: String? = null): Got {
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
    fun serves_the_app_but_guards_the_api() {
        assertTrue(String(get("/", cookie = null).body).contains("Aura Music"))
        assertTrue(String(get("/some/page", cookie = null).body).contains("Aura Music"))
        assertEquals(404, get("/missing.js").status)
        assertEquals(404, get("/..%2F..%2Fsecret.txt").status)
        assertEquals(200, get("/api/health", cookie = null).status)
        assertEquals(403, get("/api/search?q=x", cookie = null).status)
        assertEquals(403, get("/api/search?q=x", cookie = "aura=wrong").status)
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
        // Downloaded once, however many times it is read.
        assertEquals(1, downloader.calls.count { "-o" in it })
        assertEquals(400, get("/api/stream/..%2Fx").status)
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

        val lyrics = get("/api/lyrics?artist=A&title=B").json()
        assertEquals("[00:01.00]hola", lyrics.getString("syncedLyrics"))

        val track = get("/api/archive/search?q=jazz&lossless=1").json().getJSONArray("results").getJSONObject(0)
        assertEquals("https://archive.org/download/gig/d%201/b.flac", track.getString("audioUrl"))
        assertEquals("FLAC 24-bit", track.getString("quality"))
    }

    @Test
    fun explains_what_only_the_computer_can_do() {
        assertEquals(409, get("/api/jam/status").status)
        assertEquals(403, get("/api/local/scan?dir=device").status)
        assertEquals(400, get("/api/concerts?artist=A").status)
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
        assertTrue(isPublic(java.net.InetAddress.getByName("8.8.8.8")))
        val refused = runCatching { SafeStreams().open("http://127.0.0.1:1/x", emptyMap()) }
        assertTrue(refused.exceptionOrNull() is IllegalArgumentException)
        assertTrue(runCatching { SafeStreams().open("file:///etc/passwd", emptyMap()) }.isFailure)
    }

    @Test
    fun tidies_video_titles() {
        assertEquals("Song", cleanTitle("Song (Official Music Video) [Official Audio]"))
        assertEquals("Band" to "Tune", splitArtist("Uploader", "Band - Tune (Lyrics)"))
        assertEquals("Band" to "Tune", splitArtist("Band - Topic", "Tune"))
    }
}
