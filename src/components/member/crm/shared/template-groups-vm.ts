/**
 * Cold lead templates in groups (2026-12-11, mig 20261211180000; the owner: "比方说A的广告，我用这一类的template"):
 * Settings › Cold lead templates on the phone's Control panel and the desktop. A template carries one group (the
 * owner's own word: Video, Opening …); an ad names the groups its customers are offered FIRST in the cold chat's
 * Send template list, the rest below. One view model for both screens: the filter's pills, a template's picker,
 * the By ad list. The writes are CRM · Manage's (panel/actions.ts › setTemplateGroup / saveAdGroups).
 */
import type { CrmData, CrmTemplate } from "@/lib/member/crm-data";
import { adGroupsFor, groupNames, inGroup, NO_GROUP } from "@/lib/member/crm-template-groups";
import { subOfRow } from "@/lib/member/crm-view";

export interface TemplateGroupActs {
  setTemplateGroup(id: string, group: string): Promise<boolean>;
  saveAdGroups(ad: string, groups: string[]): Promise<boolean>;
}

export interface GroupPill { key: string; label: string; n: number; on: boolean; pick: () => void }
export interface AdGroupRow { ad: string; name: string; leads: number; groups: { name: string; on: boolean; toggle: () => void }[] }
export interface TemplateGroupsVM {
  can: boolean;
  /** All · each group · No group (only while some template has a group). */
  pills: GroupPill[];
  names: string[];
  /** The ads a WhatsApp customer came from, newest lead first; empty while no template has a group. */
  ads: AdGroupRow[];
  busy: boolean;
}

/** Is this template in the filter picked? (`all`, NO_GROUP or a group's name.) */
export const shownIn = (t: Pick<CrmTemplate, "group">, filter: string) => inGroup(t, filter);

/** The ads whose customers a cold chat may be sent a template: WhatsApp customers' ads, newest lead first. */
export function adsForGroups(d: Pick<CrmData, "customers" | "adNames">): { ad: string; name: string; leads: number; last: string }[] {
  const by = new Map<string, { ad: string; name: string; leads: number; last: string }>();
  for (const c of d.customers) {
    if (!c.adId || c.channel !== "whatsapp") continue;
    if (d.adNames?.[c.adId]?.hidden) continue;
    const at = c.createdAt ?? "";
    const r = by.get(c.adId) ?? { ad: c.adId, name: d.adNames?.[c.adId]?.name ?? c.ad ?? c.adId, leads: 0, last: "" };
    r.leads += 1;
    if (at > r.last) r.last = at;
    by.set(c.adId, r);
  }
  return [...by.values()].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : a.name.localeCompare(b.name)));
}

export function templateGroupsVM(opts: {
  data: Pick<CrmData, "templates" | "customers" | "adNames" | "adTemplateGroups" | "scope">;
  can: boolean;
  filter: string;
  setFilter: (f: string) => void;
  busy: boolean;
  act: TemplateGroupActs;
  setBusy: (b: boolean) => void;
}): TemplateGroupsVM {
  const { data, filter, setFilter } = opts;
  const tpls = data.templates ?? [];
  const names = groupNames(tpls);
  const pills: GroupPill[] = names.length
    ? [
      { key: "all", label: "All", n: tpls.length, on: filter === "all", pick: () => setFilter("all") },
      ...names.map(g => ({ key: g, label: g, n: tpls.filter(t => inGroup(t, g)).length, on: filter === g, pick: () => setFilter(g) })),
      { key: NO_GROUP, label: "No group", n: tpls.filter(t => inGroup(t, NO_GROUP)).length, on: filter === NO_GROUP, pick: () => setFilter(NO_GROUP) },
    ]
    : [];
  // The list on screen is one sub-department's (a view's Management; else the CRM's own): its templates say whose.
  const sub = subOfRow(data, tpls[0] ?? {});
  const ads: AdGroupRow[] = names.length ? adsForGroups(data as CrmData).map(a => {
    const cur = adGroupsFor(data.adTemplateGroups, sub, a.ad);
    return { ad: a.ad, name: a.name, leads: a.leads, groups: names.map(g => {
      const on = cur.includes(g);
      return { name: g, on, toggle: () => {
        if (!opts.can || opts.busy) return;
        // Kept in the order they were ticked: the first ticked is offered first.
        const next = on ? cur.filter(x => x !== g) : [...cur, g];
        opts.setBusy(true);
        void opts.act.saveAdGroups(a.ad, next).finally(() => opts.setBusy(false));
      } };
    }) };
  }) : [];
  return { can: opts.can, pills, names, ads, busy: opts.busy };
}
