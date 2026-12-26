package com.monkey.music.server

/** One at a time for each name. A name nobody is using is forgotten again. */
class Gates {
    private class Gate {
        var users = 0
    }

    private val open = HashMap<String, Gate>()

    fun <T> alone(name: String, task: () -> T): T {
        val gate = synchronized(open) { open.getOrPut(name) { Gate() }.also { it.users++ } }
        try {
            return synchronized(gate) { task() }
        } finally {
            synchronized(open) { if (--gate.users == 0) open.remove(name) }
        }
    }

    /** How many names are in use now. */
    val size: Int get() = synchronized(open) { open.size }
}
