import { describe, expect, it, vi } from "vitest";
import type { CrmData } from "@/lib/member/crm-data";
import { adsForGroups, templateGroupsVM } from "./template-groups-vm";

const cust = (id: string, adId: string | null, createdAt: string, channel = "whatsapp") => ({ id, adId, ad: adId ? `ad ${adId}` : "", channel, createdAt }) as unknown as CrmData["customers"][number];
const tpl = (id: string, group?: string) => ({ id, name: id, ch: "whatsapp", st: "approved", body: "", on: true, metaName: id, language: "en", reason: null, sub: "IR", ...(group ? { group } : {}) }) as NonNullable<CrmData["templates"]>[number];

function data(over: Partial<CrmData> = {}) {
  return { scope: "IR", templates: [tpl("a", "Video"), tpl("b", "Opening"), tpl("c")], customers: [
    cust("1", "A", "2026-12-01"), cust("2", "B", "2026-12-05"), cust("3", "A", "2026-12-03"), cust("4", "C", "2026-12-09", "messenger"), cust("5", null, "2026-12-10"),
  ], adNames: { B: { name: "Video Ads B", source: "manual" } }, adTemplateGroups: [{ sub: "IR", ad: "A", groups: ["Opening"] }], ...over } as CrmData;
}

describe("Settings › Cold lead templates › groups", () => {
  it("lists WhatsApp customers' ads, newest lead first, by their name", () => {
    expect(adsForGroups(data()).map(a => [a.ad, a.name, a.leads])).toEqual([["B", "Video Ads B", 1], ["A", "ad A", 2]]);
  });

  it("draws the pills with counts, and nothing while no template has a group", () => {
    const v = templateGroupsVM({ data: data(), can: true, filter: "Video", setFilter: () => {}, busy: false, setBusy: () => {}, act: { setTemplateGroup: vi.fn(), saveAdGroups: vi.fn() } });
    expect(v.pills.map(p => [p.label, p.n, p.on])).toEqual([["All", 3, false], ["Opening", 1, false], ["Video", 1, true], ["No group", 1, false]]);
    const none = templateGroupsVM({ data: data({ templates: [tpl("x")] }), can: true, filter: "all", setFilter: () => {}, busy: false, setBusy: () => {}, act: { setTemplateGroup: vi.fn(), saveAdGroups: vi.fn() } });
    expect(none.pills).toEqual([]);
    expect(none.ads).toEqual([]);
  });

  it("ticks an ad's group onto the end of its list, and off again", async () => {
    const saveAdGroups = vi.fn().mockResolvedValue(true);
    const v = templateGroupsVM({ data: data(), can: true, filter: "all", setFilter: () => {}, busy: false, setBusy: () => {}, act: { setTemplateGroup: vi.fn(), saveAdGroups } });
    const a = v.ads.find(x => x.ad === "A")!;
    expect(a.groups.map(g => [g.name, g.on])).toEqual([["Opening", true], ["Video", false]]);
    a.groups[1].toggle();
    expect(saveAdGroups).toHaveBeenLastCalledWith("A", ["Opening", "Video"]);
    a.groups[0].toggle();
    expect(saveAdGroups).toHaveBeenLastCalledWith("A", []);
  });

  it("changes nothing without CRM · Manage", () => {
    const saveAdGroups = vi.fn();
    const v = templateGroupsVM({ data: data(), can: false, filter: "all", setFilter: () => {}, busy: false, setBusy: () => {}, act: { setTemplateGroup: vi.fn(), saveAdGroups } });
    v.ads[0].groups[0].toggle();
    expect(saveAdGroups).not.toHaveBeenCalled();
  });
});
