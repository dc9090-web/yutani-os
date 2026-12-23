"use client";
import { useEffect, useMemo, useState } from "react";
import { indexProducts } from "../../lib/pi/planner/fit.js";
import { DEFAULT_SETTINGS, parseSettings, type PlannerSettings } from "../../lib/pi/planner/settings.js";
import type { Assumption } from "../../lib/pi/planner/setups.js";
import { assumptionText, buildTables, DEFAULT_MIN_LEVEL, selectedCharacters, sellerOf } from "../../lib/pi/planner/view.js";
import type { PiMarketData, PlannerCharacter } from "../../lib/pi/types.js";
import { roman } from "../../lib/view/format.js";
import { ChainsTable } from "./ChainsTable.js";
import { isDocked, usePanel } from "./PanelShell.js";
import { PiLoading } from "./PiLoading.js";
import { PlannerSettingsBar } from "./PlannerSettingsBar.js";
import { ChainPanel, SetupPanel } from "./SetupPanel.js";
import { SetupsTable } from "./SetupsTable.js";
import { forget, store, storedJson } from "./storage.js";

const SETTINGS_KEY = "pi.planner";

/** The row whose panel is open: a setup by its id, or a chain by its product. */
type Open = { setup: string } | { chain: number };

/**
 * The PI page's Planner tab: the settings, every way to run one planet ranked by profit, and what the
 * same products earn when nothing is bought. The settings are remembered in the browser and, like the
 * Market tab's, read after hydration, so the first client render matches the server's.
 */
export function PiPlanner({ market, characters }: { market: PiMarketData; characters: PlannerCharacter[] }) {
  const [settings, setSettings] = useState<PlannerSettings>(DEFAULT_SETTINGS);
  const { selected: open, select, opener, close } = usePanel<Open>();

  useEffect(() => { setSettings(parseSettings(storedJson(SETTINGS_KEY))); }, []);

  // The docked panel can open on top of the row that was just clicked; the stylesheet's scroll margin
  // brings the row out above it.
  useEffect(() => { if (open !== null && isDocked()) opener.current?.scrollIntoView?.({ block: "nearest" }); }, [open, opener]);

  const index = useMemo(() => indexProducts(market.products), [market]);
  const selected = useMemo(() => selectedCharacters(characters, settings), [characters, settings]);
  const tables = useMemo(
    () => buildTables(market, selected, sellerOf(selected, settings), settings),
    [market, selected, settings],
  );

  if (market.products.length === 0) return <PiLoading />;

  const change = (next: PlannerSettings) => {
    setSettings(next);
    store(SETTINGS_KEY, JSON.stringify(next));
    // With nobody left there are no rows; the panel must not come back with the next character.
    if (selectedCharacters(characters, next).length === 0) select(null);
  };
  const reset = () => {
    setSettings(DEFAULT_SETTINGS);
    forget(SETTINGS_KEY);
    select(null);
  };

  const { planetTypes } = market;
  const { setups, skippedForPrice, chains, chainsSkippedForPrice, owner } = tables;
  const setupId = open !== null && "setup" in open ? open.setup : null;
  const chainId = open !== null && "chain" in open ? open.chain : null;
  const setup = setups.find((s) => s.spec.id === setupId);
  const chain = chains.find((c) => c.productId === chainId);
  const assumes = (assumptions: Assumption[]) => (owner === null ? "" : assumptionText(assumptions, settings, owner));

  return (
    <>
      <PlannerSettingsBar settings={settings} characters={characters} selected={selected} onChange={change} onReset={reset} />
      {owner === null ? (
        <p className="yo-empty">
          {settings.characterIds === null
            ? `No character has Command Center Upgrades ${roman(DEFAULT_MIN_LEVEL)} or higher yet. Tick a character to plan for them.`
            : "Select at least one character to rank setups."}
        </p>
      ) : (
        <>
          <SetupsTable
            setups={setups} skippedForPrice={skippedForPrice} index={index} planetTypes={planetTypes}
            selectedId={setupId} opener={opener} onSelect={(id) => select(id === setupId ? null : { setup: id })}
          />
          <ChainsTable
            chains={chains} skippedForPrice={chainsSkippedForPrice} index={index}
            selectedId={chainId} opener={opener} onSelect={(id) => select(id === chainId ? null : { chain: id })}
          />
        </>
      )}
      {setup === undefined ? null : (
        <SetupPanel
          setup={setup} index={index} planetTypes={planetTypes} selling={settings.selling}
          assumes={assumes(setup.assumptions)} onClose={close}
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
