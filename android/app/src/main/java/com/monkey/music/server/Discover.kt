// Charts, albums, radio and podcasts, as server/discover.mjs on the computer.
package com.monkey.music.server

import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import org.w3c.dom.Element
import java.io.InputStream
import java.net.InetAddress
import java.net.Proxy
import java.net.URL
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.xml.parsers.DocumentBuilderFactory

class Upstream(
    val status: Int,
    val headers: Map<String, String>,
    val body: InputStream,
)

/** Opens a long-running download, such as a radio stream. */
fun interface Streams {
    fun open(url: String, headers: Map<String, String>): Upstream
}

fun isPublic(address: InetAddress): Boolean {
    if (address.isLoopbackAddress || address.isAnyLocalAddress || address.isLinkLocalAddress ||
        address.isSiteLocalAddress || address.isMulticastAddress
    ) return false
    val b = address.address.map { it.toInt() and 0xff }
    // Home networks, this phone, and the ranges set aside for examples and tests.
    fun v4(first: Int, second: Int, third: Int) = !(
        first == 0 || first == 10 || first == 127 || first >= 224 || (first == 100 && second in 64..127) ||
            (first == 169 && second == 254) || (first == 172 && second in 16..31) || (first == 192 && second == 168) ||
            (first == 192 && second == 0 && (third == 0 || third == 2)) || (first == 198 && second in 18..19) ||
            (first == 198 && second == 51 && third == 100) || (first == 203 && second == 0 && third == 113)
        )
    if (b.size == 4) return v4(b[0], b[1], b[2])
    // IPv4 reached through NAT64 (64:ff9b::/96).
    if (b[0] == 0 && b[1] == 0x64 && b[2] == 0xff && b[3] == 0x9b && (4..11).all { b[it] == 0 }) return v4(b[12], b[13], b[14])
    // Otherwise only ordinary internet addresses, less tunnels and examples.
    if (b[0] and 0xe0 != 0x20) return false
    if (b[0] == 0x20 && b[1] == 0x02) return v4(b[2], b[3], b[4])
    return !(b[0] == 0x20 && b[1] == 0x01 && ((b[2] == 0 && b[3] == 0) || (b[2] == 0x0d && b[3] == 0xb8)))
}

/** Android only lets the app talk plain HTTP to itself. */
private fun secure(url: URL) =
    if (url.protocol == "http") URL("https", url.host, if (url.port == 80) -1 else url.port, url.file) else url

/** Never lets an outside address lead back into this phone or the home network. */
class SafeStreams(
    private val resolve: (String) -> List<InetAddress> = { InetAddress.getAllByName(it).toList() },
    private val allowed: (InetAddress) -> Boolean = ::isPublic,
) : Streams {
    private fun checked(host: String): List<InetAddress> {
        val found = resolve(host)
        require(found.isNotEmpty() && found.all(allowed)) { "Blocked address" }
        return found
    }

    // The connection is made to the very addresses that were checked, so a name
    // cannot answer differently in between. No proxy: it would look names up itself.
    private val client = OkHttpClient.Builder()
        .dns(object : Dns {
            override fun lookup(hostname: String) = checked(hostname)
        })
        .proxy(Proxy.NO_PROXY)
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    override fun open(url: String, headers: Map<String, String>): Upstream {
        var target = secure(URL(url))
        repeat(6) {
            require(target.protocol == "http" || target.protocol == "https") { "Unsupported address" }
            // A bare number address is never looked up, so it is checked here too.
            checked(target.host.removeSurrounding("[", "]"))
            val request = Request.Builder().url(target).header("User-Agent", UrlWeb.USER_AGENT)
            headers.forEach { (name, value) -> request.header(name, value) }
            val reply = client.newCall(request.build()).execute()
            val next = if (reply.code in 300..399) reply.header("Location") else null
            if (next != null) {
                reply.close()
                target = secure(URL(target, next))
            } else {
                val found = listOf("content-type", "content-length", "content-range", "accept-ranges")
                    .mapNotNull { name -> reply.header(name)?.let { name to it } }
                    .toMap()
                return Upstream(reply.code, found, reply.body?.byteStream() ?: "".byteInputStream())
            }
        }
        throw IllegalStateException("Too many redirects")
    }
}

