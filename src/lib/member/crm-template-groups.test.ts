import { describe, expect, it } from "vitest";
import { adGroupsFor, adGroupsLine, cleanGroups, groupNames, groupProblem, inGroup, NO_GROUP, orderForAd, pickedGroups, pickedTitle } from "./crm-template-groups";

const T = (name: string, group?: string | null) => ({ name, group });

describe("cold lead templates in groups", () => {
  it("cleans an ad's groups as the database does: trimmed, blanks dropped, each once, in order", () => {
    expect(cleanGroups([" Video ", "", null, "Opening", "Video"])).toEqual(["Video", "Opening"]);
  });

  it("refuses a group over 40 characters in the database's words", () => {
    expect(groupProblem("x".repeat(40))).toBeNull();
    expect(groupProblem("x".repeat(41))).toBe("A group's name can be up to 40 characters.");
    expect(groupProblem("   ")).toBeNull();
  });

  it("lists the groups A to Z, case ignored, each once", () => {
    expect(groupNames([T("a", "video"), T("b", "Opening"), T("c", " video "), T("d", null), T("e", "Brochure")])).toEqual(["Brochure", "Opening", "video"]);
  });

  it("reads an ad's groups on the list's own sub-department", () => {
    const rows = [{ sub: "IR", ad: "A", groups: ["Video"] }, { sub: "DC", ad: "A", groups: ["Opening"] }];
    expect(adGroupsFor(rows, "DC", "A")).toEqual(["Opening"]);
    expect(adGroupsFor(rows, "FAIR", "A")).toEqual([]);
    expect(adGroupsFor(rows, null, "A")).toEqual(["Video"]);
    expect(adGroupsFor(rows, "IR", null)).toEqual([]);
    expect(adGroupsFor(undefined, "IR", "A")).toEqual([]);
  });

  it("puts the ad's groups first, in the ad's order, the rest below as they were", () => {
    const list = [T("hello", "Opening"), T("plain"), T("video 1", "Video"), T("brochure", "Brochure"), T("video 2", "Video")];
    const out = orderForAd(list, ["Video", "Opening"]);
    expect(out.map(t => t.name)).toEqual(["video 1", "video 2", "hello", "plain", "brochure"]);
    expect(out.map(t => !!t.pick)).toEqual([true, true, true, false, false]);
    expect(pickedGroups(out)).toEqual(["Video", "Opening"]);
    expect(adGroupsLine(pickedGroups(out))).toBe("For this ad: Video · Opening");
  });

  it("leaves the list as it was when the ad has no groups, or none of its groups has a template", () => {
    const list = [T("a", "Opening"), T("b")];
    expect(orderForAd(list, [])).toEqual(list);
    expect(orderForAd(list, ["Video"])).toEqual(list);
    expect(adGroupsLine([])).toBeNull();
  });

  it("filters by All, No group or a group", () => {
    expect(inGroup(T("a", "Video"), "all")).toBe(true);
    expect(inGroup(T("a", "Video"), "Video")).toBe(true);
    expect(inGroup(T("a", "Video"), NO_GROUP)).toBe(false);
    expect(inGroup(T("b", "  "), NO_GROUP)).toBe(true);
    expect(inGroup(T("b"), "Video")).toBe(false);
  });

  it("stars a picked template's title", () => {
    expect(pickedTitle("Hello", true)).toBe("★ Hello");
    expect(pickedTitle("Hello")).toBe("Hello");
  });
});
