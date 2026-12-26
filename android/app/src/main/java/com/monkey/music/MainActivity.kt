package com.monkey.music

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONObject
import kotlin.math.roundToInt

/** One screen: the web app, served by the server inside this app. */
class MainActivity : Activity() {
    private var web: WebView? = null
    private lateinit var bridge: Bridge
    private var picking: ValueCallback<Array<Uri>>? = null
    private var shared: String? = null
    private var page: String? = null
    private var loaded = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = this
        // The side buttons set the music's loudness here, also while it is paused:
        // the app has no volume bar of its own.
        volumeControlStream = AudioManager.STREAM_MUSIC
        val app = application as MonkeyApp
        try {
            app.server
        } catch (e: Exception) {
            Log.e("Monkey", "server failed", e)
            setContentView(TextView(this).apply {
                text = Words.of(this@MainActivity).getString(R.string.could_not_start)
                setPadding(48, 96, 48, 48)
            })
            return
        }

        // Only a fresh start: a restored screen has already played what was shared.
        if (savedInstanceState == null) {
            takeShared(intent)
            takeShortcut(intent)
        } else {
            // What was still waiting for the page when the screen was built again.
            shared = savedInstanceState.getString(SAVED_SHARED)
            page = savedInstanceState.getString(SAVED_PAGE)
        }

