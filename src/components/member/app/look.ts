"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { repaintStatusBar } from "@/components/pwa/status-bar";
import { APPEARANCE_KEY, DARK, LOOK_KEY } from "./look-boot";

/**
 * IR's own look (2026-12-27 — the owner: Steel in light, Midnight in dark; Fair and DC keep the app's colours).
 *
 * Colours only: globals.css › IR'S OWN LOOK gives the app's tokens (--rv-*, --ds-*, --crm-*) IR's values under
 * `data-rv-look="ir"`, and Midnight's under `data-rv-mode="dark"` with it. Both stand on <html>, so a sheet the CRM
 * hangs on <body> reads them too, and the look on the app's root, so the server's drawing is right from the start.
 * The mode is this phone's choice (Profile › Settings › Appearance): Automatic follows the phone.
 */
export type Appearance = "auto" | "light" | "dark";

export function readAppearance(): Appearance {
  try {
    const kept = localStorage.getItem(APPEARANCE_KEY);
    return kept === "light" || kept === "dark" ? kept : "auto";
  } catch { return "auto"; }
}

function modeOf(appearance: Appearance): "light" | "dark" {
  if (appearance !== "auto") return appearance;
  return typeof matchMedia === "function" && matchMedia(DARK).matches ? "dark" : "light";
}

/** Puts IR's look on the page while `ir`, and answers what Settings › Appearance shows and does. */
export function useIrLook(ir: boolean): { appearance: Appearance; pick: (next: Appearance) => void } {
  const [appearance, setAppearance] = useState<Appearance>("auto");
  useEffect(() => setAppearance(readAppearance()), []);

  useLayoutEffect(() => {
    const html = document.documentElement;
    try { localStorage.setItem(LOOK_KEY, ir ? "ir" : ""); } catch { /* private mode */ }
    if (!ir) { html.removeAttribute("data-rv-look"); repaintStatusBar(); return; }
    const draw = () => { html.setAttribute("data-rv-mode", modeOf(readAppearance())); repaintStatusBar(); };
    html.setAttribute("data-rv-look", "ir");
    draw();
    const media = typeof matchMedia === "function" ? matchMedia(DARK) : null;
    media?.addEventListener?.("change", draw);
    return () => { media?.removeEventListener?.("change", draw); html.removeAttribute("data-rv-look"); };
  }, [ir]);

  const pick = useCallback((next: Appearance) => {
    setAppearance(next);
    try { localStorage.setItem(APPEARANCE_KEY, next); } catch { /* private mode: this visit only */ }
    document.documentElement.setAttribute("data-rv-mode", modeOf(next));
    repaintStatusBar();
  }, []);
  return { appearance, pick };
}
