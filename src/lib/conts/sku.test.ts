import { describe, expect, it } from "vitest";
import { fromErp, heldBack, typedPrice, type ContsSku } from "./sku";

describe("The Conts SKUs", () => {
  it("reads a typed price", () => {
    expect([typedPrice("1,250.50"), typedPrice("RM 88"), typedPrice(" "), typedPrice("0"), typedPrice("-5"), typedPrice("1.234"), typedPrice("abc")])
      .toEqual([1250.5, 88, null, undefined, undefined, undefined, undefined]);
  });
  it("takes the ERP's SKU field by field: no cost gets in, 0 is no price, only an https photo", () => {
    const r = fromErp({ code: "A1", name: "Sofa", active: true, sellPriceSen: 12_345, costPriceSen: 777, supplier: "X", photoUrl: "javascript:1" });
    expect(r).toMatchObject({ code: "A1", price: "123.45", photo: null, active: true });
    expect(JSON.stringify(r)).not.toMatch(/777|supplier/);
    expect(fromErp({ code: "A1", sellPriceSen: 0 })).toMatchObject({ price: null });
    expect([fromErp({ code: " " }), fromErp(null), fromErp("x")]).toEqual([null, null, null]);
  });
  it("says why a SKU switched on is held back", () => {
    const s = { is_on: true, offered: false, gone: false, group_on: true, active: true, price: 5, category_on: true, model_on: true } as ContsSku;
    expect(heldBack({ ...s, price: null })).toBe("No price");
    expect(heldBack({ ...s, model_on: false })).toBe("Model off");
    expect(heldBack({ ...s, is_on: false })).toBe("");
  });
});
