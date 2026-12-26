package com.monkey.music

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Keeps music playing with the screen off and provides the lock screen and
 * notification controls. The sound itself comes from the web view.
 *
 * It must not ask Android for audio focus. The web view asks for it itself, and
 * pauses for calls and other players. A second request from here takes the focus
 * from the web view, which then pauses the song that was just started.
 */
class PlaybackService : Service() {
    private lateinit var session: MediaSession
    private var wakeLock: PowerManager.WakeLock? = null
    private var artwork: Bitmap? = null
    private var artworkFor = ""
    /** What the media session and the notification last showed. */
    private var described: Any? = null
    private var drawn: Any? = null
    private val main = Handler(Looper.getMainLooper())
    private var gone = false

    // Headphones pulled out: do not blast the speaker.
    private val unplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = command("pause")
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        running = true
        val channel = NotificationChannel(CHANNEL, Words.of(this).getString(R.string.channel_playback), NotificationManager.IMPORTANCE_LOW)
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        session = MediaSession(this, "Monkey").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = command("play")
                override fun onPause() = command("pause")
                override fun onSkipToNext() = command("next")
                override fun onSkipToPrevious() = command("prev")
                override fun onSeekTo(pos: Long) = command("seek:${pos / 1000.0}")
                override fun onCustomAction(action: String, extras: Bundle?) = command(action)
            })
            isActive = true
        }
        wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "monkey:playback")
            .apply { setReferenceCounted(false) }
        val noisy = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unplugged, noisy, RECEIVER_NOT_EXPORTED)
        else registerReceiver(unplugged, noisy)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        intent?.getStringExtra(COMMAND)?.let { command(it) }
        show()
        return START_NOT_STICKY
    }

    private fun command(name: String) {
        MainActivity.current?.media(name)
    }

    /** Draws the notification from the latest state the web app reported. */
    private fun show() {
        val state = now
        if (state.playing) wakeLock?.acquire(6 * 60 * 60 * 1000L) else wakeLock?.release()
        loadArtwork(state.cover)
        cover = artwork

        // The app reports every few seconds, mostly with only a new position.
        val picture = System.identityHashCode(artwork)
        val details = listOf(state.title, state.artist, state.duration, picture)
        if (details != described) {
            described = details
            session.setMetadata(
                MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, state.title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, state.artist)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, (state.duration * 1000).toLong())
                    .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork)
                    .build(),
            )
        }
        val playback = PlaybackState.Builder()
            .setActions(
                PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
                    PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO,
            )
            .setState(
                if (state.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                (state.position * 1000).toLong(), 1f,
            )
        // In the language the app is showing.
        val words = Words.of(this)
        val heart = if (state.liked) R.drawable.ic_heart else R.drawable.ic_heart_outline
        val heartWords = words.getString(if (state.liked) R.string.unlike else R.string.like)
        // Android 13 and later draws its buttons from these.
        if (state.likable) {
            playback.addCustomAction(PlaybackState.CustomAction.Builder(LIKE, heartWords, heart).build())
        }
        if (state.spoken) {
            playback
                .addCustomAction(PlaybackState.CustomAction.Builder(BACK, words.getString(R.string.back_15), android.R.drawable.ic_media_rew).build())
                .addCustomAction(PlaybackState.CustomAction.Builder(FORWARD, words.getString(R.string.forward_30), android.R.drawable.ic_media_ff).build())
        }
        session.setPlaybackState(playback.build())

        val look = listOf(state.title, state.artist, state.playing, state.spoken, state.likable, state.liked, picture, words.resources.configuration.locales[0])
        if (look == drawn) return
        drawn = look

        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val toggle =
            if (state.playing) action(android.R.drawable.ic_media_pause, words.getString(R.string.pause), "pause", 2)
            else action(android.R.drawable.ic_media_play, words.getString(R.string.play), "play", 3)
        val buttons = mutableListOf(
            action(android.R.drawable.ic_media_previous, words.getString(R.string.previous), "prev", 1),
            toggle,
            action(android.R.drawable.ic_media_next, words.getString(R.string.next), "next", 4),
        )
        if (state.spoken) {
            buttons.add(1, action(android.R.drawable.ic_media_rew, words.getString(R.string.back_15), BACK, 5))
            buttons.add(3, action(android.R.drawable.ic_media_ff, words.getString(R.string.forward_30), FORWARD, 6))
        }
        if (state.likable) buttons.add(action(heart, heartWords, LIKE, 7))
        // The small view has room for three: for spoken words, the seconds.
        val small = if (state.spoken) intArrayOf(1, 2, 3) else intArrayOf(0, 1, 2)

        val builder = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_note)
            .setContentTitle(state.title)
            .setContentText(state.artist)
            .setLargeIcon(artwork)
            .setContentIntent(open)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setOngoing(state.playing)
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(*small))
        buttons.forEach { builder.addAction(it) }
        val notification = builder.build()

        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        else startForeground(ID, notification)
        NowWidget.refresh(this, artwork)
    }

    private fun action(icon: Int, title: String, command: String, code: Int): Notification.Action {
        val intent = Intent(this, PlaybackService::class.java).putExtra(COMMAND, command)
        val pending = PendingIntent.getService(this, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, icon), title, pending).build()
    }

    private fun loadArtwork(path: String) {
        if (path == artworkFor) return
        artworkFor = path
        artwork = null
        if (!path.startsWith("/api/") && !path.startsWith("https://")) return
        val token = (application as MonkeyApp).token
        thread(isDaemon = true) {
            val picture = runCatching {
                val address = if (path.startsWith("/")) MonkeyApp.BASE + path else path
                val connection = URL(address).openConnection() as HttpURLConnection
                connection.connectTimeout = 10_000
                connection.readTimeout = 10_000
                if (path.startsWith("/")) connection.setRequestProperty("Cookie", "monkey=$token")
                connection.inputStream.use { small(it.readBytes()) }
            }.getOrNull()
            main.post {
                // Not after the service has gone: that would take the wake lock again.
                if (!gone && artworkFor == path && picture != null) {
                    artwork = picture
                    show()
                }
            }
        }
    }

    /** The picture no larger than a notification needs: some are thousands of pixels wide. */
    private fun small(data: ByteArray): Bitmap? {
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, size)
        var step = 1
        while (maxOf(size.outWidth, size.outHeight) / (step * 2) >= ART_SIZE) step *= 2
        val picture = BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply { inSampleSize = step }) ?: return null
        val longest = maxOf(picture.width, picture.height)
        if (longest <= ART_SIZE) return picture
        return Bitmap.createScaledBitmap(
            picture, maxOf(1, picture.width * ART_SIZE / longest), maxOf(1, picture.height * ART_SIZE / longest), true,
        )
    }

    override fun onDestroy() {
        gone = true
        running = false
        cover = null
        main.removeCallbacksAndMessages(null)
        unregisterReceiver(unplugged)
        wakeLock?.release()
        session.release()
        super.onDestroy()
    }

    // Swiping the app away stops the music, as other players do.
    override fun onTaskRemoved(rootIntent: Intent?) {
        stopSelf()
    }

    class NowPlaying(
        val title: String = "Monkey Music",
        val artist: String = "",
        val cover: String = "",
        val playing: Boolean = false,
        val position: Double = 0.0,
        val duration: Double = 0.0,
        /** A podcast or audiobook. */
        val spoken: Boolean = false,
        /** A song, which can be given a heart. */
        val likable: Boolean = false,
        val liked: Boolean = false,
    )

    companion object {
        private const val CHANNEL = "playback"
        private const val COMMAND = "command"
        private const val ID = 1
        private const val BACK = "skip:-15"
        private const val FORWARD = "skip:30"
        private const val LIKE = "like"
        private const val ART_SIZE = 512

        /** Whether the service is up, however many screens have come and gone. */
        @Volatile
        var running = false
            private set

        @Volatile
        var now = NowPlaying()

        /** The picture of what is playing, for the widget. */
        @Volatile
        var cover: Bitmap? = null
            private set
    }
}
