// Insight › Overview's "+" offers an ad's Start date / End date (the owner, 2026-12-08: "在insight 的overview 上也会有广告
// 开始和结束的时间吗" → "要"), as Ads performance's Columns: the ad set's run, an ad's own — the team table never offers them.
import { describe, expect, it } from "vitest";
import { colValue, colsFor, keptCols } from "./insight-overview";

const NOW = new Date(2026, 11, 8);
const row = { leads: 3, won: 0, sales: 0, wonPaid: 0, came: 0 };

describe("Overview's Start date / End date", () => {
  it("are offered on the ads table only, money or not", () => {
    expect(colsFor("ads", false).map(c => c.key)).toEqual(expect.arrayContaining(["start", "end"]));
    expect(colsFor("ads", true).map(c => c.key)).toEqual(expect.arrayContaining(["start", "end"]));
    expect(colsFor("team", true).map(c => c.key)).not.toContain("start");
  });
  it("are kept when picked", () => expect(keptCols(["start", "end"])).toEqual(["start", "end"]));
  it("read the ad set's dates, a past year with its year, none — a brand row — as a dash", () => {
    expect(colValue("start", { ...row, start: "2026-10-23T16:30:00Z" }, NOW)).toBe("24 Oct");
    expect(colValue("end", { ...row, end: "2025-12-01T02:00:00Z" }, NOW)).toBe("1 Dec 2025");
    expect(colValue("end", { ...row, end: null }, NOW)).toBe("—");
    expect(colValue("start", row, NOW)).toBe("—");
  });
});
