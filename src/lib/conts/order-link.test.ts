import { expect, it } from "vitest";
import { contsOrderUrl } from "./order-link";

it("names one sales order's page in The Conts ERP, and nothing for what is no order number", () => {
  expect(contsOrderUrl("TC-SO-2612-001")).toBe("https://erp.theconts.com/engine?path=%2Fscm%2Fsales-orders%2FTC-SO-2612-001");
  for (const bad of ["", null, undefined, "../users", "a/b", "x?y=1", "//evil.com"]) expect(contsOrderUrl(bad)).toBeNull();
});
