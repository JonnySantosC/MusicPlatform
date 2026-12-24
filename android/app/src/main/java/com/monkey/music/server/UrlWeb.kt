package com.monkey.music.server

import java.net.HttpURLConnection
import java.net.URL

class UrlWeb(private val timeoutMs: Int = 12_000) : Web {
    override fun get(url: String, headers: Map<String, String>): HttpReply {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            // A caption file is where YouTube said it is, or not read at all.
            connection.instanceFollowRedirects = !url.startsWith("https://www.youtube.com/")
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            connection.setRequestProperty("User-Agent", USER_AGENT)
            headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
            val status = connection.responseCode
            check(status !in 300..399) { "Unexpected redirect" }
            val stream = if (status < 400) connection.inputStream else connection.errorStream
            return HttpReply(status, stream?.use { it.readBytes() } ?: ByteArray(0))
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val USER_AGENT = "MonkeyMusic/1.0 (personal music player)"
    }
}
