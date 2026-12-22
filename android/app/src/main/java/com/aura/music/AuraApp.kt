package com.aura.music

import android.app.Application
import com.aura.music.server.AuraServer
import com.aura.music.server.WebFiles
import java.security.SecureRandom

/** Keeps the built-in server running for as long as the app's process lives. */
class AuraApp : Application() {
    val token: String by lazy {
        val prefs = getSharedPreferences("aura", MODE_PRIVATE)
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
    val server: AuraServer by lazy {
        val web = WebFiles { path -> runCatching { assets.open("www/$path") }.getOrNull() }
        AuraServer(PORT, filesDir, web, downloader, device, token).apply { start(60_000, true) }
    }

    companion object {
        const val PORT = 47821
        const val BASE = "http://127.0.0.1:$PORT"
    }
}
