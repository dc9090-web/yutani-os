package com.yutanios.app

import com.yutanios.app.model.Paths
import com.yutanios.app.model.PiColonies
import com.yutanios.app.model.PiMarket
import com.yutanios.app.model.PiPlanner
import com.yutanios.app.model.PiUrgency
import com.yutanios.app.model.at
import com.yutanios.app.model.coloniesByNeed
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The three PI resources, decoded from the site's fixtures. */
class PiContractTest {
    private val market = Fixtures.decode(Paths.PI_MARKET, PiMarket.serializer())
    private val planner = Fixtures.decode(Paths.PI_PLANNER, PiPlanner.serializer())
    private val colonies = Fixtures.decode(Paths.PI_COLONIES, PiColonies.serializer())

    @Test fun theThreeResourcesAreSynced() =
        listOf(Paths.PI_MARKET, Paths.PI_PLANNER, Paths.PI_COLONIES).forEach { assertTrue(it in Fixtures.paths, it) }

    @Test fun coloniesByWhatIsDue() {
        val rows = coloniesByNeed(colonies.colonies, Fixtures.now)
        assertEquals(listOf("Tama II", "Perimeter I", "Tama IV"), rows.map { it.colony.planetName })
        assertEquals(listOf("Extractor ended 1 d 3 h ago", "Inputs run out in 18 h", "Extractor ends in 20 h"), rows.map { it.need.text })
        assertEquals(listOf("—", "868.8k", "152k"), rows.map { it.phase.isk })
        assertEquals("1.02M", colonies.totals.at(Fixtures.now)!!.isk)
    }

    /** The copy is a day old and the phone is offline: Tama IV's program has ended since. */
    @Test fun aProgramThatEndedSinceTheSync() {
        val later = Fixtures.now + 24 * 3_600_000L
        val tama = coloniesByNeed(colonies.colonies, later).single { it.colony.planetName == "Tama IV" }
        assertEquals(PiUrgency.Expired, tama.need.urgency)
        assertEquals("Extractor ended 4 h ago", tama.need.text)
        assertEquals("—", tama.phase.isk)
        assertEquals("—", tama.phase.making)
        assertEquals("868.8k", colonies.totals.at(later)!!.isk)
    }

    @Test fun market() {
        val water = market.tiers[1].products.single { it.name == "Water" }
        assertEquals(listOf("450 ISK", "400 ISK", "425 ISK"), listOf(water.sell, water.buy, water.split))
        assertEquals(listOf("Raw", "Processed", "Refined", "Specialized", "Advanced"), market.tiers.map { it.label })
    }

    @Test fun planner() {
        val body = planner.body!!
        assertTrue(body.make.rows.isNotEmpty() && body.chains.rows.isNotEmpty())
        assertEquals(
            listOf(
                "ISK a day for one planet, after taxes and fees", "ISK a day per planet, nothing bought, after taxes and fees",
                "Score per day, on one character's best 5 planets", "ISK a day per planet, after taxes and fees",
            ),
            listOf(body.make.caption, body.chains.caption, body.where.caption, body.plan.caption),
        )
        assertNull(body.chains.rows.first().detail)
        assertTrue(body.where.rows.single { it.name == "Tama" }.inUse)
        assertEquals(listOf("Example Pilot One"), body.plan.characters.map { it.name })
        assertEquals("2 of 5 planets used", body.plan.characters.single().used)
        assertEquals(planner.body!!.plan.coloniesNow.first().text, body.plan.coloniesNow.at(0)!!.text)
    }
}
