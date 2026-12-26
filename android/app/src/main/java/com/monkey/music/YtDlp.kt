package com.monkey.music

import android.content.Context
import android.util.Log
import com.monkey.music.server.Downloader
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.locks.ReentrantReadWriteLock
import kotlin.concurrent.read
import kotlin.concurrent.thread
import kotlin.concurrent.write

/** yt-dlp running inside the app, through youtubedl-android. */
class YtDlp(private val context: Context) : Downloader {
    // An update replaces the yt-dlp file, so it must not overlap a run.
    private val files = ReentrantReadWriteLock()
    private val updating = AtomicBoolean(false)
    @Volatile private var lastRun = 0L

    private val ready by lazy {
        YoutubeDL.getInstance().init(context)
        Log.i(TAG, "YTDLP_READY ${YoutubeDL.getInstance().version(context) ?: "bundled"}")
        true
    }

    override fun run(args: List<String>): String = run(args) {}

    override fun run(args: List<String>, onLine: (String) -> Unit): String {
        check(ready)
        val request = YoutubeDLRequest(emptyList<String>())
        // Settings files lying around must not change what yt-dlp does.
        request.addCommands(listOf("--ignore-config") + args)
        val started = System.currentTimeMillis()
        Log.i(TAG, "yt-dlp run")
        try {
            return files.read { YoutubeDL.getInstance().execute(request, null) { _, _, line -> onLine(line) }.out }
        } finally {
            Log.i(TAG, "yt-dlp done in ${System.currentTimeMillis() - started} ms")
            lastRun = System.currentTimeMillis()
            // Afterwards, so the first search is not kept waiting.
            update()
        }
    }

    /** YouTube changes often, so fetch a newer yt-dlp once a week. */
    private fun update() {
        val prefs = context.getSharedPreferences("monkey", Context.MODE_PRIVATE)
        if (System.currentTimeMillis() - prefs.getLong("updated", 0) < WEEK) return
        if (!updating.compareAndSet(false, true)) return // once per app start
        thread(isDaemon = true) {
            // Fetching the new one keeps every other run waiting, so it is left
            // until nothing has been searched or fetched for a while.
            while (System.currentTimeMillis() - lastRun < QUIET) Thread.sleep(QUIET / 4)
            runCatching { files.write { YoutubeDL.getInstance().updateYoutubeDL(context, YoutubeDL.UpdateChannel.STABLE) } }
                .onSuccess {
                    prefs.edit().putLong("updated", System.currentTimeMillis()).apply()
                    Log.i(TAG, "YTDLP_UPDATED ${YoutubeDL.getInstance().version(context)}")
                }
                .onFailure { Log.w(TAG, "yt-dlp update failed: $it") }
        }
    }

    private companion object {
        const val TAG = "Monkey"
        const val WEEK = 7L * 24 * 60 * 60 * 1000
        const val QUIET = 60_000L
    }
}
