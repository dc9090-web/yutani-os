package com.yutanios.app.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yutanios.app.model.PiPlan
import com.yutanios.app.model.PiPlanner
import com.yutanios.app.model.PiRow
import com.yutanios.app.model.PiSystemRow
import com.yutanios.app.model.PiWhere
import com.yutanios.app.model.at
import com.yutanios.app.ui.Btn
import com.yutanios.app.ui.Card
import com.yutanios.app.ui.CardHead
import com.yutanios.app.ui.Disclosure
import com.yutanios.app.ui.Empty
import com.yutanios.app.ui.EveImage
import com.yutanios.app.ui.Place
import com.yutanios.app.ui.Res
import com.yutanios.app.ui.RowLine
import com.yutanios.app.ui.Tag
import com.yutanios.app.ui.TagTone
import com.yutanios.app.ui.Tile
import com.yutanios.app.ui.Txt
import com.yutanios.app.ui.Yo
import com.yutanios.app.ui.type
import com.yutanios.app.ui.whenMissing

/** The Planner tab: the settings (changed on the site), then the plan the site worked out for them. */
internal fun LazyListScope.piPlanner(
    state: Res<PiPlanner>, now: Long, open: Set<String>, onToggle: (String) -> Unit, full: Set<String>, onFull: (String) -> Unit,
) {
    if (whenMissing(state)) return
    val data = (state as Res.Ready).data
    item(key = "planner-settings") {
        Card {
            PiFacts(data.settings)
            Txt("Change these on the site", type.meta, Modifier.padding(top = 8.dp))
        }
    }
    data.empty?.let { item(key = "planner-empty") { Card(Modifier.padding(top = 16.dp)) { Empty(it) } } }
    val body = data.body ?: return

    heading("make", "What to make", body.make.caption)
    ranked("make", body.make.rows, body.make.empty, body.make.top, "make" in full, onFull) { row, last ->
        PiRowCard(row, "make:${row.key}", last, open, onToggle)
    }
    piNotes("notes:make", body.make.notes)

    heading("chains", "Make it all yourself", body.chains.caption)
    ranked("chains", body.chains.rows, body.chains.empty, body.chains.top, "chains" in full, onFull) { row, last ->
        PiRowCard(row, "chains:${row.key}", last, open, onToggle)
    }
    piNotes("notes:chains", body.chains.notes)

    heading("where", "Where", body.where.caption)
    where(body.where, "where" in full, onFull)

    heading("plan", "The plan", body.plan.caption)
    plan(body.plan, now, open, onToggle)
}

/** `caption` says what the section's figures are. */
private fun LazyListScope.heading(id: String, title: String, caption: String) {
    item(key = "head:$id") {
        Column(Modifier.padding(top = 28.dp, bottom = 12.dp)) {
            Txt(title, type.h2)
            if (caption.isNotBlank()) Txt(caption, type.meta, Modifier.padding(top = 4.dp))
        }
    }
}

/** A list's first `top` rows as one card, with a button for the rest; `empty` stands in for none. */
private fun <T> LazyListScope.ranked(
    id: String, rows: List<T>, empty: String?, top: Int, full: Boolean, onFull: (String) -> Unit,
    line: @Composable (T, Boolean) -> Unit,
) {
    if (rows.isEmpty()) {
        empty?.let { item(key = "none:$id") { Card { Empty(it) } } }
        return
    }
    val long = top > 0 && rows.size > top
    val shown = if (long && !full) rows.take(top) else rows
    items(shown.size, key = { "$id:${keyOf(shown[it])}" }) { i ->
        val last = i == shown.lastIndex
        Column(Modifier.cardSegment(first = i == 0, last = last)) { line(shown[i], last) }
    }
    if (long) item(key = "more:$id") {
        Btn(if (full) "Show top $top" else "Show all ${rows.size}", { onFull(id) }, Modifier.fillMaxWidth().padding(top = 10.dp))
    }
}

private fun keyOf(row: Any?): Any? = when (row) {
    is PiRow -> row.key
    is PiSystemRow -> row.id
    else -> row
}

/** One row of a card, with the hairline under all but the last. `key` names it among the open rows. */
@Composable
private fun PiRowCard(row: PiRow, key: String, last: Boolean, open: Set<String>, onToggle: (String) -> Unit) {
    Disclosure(key in open, { onToggle(key) }, header = {
        Tile(EveImage.icon(row.typeId), 30.dp)
        Column(Modifier.weight(1f)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                Txt(row.name, type.bodyStrong)
                row.tag?.let { Tag(it) }
            }
            row.detail?.let { Txt(it, type.meta) }
        }
        Txt(row.main, type.mono, color = if (row.loss) Yo.bad else Yo.text, maxLines = 1)
    }) {
        PiFacts(row.figures)
        if (row.figures.isNotEmpty() && row.lines.isNotEmpty()) RowLine(Modifier.padding(vertical = 8.dp))
        row.lines.forEach { Txt(it, type.body, Modifier.padding(vertical = 2.dp), Yo.text2) }
    }
    if (!last) RowLine()
}

private fun LazyListScope.where(where: PiWhere, full: Boolean, onFull: (String) -> Unit) {
    ranked("where", where.rows, where.empty, where.top, full, onFull) { row, last ->
        SystemRow(row)
        if (!last) RowLine()
    }
    piNotes("notes:where", where.notes)
}

@Composable
private fun SystemRow(row: PiSystemRow) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                Place(row.name, row.sec, row.secClass, style = type.bodyStrong)
                if (row.inUse) Tag("in use", TagTone.Accent, Modifier.padding(start = 8.dp))
            }
            Txt(row.score, type.mono, maxLines = 1)
        }
        Txt("Jumps ${row.jumps} · Low-sec jumps ${row.lowsecJumps}", type.meta)
        Txt(row.planets, type.meta)
    }
}

/** The totals and warnings, then each character's planets slot by slot. */
private fun LazyListScope.plan(plan: PiPlan, now: Long, open: Set<String>, onToggle: (String) -> Unit) {
    item(key = "plan-totals") {
        Column {
            Card {
                PiFacts(plan.totals)
                plan.coloniesNow.at(now)?.let { Txt(it.text, type.meta, Modifier.padding(top = 8.dp)) }
            }
            plan.warnings.forEach { Txt(it, type.body, Modifier.padding(top = 10.dp), Yo.accent) }
        }
    }
    plan.characters.forEach { character ->
        val count = character.slots.size + character.empty
        item(key = "plan:${character.id}") {
            Column(Modifier.padding(top = 16.dp).cardSegment(first = true, last = count == 0)) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 12.dp)) {
                    CardHead(character.name)
                    Txt(character.used, type.meta)
                }
                if (count > 0) RowLine()
            }
        }
        items(character.slots.size, key = { "slot:${character.slots[it].key}" }) { i ->
            val slot = character.slots[i]
            val last = i == count - 1
            Column(Modifier.cardSegment(first = false, last = last)) { PiRowCard(slot, "slot:${slot.key}", last, open, onToggle) }
        }
        items(character.empty, key = { "empty:${character.id}:$it" }) { i ->
            val last = i == character.empty - 1
            Column(Modifier.cardSegment(first = false, last = last)) {
                Txt("Empty", type.meta, Modifier.padding(horizontal = 12.dp, vertical = 12.dp))
                if (!last) RowLine()
            }
        }
    }
    piNotes("notes:plan", plan.notes)
}
