import { describe, expect, it, vi } from "vitest";
import type { CrmCustomer } from "@/lib/member/crm-data";
import type { WaTemplate } from "@/lib/whatsapp/send";
import { actionsOnScreen, closeActions } from "./action-sheet";
import { openColdTemplates } from "./cold-templates";

const c = { id: "c1", name: "Kenny Teh", channel: "whatsapp" } as CrmCustomer;
const t = (name: string, groups?: string[]): WaTemplate => ({ name, label: name, language: "en", category: "MARKETING", text: "Hi {{1}}", params: 1, ...(groups ? { groups } : {}) });

describe("a cold chat's templates by category", () => {
  it("shows All + the categories, and a chip lists its own", async () => {
    const act = { loadTemplates: vi.fn(async () => [t("A", ["Video ad A"]), t("B", ["Promo", "Video ad A"]), t("C")]), sendTemplate: vi.fn(async () => true) };
    await openColdTemplates(c, act);
    let s = actionsOnScreen()!;
    expect(s.chips!.map(x => [x.label, x.on])).toEqual([["All", true], ["Video ad A", false], ["Promo", false]]);
    expect(s.actions.map(a => a.label)).toEqual(["A", "B", "C", "Close"]);
    s.chips![2].pick();
    s = actionsOnScreen()!;
    expect(s.actions.map(a => a.label)).toEqual(["B", "Close"]);
    closeActions();
    // The next cold chat opens on the chip picked last.
    await openColdTemplates(c, act);
    expect(actionsOnScreen()!.chips!.find(x => x.on)!.label).toBe("Promo");
    closeActions();
  });
  it("no category on any template: no chips", async () => {
    await openColdTemplates(c, { loadTemplates: async () => [t("A")], sendTemplate: async () => true });
    expect(actionsOnScreen()!.chips).toBeUndefined();
    closeActions();
  });
});
