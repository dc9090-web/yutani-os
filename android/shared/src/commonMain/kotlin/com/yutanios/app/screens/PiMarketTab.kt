package com.yutanios.app.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yutanios.app.model.PiMarket
import com.yutanios.app.model.PiProduct
import com.yutanios.app.time.epochMs
import com.yutanios.app.time.relativeTime
import com.yutanios.app.ui.Card
import com.yutanios.app.ui.CardHead
import com.yutanios.app.ui.Disclosure
import com.yutanios.app.ui.Empty
import com.yutanios.app.ui.EveImage
import com.yutanios.app.ui.Gap
import com.yutanios.app.ui.Res
import com.yutanios.app.ui.RowLine
import com.yutanios.app.ui.Tabs
import com.yutanios.app.ui.Tile
import com.yutanios.app.ui.Txt
import com.yutanios.app.ui.type
import com.yutanios.app.ui.whenMissing

/** Which of a product's three prices its row shows. */
enum class PiPriceMode(val label: String) { Sell("Sell"), Buy("Buy"), Split("Split") }

fun PiProduct.price(mode: PiPriceMode): String = when (mode) {
    PiPriceMode.Sell -> sell
    PiPriceMode.Buy -> buy
    PiPriceMode.Split -> split
}

/** The Market tab: every product by tier, at the chosen Jita price. */
internal fun LazyListScope.piMarket(
    state: Res<PiMarket>, mode: PiPriceMode, onMode: (PiPriceMode) -> Unit, now: Long, open: Set<String>, onToggle: (String) -> Unit,
) {
    if (whenMissing(state)) return
    val data = (state as Res.Ready).data
    data.empty?.let {
        item(key = "market-empty") { Card { Empty(it) } }
        return
    }
    item(key = "market-mode") {
        Column(Modifier.padding(bottom = 16.dp)) {
            Tabs(PiPriceMode.entries.map { it.label }, mode.ordinal, { onMode(PiPriceMode.entries[it]) })
            val asOf = epochMs(data.pricesAt)?.let { "Jita prices as of ${relativeTime(it, now)}" } ?: "No Jita prices yet"
            Txt(asOf, type.meta, Modifier.padding(top = 8.dp))
        }
    }
    data.tiers.filter { it.products.isNotEmpty() }.forEach { tier ->
        item(key = "tier:${tier.label}") {
            Column(Modifier.cardSegment(first = true, last = false)) {
                CardHead(tier.label, modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp))
                RowLine()
            }
        }
        items(tier.products.size, key = { "market:${tier.products[it].typeId}" }) { i ->
            val product = tier.products[i]
            val key = "market:${product.typeId}"
            val last = i == tier.products.lastIndex
            Column(Modifier.cardSegment(first = false, last = last)) {
                ProductRow(product, mode, key in open) { onToggle(key) }
                if (!last) RowLine()
            }
        }
        item(key = "tier-gap:${tier.label}") { Gap(16.dp) }
    }
}

@Composable
private fun ProductRow(product: PiProduct, mode: PiPriceMode, open: Boolean, onToggle: () -> Unit) {
    Disclosure(open, onToggle, header = {
        Tile(EveImage.icon(product.typeId), 30.dp)
        Txt(product.name, type.bodyStrong, Modifier.weight(1f))
        Txt(product.price(mode), type.mono, maxLines = 1)
    }) {
        PiFacts(product.figures)
        RowLine(Modifier.padding(vertical = 8.dp))
        PiFacts(product.facts)
    }
}
