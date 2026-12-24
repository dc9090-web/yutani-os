package com.yutanios.app.model

import com.yutanios.app.time.epochMs
import com.yutanios.app.time.whenText

/*
 * What the site works out against "now" for the colonies, done on the phone: which phase holds and
 * what each colony needs next. The rules are the site's `lib/pi/colonies/status.ts`.
 */

interface PiPhase { val from: String? }

/** The last phase whose start is null or has passed; null only for an empty list. */
fun <T : PiPhase> List<T>.at(now: Long): T? =
    lastOrNull { phase -> phase.from == null || epochMs(phase.from).let { it != null && it <= now } } ?: firstOrNull()

enum class PiUrgency { Expired, Soon, Ok, Idle }

/** What a colony needs at `now`. `atMs` is null when idle. */
data class PiNeed(val urgency: PiUrgency, val text: String, val atMs: Long?)

data class PiColonyNow(val colony: PiColony, val phase: PiColonyPhase, val need: PiNeed)

private const val SOON_MS = 24 * 3_600_000L

private fun dueText(reason: String, at: Long, now: Long): String? = when (reason) {
    "noProgram" -> "Extractor has no program"
    "extractor" -> "Extractor ${whenText("ended", "ends", at, now)}"
    "inputs" -> "Inputs ${whenText("ran out", "run out", at, now)}"
    else -> null
}

fun needOf(phase: PiColonyPhase, now: Long): PiNeed {
    // A null time means now. `minByOrNull` keeps the first of a tie, which is the list's order.
    val (at, text) = phase.due
        .mapNotNull { due -> (epochMs(due.at) ?: now).let { at -> dueText(due.reason, at, now)?.let { at to it } } }
        .minByOrNull { it.first }
        ?: return PiNeed(PiUrgency.Idle, phase.idle, null)
    val urgency = when {
        at <= now -> PiUrgency.Expired
        at - now <= SOON_MS -> PiUrgency.Soon
        else -> PiUrgency.Ok
    }
    return PiNeed(urgency, text, at)
}

/** Soonest first, idle last, then by character and planet name. */
fun coloniesByNeed(colonies: List<PiColony>, now: Long): List<PiColonyNow> = colonies
    .map { colony -> (colony.phases.at(now) ?: PiColonyPhase()).let { PiColonyNow(colony, it, needOf(it, now)) } }
    .sortedWith(compareBy<PiColonyNow>({ it.need.atMs ?: Long.MAX_VALUE }, { it.colony.characterName.lowercase() }, { it.colony.planetName.lowercase() }))
