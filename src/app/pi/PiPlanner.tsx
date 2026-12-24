"use client";
import { useEffect, useMemo, useState } from "react";
import type { ColoniesTotal } from "../../lib/pi/colonies/total.js";
import { indexProducts } from "../../lib/pi/planner/fit.js";
import { indexObservations } from "../../lib/pi/planner/observations.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import type { Assumption } from "../../lib/pi/planner/setups.js";
import { chosenSystems, scoreSystems } from "../../lib/pi/planner/systems.js";
import { assumptionText, buildContext, buildTables, DEFAULT_MIN_LEVEL, planFor, selectedCharacters, sellerOf, slotsWithKeys, toggleSystem } from "../../lib/pi/planner/view.js";
import type { PiMarketData, PiObservations, PiSystem, PlannerCharacter } from "../../lib/pi/types.js";
import { roman } from "../../lib/view/format.js";
import { ChainsTable } from "./ChainsTable.js";
import { isDocked, usePanel } from "./PanelShell.js";
import { PiLoading } from "./PiLoading.js";
import { PlanSection } from "./PlanSection.js";
import { PlannerSettingsBar } from "./PlannerSettingsBar.js";
import { ChainPanel, SetupPanel } from "./SetupPanel.js";
import { SetupsTable } from "./SetupsTable.js";
import { SystemPlanets } from "./SystemPlanets.js";
import { SystemsTable } from "./SystemsTable.js";
import { useObservations } from "./use-observations.js";
import { usePlannerSettings } from "./use-planner-settings.js";

/** The row whose panel is open: a setup by its id, a chain by its product, or a slot of the plan by its key. */
type Open = { setup: string } | { chain: number } | { slot: string };

/**
 * The PI page's Planner tab: the settings, every way to run one planet ranked by profit, what the same
 * products earn when nothing is bought, the low-sec systems to extract in, and the plan for every planet.
 * The settings are kept on the server, which hands them to the page.
 */
