import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { CntPct, splitCntPct, tidyCell } from "./cnt-pct";

describe("a rate with its count", () => {
  it("splits the count from the %", () => {
    expect(splitCntPct("3 (25%)")).toEqual({ n: "3", pct: "25%" });
    expect(splitCntPct("1,204 (12.50%)")).toEqual({ n: "1,204", pct: "12.50%" });
    expect(splitCntPct("25%")).toBeNull();
    expect(splitCntPct("—")).toBeNull();
  });

  it("never reads the count as the % (Ads performance read 1 (50.00%) as 1%)", () => {
    expect(tidyCell("1 (50.00%)", "apptrate")).toBe("1 (50%)");
    expect(tidyCell("2 (66.67%)", "showrate")).toBe("2 (67%)");
    expect(tidyCell("33.33%", "winrate")).toBe("33.3%");
    expect(tidyCell("50.00%", "apptrate")).toBe("50%");
    expect(tidyCell("RM 120", "cpl")).toBe("RM 120");
  });

  it("draws the count big and the % small", () => {
    const { container } = render(<CntPct text="3 (25%)" />);
    expect(container.textContent).toBe("3(25%)");
    const small = container.querySelector("[data-cnt-pct]") as HTMLElement;
    expect(small.textContent).toBe("(25%)");
    // Its size is the CSS module's (.78em, relative to the figure), never a px size of its own (crm/type-scale.test.ts).
    expect(small.className).toBeTruthy();
    expect(small.getAttribute("style")).toBeNull();
    expect(render(<CntPct text="—" />).container.textContent).toBe("—");
  });
});