/** An episode's name among the downloads: the same as the app gives it (src/discover.ts). */
fun episodeId(show: String, guid: String): String {
    var h = 2166136261u.toInt()
    for (c in guid) h = (h xor c.code) * 16777619
    return "pod-$show-${h.toUInt().toString(36)}"
}

/** The ending an episode's file is kept under, from its address. */
fun episodeExtension(address: String): String =
    Regex("\\.(mp3|m4a|mp4|opus)$", RegexOption.IGNORE_CASE).find(address.substringBefore('#').substringBefore('?'))
        ?.groupValues?.get(1)?.lowercase() ?: "mp3"

class Episode(
    val guid: String, val title: String, val date: String?, val seconds: Long, val description: String, val url: String,
    val parts: List<Part> = emptyList(), val partsUrl: String = "",
)

class Feed(val title: String, val description: String, val episodes: List<Episode>)

fun durationSeconds(value: String): Long {
    val parts = value.trim().split(":").map { it.toDoubleOrNull() ?: return 0 }
    return parts.fold(0.0) { total, part -> total * 60 + part }.toLong()
}

private fun plain(value: String?, max: Int) =
    value.orEmpty().replace(Regex("<[^>]*>"), " ").replace(Regex("\\s+"), " ").trim().take(max)

private fun Element.childText(name: String): String? {
    val nodes = childNodes
    for (i in 0 until nodes.length) {
        val node = nodes.item(i)
        if (node is Element && node.tagName == name) return node.textContent
    }
    return null
}

private fun Element.child(name: String): Element? {
    val nodes = childNodes
    for (i in 0 until nodes.length) {
        val node = nodes.item(i)
        if (node is Element && node.tagName == name) return node
    }
    return null
}

/** A name as two places would both write it: no accents, brackets or marks. */
private fun sameName(text: String) = Normalizer.normalize(text, Normalizer.Form.NFKD)
    .replace(Regex("\\p{M}+"), "")
    .lowercase()
    .replace(Regex("\\([^)]*\\)|\\[[^\\]]*\\]"), " ")
    .replace(Regex("[^\\p{L}\\p{N}]+"), " ")
    .trim()

/** The album a song is on, preferring the artist's own over singles and collections. Empty when none. */
fun albumOfSong(results: List<JSONObject>, title: String, artist: String): String {
    val wanted = sameName(title)
    val by = sameName(artist)
    if (wanted.isEmpty() || by.isEmpty()) return ""
    fun whole(all: String, part: String) = part.isNotEmpty() && " $all ".contains(" $part ")
    fun rank(r: JSONObject) = (if (r.optString("collectionArtistName") == "Various Artists") 2 else 0) +
        (if (Regex(" - (single|ep)$", RegexOption.IGNORE_CASE).containsMatchIn(r.optString("collectionName"))) 1 else 0)
    return results
        .filter { it.optString("kind") == "song" && it.optLong("collectionId") > 0 && sameName(it.optString("trackName")) == wanted }
        .filter { whole(sameName(it.optString("artistName")), by) || whole(by, sameName(it.optString("artistName"))) }
        .sortedBy(::rank)
        .firstOrNull()?.optLong("collectionId")?.toString() ?: ""
}

/** The parts of an episode as the feed lists them, or as its notes do. */
private fun partsOf(item: Element): List<Part> {
    val list = item.child("psc:chapters")?.getElementsByTagName("psc:chapter")
    val listed = tidyParts((0 until (list?.length ?: 0)).map { list!!.item(it) as Element }
        .map { Part(clock(it.getAttribute("start")), it.getAttribute("title")) })
    if (listed.isNotEmpty()) return listed
    val encoded = writtenParts(textLines(item.childText("content:encoded").orEmpty()))
    val plain = writtenParts(textLines(item.childText("description").orEmpty()))
    return if (encoded.size >= plain.size) encoded else plain
}

