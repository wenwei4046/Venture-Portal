/**
 * Cold lead templates' "Follow up by itself" (2026-12-22, mig 20261222080000): the day 3 and day 5 templates, Chinese and
 * English, one Save — the same choices as the form template's box (vm/form-template.ts).
 */
import type { CrmFollowUp, CrmTemplate } from "@/lib/member/crm-data";
import { formTemplateOptions, type FormTemplateOption } from "./form-template";

export const FOLLOW_UP_OFF: CrmFollowUp = { on: false, d3: { zh: null, en: null }, d5: { zh: null, en: null } };
export const FOLLOW_SLOTS = [["d3", "zh", "Day 3 · Chinese"], ["d3", "en", "Day 3 · English"], ["d5", "zh", "Day 5 · Chinese"], ["d5", "en", "Day 5 · English"]] as const;

export interface FollowUpVM {
  can: boolean;
  saved: CrmFollowUp;
  options: FormTemplateOption[];
  save: (f: CrmFollowUp) => Promise<boolean>;
}

/** A saved pick no longer on the list reads Don't send — the database would send nothing for it. */
export function followUpSaved(f: CrmFollowUp | null | undefined, options: FormTemplateOption[]): CrmFollowUp {
  const ids = new Set(options.map(o => o.id)), keep = (id: string | null) => (id && ids.has(id) ? id : null);
  return f ? { on: f.on, d3: { zh: keep(f.d3.zh), en: keep(f.d3.en) }, d5: { zh: keep(f.d5.zh), en: keep(f.d5.en) } } : FOLLOW_UP_OFF;
}

export const sameFollowUp = (a: CrmFollowUp, b: CrmFollowUp) => a.on === b.on && FOLLOW_SLOTS.every(([d, l]) => a[d][l] === b[d][l]);

export function followUpVM(templates: CrmTemplate[], f: CrmFollowUp | null | undefined, can: boolean, save: (f: CrmFollowUp) => Promise<boolean>): FollowUpVM {
  const options = formTemplateOptions(templates);
  return { can, saved: followUpSaved(f, options), options, save };
}
