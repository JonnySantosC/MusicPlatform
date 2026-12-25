package com.monkey.music

import android.content.ContentValues
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import android.util.Log
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONObject
import java.io.File

/** What the web app can ask Android to do. Only Monkey Music's own page is ever loaded. */
class Bridge(private val activity: MainActivity) {
    private var voice: TextToSpeech? = null

    @JavascriptInterface
    fun log(message: String) {
        Log.i("Monkey", message.take(500))
    }

    @JavascriptInterface
    fun bottomInset(): Int = activity.bottomInset

    @JavascriptInterface
    fun voiceSearch(language: String) {
        activity.runOnUiThread { activity.listen(language.take(20)) }
    }

    @JavascriptInterface
    fun isMetered(): Boolean =
        activity.getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered == true

    @JavascriptInterface
    fun isOnline(): Boolean {
        val network = activity.getSystemService(ConnectivityManager::class.java) ?: return true
        return network.getNetworkCapabilities(network.activeNetwork)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    }

    @JavascriptInterface
    fun updateNowPlaying(json: String) {
        val data = runCatching { JSONObject(json) }.getOrNull() ?: return
        PlaybackService.now = PlaybackService.NowPlaying(
            title = data.optString("title"),
            artist = data.optString("artist"),
            cover = data.optString("cover"),
            playing = data.optBoolean("playing"),
            position = data.optDouble("position", 0.0),
            duration = data.optDouble("duration", 0.0),
            spoken = data.optBoolean("spoken"),
        )
        activity.runOnUiThread {
            val intent = Intent(activity, PlaybackService::class.java)
            // Start only from a playing state: Android forbids it from the background otherwise.
            runCatching {
                if (PlaybackService.now.playing) activity.startForegroundService(intent) else if (PlaybackService.running) activity.startService(intent)
            }
        }
    }

    /** The app tells Android which language it is showing. */
    @JavascriptInterface
    fun setLanguage(language: String) {
        Words.choose(activity.applicationContext, language)
        activity.runOnUiThread { NowWidget.refresh(activity.applicationContext, null) }
    }

    @JavascriptInterface
    fun speak(text: String) {
        activity.runOnUiThread {
            val engine = voice
            if (engine != null) {
                engine.language = Words.voice(activity)
                engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "dj")
                return@runOnUiThread
            }
            voice = TextToSpeech(activity.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    // The page turns the music back up when the line is over.
                    voice?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) = activity.spoken()

                        @Deprecated("Still required by the class")
                        override fun onError(utteranceId: String?) = activity.spoken()
                    })
                    voice?.language = Words.voice(activity)
                    voice?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "dj")
                }
            }
        }
    }

    @JavascriptInterface
    fun stopSpeaking() {
        voice?.stop()
    }

    @JavascriptInterface
    fun requestMusicPermission() {
        activity.runOnUiThread { activity.askForMusic() }
    }

    /** Opens Android's share sheet, so a Blend code can be sent in a message. */
    @JavascriptInterface
    fun shareText(text: String) {
        activity.runOnUiThread {
            val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text.take(200_000))
            runCatching { activity.startActivity(Intent.createChooser(send, null)) }
        }
    }

    /** Keeps the screen on in full screen and car mode. */
    @JavascriptInterface
    fun keepAwake(on: Boolean) {
        activity.runOnUiThread {
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    /** Saves a backup or picture to the Downloads folder. */
    @JavascriptInterface
    fun saveFile(name: String, mime: String, base64: String): Boolean {
        val safe = name.replace(Regex("[^A-Za-z0-9._ -]"), "_").take(80)
        val saved = runCatching {
            val data = Base64.decode(base64, Base64.DEFAULT)
            if (Build.VERSION.SDK_INT >= 29) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safe)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                }
                val resolver = activity.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)!!
                resolver.openOutputStream(uri)!!.use { it.write(data) }
            } else {
                val folder = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)!!
                File(folder, safe).writeBytes(data)
            }
        }.isSuccess
        activity.runOnUiThread {
            val words = Words.of(activity)
            val message = if (saved) words.getString(R.string.saved_to_downloads, safe) else words.getString(R.string.could_not_save)
            Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
        }
        return saved
    }

    fun close() {
        voice?.shutdown()
        voice = null
    }
}
