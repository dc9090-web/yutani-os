package com.yutanios.app

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import com.yutanios.app.model.Paths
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

    private fun onPi(prepare: suspend (AppContainer) -> Unit = {}, check: ComposeUiTest.() -> Unit) = runComposeUiTest {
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
