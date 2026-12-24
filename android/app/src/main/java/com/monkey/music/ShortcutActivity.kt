package com.monkey.music

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Where the icon's shortcuts land. Android starts a shortcut by clearing the
 * task it opens in, which would take the player, and the music, with it. So
 * they open this empty screen, which only passes the page on to the app.
 */
class ShortcutActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(Intent(this, MainActivity::class.java).setData(intent.data).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }
}
