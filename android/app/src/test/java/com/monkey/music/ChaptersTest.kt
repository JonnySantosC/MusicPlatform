package com.monkey.music

import com.monkey.music.server.fileParts
import com.monkey.music.server.parseFeed
import com.monkey.music.server.textLines
import com.monkey.music.server.writtenParts
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** The same notes and feed the computer's tests read (server/chapters.test.mjs). */
class ChaptersTest {
    @Test
    fun readsTimesWrittenInShowNotes() {
        val notes = "<p>Recorded live (10:30)</p><ul><li>0:00 Intro</li><li>[05:10] - Guest &amp; news</li><li>Listener mail - 45:00</li><li>1:02:03 | Goodbye</li></ul>"
        val found = writtenParts(textLines(notes))
        assertEquals(listOf("Intro", "Guest & news", "Listener mail", "Goodbye"), found.map { it.title })
        assertEquals(listOf(0.0, 310.0, 2700.0, 3723.0), found.map { it.time })
        assertEquals(0, writtenParts("We meet at 10:30 every week.\nSee you 11:00 tomorrow").size)
        assertEquals(0, writtenParts("12:00 Lunch\n13:00 Talk\n14:00 Coffee").size)
    }

    @Test
    fun readsAFeedsOwnListAndChapterFiles() {
        val feed = """<rss><channel><title>Show</title>
<item><title>Listed</title><guid>a</guid><enclosure url="https://cdn.example/a.mp3"/>
  <psc:chapters><psc:chapter start="00:00:00.000" title="Start"/><psc:chapter start="00:02:00" title="Middle"/></psc:chapters></item>
<item><title>Noted</title><guid>b</guid><enclosure url="https://cdn.example/b.mp3"/>
  <content:encoded><![CDATA[<p>0:00 Open</p><p>2:00 Talk</p><p>30:00 Close</p>]]></content:encoded></item>
<item><title>Filed</title><guid>c</guid><enclosure url="https://cdn.example/c.mp3"/>
  <podcast:chapters url="https://cdn.example/c.json"/></item>
</channel></rss>"""
        val (listed, noted, filed) = parseFeed(feed.toByteArray()).episodes
        assertEquals(listOf("Start", "Middle"), listed.parts.map { it.title })
        assertEquals(listOf(0.0, 120.0, 1800.0), noted.parts.map { it.time })
        assertEquals("https://cdn.example/c.json", filed.partsUrl)
        val file = JSONObject("""{"chapters":[{"startTime":0,"title":"Hi"},{"startTime":30,"title":"Hidden","toc":false},{"startTime":-1,"title":"x"}]}""")
        assertEquals(listOf("Hi"), fileParts(file).map { it.title })
    }
}
