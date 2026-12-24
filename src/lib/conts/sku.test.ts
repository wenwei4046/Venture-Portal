import { describe, expect, it } from "vitest";
import { b2bPhotoUrl } from "@/components/member/app/irq/lib/b2b-photo";
import { fitWithin } from "./photo";
import { fromErp, heldBack, typedPrice, type ContsSku } from "./sku";

describe("The Conts SKUs", () => {
  it("reads a typed price", () => {
    expect([typedPrice("1,250.50"), typedPrice("RM 88"), typedPrice(" "), typedPrice("0"), typedPrice("-5"), typedPrice("1.234"), typedPrice("abc")])
      .toEqual([1250.5, 88, null, undefined, undefined, undefined, undefined]);
  });
  it("takes the ERP's SKU field by field: no cost gets in, 0 is no price, only an https photo", () => {
    const r = fromErp({ code: "A1", name: "Sofa", active: true, sellPriceSen: 12_345, costPriceSen: 777, supplier: "X", mainSupplier: " HIN LIM ", photoUrl: "javascript:1" });
    expect(r).toMatchObject({ code: "A1", price: "123.45", photo: null, active: true });
    expect(JSON.stringify(r)).not.toMatch(/777|"supplier"/);
    expect(r?.mainSupplier).toBe("HIN LIM");
    expect(fromErp({ code: "A1", sellPriceSen: 0 })).toMatchObject({ price: null });
    expect([fromErp({ code: " " }), fromErp(null), fromErp("x")]).toEqual([null, null, null]);
  });
  it("shows b2b's photo of a Hin Lim SKU the ERP has none of, and only then", () => {
    const photo = (code: string, photoUrl: string | null = null) => fromErp({ code, photoUrl })?.photo;
    expect(photo("FUR-HLM-151037")).toBe("https://mm.hinlim.com/cache/b2bfs/product/151037/151037-550x500.jpg");
    expect(b2bPhotoUrl(photo("FUR-HLM-151037") as string)).not.toBeNull(); // the quotation's PDF may draw it
    expect(photo("FUR-HLM-151037", "https://erp.example/a.webp")).toBe("https://erp.example/a.webp");
    expect([photo("CUS-DOOR"), photo("ACC-HKA-LONGPILLOW"), photo("FUR-HLM-1409498-1409496")]).toEqual([null, null, null]);
  });
  it("says why a SKU switched on is held back", () => {
    const s = { is_on: true, offered: false, gone: false, group_on: true, active: true, price: 5, category_on: true, model_on: true } as ContsSku;
    expect(heldBack({ ...s, price: null })).toBe("No price");
    expect(heldBack({ ...s, model_on: false })).toBe("Model off");
    expect(heldBack({ ...s, is_on: false })).toBe("");
  });
});

describe("a photo added in the CRM", () => {
  it("is kept at 1000 px on its longer side, and a small one as it is", () => {
    expect([fitWithin(4000, 3000), fitWithin(900, 1800), fitWithin(400, 300)]).toEqual([[1000, 750], [500, 1000], [400, 300]]);
  });
});
