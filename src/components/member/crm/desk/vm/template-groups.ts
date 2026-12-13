/**
 * Settings › Cold lead templates › Categories (2026-12-11; the owner: "cold lead template, 我能不能做筛选和整理分类 …
 * 我要自行选择这个template 可以放进哪个category"; a template may be in several, and the salesperson filters by category
 * when sending — shared/cold-templates.ts). The view's own list of categories (its sub-department's, mig
 * 20261211120000) and, for each of the view's templates, the categories it is in. CRM · Manage writes; anybody else reads.
 */
import type { CrmTemplate, CrmTemplateGroup } from "@/lib/member/crm-data";

export interface TemplateGroupsVM {
  can: boolean;
  groups: CrmTemplateGroup[];
  /** Every template of the view, Draft to Approved — a category is set before a template is switched on, too. */
  templates: { id: string; name: string; status: string; on: boolean; groups: string[] }[];
  saveList(groups: CrmTemplateGroup[]): Promise<boolean>;
  setGroups(templateId: string, groupIds: string[]): Promise<boolean>;
}

const STATUS: Record<CrmTemplate["st"], string> = { approved: "Approved", review: "In review", draft: "Draft", rejected: "Rejected" };

export function templateGroupsVM(templates: CrmTemplate[], groups: CrmTemplateGroup[] | undefined, can: boolean,
  saveList: TemplateGroupsVM["saveList"], setGroups: TemplateGroupsVM["setGroups"]): TemplateGroupsVM {
  const list = groups ?? [], known = new Set(list.map(g => g.id));
  return {
    can, groups: list, saveList, setGroups,
    templates: templates.filter(t => t.ch === "whatsapp").map(t => ({
      id: t.id, name: t.name, status: STATUS[t.st] ?? t.st, on: t.st === "approved" && t.on,
      // Only the list's own categories: an id the list no longer holds is nothing.
      groups: (t.groups ?? []).filter(g => known.has(g)),
    })),
  };
}

/** The list as edited, checked as the database checks it: a name each, 40 characters, none twice, 40 at most. */
export function groupListProblem(groups: CrmTemplateGroup[]): string | null {
  if (groups.length > 40) return "A list holds 40 categories at most.";
  const seen = new Set<string>();
  for (const g of groups) {
    const n = g.name.trim();
    if (!n) return "Give every category a name.";
    if (n.length > 40) return "A category's name is 40 characters at most.";
    if (seen.has(n.toLowerCase())) return `There is already a category named ${n}.`;
    seen.add(n.toLowerCase());
  }
  return null;
}

export const sameGroupList = (a: CrmTemplateGroup[], b: CrmTemplateGroup[]) =>
  a.length === b.length && a.every((g, i) => g.id === b[i].id && g.name.trim() === b[i].name.trim());

/** A new category's id — made here so the screen knows it before the database answers (it keeps what it is given). */
export const newGroupId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));
