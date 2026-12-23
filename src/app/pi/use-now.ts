"use client";
import { useEffect, useState } from "react";

const TICK_MS = 60_000;

/** The server's moment for the first paint, so it matches the server's HTML, then the clock, re-read every minute. */
export function useNow(initial: number): number {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}
