// A price says what it is for (the user, 2026-12-24: "需要单位，比方说RM 7 / sqft").
type Item = { code?: string; name?: string; src?: string; unit?: string };
type Line = { code?: string; name?: string; src?: string; unit?: string };

/** A price list's unit as a price says it: "Per sqft" and "1 PCS" are "sqft" and "pcs"; a grade written there (A, BASIC) or a dash is none. */
export function unitWord(unit?: string | null): string {
  const u = String(unit || "").replace(/\s+/g, " ").trim().replace(/^(per|1)\s+/i, "").toLowerCase();
  return /^([^a-z]*|[a-z]|basic)$/.test(u) ? "" : u;
}

const key = (s?: string) => String(s || "").trim().toUpperCase();

/**
 * What one of a line is. The line's own unit, else its item's in the catalogue. The Excel list repeats some codes (EL-05 is
 * an aircond and a lump sum), so the name decides, and a code whose rows differ says nothing rather than a wrong unit.
 */
export function lineUnit(l: Line, items: readonly Item[]): string {
  if (l.unit) return unitWord(l.unit);
  const own = items.filter(i => (i.src === "conts") === (l.src === "conts") && (l.code ? key(i.code) === key(l.code) : !!l.name && key(i.name) === key(l.name)));
  const named = own.find(i => key(i.name) === key(l.name));
  if (named) return unitWord(named.unit);
  const all = new Set(own.map(i => unitWord(i.unit)));
  return all.size === 1 ? [...all][0] : "";
}

/** " / sqft", or nothing. A narrow column breaks before the stroke, never between it and the unit. */
export const per = (unit?: string) => (unit ? ` /\u00a0${unit.replace(/ /g, "\u00a0")}` : "");
