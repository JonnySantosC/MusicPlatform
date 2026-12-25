package com.monkey.music.server

import java.io.InputStream

/** Makes room in a full cache by dropping what was put in longest ago, and only that. */
fun <V> MutableMap<String, Pair<Long, V>>.dropOldest(most: Int) {
    while (size > most) {
        val oldest = entries.minByOrNull { it.value.first } ?: return
        remove(oldest.key)
    }
}

/** Runs yt-dlp. On the phone this is youtubedl-android. */
interface Downloader {
    /** Runs yt-dlp and returns what it printed. Throws if it fails. */
    fun run(args: List<String>): String

    /** As [run], handing over each printed line as soon as it is there. */
    fun run(args: List<String>, onLine: (String) -> Unit): String = run(args).also { it.lineSequence().forEach(onLine) }
}

/** The files the web app is made of. */
fun interface WebFiles {
    fun open(path: String): InputStream?
}

class MediaFile(val length: Long, val mime: String, val tag: String?, val open: () -> InputStream)

/** The most songs of the phone's own that are listed. */
const val PHONE_MOST = 3000

/** Music already stored on the phone. */
interface DeviceMusic {
    /** Null when the listener has not given permission yet. One more than PHONE_MOST tells of more. */
    fun scan(): List<Song>?
    fun file(id: String): MediaFile?
    fun cover(id: String): ByteArray?
}

class Song(val id: String, val title: String, val artist: String, val seconds: Double, val quality: String?)

class HttpReply(val status: Int, val body: ByteArray) {
    fun text() = String(body, Charsets.UTF_8)
}

/** Requests to the music services; replaced in tests. */
fun interface Web {
    fun get(url: String, headers: Map<String, String>): HttpReply
}
