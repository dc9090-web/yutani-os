package com.yutanios.app.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yutanios.app.model.PiFact
import com.yutanios.app.ui.Txt
import com.yutanios.app.ui.Yo
import com.yutanios.app.ui.type

/** Label left, value right; a value too long for the line goes under its label. */
@Composable
internal fun PiFacts(facts: List<PiFact>) {
    Column(Modifier.fillMaxWidth()) {
        facts.forEach { fact ->
            FlowRow(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                Txt(fact.label, type.meta, Modifier.padding(end = 12.dp))
                Txt(fact.value, type.body, color = Yo.text2)
            }
        }
    }
}

/** The sentences under a list, one lazy item; nothing for none. */
internal fun LazyListScope.piNotes(key: String, notes: List<String>) {
    if (notes.isEmpty()) return
    item(key = key) {
        Column(Modifier.fillMaxWidth().padding(top = 14.dp)) {
            notes.forEach { Txt(it, type.meta, Modifier.padding(bottom = 6.dp)) }
        }
    }
}
