package com.yutanios.app.screens

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.yutanios.app.model.Paths
import com.yutanios.app.model.PiColonies
import com.yutanios.app.model.coloniesByNeed
import com.yutanios.app.ui.Res
import com.yutanios.app.ui.Screen
import com.yutanios.app.ui.rememberNow
import com.yutanios.app.ui.resource

/** Planetary Interaction, across all characters. */
@Composable
fun PiScreen() {
    val colonies = resource(Paths.PI_COLONIES, PiColonies.serializer()).value
    // Read here so a countdown moves on while the screen is open, with no new sync.
    val now by rememberNow()
    var open by rememberSaveable { mutableStateOf(emptySet<String>()) }
    val rows = if (colonies is Res.Ready) coloniesByNeed(colonies.data.colonies, now) else emptyList()
    Screen("PI", perCharacter = false) {
        piColonies(colonies, rows, now, open) { key -> open = if (key in open) open - key else open + key }
    }
}
