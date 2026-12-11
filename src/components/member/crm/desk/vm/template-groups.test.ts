import { describe, expect, it } from "vitest";
import type { CrmTemplate } from "@/lib/member/crm-data";
import { settingsFrom, templateGroupsFrom } from "@/lib/member/crm-data";
import { groupListProblem, sameGroupList, templateGroupsVM } from "./template-groups";

const tpl = (id: string, p: Partial<CrmTemplate> = {}): CrmTemplate => ({ id, name: id, ch: "whatsapp", st: "approved", body: "", on: true, metaName: id, language: "en", reason: null, ...p });
const G = [{ id: "g1", name: "Video ad A" }, { id: "g2", name: "Promo" }];

describe("Settings › Cold lead templates › Categories", () => {
  it("lists the WhatsApp templates with only the list's own categories", () => {
    const vm = templateGroupsVM([tpl("a", { groups: ["g1", "gone"] }), tpl("b", { st: "draft", on: false }), tpl("m", { ch: "messenger" })], G, true, async () => true, async () => true);
    expect(vm.templates.map(t => [t.id, t.groups, t.status, t.on])).toEqual([["a", ["g1"], "Approved", true], ["b", [], "Draft", false]]);
    expect(vm.groups).toEqual(G);
  });
  it("checks the list as the database does", () => {
    expect(groupListProblem(G)).toBeNull();
    expect(groupListProblem([{ id: "1", name: " " }])).toBe("Give every category a name.");
    expect(groupListProblem([{ id: "1", name: "a" }, { id: "2", name: "A " }])).toBe("There is already a category named A.");
    expect(groupListProblem([{ id: "1", name: "x".repeat(41) }])).toMatch(/40 characters/);
  });
  it("tells an edited list from the saved one", () => {
    expect(sameGroupList(G, [{ id: "g1", name: "Video ad A " }, { id: "g2", name: "Promo" }])).toBe(true);
    expect(sameGroupList(G, [...G].reverse())).toBe(false);
  });
  it("reads the list off the sub-department's own settings, softly", () => {
    expect(templateGroupsFrom([{ id: "g1", name: "A" }, { id: 3 }, null])).toEqual([{ id: "g1", name: "A" }]);
    expect(templateGroupsFrom(null)).toBeNull();
    expect(settingsFrom({ scope: "ir", bySub: { ir: { templateGroups: G } } }).templateGroups).toEqual(G);
    expect(settingsFrom({}).templateGroups).toBeUndefined();
  });
});
