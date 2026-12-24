package com.yutanios.app.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.yutanios.app.model.PiColonies
import com.yutanios.app.model.PiColonyCharacter
import com.yutanios.app.model.PiColonyNow
import com.yutanios.app.model.PiUrgency
import com.yutanios.app.model.at
import com.yutanios.app.time.epochMs
import com.yutanios.app.time.relativeTime
import com.yutanios.app.time.whenText
import com.yutanios.app.ui.Card
import com.yutanios.app.ui.Disclosure
import com.yutanios.app.ui.Empty
import com.yutanios.app.ui.Label
import com.yutanios.app.ui.Place
import com.yutanios.app.ui.Res
import com.yutanios.app.ui.RowLine
import com.yutanios.app.ui.Stat
import com.yutanios.app.ui.StatStrip
import com.yutanios.app.ui.Txt
import com.yutanios.app.ui.Yo
import com.yutanios.app.ui.type
import com.yutanios.app.ui.whenMissing

/** The Colonies tab: the estimate, each character's slots, then the colonies with what needs the owner first. */
internal fun LazyListScope.piColonies(state: Res<PiColonies>, rows: List<PiColonyNow>, now: Long, open: Set<String>, onToggle: (String) -> Unit) {
    if (whenMissing(state)) return
    val data = (state as Res.Ready).data
    data.scopeNotice?.let { notice ->
        item(key = "col-scope") { Card(Modifier.padding(bottom = 16.dp)) { Txt(notice, type.body, color = Yo.accent) } }
    }
    item(key = "col-stats") {
        val total = data.totals.at(now)
        Column(Modifier.padding(bottom = 16.dp)) {
            StatStrip(listOf(Stat("Colonies", data.used), Stat("ISK a day", total?.isk ?: "—")))
            // Too long for the strip's one-line note.
            total?.note?.let { Txt(it, type.meta, Modifier.padding(top = 6.dp)) }
        }
    }
    item(key = "col-characters") {
        Column(Modifier.padding(bottom = 16.dp)) {
            data.characters.forEach { Txt(characterLine(it, now), type.meta, Modifier.padding(vertical = 2.dp)) }
        }
    }
    if (data.colonies.isEmpty()) {
        data.empty?.let { item(key = "col-empty") { Card { Empty(it) } } }
        return
    }
    items(rows.size, key = { "colony:${rows[it].colony.key}" }) { i ->
        val row = rows[i]
        val last = i == rows.lastIndex
        Column(Modifier.cardSegment(first = i == 0, last = last)) {
            val key = "colony:${row.colony.key}"
            ColonyRow(row, now, key in open) { onToggle(key) }
            if (!last) RowLine()
        }
    }
    item(key = "col-notes") {
        Column(Modifier.fillMaxWidth().padding(top = 14.dp)) {
            data.notes.forEach { Txt(it, type.meta, Modifier.padding(bottom = 6.dp)) }
        }
    }
}

private fun characterLine(character: PiColonyCharacter, now: Long): String {
    val checked = epochMs(character.checkedAt)?.let { "checked ${relativeTime(it, now)}" } ?: "not checked yet"
    return "${character.name} · ${character.slots} · $checked"
}

private fun urgencyColor(urgency: PiUrgency): Color = when (urgency) {
    PiUrgency.Expired -> Yo.bad
    PiUrgency.Soon -> Yo.accent
    PiUrgency.Ok -> Yo.text
    PiUrgency.Idle -> Yo.textMuted
}

@Composable
private fun ColonyRow(row: PiColonyNow, now: Long, open: Boolean, onToggle: () -> Unit) {
    val (colony, phase, need) = row
    Disclosure(open, onToggle, header = {
        Column(Modifier.weight(1f)) {
            Place(colony.planetName, colony.sec, colony.secClass, style = type.bodyStrong)
            Txt(colony.characterName, type.meta, maxLines = 1)
            Txt(need.text, type.body, color = urgencyColor(need.urgency))
            Txt(phase.making, type.meta)
        }
        Column(horizontalAlignment = Alignment.End) {
            Txt(phase.isk, type.mono, color = if (phase.loss) Yo.bad else Yo.text, maxLines = 1, align = TextAlign.End)
            Txt("ISK a day", type.meta, maxLines = 1)
        }
    }) {
        Txt("${colony.planetType} · command centre level ${colony.ccLevel}", type.meta)
        Lines("Extractors", colony.extractors.map { it.text + ending(it.endsAt, "ended", "ends", now) })
        Lines("Factories", phase.factories)
        Lines("Imports", phase.imports.map { it.text + ending(it.runsOutAt, "ran out", "runs out", now) })
        Lines("Exports", phase.exports, empty = "Nothing right now")
        // Stock is as of the last time the planet was opened in game.
        val seen = epochMs(colony.lastUpdate)?.let { " as of ${relativeTime(it, now)}" }.orEmpty()
        Lines("Stock$seen", colony.stock, empty = "Nothing in stock")
        phase.unpriced?.let { Txt(it, type.meta, Modifier.padding(top = 10.dp)) }
    }
}

/** " · ends in 20 h", " · ran out 2 h ago"; nothing without a time. */
private fun ending(iso: String?, past: String, future: String, now: Long): String =
    epochMs(iso)?.let { " · ${whenText(past, future, it, now)}" }.orEmpty()

/** A heading and its lines; `empty` stands in for none, and without it the heading goes too. */
@Composable
private fun Lines(title: String, lines: List<String>, empty: String? = null) {
    if (lines.isEmpty() && empty == null) return
    Label(title, Modifier.padding(top = 12.dp, bottom = 2.dp))
    if (lines.isEmpty()) Txt(empty.orEmpty(), type.meta)
    else lines.forEach { Txt(it, type.body, Modifier.padding(vertical = 1.dp), Yo.text2) }
}
