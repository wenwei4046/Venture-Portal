/**
 * Cold lead templates in groups; an ad offers its groups first (2026-12-11, mig 20261211180000; crm.md › COLD LEAD
 * TEMPLATES IN GROUPS). A template's group is the owner's own word ("Opening", "Video" …) on one sub-department's list; an
 * ad of that sub-department names the groups its customers are offered FIRST in the cold chat's Send template message —
 * the rest stay below, nothing is hidden. The database's twin: crm_template_group / crm_save_ad_groups (trim, 40
 * characters, each once in the order given, 20 at most).
 */

export const GROUP_MAX = 40;
export const AD_GROUPS_MAX = 20;
/** The filter's "No group" pill. Not a name a group may take (a group is trimmed, never empty). */
export const NO_GROUP = "";

/** A group as the database keeps it: trimmed, null when blank (its length is groupProblem's to judge). */
export function cleanGroup(raw: string | null | undefined): string | null {
  const g = (raw ?? "").trim();
  return g ? g : null;
}

/** An ad's groups as crm_save_ad_groups keeps them: trimmed, blanks dropped, each once, in the order given. */
export function cleanGroups(raw: readonly (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const r of raw) { const g = cleanGroup(r); if (g && !out.includes(g)) out.push(g); }
  return out;
}

/** Why a group cannot be saved, in the database's words; null when it can. */
export function groupProblem(raw: string | null | undefined): string | null {
  const g = cleanGroup(raw);
  return g && g.length > GROUP_MAX ? `A group's name can be up to ${GROUP_MAX} characters.` : null;
}

/** Every group the templates use, A to Z (case ignored), each once. */
export function groupNames(templates: readonly { group?: string | null }[]): string[] {
  const set = new Set<string>();
  for (const t of templates) { const g = cleanGroup(t.group); if (g) set.add(g); }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export interface AdTemplateGroups { sub: string | null; ad: string; groups: string[] }

/** The groups an ad offers first on a sub-department's list ([] for none, or no ad). */
export function adGroupsFor(rows: readonly AdTemplateGroups[] | undefined, sub: string | null | undefined, ad: string | null | undefined): string[] {
  if (!ad || !rows?.length) return [];
  // No sub-department known (a read before mig 20261124210000): the ad's one row, whichever list.
  const row = sub == null ? rows.find(r => r.ad === ad) : rows.find(r => r.ad === ad && (r.sub ?? null) === sub);
  return row ? cleanGroups(row.groups) : [];
}

/**
 * The cold chat's list for a customer whose ad offers `groups`: that ad's templates first — in the order of its groups,
 * each group in the list's own order — marked `pick`, then every other template as the list had them. No groups, or
 * none of the templates in them: the list as it was, nothing marked.
 */
export function orderForAd<T extends { group?: string | null }>(templates: readonly T[], groups: readonly string[]): (T & { pick?: true })[] {
  const want = cleanGroups(groups);
  if (!want.length) return templates.slice();
  const rank = (t: T) => { const g = cleanGroup(t.group); return g ? want.indexOf(g) : -1; };
  const picked = templates.filter(t => rank(t) >= 0).map((t, i) => ({ t, i, r: rank(t) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => ({ ...x.t, pick: true as const }));
  if (!picked.length) return templates.slice();
  return [...picked, ...templates.filter(t => rank(t) < 0)];
}

/** The template list's group filter: "all", NO_GROUP ("No group") or a group's name. */
export function inGroup(t: { group?: string | null }, filter: string): boolean {
  if (filter === "all") return true;
  const g = cleanGroup(t.group);
  return filter === NO_GROUP ? !g : g === filter;
}

/** The line under the cold chat's sheet title when the ad offers groups first: "For this ad: Video · Opening". */
export function adGroupsLine(groups: readonly string[]): string | null {
  const g = cleanGroups(groups);
  return g.length ? `For this ad: ${g.join(" · ")}` : null;
}

/** The groups a list's picked templates come from, in their order — what adGroupsLine names. */
export function pickedGroups(templates: readonly { group?: string | null; pick?: boolean }[]): string[] {
  return cleanGroups(templates.filter(t => t.pick).map(t => t.group));
}

/** A template's title in the cold chat's list: "★ " before one the customer's ad offers first. */
export const pickedTitle = (label: string, pick?: boolean) => (pick ? `★ ${label}` : label);
