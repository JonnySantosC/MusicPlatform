package com.monkey.music

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/**
 * The language chosen in the app, for the words Android itself shows. Until the
 * app has said, the phone's own language applies.
 */
object Words {
    private const val STORE = "words"
    private const val KEY = "language"

    private fun chosen(context: Context): String? =
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(KEY, null)

    fun choose(context: Context, language: String) {
        if (language != "en" && language != "es") return
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(KEY, language).apply()
    }

    /** The last one made, and what it was made for. */
    @Volatile
    private var made: Pair<String, Context>? = null

    fun of(context: Context): Context {
        val language = chosen(context) ?: return context
        val app = context.applicationContext
        val key = "$language ${app.resources.configuration.hashCode()}"
        made?.let { (kept, words) -> if (kept == key) return words }
        val config = Configuration(app.resources.configuration)
        config.setLocale(Locale.forLanguageTag(language))
        return app.createConfigurationContext(config).also { made = key to it }
    }

    /** The voice the DJ speaks with. */
    fun voice(context: Context): Locale =
        if ((chosen(context) ?: Locale.getDefault().language) == "es") Locale("es", "US") else Locale.US
}
