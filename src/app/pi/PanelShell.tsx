"use client";
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";

/**
 * Which row or product has its panel open, and closing it with the button or Escape. The control that
 * opened it takes `opener` as its ref: focus inside the panel would be lost with it, so it goes back there.
 */
export function usePanel<T>() {
  const [selected, select] = useState<T | null>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const close = () => {
    if (document.activeElement?.closest(".pi-panel")) opener.current?.focus();
    select(null);
  };

  useEffect(() => {
    if (selected === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  return { selected, select, opener, close };
}

/** From this width the stylesheet docks the panel to the window's lower edge (`.pi-panel`). */
export const isDocked = (): boolean => window.matchMedia("(min-width: 900px)").matches;

/** The frame of a detail panel. `subject` identifies what it shows: a new one is scrolled into view. */
export function PanelShell({ title, subject, heading, onClose, children }: {
  title: string;
  subject: number | string;
  heading?: Ref<HTMLHeadingElement>;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!isDocked()) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [subject]);

  return (
    <section ref={panel} className="yo-card pi-panel" aria-labelledby={titleId}>
      <div className="yo-card-head pi-panel-head">
        <h2 ref={heading} tabIndex={-1} id={titleId} className="yo-card-title">{title}</h2>
        <button type="button" className="yo-btn pi-close" aria-label="Close panel" onClick={onClose}>Close</button>
      </div>
      {children}
    </section>
  );
}
