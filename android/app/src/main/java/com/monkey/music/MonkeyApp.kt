package com.monkey.music

import android.app.Application
import com.monkey.music.server.MonkeyServer
import com.monkey.music.server.WebFiles
import java.security.SecureRandom

/** Keeps the built-in server running for as long as the app's process lives. */
class MonkeyApp : Application() {
    val token: String by lazy {
        val prefs = getSharedPreferences("monkey", MODE_PRIVATE)
        prefs.getString("token", null) ?: ByteArray(24).also { SecureRandom().nextBytes(it) }
            .joinToString("") { "%02x".format(it) }
            .also { prefs.edit().putString("token", it).apply() }
    }

    val downloader by lazy { YtDlp(this) }
    val device by lazy { PhoneMusic(this) }

    /**
     * The port never changes: the web view keeps your library under this
     * address, so a different one would look like an empty app.
     */
    val server: MonkeyServer by lazy {
        val web = WebFiles { path -> runCatching { assets.open("www/$path") }.getOrNull() }
        MonkeyServer(PORT, filesDir, web, downloader, device, token, onSaving = { left -> DownloadService.report(this, left) })
            .apply { start(60_000, true) }
    }

    companion object {
        const val PORT = 47821
        const val BASE = "http://127.0.0.1:$PORT"
    }
}
