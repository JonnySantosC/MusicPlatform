package com.monkey.music

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Stays in the foreground while songs are being saved. Without it Android
 * freezes the app soon after the screen locks or another app is opened, and the
 * downloads stop with it.
 */
class DownloadService : Service() {
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val channel = NotificationChannel(CHANNEL, Words.of(this).getString(R.string.channel_downloads), NotificationManager.IMPORTANCE_LOW)
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "monkey:downloads")
            .apply { setReferenceCounted(false) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val left = intent?.getIntExtra(LEFT, 0) ?: 0
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(Words.of(this).getString(R.string.downloading_songs, left))
            .setContentIntent(open)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else startForeground(ID, notification)
        // Each song renews it; a stuck one cannot keep the phone awake for ever.
        if (left > 0) wakeLock?.acquire(10 * 60_000L) else stopSelf()
        return START_NOT_STICKY
    }

    // Android allows this kind of work a few hours a day, then asks it to end.
    override fun onTimeout(startId: Int, fgsType: Int) = stopSelf()

    override fun onDestroy() {
        wakeLock?.takeIf { it.isHeld }?.release()
        requested = false
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "downloads"
        private const val LEFT = "left"
        private const val ID = 2

        /** Asked to start and not yet gone: only then is there anything to tell to stop. */
        @Volatile private var requested = false

        fun report(context: Context, left: Int) {
            if (left <= 0 && !requested) return
            val intent = Intent(context, DownloadService::class.java).putExtra(LEFT, left)
            // Android refuses a start from the background: the downloads then
            // simply carry on for as long as it lets the app run.
            runCatching {
                if (requested) context.startService(intent) else context.startForegroundService(intent)
                requested = true
            }
        }
    }
}
