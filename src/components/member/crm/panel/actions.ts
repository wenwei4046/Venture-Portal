/**
 * What the Control panel changes, on top of everything a chat does (the
 * Principal and the Director reply and book too): send an Organic Lead,
 * move a customer, undo either, the ad rules and full-time allocation, the
 * showrooms, and which notifications are read. Saved first, as everywhere.
 */
import { DEFAULT_CRM_SETTINGS, type ApptType } from "@/lib/member/crm-data";
import { crmWrite, fetchMetaAds, importCrmTemplates, refreshCrmTemplates, submitCrmTemplate } from "@/app/(member)/member/crm-actions";
import { createClient } from "@/lib/supabase/client";
import type { MetaAdRow } from "@/lib/member/crm-ad-names-meta";
import { adToSync } from "@/lib/member/crm-ad-running";
import type { CrmData, CrmFollowUp, CrmFormTemplate, CrmLeave, CrmRoom, CrmTemplate, CrmTemplateGroup, CrmSettings } from "@/lib/member/crm-data";
import type { SalesActions } from "../sales/actions";
import { teamOf } from "../shared/people";
import { newRoomDraftKey } from "@/lib/member/crm-view";
import { officeTime } from "@/lib/office-time";
import type { Dispatch, SetStateAction } from "react";

