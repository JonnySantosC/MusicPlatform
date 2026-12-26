package com.monkey.music.server

import org.json.JSONArray
import org.json.JSONObject

// Where the parts of a long video or a podcast episode begin, read the same way
// as on the computer (server/chapters.mjs).

class Part(val time: Double, val title: String)

private const val MOST_PARTS = 300

/** Only usable ones, in order, each moment once. */
fun tidyParts(list: List<Part>): List<Part> {
    val seen = HashSet<Long>()
    return list.map { Part(it.time, it.title.replace(Regex("\\s+"), " ").trim().take(200)) }
        .filter { it.time.isFinite() && it.time >= 0 && it.title.isNotEmpty() }
        .sortedBy { it.time }
        .filter { seen.add(it.time.toLong()) }
        .take(MOST_PARTS)
}

fun partsJson(list: List<Part>) = JSONArray(list.map { JSONObject().put("time", it.time).put("title", it.title) })

private fun JSONArray?.parts() = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

/** As yt-dlp prints them with --print "%(.{chapters})j". One part alone is no use. */
fun videoParts(printed: JSONObject): List<Part> {
    val list = tidyParts(printed.optJSONArray("chapters").parts().map { Part(it.optDouble("start_time", Double.NaN), it.optString("title")) })
    return if (list.size > 1) list else emptyList()
}

/** A podcast:chapters file (Podcasting 2.0). */
fun fileParts(data: JSONObject): List<Part> = tidyParts(
    data.optJSONArray("chapters").parts()
        .filter { !it.has("toc") || it.optBoolean("toc", true) }
        .map { Part(it.optDouble("startTime", Double.NaN), it.optString("title")) },
)

/** "1:02:03.5", "62:03" or "3723" in seconds, or NaN. */
fun clock(value: String): Double {
    val parts = value.trim().split(":")
    if (parts.size > 3) return Double.NaN
    return parts.fold(0.0) { total, part -> total * 60 + (part.toDoubleOrNull() ?: return Double.NaN) }
}

private val ENTITIES = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ", "ndash" to "–", "mdash" to "—")

/** Show notes as plain text with their lines kept. */
fun textLines(html: String): String = html.take(50_000)
    .replace(Regex("<\\s*(?:br|/p|/li|/div|/h\\d|/tr)\\b[^>]*>", RegexOption.IGNORE_CASE), "\n")
    .replace(Regex("<[^>]*>"), " ")
    .replace(Regex("&(#\\d+|#x[\\da-f]+|amp|lt|gt|quot|apos|nbsp|ndash|mdash);", RegexOption.IGNORE_CASE)) { found ->
        val name = found.groupValues[1]
        if (!name.startsWith("#")) {
            ENTITIES[name.lowercase()] ?: found.value
        } else {
            val code = if (name[1].lowercaseChar() == 'x') name.drop(2).toIntOrNull(16) else name.drop(1).toIntOrNull()
            if (code != null && code <= 0x10ffff) String(Character.toChars(code)) else found.value
        }
    }
    .replace('\u00a0', ' ')

private const val STAMP = "((?:\\d{1,2}:)?\\d{1,3}:[0-5]\\d)"

// "0:00 Intro", "[12:34] - Topic", "(1:02:03) Topic"
private val BEFORE = Regex("^[\\[(]?$STAMP[\\])]?(?:\\s*[-–—:|.]\\s*|\\s+)(.+)$")

// "Topic (12:34)", "Topic - 12:34"
private val AFTER = Regex("^(.+?)\\s*(?:\\s[-–—|]\\s*|[\\[(])$STAMP[\\])]?$")

/**
 * Times written in a description, one to a line. The longest run of rising
 * times is taken, so a time of day elsewhere does not spoil the list.
 */
fun writtenParts(text: String): List<Part> {
    var best = mutableListOf<Part>()
    var run = mutableListOf<Part>()
    for (raw in text.split("\n")) {
        val line = raw.replace(Regex("^[\\s\\-–—•*·▶►→]+"), "").trim()
        val first = BEFORE.find(line)
        val last = if (first == null) AFTER.find(line) else null
        val stamp = first?.groupValues?.get(1) ?: last?.groupValues?.get(2) ?: continue
        val title = (first?.groupValues?.get(2) ?: last!!.groupValues[1]).replace(Regex("^[\\s\\-–—:|.]+|[\\s\\-–—:|]+$"), "")
        val time = clock(stamp)
        if (run.isNotEmpty() && time <= run.last().time) run = mutableListOf()
        run.add(Part(time, title))
        if (run.size > best.size) best = run
    }
    return if (best.size >= 3 && best.first().time <= 600) tidyParts(best) else emptyList()
}
