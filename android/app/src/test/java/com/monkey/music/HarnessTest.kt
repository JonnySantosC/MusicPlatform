package com.monkey.music

import com.monkey.music.server.MonkeyServer
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/**
 * Serves the real web app from the phone's server, so a desktop browser can
 * test them together. Only runs when MONKEY_HARNESS is the folder of the web app.
 */
class HarnessTest {
    @Test
    fun serve() {
        val dist = System.getenv("MONKEY_HARNESS")
        assumeTrue(dist != null)
        val tone = System.getenv("MONKEY_TONE")?.let { File(it).readBytes() } ?: ByteArray(4000) { (it % 251).toByte() }
        val data = (System.getenv("MONKEY_DATA")?.let { File(it) } ?: kotlin.io.path.createTempDirectory("monkey").toFile()).apply { mkdirs() }
        val server = MonkeyServer(
            47821, data,
            { path -> File(dist, path).takeIf { it.isFile }?.inputStream() },
            FakeDownloader(tone), null, null, FakeWeb(),
        )
        server.start()
        Thread.sleep((System.getenv("MONKEY_SECONDS") ?: "120").toLong() * 1000)
        server.stop()
    }
}