fun parseFeed(data: ByteArray): Feed {
    val factory = DocumentBuilderFactory.newInstance()
    // A feed must not be able to read files on the phone.
    listOf("http://xml.org/sax/features/external-general-entities", "http://xml.org/sax/features/external-parameter-entities")
        .forEach { runCatching { factory.setFeature(it, false) } }
    runCatching { factory.isExpandEntityReferences = false }
    val document = factory.newDocumentBuilder().parse(data.inputStream())
    val channel = document.documentElement.child("channel") ?: throw IllegalStateException("Not a podcast feed")

    val rfc822 = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss Z", Locale.US)
    val iso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
    val items = channel.getElementsByTagName("item")
    val episodes = (0 until items.length).mapNotNull { index ->
        val item = items.item(index) as Element
        val url = item.child("enclosure")?.getAttribute("url").orEmpty()
        if (!url.startsWith("http://", true) && !url.startsWith("https://", true)) return@mapNotNull null
        val date = item.childText("pubDate")?.let { raw -> runCatching { iso.format(rfc822.parse(raw.trim())!!) }.getOrNull() }
        Episode(
            guid = plain(item.childText("guid") ?: url, 500),
            title = plain(item.childText("title"), 300).ifEmpty { "Episode" },
            date = date,
            seconds = durationSeconds(item.childText("itunes:duration").orEmpty()),
            description = plain(item.childText("description") ?: item.childText("itunes:summary"), 600),
            url = url,
            parts = partsOf(item),
            // Asked for only when the episode is played.
            partsUrl = item.child("podcast:chapters")?.getAttribute("url").orEmpty()
                .takeIf { it.startsWith("http://", true) || it.startsWith("https://", true) }.orEmpty(),
        )
    }.sortedByDescending { it.date.orEmpty() }.take(200)
    return Feed(plain(channel.childText("title"), 200), plain(channel.childText("description"), 800), episodes)
}

class Discover(private val web: Web) {
    private val pool = Executors.newFixedThreadPool(4) { Thread(it).apply { isDaemon = true } }
    private val cache = ConcurrentHashMap<String, Pair<Long, Any>>()
    private val stations = ConcurrentHashMap<String, String>()
    private val itunes = "https://itunes.apple.com"
    private val radio = listOf("https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info")

    @Suppress("UNCHECKED_CAST")
    private fun <T : Any> cached(key: String, load: () -> T): T {
        cache[key]?.let { (at, value) -> if (System.currentTimeMillis() - at < 15 * 60_000) return value as T }
        val value = load()
        cache[key] = System.currentTimeMillis() to value
        cache.dropOldest(100)
        return value
    }

    private fun text(url: String): String {
        val reply = web.get(url, emptyMap())
        check(reply.status == 200) { "$url ${reply.status}" }
        return reply.text()
    }

    private fun JSONArray?.objects() = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
    private fun artwork(url: String) = url.replace(Regex("/\\d+x\\d+bb"), "/600x600bb")

    fun charts(country: String): JSONArray = cached("charts:$country") {
        val feed = JSONObject(text("$itunes/$country/rss/topsongs/limit=50/json")).optJSONObject("feed")
        val entry = feed?.opt("entry")
        val list = if (entry is JSONArray) entry.objects() else listOfNotNull(entry as? JSONObject)
        JSONArray(list.map { song ->
            val images = song.optJSONArray("im:image")
            JSONObject()
                .put("title", song.optJSONObject("im:name")?.optString("label") ?: "Unknown")
                .put("artist", song.optJSONObject("im:artist")?.optString("label") ?: "Unknown Artist")
                .put("artwork", artwork(images?.optJSONObject(images.length() - 1)?.optString("label").orEmpty()))
        })
    }

