"use client";
import { useEffect, useState, type MouseEvent } from "react";
import type { ProductIndex } from "../../lib/pi/planner/fit.js";
import type { PlannerSettings } from "../../lib/pi/planner/settings.js";
import { extractionRate, type SetupResult } from "../../lib/pi/planner/setups.js";
import type { PiMarketData } from "../../lib/pi/types.js";
import { templateName, templateOf, templatePlanet } from "./template-for.js";

/** How long the button says what came of a press. */
const OUTCOME_MS = 2_000;

async function copied(text: string | null): Promise<boolean> {
  if (text === null) return false;
  try {
    // Missing altogether on a page not served over https.
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** A button that copies `text()` when pressed. Null text or a refused clipboard reads "Copy failed". */
export function CopyTemplate({ text, label }: { text: () => string | null; label: string }) {
  /** An object, so that every press starts the time anew. */
  const [outcome, setOutcome] = useState<{ ok: boolean } | null>(null);
  useEffect(() => {
    if (outcome === null) return;
    const timer = setTimeout(() => setOutcome(null), OUTCOME_MS);
    return () => clearTimeout(timer);
  }, [outcome]);

  const press = async (event: MouseEvent) => {
    // The row it is in opens its panel on a click.
    event.stopPropagation();
    setOutcome({ ok: await copied(text()) });
  };
  const said = outcome === null ? null : outcome.ok ? "Copied" : "Copy failed";
  return (
    <>
      <button type="button" className="yo-btn pi-copy" aria-label={label} onClick={press}>{said ?? "Copy"}</button>
      {/* The button's label hides its words from a screen reader, so the outcome is announced here. */}
      <span role="status" className="yo-visually-hidden">{said}</span>
    </>
  );
}

/** The last cell of a setup's row: the template for exactly that setup. */
export function TemplateCell({ result, ccLevel, market, index, settings }: {
  result: SetupResult;
  /** The command center level the result was fitted for. */
  ccLevel: number;
  market: PiMarketData;
  index: ProductIndex;
  settings: PlannerSettings;
}) {
  const planet = templatePlanet(result.spec, settings.factoryPlanetTypeId, market.buildings);
  return (
    <td role="cell" className="pi-template" data-label="Template">
      <CopyTemplate
        label={`Copy template: ${templateName(result.spec, index, market.planetTypes, planet, ccLevel)}`}
        text={() => templateOf(result, market, index, settings, ccLevel, extractionRate(settings))}
      />
    </td>
  );
}
