package com.yutanios.app

import com.yutanios.app.model.PiColony
import com.yutanios.app.model.PiColonyPhase
import com.yutanios.app.model.PiDue
import com.yutanios.app.model.PiNeed
import com.yutanios.app.model.PiTotal
import com.yutanios.app.model.PiUrgency
import com.yutanios.app.model.at
import com.yutanios.app.model.coloniesByNeed
import com.yutanios.app.model.needOf
import com.yutanios.app.time.epochMs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** What a colony needs, worked out on the phone: the cases of the site's `lib/pi/colonies/status.ts`. */
class PiClockTest {
    private val h = 3_600_000L
    private val end = epochMs("2026-03-15T08:00:00.000Z")!!
    private val phase = PiColonyPhase(due = listOf(PiDue("extractor", "2026-03-15T08:00:00.000Z")), idle = "Nothing running")

    @Test fun countsDownWithNoNewSync() {
        assertEquals(PiNeed(PiUrgency.Ok, "Extractor ends in 1 d 1 h", end), needOf(phase, end - 25 * h))
        assertEquals(PiNeed(PiUrgency.Soon, "Extractor ends in 1 d", end), needOf(phase, end - 24 * h))
        assertEquals(PiNeed(PiUrgency.Expired, "Extractor ended 0 m ago", end), needOf(phase, end))
    }

    @Test fun anExtractorWithNoProgramNeedsTheOwnerNow() {
        val need = needOf(PiColonyPhase(due = listOf(PiDue("noProgram"), PiDue("extractor", "2026-03-15T08:00:00.000Z"))), end - h)
        assertEquals(PiUrgency.Expired, need.urgency)
        assertEquals("Extractor has no program", need.text)
    }

    @Test fun theEarliestDueWinsAndATieKeepsListOrder() {
        val inputs = PiDue("inputs", "2026-03-15T06:00:00.000Z")
        assertEquals("Inputs run out in 1 h", needOf(PiColonyPhase(due = phase.due + inputs), end - 3 * h).text)
        assertEquals("Inputs ran out 2 h ago", needOf(PiColonyPhase(due = phase.due + inputs), end).text)
        val tied = PiColonyPhase(due = listOf(PiDue("inputs", "2026-03-15T08:00:00.000Z")) + phase.due)
        assertEquals("Inputs run out in 1 h", needOf(tied, end - h).text)
    }

    @Test fun idleComesLast() {
        assertEquals(PiNeed(PiUrgency.Idle, "Nothing running", null), needOf(PiColonyPhase(idle = "Nothing running"), end))
        assertEquals(PiUrgency.Idle, needOf(PiColonyPhase(due = listOf(PiDue("somethingNew")), idle = "Nothing running"), end).urgency)
        val colonies = listOf(
            PiColony(key = "a", characterName = "A", planetName = "Idle", phases = listOf(PiColonyPhase())),
            PiColony(key = "c", characterName = "B", planetName = "Later II", phases = listOf(phase)),
            PiColony(key = "b", characterName = "B", planetName = "Later I", phases = listOf(phase)),
        )
        assertEquals(listOf("Later I", "Later II", "Idle"), coloniesByNeed(colonies, end - h).map { it.colony.planetName })
    }

    @Test fun aTieIsBrokenByNameWhateverItsCase() {
        fun colony(character: String, planet: String) = PiColony(characterName = character, planetName = planet, phases = listOf(phase))
        val colonies = listOf(colony("Bob", "A"), colony("anna", "b"), colony("anna", "C"))
        assertEquals(listOf("b", "C", "A"), coloniesByNeed(colonies, end - h).map { it.colony.planetName })
    }

    @Test fun thePhaseInForceIsTheLastThatHasStarted() {
        val totals = listOf(PiTotal(null, "1"), PiTotal("2026-03-15T08:00:00.000Z", "2"))
        assertEquals("1", totals.at(end - 1)!!.isk)
        assertEquals("2", totals.at(end)!!.isk)
        assertNull(emptyList<PiTotal>().at(end))
    }
}