    private fun album(a: JSONObject) = JSONObject()
        .put("id", a.optLong("collectionId").toString())
        .put("title", a.optString("collectionName"))
        .put("artist", a.optString("artistName"))
        .put("artwork", artwork(a.optString("artworkUrl100")))
        .put("year", a.optString("releaseDate").take(4))
        .put("releaseDate", a.optString("releaseDate"))
        .put("songs", a.optInt("trackCount"))

    private fun albumList(artist: String): List<JSONObject> = cached("albums:${artist.lowercase()}") {
        val data = JSONObject(text("$itunes/search?term=${encode(artist)}&entity=album&attribute=artistTerm&limit=60"))
        data.optJSONArray("results").objects()
            .filter { it.optString("wrapperType") == "collection" && it.optString("artistName").contains(artist, ignoreCase = true) }
            .sortedByDescending { it.optString("releaseDate") }
            .distinctBy { it.optString("collectionName").lowercase() }
            .map(::album)
    }

    fun albums(artist: String) = JSONArray(albumList(artist))

    /** The album a song is on; an empty string when none is found. */
    fun songAlbum(title: String, artist: String): String = cached("song-album:${artist.lowercase()}|${title.lowercase()}") {
        val data = JSONObject(text("$itunes/search?term=${encode("$artist $title")}&entity=song&limit=25"))
        albumOfSong(data.optJSONArray("results").objects(), title, artist)
    }

    fun albumDetail(id: String): JSONObject = cached("album:$id") {
        val results = JSONObject(text("$itunes/lookup?id=${encode(id)}&entity=song&limit=200")).optJSONArray("results").objects()
        val info = results.firstOrNull { it.optString("wrapperType") == "collection" } ?: throw IllegalStateException("Unknown album")
        val tracks = results.filter { it.optString("wrapperType") == "track" && it.optString("kind") == "song" }
            .sortedWith(compareBy({ it.optInt("discNumber", 1) }, { it.optInt("trackNumber") }))
            .map {
                JSONObject().put("title", it.optString("trackName")).put("artist", it.optString("artistName"))
                    .put("duration", (it.optLong("trackTimeMillis") + 500) / 1000)
            }
        album(info).put("tracks", JSONArray(tracks))
    }

    fun newReleases(artists: List<String>, now: Long = System.currentTimeMillis()): JSONArray {
        val lists = pool.invokeAll(artists.take(8).map { name -> Callable { runCatching { albumList(name) }.getOrDefault(emptyList()) } })
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val oldest = format.format(now - 120L * 24 * 60 * 60 * 1000)
        val newest = format.format(now + 24L * 60 * 60 * 1000)
        return JSONArray(
            lists.flatMap { it.get() }
                .filter { it.optString("releaseDate").take(10) in oldest..newest }
                .distinctBy { it.optString("id") }
                .sortedByDescending { it.optString("releaseDate") }
                .take(40),
        )
    }

    private fun radioJson(path: String): JSONArray {
        var failure: Exception? = null
        for (server in radio) {
            try {
                return JSONArray(text("$server/json/$path"))
            } catch (e: Exception) {
                failure = e
            }
        }
        throw failure!!
    }

    private fun remember(list: JSONArray) = JSONArray(
        list.objects()
            // Start over now and then: a station that is missing is looked up again by its id.
            .also { if (stations.size > 2000) stations.clear() }
            .filter { it.optString("stationuuid").isNotEmpty() && it.optString("url_resolved").startsWith("https://") && it.optInt("hls") == 0 }
            .map {
                val id = it.getString("stationuuid")
                stations[id] = it.getString("url_resolved")
                val bitrate = it.optInt("bitrate")
                JSONObject()
                    .put("id", id)
                    .put("name", it.optString("name").trim().take(100))
                    .put("country", it.optString("countrycode"))
                    .put("tags", it.optString("tags").split(",").take(3).joinToString(", "))
                    .put("quality", listOf(it.optString("codec"), if (bitrate > 0) "$bitrate kbps" else "").filter { part -> part.isNotEmpty() }.joinToString(" "))
                    .put("icon", it.optString("favicon").takeIf { icon -> icon.startsWith("https://") } ?: "")
            },
    )

