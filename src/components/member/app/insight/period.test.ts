import { describe, expect, it } from "vitest";
import { addMonths, isLiveMonth, periodOf, periodOptions, workingMonth } from "./period";

const open = { paysFrom: "2026-09", closed: [] as string[] };

describe("which months are live", () => {
  it("keeps a paying month live until it is closed for the member", () => {
    expect(isLiveMonth("2026-10", "2026-10", open)).toBe(true);
    expect(isLiveMonth("2026-09", "2026-10", open)).toBe(true);
    expect(isLiveMonth("2026-09", "2026-10", { ...open, closed: ["2026-09"] })).toBe(false);
  });
  it("never calls a month settled by hand live", () => {
    expect(isLiveMonth("2026-08", "2026-10", open)).toBe(false);
    expect(isLiveMonth("2026-09", "2026-10", { paysFrom: null, closed: [] })).toBe(false);
  });
});

describe("the month the app opens on", () => {
  it("is September on 4 October while September is being closed and holds bills", () => {
    expect(workingMonth("2026-10", open, ["2026-09", "2026-10"])).toBe("2026-09");
  });
  it("moves on once the member is closed for it", () => {
    expect(workingMonth("2026-10", { ...open, closed: ["2026-09"] }, ["2026-09", "2026-10"])).toBe("2026-10");
  });
  it("is this month for somebody with nothing last month", () => {
    expect(workingMonth("2026-10", open, ["2026-10"])).toBe("2026-10");
  });
});

describe("the date sheet", () => {
  const labels = (kind: "monthly" | "quarterly" | "annual", current: string, state = open) =>
    periodOptions(kind, current, state).map(o => [o.period.label, o.sub]);

  it("lists the last twelve months with every open one Live", () => {
    const options = labels("monthly", "2026-10");
    expect(options).toHaveLength(12);
    expect(options[0]).toEqual(["Nov 2025", ""]);
    expect(options.slice(-3)).toEqual([["Aug 2026", ""], ["Sep 2026", "Live"], ["Oct 2026", "Live"]]);
  });
  it("still lists December on 1 January, Live until it is closed", () => {
    const options = labels("monthly", "2027-01", { paysFrom: "2026-09", closed: ["2026-09", "2026-10", "2026-11"] });
    expect(options).toHaveLength(12);
    expect(options[0]).toEqual(["Feb 2026", ""]);
    expect(options.slice(-3)).toEqual([["Nov 2026", ""], ["Dec 2026", "Live"], ["Jan 2027", "Live"]]);
  });
  it("lists the last four quarters, across the new year too, and two years", () => {
    expect(labels("quarterly", "2026-10")).toEqual([["Q1 2026", ""], ["Q2 2026", ""], ["Q3 2026", ""], ["Q4 2026", "Live"]]);
    expect(labels("quarterly", "2027-01")).toEqual([["Q2 2026", ""], ["Q3 2026", ""], ["Q4 2026", ""], ["Q1 2027", "Live"]]);
    expect(labels("quarterly", "2027-03")).toEqual(labels("quarterly", "2027-01"));
    expect(periodOptions("quarterly", "2027-01", open)[2].period).toMatchObject({ from: "2026-10", through: "2026-12" });
    expect(labels("annual", "2026-10")).toEqual([["2025", ""], ["2026", "Live"]]);
  });
  it("never reads past the current month", () => {
    expect(periodOf("quarterly", "2026-10", "2026-10")).toMatchObject({ from: "2026-10", through: "2026-10", label: "Q4 2026" });
    expect(periodOf("annual", "2026-09", "2026-10")).toMatchObject({ from: "2026-01", through: "2026-10" });
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
});
