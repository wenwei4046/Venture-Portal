// The owner, 2026-12-08: "手机版 ads performance 也要" — the phone's Appt rate and Show-up rate say how many too, as the desktop's.
import { describe, expect, it } from "vitest";
import { showIn } from "./phone-ads-perf";

describe("the phone's rates with their counts", () => {
  const f = { leads: 12, appt: 3, showup: 2, apptrate: 25, showrate: 66.7, spend: 100 };
  it("Appt rate", () => expect(showIn("apptrate", f)).toBe("3 (25%)"));
  it("Show-up rate", () => expect(showIn("showrate", f)).toBe("2 (67%)"));
  it("no rate stays a dash", () => expect(showIn("apptrate", { appt: 0, apptrate: null })).toBe("—"));
  it("others as before", () => expect(showIn("leads", f)).toBe("12"));
});