    fun stations(q: String, tag: String, country: String): JSONArray {
        var query = "hidebroken=true&order=clickcount&reverse=true&limit=60"
        if (q.isNotEmpty()) query += "&name=${encode(q)}"
        if (tag.isNotEmpty()) query += "&tag=${encode(tag)}"
        if (country.isNotEmpty()) query += "&countrycode=$country"
        return cached("radio:$query") { remember(radioJson("stations/search?$query")) }
    }

    fun stationAddress(id: String): String? {
        if (!stations.containsKey(id)) remember(radioJson("stations/byuuid/${encode(id)}"))
        return stations[id]
    }

    fun podcasts(q: String): JSONArray = cached("podcasts:${q.lowercase()}") {
        val results = JSONObject(text("$itunes/search?media=podcast&limit=30&term=${encode(q)}")).optJSONArray("results").objects()
        JSONArray(
            results.filter { it.has("collectionId") && it.optString("feedUrl").isNotEmpty() }.map {
                JSONObject().put("id", it.optLong("collectionId").toString()).put("title", it.optString("collectionName"))
                    .put("author", it.optString("artistName")).put("artwork", artwork(it.optString("artworkUrl600", it.optString("artworkUrl100"))))
            },
        )
    }

    private fun readAtMost(input: java.io.InputStream, most: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(65536)
        while (out.size() < most) {
            val read = input.read(buffer)
            if (read < 0) break
            out.write(buffer, 0, read)
        }
        return out.toByteArray()
    }

    /** The publisher's chapter file if there is one, else what the feed says. Null for an unknown episode. */
    fun chapters(id: String, guid: String, streams: Streams): List<Part>? {
        val episode = feed(id, streams).second.episodes.firstOrNull { it.guid == guid } ?: return null
        if (episode.partsUrl.isNotEmpty()) {
            val listed = runCatching {
                cached("chapters:${episode.partsUrl}") {
                    val upstream = streams.open(episode.partsUrl, emptyMap())
                    upstream.body.use { input ->
                        check(upstream.status == 200) { "chapters ${upstream.status}" }
                        fileParts(JSONObject(String(readAtMost(input, 1_000_000), Charsets.UTF_8)))
                    }
                }
            }.getOrDefault(emptyList())
            if (listed.isNotEmpty()) return listed
        }
        return episode.parts
    }

    /** The show's details and episodes; streams reads the feed safely. */
    fun feed(id: String, streams: Streams): Pair<JSONObject, Feed> = cached("feed:$id") {
        val show = JSONObject(text("$itunes/lookup?id=${encode(id)}&entity=podcast")).optJSONArray("results").objects().firstOrNull()
        val address = show?.optString("feedUrl").orEmpty()
        check(address.isNotEmpty()) { "Unknown podcast" }
        val upstream = streams.open(address, emptyMap())
        check(upstream.status == 200) { "feed ${upstream.status}" }
        val data = upstream.body.use { readAtMost(it, 15_000_000) }
        val parsed = parseFeed(data)
        val info = JSONObject()
            .put("id", id)
            .put("title", parsed.title)
            .put("description", parsed.description)
            .put("author", show!!.optString("artistName"))
            .put("artwork", artwork(show.optString("artworkUrl600", show.optString("artworkUrl100"))))
            .put("episodes", JSONArray(parsed.episodes.map {
                JSONObject().put("guid", it.guid).put("title", it.title).put("date", it.date ?: JSONObject.NULL)
                    .put("duration", it.seconds).put("description", it.description)
            }))
        info to parsed
    }
}
