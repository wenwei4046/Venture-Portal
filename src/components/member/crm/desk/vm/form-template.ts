/**
 * Cold lead templates' "Send a template when a form comes in" (2026-11-30; the owner: an Instant Form lead is sent its
 * WhatsApp template at once, in the language it picked, and the owner sets which — mig 20261130041254). The box offers,
 * for each language, the view's own Approved WhatsApp templates (what crm_save_form_template takes) or Don't send; one
 * Save. A picked template whose header is a file is said: the CRM does not send it by itself (lib/member/crm-form-template.ts).
 */
import type { CrmFormTemplate, CrmTemplate } from "@/lib/member/crm-data";
import { headerKind } from "@/lib/whatsapp/template-import";

export const FORM_TEMPLATE_OFF: CrmFormTemplate = { on: false, zh: null, en: null, other: null };
export const FORM_LANGS = [["zh", "Chinese"], ["en", "English"], ["other", "Other languages"]] as const;
export type FormLangKey = (typeof FORM_LANGS)[number][0];

export interface FormTemplateOption { id: string; label: string; file: boolean }
export interface FormTemplateVM {
  can: boolean;
  saved: CrmFormTemplate;
  options: FormTemplateOption[];
  save: (ft: CrmFormTemplate) => Promise<boolean>;
}

/** The view's templates that may be picked: Approved, WhatsApp, with Meta's name — by name. */
export function formTemplateOptions(templates: CrmTemplate[]): FormTemplateOption[] {
  return templates.filter(t => t.ch === "whatsapp" && t.st === "approved" && !!t.metaName)
    .map(t => ({ id: t.id, label: t.name || t.metaName || "Template", file: !!headerKind(t.parts?.header?.format) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** A saved pick no longer on the list (since rejected, deleted) reads Don't send — the database would send nothing for it. */
export function formTemplateSaved(ft: CrmFormTemplate | null | undefined, options: FormTemplateOption[]): CrmFormTemplate {
  const ids = new Set(options.map(o => o.id)), keep = (id: string | null | undefined) => (id && ids.has(id) ? id : null);
  return ft ? { on: !!ft.on, zh: keep(ft.zh), en: keep(ft.en), other: keep(ft.other) } : FORM_TEMPLATE_OFF;
}

export const sameFormTemplate = (a: CrmFormTemplate, b: CrmFormTemplate) => a.on === b.on && a.zh === b.zh && a.en === b.en && a.other === b.other;

export function formTemplateVM(templates: CrmTemplate[], ft: CrmFormTemplate | null | undefined, can: boolean,
  save: (ft: CrmFormTemplate) => Promise<boolean>): FormTemplateVM {
  const options = formTemplateOptions(templates);
  return { can, saved: formTemplateSaved(ft, options), options, save };
}
