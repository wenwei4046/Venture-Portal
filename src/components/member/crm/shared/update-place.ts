"use client";

import { useEffect, useRef } from "react";
import { isTypingField } from "@/lib/app-update";
import { placeAfterUpdate, updateHere, updateOnPlace } from "@/lib/update-moment";
import { initialSalesUi, type SalesTab, type SalesUi } from "../sales/ui";
import { initialPanelUi, type PanelTab, type PanelUi } from "../panel/ui";
import type { NavFrame } from "./nav-history";
import { navFrameOf, type NavSnap } from "./nav-frame";

/**
 * A new release in the CRM (2026-12-25, the user: the CRM too should take it on the next click). The CRM changes no
 * address, so components/pwa/UpdatePrompt cannot see one move about in it: the CRM says so itself, each time its place
 * changes, and is loaded again there. The desktop's place is kept already (desk/nav.ts); the phone's is kept for that one
 * reload — its tab, and a chat open over it: the CRM opens on the tab, then opens the chat, so the phone's Back leads
 * from it to the list as before. Anything else open over them (a sheet, a sub-page) is waited out.
 */

/** Once the place has settled: the phone's own history step (shared/nav-history.ts) is taken back a moment after a ‹. */
const SETTLE_MS = 600, AGAIN_MS = 200, LOOKS = 20;

/** Fields that hold work not saved or sent, beside any named *Draft / *Drafts / *Typing. */
const HELD = new Set(["draft", "undo", "book", "cform", "cAdd", "rename", "labelForm", "labPop", "outcomeAsk", "rebookFor", "rec", "sending", "pPick",
  "pRec", "pForm", "pBook", "pLabel", "rmEdit", "adEd", "ftEd", "ftx", "bp", "tplEd", "applyPick", "replyTo", "reply", "pReply", "addCust", "chNew", "chDirty",
  "chDn", "srBlk", "srNewT", "mwt", "split", "cfNew", "cltEdit", "cltUploading", "cltImporting", "cfPv", "labNew"]);
/** The phone's picked photo is `pick` in Mine's state; the desktop's `pick` is a menu row. */
const isHeldName = (k: string) => HELD.has(k) || /(Draft|Drafts|Typing)$/.test(k);

function holds(v: unknown): boolean {
  if (v === null || v === undefined || v === false || v === "") return false;
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.values(v).some(holds);
  return true;
}

/** Does this screen state hold something a reload would lose? */
export function holdsWork(ui: object): boolean {
  return Object.entries(ui).some(([k, v]) => isHeldName(k) && holds(v));
}

/** The phone with nothing open: what each layer reads then (one, moreView, is "main", not null). */
const BARE = navFrameOf(initialSalesUi(), initialPanelUi(), null, null, null).shape;

/** The phone's place: its side and tabs, and a chat open over them (Mine's or the Team side's); null under anything else. */
export function phonePlace(frame: NavFrame<NavSnap> | null): string | null {
  if (!frame) return null;
  const { side, tab, ptab, ...layers } = frame.shape;
  if (side === undefined || Object.entries(layers).some(([k, v]) => k !== "s.chat" && k !== "p.lead" && v !== BARE[k])) return null;
  const { hodMode, viewing, teamAs } = frame.snap;
  return JSON.stringify({ hodMode, viewing, teamAs, tab, ptab, chat: layers["s.chat"] ?? null, lead: layers["p.lead"] ?? null });
}

export interface PhonePlace { hodMode: NavSnap["hodMode"]; viewing: string | null; teamAs: string | null; tab: SalesTab; ptab: PanelTab; chat: string | null; lead: string | null }

/** Where the phone's CRM stood when a release loaded it again — once; null on any other opening. */
export function phonePlaceAfterUpdate(): PhonePlace | null {
  const raw = placeAfterUpdate("crm");
  if (!raw) return null;
  try { return JSON.parse(raw) as PhonePlace; } catch { return null; }
}

/** `place` changing (never its first value) loads a waiting release, unless `held`. */
function useUpdateOnPlace(place: string | null, held: () => boolean, load: (place: string) => boolean) {
  const was = useRef<string | null | undefined>(undefined);
  const now = useRef({ held, load });
  now.current = { held, load };
  useEffect(() => {
    const first = was.current === undefined;
    if (was.current === place) return;
    was.current = place;
    if (first || place === null) return;
    let looks = 0, timer = 0;
    const look = () => {
      if (now.current.held() || now.current.load(place) || ++looks >= LOOKS) return;
      timer = window.setTimeout(look, AGAIN_MS); // the CRM is reading, or sending
    };
    timer = window.setTimeout(look, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [place]);
}

export function usePhoneUpdate(frame: NavFrame<NavSnap> | null, ui: SalesUi, panelUi: PanelUi) {
  useUpdateOnPlace(phonePlace(frame), () => isTypingField(document.activeElement) || !!ui.pick || holdsWork(ui) || holdsWork(panelUi), place => updateOnPlace("crm", place));
}

export function useDeskUpdate(place: string, ui: object) {
  useUpdateOnPlace(place, () => isTypingField(document.activeElement) || holdsWork(ui), () => updateHere());
}
