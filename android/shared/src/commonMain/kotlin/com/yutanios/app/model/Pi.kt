package com.yutanios.app.model

import kotlinx.serialization.Serializable

/*
 * The three Planetary Interaction resources, field for field: `lib/pi/views/` on the site and
 * `api-fixtures/v1/README.md`. Every figure arrives worded; only the times are worked on here
 * (`PiClock.kt`).
 */

@Serializable data class PiFact(val label: String = "", val value: String = "")

/** `GET /api/v1/pi/market`. */
@Serializable data class PiMarket(val pricesAt: String? = null, val empty: String? = null, val tiers: List<PiTier> = emptyList())
@Serializable data class PiTier(val label: String = "", val products: List<PiProduct> = emptyList())
@Serializable data class PiProduct(
    val typeId: Long = 0, val name: String = "", val sell: String = "—", val buy: String = "—", val split: String = "—",
    val figures: List<PiFact> = emptyList(), val facts: List<PiFact> = emptyList(),
)

/** `GET /api/v1/pi/planner`. */
@Serializable data class PiPlanner(val settings: List<PiFact> = emptyList(), val empty: String? = null, val body: PiPlannerBody? = null)
@Serializable data class PiPlannerBody(val make: PiRows = PiRows(), val chains: PiRows = PiRows(), val where: PiWhere = PiWhere(), val plan: PiPlan = PiPlan())
@Serializable data class PiRows(val caption: String = "", val empty: String? = null, val top: Int = 0, val rows: List<PiRow> = emptyList(), val notes: List<String> = emptyList())

/** `key` is unique in its own list only: `make` and `chains` can hold the same one. */
@Serializable data class PiRow(
    val key: String = "", val typeId: Long = 0, val name: String = "", val tag: String? = null, val detail: String? = null,
    val main: String = "", val loss: Boolean = false, val figures: List<PiFact> = emptyList(), val lines: List<String> = emptyList(),
)
@Serializable data class PiWhere(val caption: String = "", val empty: String? = null, val top: Int = 0, val rows: List<PiSystemRow> = emptyList(), val notes: List<String> = emptyList())
@Serializable data class PiSystemRow(
    val id: Long = 0, val name: String = "", val sec: String = "", val secClass: String = "", val jumps: Int = 0,
    val lowsecJumps: Int = 0, val planets: String = "", val score: String = "", val inUse: Boolean = false,
)
@Serializable data class PiPlan(
    val caption: String = "", val totals: List<PiFact> = emptyList(), val coloniesNow: List<PiColoniesNow> = emptyList(), val warnings: List<String> = emptyList(),
    val characters: List<PiPlanCharacter> = emptyList(), val notes: List<String> = emptyList(),
)
@Serializable data class PiColoniesNow(override val from: String? = null, val text: String = "") : PiPhase
@Serializable data class PiPlanCharacter(val id: Long = 0, val name: String = "", val used: String = "", val slots: List<PiRow> = emptyList(), val empty: Int = 0)

/** `GET /api/v1/pi/colonies`. */
@Serializable data class PiColonies(
    val scopeNotice: String? = null, val used: String = "", val characters: List<PiColonyCharacter> = emptyList(),
    val totals: List<PiTotal> = emptyList(), val empty: String? = null, val colonies: List<PiColony> = emptyList(), val notes: List<String> = emptyList(),
)
@Serializable data class PiColonyCharacter(val id: Long = 0, val name: String = "", val slots: String = "", val checkedAt: String? = null)
@Serializable data class PiTotal(override val from: String? = null, val isk: String = "—", val note: String = "") : PiPhase
@Serializable data class PiColony(
    val key: String = "", val characterName: String = "", val planetName: String = "", val planetType: String = "", val ccLevel: Int = 0,
    val sec: String = "", val secClass: String = "", val extracting: String = "—", val lastUpdate: String? = null,
    val extractors: List<PiExtractor> = emptyList(), val stock: List<String> = emptyList(), val phases: List<PiColonyPhase> = emptyList(),
)
@Serializable data class PiExtractor(val text: String = "", val endsAt: String? = null)
@Serializable data class PiColonyPhase(
    override val from: String? = null, val making: String = "—", val isk: String = "—", val loss: Boolean = false,
    val due: List<PiDue> = emptyList(), val idle: String = "", val factories: List<String> = emptyList(), val imports: List<PiImport> = emptyList(),
    val exports: List<String> = emptyList(), val unpriced: String? = null,
) : PiPhase
@Serializable data class PiDue(val reason: String = "", val at: String? = null)
@Serializable data class PiImport(val text: String = "", val runsOutAt: String? = null)
