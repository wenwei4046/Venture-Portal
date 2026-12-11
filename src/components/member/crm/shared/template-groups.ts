/**
 * The send list's category filter (2026-12-11; Settings › Cold lead templates › Categories, mig 20261211120000): All, then
 * each category at least one of these templates is in, in the order the categories were set. Nothing to filter by (no
 * template in a category) = no chips at all. A template may be in several categories, so it shows under each.
 */
import type { WaTemplate } from "@/lib/whatsapp/send";

export const ALL_GROUPS = "";

export function groupChoices(tpls: Pick<WaTemplate, "groups">[]): string[] {
  const seen: string[] = [];
  for (const t of tpls) for (const g of t.groups ?? []) if (!seen.includes(g)) seen.push(g);
  return seen;
}

export function inGroup<T extends Pick<WaTemplate, "groups">>(tpls: T[], group: string): T[] {
  return group === ALL_GROUPS ? tpls : tpls.filter(t => t.groups?.includes(group));
}

/** The chip a sheet opens on: the one picked before while it still has templates, else All. */
export const keptGroup = (choices: string[], picked: string | undefined) => (picked && choices.includes(picked) ? picked : ALL_GROUPS);
