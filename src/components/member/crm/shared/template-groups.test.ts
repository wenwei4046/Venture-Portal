import { describe, expect, it } from "vitest";
import { ALL_GROUPS, groupChoices, inGroup, keptGroup } from "./template-groups";

const T: { name: string; groups?: string[] }[] = [{ name: "a", groups: ["Video ad A", "Promo"] }, { name: "b", groups: ["Promo"] }, { name: "c" }];

describe("the send list's categories", () => {
  it("lists each category its templates are in, once, in the order met", () => {
    expect(groupChoices(T)).toEqual(["Video ad A", "Promo"]);
    expect(groupChoices([{ name: "x" }])).toEqual([]);
  });
  it("All lists every template; a category its own, a template in two under both", () => {
    expect(inGroup(T, ALL_GROUPS).map(t => t.name)).toEqual(["a", "b", "c"]);
    expect(inGroup(T, "Promo").map(t => t.name)).toEqual(["a", "b"]);
    expect(inGroup(T, "Video ad A").map(t => t.name)).toEqual(["a"]);
  });
  it("opens on the last chip while it still has templates, else All", () => {
    expect(keptGroup(["Promo"], "Promo")).toBe("Promo");
    expect(keptGroup(["Promo"], "Gone")).toBe(ALL_GROUPS);
    expect(keptGroup([], undefined)).toBe(ALL_GROUPS);
  });
});