        bridge = Bridge(this)
        val view = WebView(this)
        web = view
        view.setBackgroundColor(getColor(R.color.monkey_background))
        // No bar or glow drawn by Android itself over the app.
        view.isVerticalScrollBarEnabled = false
        view.isHorizontalScrollBarEnabled = false
        view.overScrollMode = View.OVER_SCROLL_NEVER
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
        }
        // Keep playing when the app is in the background.
        view.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        view.addJavascriptInterface(bridge, "MonkeyAndroid")

        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                // Only Monkey Music's own server may run inside the app: the page can
                // ask Android to do things, and another app could serve a page
                // on this phone too.
                if (url.scheme == "http" && url.host == "127.0.0.1" && url.port == MonkeyApp.PORT) return false
                open(url)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                Log.i("Monkey", "PAGE_LOADED")
                loaded = true
                deliverShared()
                deliverShortcut()
                if (BuildConfig.DEBUG && intent.getBooleanExtra("selftest", false)) {
                    // The page's code can still be starting: wait until the test is there.
                    view.evaluateJavascript(
                        "(function wait() { window.monkeySelfTest ? window.monkeySelfTest() : setTimeout(wait, 1000) })()", null,
                    )
                }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                web = null
                // onDestroy no longer sees it: its memory is given back here.
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                recreate()
                return true
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w("Monkey", "js: ${message.message()}")
                return true
            }

            // "Import backup" opens the phone's file picker.
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                picking?.onReceiveValue(null)
                picking = callback
                return try {
                    startActivityForResult(params.createIntent().setType("*/*"), PICK_FILE)
                    true
                } catch (_: ActivityNotFoundException) {
                    picking = null
                    false
                }
            }
        }

        val frame = FrameLayout(this)
        frame.addView(view, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        // The page reaches the bottom edge of the screen, so its bottom bar has no
        // strip of Android's under it; the page is told how much room the
        // navigation bar takes. The status bar, notch sides and keyboard are kept clear here.
        frame.setBackgroundColor(getColor(R.color.monkey_background))
        if (Build.VERSION.SDK_INT >= 30) {
            @Suppress("DEPRECATION")
            window.run {
                setDecorFitsSystemWindows(false)
                statusBarColor = Color.TRANSPARENT
                navigationBarColor = Color.TRANSPARENT
                // No grey veil behind three-button navigation.
                isNavigationBarContrastEnforced = false
            }
            frame.setOnApplyWindowInsetsListener { v, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                val keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom
                v.setPadding(bars.left, bars.top, bars.right, keyboard)
                setBottomInset(if (keyboard > 0) 0 else (bars.bottom / resources.displayMetrics.density).roundToInt())
                WindowInsets.CONSUMED
            }
        }
        setContentView(frame)

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setCookie(MonkeyApp.BASE, "monkey=${app.token}; Path=/; SameSite=Strict")
        }
        view.loadUrl("${MonkeyApp.BASE}/index.html")

        // Asked once: the music's own controls show without it.
        val prefs = getSharedPreferences("monkey", MODE_PRIVATE)
        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("askedNotifications", false) &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            prefs.edit().putBoolean("askedNotifications", true).apply()
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), ASK_NOTIFICATIONS)
        }
    }

    /** Room the navigation bar takes at the bottom, in the page's pixels. */
    @Volatile
    var bottomInset = 0
        private set

    private fun setBottomInset(px: Int) {
        bottomInset = px
        web?.evaluateJavascript("window.monkeyInsets && window.monkeyInsets($px)", null)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        // Android's saved state has little room: a huge paste is let go.
        shared?.takeIf { it.length <= 50_000 }?.let { outState.putString(SAVED_SHARED, it) }
        page?.let { outState.putString(SAVED_PAGE, it) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeShared(intent)
        takeShortcut(intent)
        if (loaded) {
            deliverShared()
            deliverShortcut()
        }
    }

    private fun takeShortcut(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "monkey" || data.host != "go") return
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        page = data.lastPathSegment?.takeIf { it in SHORTCUT_PAGES }
    }

    private fun deliverShortcut() {
        val to = page ?: return
        page = null
        web?.evaluateJavascript(
            "(function wait(p) { window.monkeyGo ? window.monkeyGo(p) : setTimeout(function () { wait(p) }, 500) })(${JSONObject.quote(to)})", null,
        )
    }

    private fun takeShared(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        // Opening the app again from the recent list must not replay it.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.take(200_000)
    }

    private fun deliverShared() {
        val text = shared ?: return
        shared = null
        // The page's code can still be starting: wait until it is listening.
        web?.evaluateJavascript(
            "(function wait(t) { window.monkeyShare ? window.monkeyShare(t) : setTimeout(function () { wait(t) }, 500) })(${JSONObject.quote(text)})", null,
        )
    }

    /** A button press from the lock screen, notification or headset. */
    fun media(command: String) {
        runOnUiThread { web?.evaluateJavascript("window.monkeyMedia && window.monkeyMedia(${JSONObject.quote(command)})", null) }
    }

    /** The phone's own voice box: it asks for the microphone itself. */
    fun listen(language: String) {
        val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        try {
            startActivityForResult(ask, LISTEN)
        } catch (_: ActivityNotFoundException) {
            heard(null)
        }
    }

    /** The phone's voice finished a line. */
    fun spoken() {
        runOnUiThread { web?.evaluateJavascript("window.monkeySpoke && window.monkeySpoke()", null) }
    }

    private fun heard(text: String?) {
        val value = if (text == null) "null" else JSONObject.quote(text.take(200))
        web?.evaluateJavascript("window.monkeyHeard && window.monkeyHeard($value)", null)
    }

    fun askForMusic() {
        requestPermissions(arrayOf((application as MonkeyApp).device.permission), ASK_MUSIC)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        if (requestCode == ASK_MUSIC) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            web?.evaluateJavascript("window.monkeyMusicPermission && window.monkeyMusicPermission($granted)", null)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == LISTEN) {
            heard(data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() ?: "")
        }
        if (requestCode == PICK_FILE) {
            picking?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
            picking = null
        }
    }

    private fun open(url: Uri) {
        if (url.scheme != "https" && url.scheme != "http") return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, url))
        } catch (_: ActivityNotFoundException) {
            Log.w("Monkey", "nothing can open $url")
        }
    }

    // Back closes what is open inside the app; at the top it leaves the music playing.
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val view = web ?: return super.onBackPressed()
        view.evaluateJavascript("window.monkeyBack ? window.monkeyBack() : false") { handled ->
            if (handled != "true") moveTaskToBack(true)
        }
    }

    override fun onDestroy() {
        if (current === this) {
            current = null
            // The sound lives in this screen's page: without it the notification's
            // buttons would do nothing.
            stopService(Intent(this, PlaybackService::class.java))
        }
        // The page is still waiting for a file that was never picked.
        picking?.onReceiveValue(null)
        picking = null
        if (::bridge.isInitialized) bridge.close()
        web?.destroy()
        web = null
        NowWidget.refresh(applicationContext, null)
        super.onDestroy()
    }

    companion object {
        private const val SAVED_SHARED = "shared"
        private const val SAVED_PAGE = "page"
        private const val PICK_FILE = 1
        private const val ASK_NOTIFICATIONS = 2
        private const val ASK_MUSIC = 3
        private const val LISTEN = 4
        private val SHORTCUT_PAGES = setOf("search", "liked", "playlists", "discover")

        var current: MainActivity? = null
            private set
    }
}
