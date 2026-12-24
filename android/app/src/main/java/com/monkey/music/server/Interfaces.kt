package com.monkey.music.server

import java.io.InputStream

/** Runs yt-dlp. On the phone this is youtubedl-android. */
interface Downloader {
    /** Runs yt-dlp and returns what it printed. Throws if it fails. */
    fun run(args: List<String>): String
}

/** The files the web app is made of. */
fun interface WebFiles {
    fun open(path: String): InputStream?
}

class MediaFile(val length: Long, val mime: String, val tag: String?, val open: () -> InputStream)

/** Music already stored on the phone. */
interface DeviceMusic {
    /** Null when the listener has not given permission yet. */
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