export interface PanelActions extends SalesActions {
  sendTo(customerId: string, staffId: string | null): Promise<boolean>;
  /** Saved: how many leads waiting Over the limit for this ad the database dealt at once (rev 1011 §6.6); false: not saved. */
  /** Names an ad (crm_name_ad, CRM · Manage); an empty name takes the given name off. */
  nameAd(ad: string, name: string): Promise<boolean>;
  /** Take an ad off Ads performance, or put it back (crm_hide_ad); its leads stay. */
  hideAd(ad: string, on: boolean): Promise<boolean>;
  /** Showrooms › Appointment types, saved whole (crm_save_appt_types). */
  saveApptTypes(types: ApptType[]): Promise<boolean>;
  /** Adds an ad before its first lead (crm_add_ad, CRM · Manage; 2026-10-22): it joins Ads to teams with its run. */
  addAd(ad: { id: string; name: string; status: string; start: string | null; end: string | null; page?: string | null; pageName?: string | null }): Promise<boolean>;
  /** Meta's ads in the connected ad accounts; also adds, by itself, every one running or about to run (`sync`). */
  metaAds(sync: boolean): Promise<MetaAdRow[] | null>;
  /** Settings › General (crm_save_settings, CRM · Manage): the reply lines, the template button, auto-assign. */
  saveSettings(s: CrmSettings): Promise<boolean>;
  /** Cold lead templates' "Send a template when a form comes in" (crm_save_form_template, CRM · Manage; mig 20261130041254). */
  saveFormTemplate(ft: CrmFormTemplate): Promise<boolean>;
  /** Cold lead templates' "Follow up by itself" (crm_save_follow_up, CRM · Manage; mig 20261222080000). */
  saveFollowUp(f: CrmFollowUp): Promise<boolean>;
  /**
   * Cold lead templates' categories (2026-12-11, mig 20261211120000, CRM · Manage): the whole list, in order. A new
   * category comes with an id made here; one left out is taken off every template of the list.
   */
  saveTemplateGroups(groups: CrmTemplateGroup[]): Promise<boolean>;
  /** The categories one template is in (crm_set_template_groups) — its own ticks, never the others'. */
  setTemplateGroups(templateId: string, groupIds: string[]): Promise<boolean>;
  /** A partner's booking link (mig 20261029190000, CRM · Manage): on / off, or a new address. */
  setPartnerLink(id: string, on: boolean | null, newCode: boolean): Promise<boolean>;
  /** Cancel a booking a partner made through its link. */
  cancelPartnerBooking(id: string): Promise<boolean>;
  /** Save, this ad only; `together`: whether it is still counted with the together ads (saved with anything changed, it leaves them). */
  saveAdRule(ad: string, label: string, rule: { mode: "even" | "split" | null; split: Record<string, number>; pm: "cnt" | "pct"; pp: Record<string, number>; tm?: Record<string, "even" | "pct" | "cnt"> }): Promise<false | { dealt: number; together: boolean }>;
  /** Save and apply to all's window (crm_save_ads, 2026-10-24): this setting on the ads ticked, each counting its own leads
   *  (Standard) or all of them together — then they are the together ads, and one together before and not ticked counts on
   *  its own. How many ads it saved, waiting leads it dealt and ads that left the together ads; or false. */
  saveAds(ads: { id: string; label: string }[], together: boolean, rule: { mode: "even" | "split"; split: Record<string, number>; pm: "cnt" | "pct"; pp: Record<string, number>; tm?: Record<string, "even" | "pct" | "cnt"> }): Promise<false | { saved: number; dealt: number; left: number }>;
  saveFtRule(tlId: string, mode: "cnt" | "pct" | "turns", days: number[], vals: Record<string, Record<string, number>>): Promise<boolean>;
  /** Member work type (rev 1011): full time or part time; part time clears their ticked Full time days. */
  setFullTime(staffId: string, on: boolean): Promise<boolean>;
  /** Lock a member out of the dealing for now, or back in (crm_set_locked, CRM · Manage). */
  setLocked(staffId: string, on: boolean): Promise<boolean>;
  /** CRM › Settings › Up next: may this leader act on their people in Up next. */
  setUpNext(staffId: string, on: boolean): Promise<boolean>;
  /** A member's leave (mig 20261029220000, CRM · Manage): add or change one; remove one. */
  saveLeave(leave: { id: string | null; staffId: string; fromAt: string; toAt: string; reason: CrmLeave["reason"]; note: string }): Promise<boolean>;
  deleteLeave(id: string): Promise<boolean>;
  /** Remove a leave from Calendar / People (crm_up_next_end_leave — Up next's End / Cancel leave): one not started yet goes,
   *  one under way ends now. CRM · Manage, or a ticked leader on their own line. */
  removeLeave(id: string): Promise<boolean>;
  /** People's Pause / Resume — the same flag as Up next's (crm_up_next_pause). */
  setPaused(staffId: string, on: boolean): Promise<boolean>;
  /** People's Full time days, Mon = 0 … Sun = 6 (crm_set_person_days): kept in their team's Full time row, where the dealer reads them. */
  setPersonDays(staffId: string, days: number[], tlId: string | null): Promise<boolean>;
  /** Cold lead templates (rev 1011): save a draft, or save and submit a WhatsApp one for Meta's review. */
  saveTemplate(t: { id: string | null; name: string; ch: CrmTemplate["ch"]; body: string; language?: string; category?: string }, submit: boolean): Promise<CrmTemplate | false>;
  templateOn(id: string, on: boolean): Promise<boolean>;
  deleteTemplate(id: string): Promise<boolean>;
  /** Meta's review brought in (on opening the page); the changes arrive with the next read. */
  refreshTemplates(): Promise<void>;
  /** Import from Meta (2026-11-19): the account's approved templates made in WhatsApp Manager; null when it failed (said in a toast). */
  importTemplates(): Promise<{ added: number; skipped: { name: string; reason: string }[] } | null>;
  /** An imported template's header picture / video / PDF: uploaded to bucket crm-templates, then kept (crm_template_header); null takes it away. */
  templateHeader(id: string, file: File | null): Promise<boolean>;
  readNotifs(keys: string[], all?: boolean): void;
  /** The saved showroom's id, or false. */
  saveRoom(room: Omit<CrmRoom, "id"> & { id: string | null }): Promise<string | false>;
  removeRoom(id: string): Promise<boolean>;
  /** v3 T07: a showroom's staff-only remarks (crm_save_showroom_remarks), as the desktop's frame 07. */
  saveRoomRemarks(id: string, remarks: string): Promise<boolean>;
  /** v4 4a: a showroom's draft kept until Publish (crm_save_showroom_draft — the desktop's store; room = its id or "new"); null takes it away. */
  saveRoomDraft?(room: string, draft: Record<string, unknown> | null): Promise<boolean>;
  /** A showroom hands the unit's key over, or not (crm_set_showroom_keys, the owner 2026-10-29). */
  setRoomKeys(id: string, on: boolean): Promise<boolean>;
  /** Hide a showroom from the sales team, or show it again (the owner, 2026-12-21): `active`, all else as saved. */
  setRoomHidden(id: string, on: boolean): Promise<boolean>;
  /** The showrooms in this order (crm_set_showroom_order): every list and picker follows it. */
  orderRooms(ids: string[]): Promise<boolean>;
}

