package com.monkey.music

import com.monkey.music.server.Downloader
import com.monkey.music.server.HttpReply
import com.monkey.music.server.Web
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Stands in for yt-dlp: four songs, and "downloads" that are a short tone. */
class FakeDownloader(private val tone: ByteArray = ByteArray(4000) { (it % 251).toByte() }) : Downloader {
    // Written by the server's threads and read by the test's.
    val calls = java.util.concurrent.CopyOnWriteArrayList<List<String>>()

    /** Set to make a song arrive in two halves, the second once this opens. */
    @Volatile var gate: CountDownLatch? = null
    /** With [gate]: the download fails instead of finishing. */
    @Volatile var fails = false

    // Not synchronized: a download held half way must not hold up everything else.
    override fun run(args: List<String>, onLine: (String) -> Unit): String {
        val held = gate
        if (held == null || "--print" !in args) return run(args).also { it.lineSequence().forEach(onLine) }
        calls.add(args)
        val file = File(args[args.indexOf("-o") + 1].replace("%(ext)s", "webm"))
        val part = File(file.path + ".part")
        part.writeBytes(tone.copyOf(tone.size / 2))
        onLine("MONKEY ${tone.size} webm https\n")
        held.await(10, TimeUnit.SECONDS)
        if (fails) throw IllegalStateException("network gone")
        part.appendBytes(tone.copyOfRange(tone.size / 2, tone.size))
        part.renameTo(file)
        return ""
    }

    @Synchronized
    override fun run(args: List<String>): String {
        calls.add(args)
        val linked = args.firstOrNull { it.contains("watch?v=") }
        if ("%(.{chapters})j" in args) {
            return if (linked!!.endsWith("none0000000")) "{}" else
                """{"chapters": [{"start_time": 600.5, "end_time": 900, "title": "Song two"}, {"start_time": 0, "title": "Intro"}]}""" + "\n"
        }
        if (args.contains("--dump-single-json") && linked != null) {
            return JSONObject().put("id", linked.substringAfter("v=")).put("title", "Linked Song").put("uploader", "Fake Artist 1").toString()
        }
        if (args.contains("--dump-single-json")) {
            val list = if (args.any { it.contains("playlist?list=") }) listOf(4, 5, 6) else listOf(1, 2, 3, 4)
            val entries = list.map {
                JSONObject().put("id", "vid0000000$it").put("title", "Fake Song $it").put("uploader", "Fake Artist ${it % 3}").put("duration", 25)
            }
            return JSONObject().put("title", "My Fake Mix").put("entries", JSONArray(entries)).toString()
        }
        val format = args.getOrElse(args.indexOf("-f") + 1) { "" }
        File(args[args.indexOf("-o") + 1].replace("%(ext)s", if (format.startsWith("bestvideo")) "mp4" else "webm")).writeBytes(tone)
        return ""
    }
}

class FakeWeb(private val answer: (String) -> HttpReply = { HttpReply(404, ByteArray(0)) }) : Web {
    val asked = java.util.concurrent.CopyOnWriteArrayList<String>()

    @Synchronized
    override fun get(url: String, headers: Map<String, String>): HttpReply {
        asked.add(url)
        return answer(url)
    }
}

fun reply(json: String) = HttpReply(200, json.toByteArray())
