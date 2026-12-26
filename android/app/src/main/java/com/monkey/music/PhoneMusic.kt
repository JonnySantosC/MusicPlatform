package com.monkey.music

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import com.monkey.music.server.DeviceMusic
import com.monkey.music.server.MediaFile
import com.monkey.music.server.PHONE_MOST
import com.monkey.music.server.Song
import java.io.ByteArrayOutputStream

/** The music files already on the phone. */
class PhoneMusic(private val context: Context) : DeviceMusic {
    val permission: String =
        if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE

    private fun allowed() = context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    private fun uri(id: String): Uri? =
        id.toLongOrNull()?.let { ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, it) }

    override fun scan(): List<Song>? {
        if (!allowed()) return null
        val columns = arrayOf(
            MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.MIME_TYPE,
        )
        val songs = ArrayList<Song>()
        context.contentResolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, columns, "${MediaStore.Audio.Media.IS_MUSIC} != 0", null,
            "${MediaStore.Audio.Media.TITLE} COLLATE NOCASE",
        )?.use { cursor ->
            while (songs.size <= PHONE_MOST && cursor.moveToNext()) {
                val mime = cursor.getString(4).orEmpty()
                songs.add(
                    Song(
                        id = cursor.getLong(0).toString(),
                        title = cursor.getString(1) ?: "Untitled",
                        artist = cursor.getString(2)?.takeUnless { it == "<unknown>" } ?: "Local File",
                        seconds = cursor.getLong(3) / 1000.0,
                        quality = if (mime.endsWith("flac")) "FLAC" else if (mime.endsWith("wav")) "WAV" else null,
                    ),
                )
            }
        }
        return songs
    }

    override fun file(id: String): MediaFile? {
        val source = uri(id)?.takeIf { allowed() } ?: return null
        return runCatching {
            val resolver = context.contentResolver
            val length = resolver.openAssetFileDescriptor(source, "r")!!.use { it.length }
            MediaFile(length, resolver.getType(source) ?: "audio/mpeg", null) { resolver.openInputStream(source)!! }
        }.getOrNull()
    }

    private fun embedded(source: Uri): ByteArray? = runCatching {
        val reader = MediaMetadataRetriever()
        try {
            reader.setDataSource(context, source)
            val data = reader.embeddedPicture ?: return@runCatching null
            val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(data, 0, data.size, size)
            var step = 1
            while (maxOf(size.outWidth, size.outHeight) / (step * 2) >= 300) step *= 2
            val picture = BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply { inSampleSize = step }) ?: return@runCatching null
            ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
        } finally {
            reader.release()
        }
    }.getOrNull()

    override fun cover(id: String): ByteArray? {
        val source = uri(id)?.takeIf { allowed() } ?: return null
        if (Build.VERSION.SDK_INT < 29) return embedded(source)
        return runCatching {
            val picture = context.contentResolver.loadThumbnail(source, Size(300, 300), null)
            ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
        }.getOrNull()
    }
}