/** The same keys with the same values — as the database compares two saved settings (jsonb: a key missing ≠ a key at 0). */
const sameValues = (a: Record<string, unknown> = {}, b: Record<string, unknown> = {}) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => a[k] === b[k]);

/**
 * `sub`: the Revenue app's view's sub-department (2026-11-23 — "IR 是 IR，DC 是 DC，包括 setting 等等都要分开"; mig
 * 20261124210000). Settings › General, the appointment types, a showroom, a template and Import from Meta are then saved
 * as that one's (the "…_in" writes); none — or a database that names no sub-department yet (no `scope`) — the CRM's own.
 */
export function makePanelActions(base: SalesActions, { live, data, setData, sub }: { live: boolean; data: () => CrmData; setData: Dispatch<SetStateAction<CrmData>>; sub?: () => string | null }): PanelActions {
  const write = async (name: Parameters<typeof crmWrite>[0], args: Record<string, unknown>) => {
    if (!live) return { ok: true as const, data: null as unknown };
    const r = await crmWrite(name, args);
    if (!r.ok) { base.toast(r.error); return null; }
    return r;
  };
  const subNow = () => { const s = sub?.() ?? null; return s && data().scope ? s : null; };
  const api: PanelActions = {
    ...base,
    async sendTo(customerId, staffId) {
      if (!(await write("crm_send_to", { p_contact: customerId, p_staff: staffId }))) return false;
      const team = staffId ? teamOf(staffId, data().people)?.id ?? null : null;
      setData(d => ({ ...d, customers: d.customers.map(c => (c.id === customerId ? { ...c, assignedTo: staffId, teamId: team } : c)) }));
      return true;
    },
    async saveSettings(st) {
      const s = subNow(), args = { p_soon: st.replySoonH, p_urgent: st.replyUrgentH, p_overdue: st.replyOverdueH, p_suggest: st.suggestTemplate, p_auto: st.autoAssign, p_push: st.pushMessages, p_reminders: st.reminders, p_team_alerts: st.teamAlerts, p_send_auto: st.sendAutoReply };
      if (!(await (s ? write("crm_save_settings_in", { p_sub: s, ...args }) : write("crm_save_settings", args)))) return false;
      setData(d => (s ? { ...d, settingsBySub: { ...(d.settingsBySub ?? {}), [s]: st }, ...(s === d.scope ? { settings: st } : {}) } : { ...d, settings: st }));
      return true;
    },
    async saveFormTemplate(ft) {
      const s = subNow(), value = { on: ft.on, zh: ft.zh, en: ft.en, other: ft.other };
      if (!(await (s ? write("crm_save_form_template_in", { p_sub: s, p_value: value }) : write("crm_save_form_template", { p_value: value })))) return false;
      const put = (st: CrmSettings | undefined): CrmSettings => ({ ...(st ?? DEFAULT_CRM_SETTINGS), formTemplate: value });
      setData(d => (s ? { ...d, settingsBySub: { ...(d.settingsBySub ?? {}), [s]: put(d.settingsBySub?.[s]) }, ...(s === d.scope ? { settings: put(d.settings) } : {}) } : { ...d, settings: put(d.settings) }));
      return true;
    },
    async saveFollowUp(f) {
      const s = subNow(), value = { on: f.on, d3: { ...f.d3 }, d5: { ...f.d5 } };
      if (!(await (s ? write("crm_save_follow_up_in", { p_sub: s, p_value: value }) : write("crm_save_follow_up", { p_value: value })))) return false;
      const put = (st: CrmSettings | undefined): CrmSettings => ({ ...(st ?? DEFAULT_CRM_SETTINGS), followUp: value });
      setData(d => (s ? { ...d, settingsBySub: { ...(d.settingsBySub ?? {}), [s]: put(d.settingsBySub?.[s]) }, ...(s === d.scope ? { settings: put(d.settings) } : {}) } : { ...d, settings: put(d.settings) }));
      return true;
    },
    async saveTemplateGroups(groups) {
      const s = subNow(), list = groups.map(g => ({ id: g.id, name: g.name.trim() }));
      if (!(await (s ? write("crm_save_template_groups_in", { p_sub: s, p_groups: list }) : write("crm_save_template_groups", { p_groups: list })))) return false;
      const keep = new Set(list.map(g => g.id));
      const put = (st: CrmSettings | undefined): CrmSettings => ({ ...(st ?? DEFAULT_CRM_SETTINGS), templateGroups: list });
      setData(d => ({
        ...(s ? { ...d, settingsBySub: { ...(d.settingsBySub ?? {}), [s]: put(d.settingsBySub?.[s]) }, ...(s === d.scope ? { settings: put(d.settings) } : {}) } : { ...d, settings: put(d.settings) }),
        // A category taken off the list is off its templates too, as the database did.
        templates: (d.templates ?? []).map(t => (t.groups?.some(g => !keep.has(g)) ? { ...t, groups: t.groups.filter(g => keep.has(g)) } : t)),
      }));
      return true;
    },
    async setTemplateGroups(templateId, groupIds) {
      if (!(await write("crm_set_template_groups", { p_template: templateId, p_groups: groupIds }))) return false;
      setData(d => ({ ...d, templates: (d.templates ?? []).map(t => (t.id === templateId ? { ...t, groups: groupIds } : t)) }));
      return true;
    },
    async setPartnerLink(id, on, newCode) {
      const r = await write("crm_partner_link_set", { p_id: id, p_on: on, p_new_code: newCode });
      if (!r) return false;
      const l = r.data as { id: string; name: string; code: string; on: boolean } | null;
      setData(d => ({ ...d, partnerLinks: (d.partnerLinks ?? []).map(x => (x.id === id ? (l ?? { ...x, on: on ?? x.on }) : x)) }));
      return true;
    },
    async cancelPartnerBooking(id) {
      if (!(await write("crm_partner_booking_cancel", { p_id: id }))) return false;
      setData(d => ({ ...d, partnerBookings: (d.partnerBookings ?? []).map(b => (b.id === id ? { ...b, state: "cancelled" as const } : b)) }));
      return true;
    },
    async addAd(ad) {
      if (!(await write("crm_add_ad", { p_ad: ad.id, p_name: ad.name, p_status: ad.status || null, p_start: ad.start, p_end: ad.end, p_page: ad.page ?? null, p_page_name: ad.pageName ?? null }))) return false;
      setData(d => {
        const cur = d.adNames?.[ad.id];
        return { ...d, adNames: { ...(d.adNames ?? {}), [ad.id]: { name: cur?.source === "manual" ? cur.name : ad.name || cur?.name || `Ad ${ad.id}`, source: cur?.source ?? "meta",
          status: ad.status || cur?.status || null, statusAt: new Date().toISOString(), added: true, startAt: ad.start ?? cur?.startAt ?? null, endAt: ad.end, pageId: ad.page ?? cur?.pageId ?? null, pageName: ad.pageName ?? cur?.pageName ?? null } } };
      });
      return true;
    },
    async metaAds(sync) {
      if (!live) return null;
      const r = await fetchMetaAds();
      if (!r.ok) return null;
      if (sync) {
        const now = new Date(), have = data().adNames ?? {};
        for (const a of r.ads) {
          const h = have[a.id];
          if (!adToSync(a, now) || (h?.added && h.status === a.status && (h.startAt ?? null) === a.start && (h.endAt ?? null) === a.end && (h.pageId ?? null) === a.page)) continue;
          await api.addAd(a);
        }
      }
      return r.ads;
    },
    async nameAd(ad, name) {
      const nm = name.trim();
      if (!(await write("crm_name_ad", { p_ad: ad, p_name: nm }))) return false;
      // The screen follows at once: the names, and every customer from that ad (their `ad`), back to Meta's headline when cleared.
      setData(d => {
        const names = { ...(d.adNames ?? {}) };
        if (nm) names[ad] = { name: nm, source: "manual" }; else delete names[ad];
        return { ...d, adNames: names, customers: d.customers.map(c => (c.adId === ad ? { ...c, ad: nm || c.adHeadline || `Ad ${ad}` } : c)) };
      });
      return true;
    },
    async saveApptTypes(types) {
      const s = subNow();
      if (!(await (s ? write("crm_save_appt_types_in", { p_sub: s, p_types: types }) : write("crm_save_appt_types", { p_types: types })))) return false;
      setData(d => (s ? { ...d, apptTypesBySub: { ...(d.apptTypesBySub ?? {}), [s]: types }, ...(s === d.scope ? { apptTypes: types } : {}) } : { ...d, apptTypes: types }));
      return true;
    },
    async hideAd(ad, on) {
      if (!(await write("crm_hide_ad", { p_ad: ad, p_on: on }))) return false;
      setData(d => {
        const names = { ...(d.adNames ?? {}) }, cur = names[ad] ?? { name: d.customers.find(c => c.adId === ad)?.ad ?? `Ad ${ad}`, source: "manual" as const };
        names[ad] = { ...cur, hidden: on || undefined };
        return { ...d, adNames: names };
      });
      return true;
    },
    async saveAdRule(ad, label, rule) {
      const tm = rule.mode === "split" ? rule.tm ?? {} : {};
      const r = await write("crm_save_ad_assign", { p_ad: ad, p_label: label, p_mode: rule.mode, p_team_split: rule.split, p_people_mode: rule.pm, p_people: rule.pp, p_team_modes: tm });
      if (!r) return false;
      // The saved row: an ad saved on its own with anything changed has left the ads counted together (mig 20261025121500);
      // the demo, which saves nothing, asks the same of the rule it had.
      const row = r.data as { dealt?: number; together?: boolean } | null, old = data().adRules.find(x => x.adId === ad);
      const together = live ? !!row?.together
        : !!old?.together && old.mode === rule.mode && old.pm === rule.pm && sameValues(old.split, rule.split) && sameValues(old.pp, rule.pp) && sameValues(old.tm, tm);
      setData(d => ({
        ...d,
        adRules: [...d.adRules.filter(r => r.adId !== ad),
          ...(rule.mode ? [{ adId: ad, label, mode: rule.mode, split: rule.split, pm: rule.pm, pp: rule.pp, tm, startedAt: d.adRules.find(r => r.adId === ad)?.startedAt ?? new Date().toISOString(), ...(together ? { together: true } : {}) }] : [])],
      }));
      // The leads it dealt arrive with the next read (every 5 s); the toast says how many.
      return { dealt: Number(row?.dealt ?? 0), together };
    },
    async saveAds(ads, together, rule) {
      const tm = rule.mode === "split" ? rule.tm ?? {} : {};
      const r = await write("crm_save_ads", { p_ads: Object.fromEntries(ads.map(a => [a.id, a.label])), p_together: together, p_mode: rule.mode, p_team_split: rule.split, p_people_mode: rule.pm, p_people: rule.pp, p_team_modes: tm });
      if (!r) return false;
      // The ads ticked hold this setting; counted together, they are the together ads and one together before counts alone.
      // A new mode starts a new count, and so does joining the together ads or leaving them (the database does the same).
      const ids = ads.map(a => a.id), at = new Date().toISOString(), before = data().adRules;
      const left = together ? before.filter(x => x.together && !ids.includes(x.adId)).length : 0;
      setData(d => ({
        ...d,
        adRules: [...d.adRules.filter(x => !ids.includes(x.adId)).map(x => (together && x.together ? { ...x, together: false, startedAt: at } : x)), ...ids.map(id => {
          const old = d.adRules.find(x => x.adId === id);
          return { adId: id, label: ads.find(a => a.id === id)?.label ?? old?.label ?? "", mode: rule.mode, split: rule.split, pm: rule.pm, pp: rule.pp, tm,
            startedAt: old && old.mode === rule.mode && !!old.together === together ? old.startedAt : at, ...(together ? { together: true } : {}) };
        })],
      }));
      const got = r.data as { saved?: number; dealt?: number; left?: number } | null;
      return { saved: Number(got?.saved ?? ids.length), dealt: Number(got?.dealt ?? 0), left: Number(got?.left ?? left) };
    },
    async saveFtRule(tlId, mode, days, vals) {
      if (!(await write("crm_save_fulltime", { p_tl: tlId, p_mode: mode, p_days: days, p_vals: vals }))) return false;
      setData(d => ({ ...d, ftRules: [...d.ftRules.filter(r => r.tlId !== tlId), { tlId, mode, days, vals }] }));
      return true;
    },
    async setLocked(staffId, on) {
      if (!(await write("crm_set_locked", { p_staff: staffId, p_locked: on }))) return false;
      setData(d => ({ ...d, lockedStaff: on ? [...new Set([...(d.lockedStaff ?? []), staffId])] : (d.lockedStaff ?? []).filter(id => id !== staffId) }));
      return true;
    },
    async setUpNext(staffId, on) {
      if (!(await write("crm_set_up_next", { p_staff: staffId, p_on: on }))) return false;
      setData(d => ({ ...d, upNextStaff: on ? [...new Set([...(d.upNextStaff ?? []), staffId])] : (d.upNextStaff ?? []).filter(id => id !== staffId) }));
      return true;
    },
    async saveLeave(l) {
      const r = await write("crm_up_next_save_leave", { p_id: l.id, p_staff: l.staffId, p_from: `${l.fromAt}:00+08:00`, p_to: `${l.toAt}:00+08:00`, p_reason: l.reason, p_note: l.note });
      if (!r) return false;
      const id = typeof r.data === "string" ? r.data : l.id ?? `local-${Date.now()}`;
      setData(d => ({ ...d, leaves: [...(d.leaves ?? []).filter(x => x.id !== l.id), { id, staffId: l.staffId, from: l.fromAt.slice(0, 10), to: l.toAt.slice(0, 10), fromAt: l.fromAt, toAt: l.toAt, reason: l.reason, note: l.note }].sort((a, b) => a.from.localeCompare(b.from)) }));
      return true;
    },
    async deleteLeave(id) {
      if (!(await write("crm_delete_leave", { p_id: id }))) return false;
      setData(d => ({ ...d, leaves: (d.leaves ?? []).filter(x => x.id !== id) }));
      return true;
    },
    async removeLeave(id) {
      if (!(await write("crm_up_next_end_leave", { p_id: id }))) return false;
      const now = officeTime().format("YYYY-MM-DDTHH:mm");
      setData(d => ({ ...d, leaves: (d.leaves ?? []).flatMap(x => x.id !== id ? [x] : x.fromAt > now ? [] : [{ ...x, toAt: now, to: now.slice(0, 10) }]) }));
      return true;
    },
    async setPaused(staffId, on) {
      if (!(await write("crm_up_next_pause", { p_staff: staffId, p_on: on }))) return false;
      setData(d => ({ ...d, people: d.people.map(p => (p.id === staffId ? { ...p, paused: on } : p)) }));
      return true;
    },
    async setPersonDays(staffId, days, tlId) {
      const r = await write("crm_set_person_days", { p_staff: staffId, p_days: days });
      if (!r) return false;
      setData(d => {
        // The same row the database wrote: their team's (whose rule lists them, else the first whose team holds them).
        const row = d.ftRules.find(x => staffId in x.vals) ?? d.ftRules.find(x => x.tlId === tlId);
        const vals = (rule: { vals: Record<string, Record<string, number>> }) => {
          const { [staffId]: _was, ...rest } = rule.vals;
          return days.length ? { ...rest, [staffId]: Object.fromEntries(days.map(k => [String(k), 1])) } : rest;
        };
        const ftRules = row ? d.ftRules.map(x => {
          if (x !== row) return x;
          const v = vals(x);
          return { ...x, mode: "turns" as const, vals: v, days: [...new Set(Object.values(v).flatMap(m => Object.entries(m).filter(([, n]) => n > 0).map(([k]) => Number(k))))].sort() };
        }) : tlId && days.length ? [...d.ftRules, { tlId, mode: "turns" as const, days: [...days].sort(), vals: { [staffId]: Object.fromEntries(days.map(k => [String(k), 1])) } }] : d.ftRules;
        return { ...d, ftRules, people: d.people.map(p => (p.id === staffId ? { ...p, fullTime: days.length > 0 } : p)) };
      });
      return true;
    },
    async setFullTime(staffId, on) {
      if (!(await write("crm_set_full_time", { p_staff: staffId, p_full_time: on }))) return false;
      setData(d => ({
        ...d,
        people: d.people.map(p => (p.id === staffId ? { ...p, fullTime: on } : p)),
        // Part time leaves Full time lead allocation: the database cleared their ticked days; so does the screen.
        ftRules: on ? d.ftRules : d.ftRules.map(r => { const { [staffId]: _gone, ...vals } = r.vals; return { ...r, vals }; }),
      }));
      return true;
    },
    async saveTemplate(t, submit) {
      const putT = (x: CrmTemplate) => setData(d => ({ ...d, templates: (d.templates ?? []).some(y => y.id === x.id) ? (d.templates ?? []).map(y => (y.id === x.id ? x : y)) : [...(d.templates ?? []), x] }));
      if (submit && t.ch !== "whatsapp") { base.toast("Messenger templates are not connected yet — save it as a draft."); return false; }
      if (!live) {
        const was = (data().templates ?? []).find(y => y.id === t.id);
        const x: CrmTemplate = { id: t.id ?? `t${Date.now()}`, name: t.name.trim(), ch: t.ch, body: t.body.trim(), st: submit ? "review" : "draft", on: false, metaName: was?.metaName ?? null, language: t.language ?? was?.language ?? "en", category: t.category ?? was?.category ?? "MARKETING", reason: null };
        putT(x);
        return x;
      }
      // Its language and category too (2026-11-04): the six-argument save; one opened before keeps both (four arguments).
      // The view's sub-department's (mig 20261124210000): a new one goes on its list, one of another's is refused.
      const was = (data().templates ?? []).find(y => y.id === t.id), vsub = subNow();
      const args = { p_id: t.id, p_name: t.name, p_channel: t.ch, p_body: t.body,
        p_language: t.language ?? was?.language ?? "en", p_category: t.category ?? was?.category ?? "MARKETING" };
      const r = await (vsub ? write("crm_save_template_in", { p_sub: vsub, ...args }) : write("crm_save_template", args));
      if (!r) return false;
      const row = r.data as { id: string; name: string; channel: CrmTemplate["ch"]; body: string; status: CrmTemplate["st"]; is_on: boolean; meta_name: string | null; language: string; reject_reason: string | null; category: string; sub_department_id?: string | null };
      const tsub = row.sub_department_id ?? was?.sub ?? vsub;
      let x: CrmTemplate = { id: row.id, name: row.name, ch: row.channel, body: row.body, st: row.status, on: row.is_on, metaName: row.meta_name, language: row.language, category: row.category, reason: row.reject_reason, ...(tsub ? { sub: tsub } : {}) };
      putT(x);
      // Unchanged and already with Meta (In review / Approved): nothing to submit again.
      if (!submit || (x.st !== "draft" && x.st !== "rejected")) return x;
      const s = await submitCrmTemplate(x.id);
      if (!s.ok) { base.toast(s.error); return false; }
      x = { ...x, st: s.status, on: false, metaName: s.metaName, reason: null };
      putT(x);
      return x;
    },
    async templateOn(id, on) {
      if (!(await write("crm_template_on", { p_id: id, p_on: on }))) return false;
      setData(d => ({ ...d, templates: (d.templates ?? []).map(y => (y.id === id ? { ...y, on } : y)) }));
      return true;
    },
    async deleteTemplate(id) {
      if (!(await write("crm_delete_template", { p_id: id }))) return false;
      setData(d => ({ ...d, templates: (d.templates ?? []).filter(y => y.id !== id) }));
      return true;
    },
    async importTemplates() {
      if (!live) { base.toast("Import from Meta works on the live CRM only."); return null; }
      const r = await importCrmTemplates(subNow());
      if (!r.ok) { base.toast(r.error); return null; }
      return { added: r.added, skipped: r.skipped };
    },
    async templateHeader(id, file) {
      if (!live) return false;
      let path: string | null = null, mime: string | null = null, name: string | null = null;
      if (file) {
        mime = (file.type || "").split(";")[0].trim().toLowerCase();
        name = (file.name || "file").replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
        const ext = (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? (mime === "application/pdf" ? "pdf" : mime.split("/")[1] ?? "bin")).toLowerCase();
        path = `${id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const up = await createClient().storage.from("crm-templates").upload(path, file, { contentType: mime, upsert: false });
        if (up.error) { base.toast(/mime|type/i.test(up.error.message) ? "This template takes a JPG / PNG picture, an MP4 video or a PDF." : /size|exceed/i.test(up.error.message) ? "That file is too big." : "The file could not be uploaded. Try again."); return false; }
      }
      const r = await write("crm_template_header", { p_id: id, p_path: path, p_mime: mime, p_name: name });
      if (!r) return false;
      setData(d => ({ ...d, templates: (d.templates ?? []).map(y => (y.id === id ? { ...y, headerName: file ? name : null, on: file ? y.on : false } : y)) }));
      return true;
    },
    async refreshTemplates() {
      if (!live) return;
      const r = await refreshCrmTemplates();
      if (!r.ok) base.toast(r.error);
    },
    readNotifs(keys, all = false) {
      setData(d => ({ ...d, notifRead: all ? [] : [...new Set([...d.notifRead, ...keys])], notifsSeenAt: all ? new Date().toISOString() : d.notifsSeenAt }));
      if (live) void crmWrite("crm_read_notifs", { p_keys: keys, p_all: all });
    },
    async saveRoom(room) {
      // The view's sub-department's (mig 20261124210000): a new showroom goes on its list, one of another's is refused.
      const s = subNow(), args = { p_id: room.id, p_name: room.name, p_address: room.address, p_slots: room.slots, p_cap: room.cap, p_weekly: room.weekly, p_blocks: room.blocks, p_active: room.active };
      const r = await (s ? write("crm_save_showroom_full_in", { p_sub: s, ...args }) : write("crm_save_showroom_full", args));
      if (!r) return false;
      const saved = r.data as { id: string; sub_department_id?: string | null } | null;
      const was = room.id ? data().rooms.find(x => x.id === room.id) : undefined, rsub = saved?.sub_department_id ?? was?.sub ?? s;
      const next: CrmRoom = { ...room, id: saved?.id ?? room.id ?? `r${Date.now()}`, ...(rsub ? { sub: rsub } : {}) };
      setData(d => ({ ...d, rooms: d.rooms.some(x => x.id === next.id) ? d.rooms.map(x => (x.id === next.id ? next : x)) : [...d.rooms, next] }));
      return next.id;
    },
    async saveRoomRemarks(id, remarks) {
      if (!(await write("crm_save_showroom_remarks", { p_id: id, p_remarks: remarks }))) return false;
      setData(d => ({ ...d, rooms: d.rooms.map(r => (r.id === id ? { ...r, remarks } : r)) }));
      return true;
    },
    async saveRoomDraft(room0, draft) {
      // A new showroom's draft is the view's sub-department's own (crm-view.ts › newRoomDraftKey).
      const room = room0 === "new" ? newRoomDraftKey(data(), subNow()) : room0;
      if (!(await write("crm_save_showroom_draft", { p_room: room, p_draft: draft }))) return false;
      const by = data().viewerId;
      setData(d => {
        const next = { ...(d.roomDrafts ?? {}) };
        if (draft) next[room] = { draft, by, at: new Date().toISOString() }; else delete next[room];
        return { ...d, roomDrafts: next };
      });
      return true;
    },
    async setRoomHidden(id, on) {
      const r = data().rooms.find(x => x.id === id);
      if (!r || r.deleted || r.virtual) return false;
      return !!(await api.saveRoom({ ...r, active: !on }));
    },
    async setRoomKeys(id, on) {
      if (!(await write("crm_set_showroom_keys", { p_id: id, p_on: on }))) return false;
      setData(d => ({ ...d, rooms: d.rooms.map(r => (r.id === id ? { ...r, keys: on } : r)) }));
      return true;
    },
    async orderRooms(ids) {
      // On screen at once; put back if the database refuses.
      const before = data().rooms, rank = new Map(ids.map((id, i) => [id, i]));
      setData(d => ({ ...d, rooms: [...d.rooms].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6)) }));
      if (await write("crm_set_showroom_order", { p_ids: ids })) return true;
      setData(d => ({ ...d, rooms: before }));
      return false;
    },
    // Delete = gone from the lists, its past visits keep their showroom; refused while visits are upcoming (crm_delete_showroom,
    // the desktop's rule — v3 T07 links the two).
    async removeRoom(id) {
      if (!data().rooms.some(r => r.id === id)) return false;
      if (!(await write("crm_delete_showroom", { p_id: id }))) return false;
      setData(d => ({ ...d, rooms: d.rooms.map(r => (r.id === id ? { ...r, active: false, deleted: true } : r)) }));
      return true;
    },
  };
  return api;
}
