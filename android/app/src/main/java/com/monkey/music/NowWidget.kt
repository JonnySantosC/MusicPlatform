package com.monkey.music

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.widget.RemoteViews

/** The home screen widget: what is playing, with previous, play and next. */
class NowWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        refresh(context, PlaybackService.cover)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        val command = intent.getStringExtra(COMMAND) ?: return
        val app = MainActivity.current
        // If the app has been closed, the next tap opens it.
        if (app != null) app.media(command) else refresh(context, null)
    }

    companion object {
        private const val COMMAND = "widget"

        fun refresh(context: Context, cover: Bitmap?) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val ids = manager.getAppWidgetIds(ComponentName(context, NowWidget::class.java))
            if (ids.isEmpty()) return

            val running = MainActivity.current != null
            val state = if (running) PlaybackService.now else PlaybackService.NowPlaying()
            val views = RemoteViews(context.packageName, R.layout.widget_now_playing)
            views.setTextViewText(R.id.widget_title, state.title.ifEmpty { context.getString(R.string.app_name) })
            views.setTextViewText(R.id.widget_artist, if (running) state.artist else Words.of(context).getString(R.string.tap_to_open))
            val words = Words.of(context)
            views.setContentDescription(R.id.widget_prev, words.getString(R.string.previous))
            views.setContentDescription(R.id.widget_play, words.getString(R.string.play_pause))
            views.setContentDescription(R.id.widget_next, words.getString(R.string.next))
            views.setImageViewResource(
                R.id.widget_play,
                if (state.playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
            )
            if (cover != null && running) {
                // Widgets have a small size limit for pictures. Its shape is kept:
                // the widget trims what does not fit.
                val longest = maxOf(cover.width, cover.height)
                views.setImageViewBitmap(
                    R.id.widget_cover,
                    Bitmap.createScaledBitmap(cover, maxOf(1, cover.width * 128 / longest), maxOf(1, cover.height * 128 / longest), true),
                )
            } else {
                views.setImageViewResource(R.id.widget_cover, R.mipmap.ic_launcher)
            }

            val open = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_root, open)
            listOf(R.id.widget_prev to "prev", R.id.widget_play to if (state.playing) "pause" else "play", R.id.widget_next to "next")
                .forEachIndexed { index, (button, command) ->
                    val press = if (running) {
                        PendingIntent.getBroadcast(
                            context, index + 1,
                            Intent(context, NowWidget::class.java).putExtra(COMMAND, command),
                            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                        )
                    } else {
                        open
                    }
                    views.setOnClickPendingIntent(button, press)
                }
            manager.updateAppWidget(ids, views)
        }
    }
}
