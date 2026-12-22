package com.aura.music

import android.content.Context
import android.util.Log
import com.aura.music.server.Downloader
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import kotlin.concurrent.thread

/** yt-dlp running inside the app, through youtubedl-android. */
class YtDlp(private val context: Context) : Downloader {
    private val ready by lazy {
        YoutubeDL.getInstance().init(context)
        Log.i(TAG, "YTDLP_READY ${YoutubeDL.getInstance().version(context) ?: "bundled"}")
        update()
        true
    }

    override fun run(args: List<String>): String {
        check(ready)
        val request = YoutubeDLRequest(emptyList<String>())
        request.addCommands(args)
        return YoutubeDL.getInstance().execute(request).out
    }

    /** YouTube changes often, so fetch a newer yt-dlp once a week. */
    private fun update() {
        val prefs = context.getSharedPreferences("aura", Context.MODE_PRIVATE)
        if (System.currentTimeMillis() - prefs.getLong("updated", 0) < WEEK) return
        thread(isDaemon = true) {
            runCatching { YoutubeDL.getInstance().updateYoutubeDL(context, YoutubeDL.UpdateChannel.STABLE) }
                .onSuccess { prefs.edit().putLong("updated", System.currentTimeMillis()).apply() }
                .onFailure { Log.w(TAG, "yt-dlp update failed: $it") }
        }
    }

    private companion object {
        const val TAG = "Aura"
        const val WEEK = 7L * 24 * 60 * 60 * 1000
    }
}
