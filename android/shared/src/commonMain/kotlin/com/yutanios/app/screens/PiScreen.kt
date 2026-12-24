package com.yutanios.app.screens

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yutanios.app.model.Paths
import com.yutanios.app.model.PiColonies
import com.yutanios.app.model.PiMarket
import com.yutanios.app.model.PiPlanner
import com.yutanios.app.model.coloniesByNeed
import com.yutanios.app.ui.Res
import com.yutanios.app.ui.Screen
import com.yutanios.app.ui.Tabs
import com.yutanios.app.ui.rememberNow
import com.yutanios.app.ui.resource

/** The tabs in the site's order; the section opens on the last, Colonies. */
enum class PiTab(val label: String) { Market("Market"), Planner("Planner"), Colonies("Colonies") }

/** Planetary Interaction, across all characters. */
@Composable
fun PiScreen(initialTab: PiTab = PiTab.Colonies, initialMode: PiPriceMode = PiPriceMode.Sell) {
    val market = resource(Paths.PI_MARKET, PiMarket.serializer()).value
    val planner = resource(Paths.PI_PLANNER, PiPlanner.serializer()).value
    val colonies = resource(Paths.PI_COLONIES, PiColonies.serializer()).value
    // Read here so a countdown moves on while the screen is open, with no new sync.
    val now by rememberNow()
    // Saved, not remembered: the pager drops a page that is off screen.
    var tab by rememberSaveable { mutableStateOf(initialTab) }
    var mode by rememberSaveable { mutableStateOf(initialMode) }
    var open by rememberSaveable { mutableStateOf(emptySet<String>()) }
    var full by rememberSaveable { mutableStateOf(emptySet<String>()) }
    // Read before the list builder, so one pass of it sees one set of choices.
    val shownTab = tab
    val shownMode = mode
    val openRows = open
    val fullLists = full
    val rows = if (colonies is Res.Ready) coloniesByNeed(colonies.data.colonies, now) else emptyList()
    val toggle = { key: String -> open = if (key in open) open - key else open + key }
    Screen("PI", perCharacter = false) {
        item(key = "tabs") {
            Tabs(PiTab.entries.map { it.label }, shownTab.ordinal, { tab = PiTab.entries[it] }, Modifier.padding(bottom = 16.dp))
        }
        when (shownTab) {
            PiTab.Market -> piMarket(market, shownMode, { mode = it }, now, openRows, toggle)
            PiTab.Planner -> piPlanner(planner, now, openRows, toggle, fullLists) { id -> full = if (id in full) full - id else full + id }
            PiTab.Colonies -> piColonies(colonies, rows, now, openRows, toggle)
        }
    }
}
