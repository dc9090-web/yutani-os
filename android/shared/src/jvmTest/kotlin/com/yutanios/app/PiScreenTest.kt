package com.yutanios.app

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.runDesktopComposeUiTest
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.yutanios.app.model.Paths
import com.yutanios.app.model.PiPlanner
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlin.test.Test

/** The PI section as the reader uses it: the colonies, and a row opened and closed. */
@OptIn(ExperimentalTestApi::class)
class PiScreenTest {
    private val tamaIv = "Aqueous Liquids · 5 heads · 2.4k an hour · 171k in all · ends in 20 h"

    @Test fun theColoniesWithWhatNeedsTheOwner() = onPi {
        waitForText("Tama II")
        onNodeWithText("Extractor ended 1 d 3 h ago").assertExists()
        onNodeWithText("Example Pilot One · 2 of 5 colonies · checked 20 m ago").assertExists()
        onNodeWithText("Example Pilot Three · 0 of 1 colonies · not checked yet").assertExists()
        onNodeWithText("1.02M").assertExists()
    }

    @Test fun aRowOpensAndCloses() = onPi {
        waitForText("Tama IV")
        onNodeWithText(tamaIv).assertDoesNotExist()
        onNodeWithText("Tama IV").performClick()
        onNodeWithText(tamaIv).assertExists()
        onNodeWithText("Barren · command centre level 4").assertExists()
        onNodeWithText("Nothing in stock").assertExists()
        onNodeWithText("Tama IV").performClick()
        onNodeWithText(tamaIv).assertDoesNotExist()
    }

    @Test fun noColonies() = onPi(prepare = { app ->
        app.store.put(Paths.PI_COLONIES, """{"data":{"used":"0 of 9","empty":"No colonies yet."},"generatedAt":"2026-03-14T12:00:00.000Z"}""", null, Fixtures.now)
    }) {
        waitForText("No colonies yet.")
        onNodeWithText("—").assertExists()
    }

    @Test fun notOnThePhoneYet() = onPi(prepare = { app ->
        app.store.retain(app.store.index.value.entries.keys - Paths.PI_COLONIES)
    }) {
        waitForText("Not on this phone yet. It downloads the next time the site can be reached.")
    }

    @Test fun theSectionOpensOnColoniesAndTheMarketKeepsItsMode() = onPi {
        waitForText("Tama II")
        onNodeWithText("Market").performClick()
        waitForText("Water")
        onNodeWithText("450 ISK").assertExists()
        onNodeWithText("Jita prices as of 1 h ago").assertExists()
        onNodeWithText("Buy").performClick()
        onNodeWithText("400 ISK").assertExists()
        onNodeWithText("450 ISK").assertDoesNotExist()
        onNodeWithText("Planner").performClick()
        onNodeWithText("400 ISK").assertDoesNotExist()
        onNodeWithText("Market").performClick()
        onNodeWithText("400 ISK").assertExists()
        // Off screen the pager drops the page; the choices are saved.
        onRoot().performTouchInput { swipeRight() }
        waitForText("BALANCE")
        // A tap there takes the focus off the PI page, which would otherwise keep it composed.
        onNodeWithText("Transactions").performClick()
        waitUntil(timeoutMillis = 10_000) { onAllNodes(hasText("400 ISK")).fetchSemanticsNodes().isEmpty() }
        onRoot().performTouchInput { swipeLeft() }
        waitForText("400 ISK")
        onNodeWithText("450 ISK").assertDoesNotExist()
    }

    @Test fun aProductOpens() = onPi {
        openTab("Market", "Water")
        val made = "Aqueous Liquids ×3,000 → 20 per 30 min"
        onNodeWithText(made).assertDoesNotExist()
        onNodeWithText("Water").performClick()
        onNodeWithText(made).assertExists()
        onNodeWithText("455.00 ISK").assertExists()
    }

    @Test fun aProductWithoutAPriceShowsADash() = onPi {
        openTab("Market", "Superconductors")
        onNode(hasText("Superconductors") and hasText("—")).assertExists()
    }

    @Test fun noGameDataOnTheMarket() = onPi(prepare = { app ->
        app.store.put(Paths.PI_MARKET, envelope("""{"pricesAt":null,"empty":"Loading the game data.","tiers":[]}"""), null, Fixtures.now)
    }) {
        openTab("Market", "Loading the game data.")
    }

    @Test fun thePlanner() = onPi {
        val body = Fixtures.decode(Paths.PI_PLANNER, PiPlanner.serializer()).body!!
        openTab("Planner", "Change these on the site")
        listOf("What to make", "Make it all yourself", "Where", "The plan").forEach { onNodeWithText(it).assertExists() }
        listOf(body.make.caption, body.chains.caption, body.where.caption, body.plan.caption).forEach { onNodeWithText(it).assertExists() }
        onNodeWithText("Jumps 2 · Low-sec jumps 1").assertExists()
        val line = body.make.rows.first().lines.first()
        onNodeWithText(line).assertDoesNotExist()
        onAllNodesWithText(body.make.rows.first().name).onFirst().performClick()
        onNodeWithText(line).assertExists()
    }

    @Test fun nothingToPlan() = onPi(prepare = { app ->
        app.store.put(Paths.PI_PLANNER, envelope("""{"settings":[{"label":"Reset every","value":"3 days"}],"empty":"Nobody is selected.","body":null}"""), null, Fixtures.now)
    }) {
        openTab("Planner", "Nobody is selected.")
        onNodeWithText("3 days").assertExists()
        onNodeWithText("Change these on the site").assertExists()
        listOf("What to make", "Make it all yourself", "Where", "The plan").forEach { onNodeWithText(it).assertDoesNotExist() }
    }

    @Test fun aLongListShowsItsTopFirst() = onPi(prepare = { app ->
        val rows = (1..20).joinToString(",") { """{"key":"$it","name":"Setup $it","main":"1M"}""" }
        app.store.put(Paths.PI_PLANNER, envelope("""{"settings":[],"empty":null,"body":{"make":{"top":15,"rows":[$rows]}}}"""), null, Fixtures.now)
    }) {
        openTab("Planner", "Setup 15")
        onNodeWithText("Setup 20").assertDoesNotExist()
        onNodeWithText("Show all 20").performClick()
        onNodeWithText("Setup 20").assertExists()
        onNodeWithText("Show top 15").performClick()
        onNodeWithText("Setup 20").assertDoesNotExist()
    }

    private fun envelope(data: String) = """{"data":$data,"generatedAt":"2026-03-14T12:00:00.000Z"}"""

    private fun ComposeUiTest.openTab(tab: String, expect: String) {
        waitForText(tab)
        onNodeWithText(tab).performClick()
        waitForText(expect)
    }

    // Tall enough that the lazy list composes every row.
    private fun onPi(prepare: suspend (AppContainer) -> Unit = {}, check: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = 400, height = 6000) {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try {
            val app = Fixtures.app(scope)
            runBlocking { prepare(app) }
            setContent { App(app) }
            waitForText("PI")
            onNodeWithText("PI").performClick()
            check()
        } finally {
            scope.cancel()
        }
    }

    private fun ComposeUiTest.waitForText(text: String) =
        waitUntil(timeoutMillis = 10_000) { onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty() }
}