export function PiPlanner({ market, characters, systems, observations: loaded, coloniesPerDay, savedSettings, loadedAt }: {
  market: PiMarketData;
  characters: PlannerCharacter[];
  /** Within the widest search distance; empty until the map is imported. */
  systems: PiSystem[];
  /** The readings, typed and from colonies, when the page was loaded. */
  observations: PiObservations;
  /** What the colonies make now; null when there are none. */
  coloniesPerDay: ColoniesTotal | null;
  /** The stored settings; null when none are. */
  savedSettings: PlannerSettings | null;
  /** When the page was loaded. */
  loadedAt: number;
}) {
  const { settings, change: changeSettings, reset: resetSettings, failed: notSaved } = usePlannerSettings(savedSettings, loadedAt);
  const { selected: open, select, opener, close } = usePanel<Open>();
  /** The system whose planets are listed. */
  const [systemId, setSystemId] = useState<number | null>(null);
  const { observations, save, failed, forget: forgetFailed } = useObservations(loaded);

  // The docked panel can open on top of the row that was just clicked; the stylesheet's scroll margin
  // brings the row out above it.
  useEffect(() => { if (open !== null && isDocked()) opener.current?.scrollIntoView?.({ block: "nearest" }); }, [open, opener]);

  const index = useMemo(() => indexProducts(market.products), [market]);
  const selected = useMemo(() => selectedCharacters(characters, settings), [characters, settings]);
  const seller = sellerOf(selected, settings);
  const tables = useMemo(() => buildTables(market, selected, seller, settings), [market, selected, seller, settings]);
  const obs = useMemo(() => indexObservations(observations), [observations]);
  const context = useMemo(() => buildContext(market, selected, seller, settings, obs), [market, selected, seller, settings, obs]);
  const scored = useMemo(() => (context === null ? [] : scoreSystems(systems, context)), [systems, context]);
  const chosen = useMemo(() => chosenSystems(scored, settings), [scored, settings]);
  const plan = useMemo(() => (context === null ? null : planFor(context, selected, chosen)), [context, selected, chosen]);

  if (market.products.length === 0) return <PiLoading />;

  const change = (next: PlannerSettings) => {
    changeSettings(next);
    // With nobody left there are no rows; what was open must not come back with the next character.
    if (selectedCharacters(characters, next).length === 0) { select(null); setSystemId(null); }
  };
  const reset = () => {
    resetSettings();
    select(null);
    setSystemId(null);
  };

  const { planetTypes } = market;
  const { setups, skippedForPrice, chains, chainsSkippedForPrice, owner } = tables;
  const setupId = open !== null && "setup" in open ? open.setup : null;
  const chainId = open !== null && "chain" in open ? open.chain : null;
  const slotKey = open !== null && "slot" in open ? open.slot : null;
  const setup = setups.find((s) => s.spec.id === setupId);
  const chain = chains.find((c) => c.productId === chainId);
  const planned = slotKey === null ? undefined : plan?.characters
    .flatMap(({ character, slots }) => slotsWithKeys(slots).map((s) => ({ ...s, character })))
    .find((s) => s.key === slotKey);
  const system = scored.find((s) => s.system.id === systemId);
  const assumes = (assumptions: Assumption[], whose = owner) => (whose === null ? "" : assumptionText(assumptions, settings, whose));

  return (
    <>
      <PlannerSettingsBar settings={settings} characters={characters} planetTypes={planetTypes} selected={selected} onChange={change} onReset={reset} />
      {notSaved ? <p role="status" className="yo-bad">Settings not saved</p> : null}
      {owner === null ? (
        <p className="yo-empty">
          {settings.characterIds === null
            ? `No character has Command Center Upgrades ${roman(DEFAULT_MIN_LEVEL)} or higher yet. Tick a character to plan for them.`
            : "Select at least one character to rank setups."}
        </p>
      ) : (
        <>
          <SetupsTable
            setups={setups} skippedForPrice={skippedForPrice} index={index} market={market} settings={settings} ccLevel={owner.ccLevel}
            selectedId={setupId} opener={opener} onSelect={(id) => select(id === setupId ? null : { setup: id })}
          />
          <ChainsTable
            chains={chains} skippedForPrice={chainsSkippedForPrice} index={index}
            selectedId={chainId} opener={opener} onSelect={(id) => select(id === chainId ? null : { chain: id })}
          />
          <SystemsTable
            systems={systems} scored={scored} chosen={chosen} settings={settings} index={index} planetTypes={planetTypes}
            failed={failed} onDismiss={forgetFailed} selectedId={systemId} onSelect={(id) => setSystemId(id === systemId ? null : id)}
            onToggle={(id) => change(toggleSystem(settings, id, scored))}
          />
          {system === undefined ? null : (
            <SystemPlanets
              key={system.system.id} scored={system} market={market} index={index} observations={observations}
              onSave={save} onForget={forgetFailed}
            />
          )}
        </>
      )}
      <PlanSection
        plan={plan} coloniesPerDay={coloniesPerDay} settings={settings} market={market} index={index} systems={chosen.map((s) => s.system)}
        selectedKey={slotKey} opener={opener} onSelect={(key) => select(key === slotKey ? null : { slot: key })}
      />
      {setup === undefined ? null : (
        <SetupPanel
          setup={setup} index={index} planetTypes={planetTypes} selling={settings.selling}
          assumes={assumes(setup.assumptions)} onClose={close}
        />
      )}
      {planned === undefined ? null : (
        <SetupPanel
          setup={planned.slot.result} index={index} planetTypes={planetTypes} selling={settings.selling}
          assumes={assumes(planned.slot.result.assumptions, planned.character)}
          slot={planned.slot}
          onClose={close}
        />
      )}
      {chain === undefined ? null : (
        <ChainPanel
          chain={chain} index={index} planetTypes={planetTypes} selling={settings.selling}
          assumes={assumes(chain.assumptions)} onClose={close}
        />
      )}
    </>
  );
}
