package com.aura.music

import com.aura.music.server.AuraServer
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/**
 * Serves the real web app from the phone's server, so a desktop browser can
 * test them together. Only runs when AURA_HARNESS is the folder of the web app.
 */
class HarnessTest {
    @Test
    fun serve() {
        val dist = System.getenv("AURA_HARNESS")
        assumeTrue(dist != null)
        val tone = File(System.getenv("AURA_TONE")).readBytes()
        val data = File(System.getenv("AURA_DATA")).apply { mkdirs() }
        val server = AuraServer(
            47821, data,
            { path -> File(dist, path).takeIf { it.isFile }?.inputStream() },
            FakeDownloader(tone), null, null, FakeWeb(),
        )
        server.start()
        Thread.sleep((System.getenv("AURA_SECONDS") ?: "120").toLong() * 1000)
        server.stop()
    }
}
