import { describe, expect, it } from "vitest";
import { addsUp, convertPayload, customerDesc, skuPhoto, unmatchedCount, withContsSkus } from "./conts";
import { kindSrc, srcOf, type Catalog } from "./price-list";
import { contsPhotoUrl, viaThisOrigin } from "./b2b-photo";

const SKU = { code: "123456", name: "Milan sofa", description: "Grey", category: "Living", model: "Milan", uom: "UNIT", price: 1200, photo: null };
const catalog: Catalog = {
  items: [{ id: "b1", kind: "sofa", code: "123456", name: "B2B SOFA", cost: 900, url: "https://b2b/x" } as never, { id: "x1", src: "excel", kind: "xl", code: "PNT-1", name: "Paint", unit: "SQFT", cost: 5 }],
  kinds: { sofa: { label: "Sofa" }, xl: { label: "Paint", src: "excel" } },
};

describe("The Conts SKUs on the quote", () => {
  it("stand beside the b2b and Excel items, which are not touched, and leave the settings' own catalogue as it was", () => {
    const before = JSON.stringify(catalog), all = withContsSkus(catalog, [SKU]);
    expect(JSON.stringify(catalog)).toBe(before);
    expect(all.items!.map(srcOf)).toEqual(["b2b", "excel", "conts"]);
    expect(all.items![2]).toMatchObject({ code: "123456", cost: 1200, kind: "ct:Living" });
    expect(kindSrc(all, "ct:Living")).toBe("conts");
    expect(withContsSkus(all, [SKU]).items).toHaveLength(3);
    expect(withContsSkus(catalog, [])).toBe(catalog);
  });
});

describe("a quotation as The Conts takes it", () => {
  const items = withContsSkus(catalog, [SKU]).items!;
  const make = (over: object = {}) => convertPayload({
    ref: "d1", cats: [{ name: "LIVING" }, { name: "SERVICES" }], items, cust: { att: "Lim", building: "Vista", unit: "A-1", date: "2026-12-23" }, crm: { phone: "0123", size: "1,200 sqft", type: "Condominium" },
    lines: [{ ci: 0, name: "Milan sofa", code: "123456", cost: 1200, qty: 2, src: "conts" }, { ci: 0, name: "B2B SOFA", code: "123456", cost: 900, qty: 1 },
      { ci: 1, name: "Paint", code: "PNT-1", cost: 5, qty: 100 }, { ci: 1, name: "Taken off", cost: 50, qty: 0 }],
    money: { disc: 100, total: 3829.7, xrows: [{ item: "Lift charge", price: 150, qty: 1 }], xTitle: "OTHERS", adjust: [{ label: "Rebate", amount: -50 }, { label: "Handling", amount: 29.7 }] }, ...over,
  });
  it("comes to the quotation's own total, discounts and added charges included", () => {
    const q = make();
    expect(q.discountSen).toBe(15_000);
    expect(q.totalSen).toBe(382_970);
    expect(addsUp(q)).toBe(true);
    expect(addsUp({ ...q, totalSen: 1 })).toBe(false);
  });
  it("counts IR's own item as one The Conts has no SKU for, and sends its code for the day there is one", () => {
    const own = { ...SKU, code: "RN-OWN", name: "Wainscoting", price: 260, own: true };
    const q = make({ items: withContsSkus(catalog, [own]).items!, lines: [{ ci: 0, name: "Wainscoting", code: "RN-OWN", cost: 260, qty: 1, src: "conts" }] });
    expect(q.rooms[0].lines[0]).toMatchObject({ code: "RN-OWN", noSku: true, source: "conts" });
    expect(unmatchedCount({ ...q, rooms: q.rooms.slice(0, 1) })).toBe(1);
    expect(withContsSkus(catalog, [{ ...own, price: null }]).items!.at(-1)).toMatchObject({ cost: null, noPrice: true });
  });
  it("sells many of IR's own items as one SKU, each at its own price with its name as the remark", () => {
    const paint = (code: string, name: string, price: number, description = "") => ({ ...SKU, code, name, price, description, own: true, erp: { code: "RN-PAINTING", name: "Works - Painting" } });
    const mine = [paint("IR-0001", "Painting- Living Sofa", 500, "One Colour"), paint("IR-0006", "Whole Painting", 1000)];
    const q = make({ items: withContsSkus(catalog, mine).items!, lines: mine.map(i => ({ ci: 0, name: i.name, desc: i.description, code: i.code, cost: i.price, qty: 1, src: "conts" })) });
    expect(q.rooms[0].lines.map(l => [l.code, l.name, l.description, l.unitPriceSen, l.noSku])).toEqual([
      ["RN-PAINTING", "Works - Painting", "Painting- Living Sofa\nOne Colour", 50_000, undefined], ["RN-PAINTING", "Works - Painting", "Whole Painting", 100_000, undefined]]);
    expect(unmatchedCount({ ...q, rooms: q.rooms.slice(0, 1) })).toBe(0);
  });
  it("keeps the ERP's description of a SKU, which names its supplier, off the quotation and the order's remarks", () => {
    const hlm = { ...SKU, code: "FUR-HLM-336103", name: "TV cabinet", description: "Size: W1800 Hin Lim code: 336103" }, own = { ...SKU, code: "RN-OWN", name: "Wainscoting", description: "Incl. paint finish", own: true };
    const line = { ci: 0, code: hlm.code, name: hlm.name, desc: hlm.description, cost: 1200, qty: 1, src: "conts" };
    const q = make({ items: withContsSkus(catalog, [hlm, own]).items!, lines: [line, { ...line, code: own.code, name: own.name, desc: own.description }] });
    expect(q.rooms[0].lines.map(l => l.description)).toEqual(["", "Incl. paint finish"]);
    expect(withContsSkus(catalog, [hlm, own]).items!.slice(-2).map(i => i.desc)).toEqual(["", "Incl. paint finish"]);
    expect([customerDesc(line), customerDesc({ desc: "56 INCH" })]).toEqual(["", "56 INCH"]);
    expect(JSON.stringify(q)).not.toMatch(/Hin Lim/);
  });
  it("shows IR's own words for an ERP SKU, and sells it under the ERP's name with them as the remark", () => {
    const door = { ...SKU, code: "RN-SWINGDOORWARDROBE", name: "Swing door wardrobe", description: "Melamine, soft close", said: true, erp: { code: "RN-SWINGDOORWARDROBE", name: "Built-in Swing Door Wardrobe" } };
    const items = withContsSkus(catalog, [door]).items!, line = { ci: 0, code: door.code, name: door.name, desc: door.description, cost: 650, qty: 2, src: "conts" };
    expect(items.at(-1)!.desc).toBe("Melamine, soft close");
    expect(customerDesc(line, items.at(-1))).toBe("Melamine, soft close");
    const q = make({ items, lines: [line, { ...line, name: door.erp.name, desc: "" }] });
    expect(q.rooms[0].lines.map(l => [l.code, l.name, l.description, l.noSku])).toEqual([
      [door.code, door.erp.name, "Swing door wardrobe\nMelamine, soft close", undefined], [door.code, door.erp.name, "", undefined]]);
  });
  it("sends our own codes alone: a b2b item that shares a code is left to be matched", () => {
    const q = make(), [sofa, b2b] = q.rooms[0].lines;
    expect(sofa).toMatchObject({ code: "123456", source: "conts", uom: "UNIT" });
    expect(b2b).toMatchObject({ code: "", source: "b2b", description: "Supplier code 123456" });
    expect(q.rooms[1].lines.map(l => l.code)).toEqual(["PNT-1"]);
    expect(unmatchedCount(q)).toBe(3);
  });
  it("sends the SKU a room type's item names, until the item is swapped", () => {
    const orig = { name: "PAINTING- LIVING TV", code: "", sku: "RN-PAINTING" }, line = { ci: 0, name: orig.name, code: "", cost: 500, qty: 1, orig };
    const q = make({ lines: [line, { ...line, name: "Wallpaper" }, { ...line, code: "Z9" }] });
    expect(q.rooms[0].lines.map(l => l.description)).toEqual(["PAINTING- LIVING TV", "", "Supplier code Z9"]);
    expect(q.rooms[0].lines.map(l => [l.code, l.name, l.unitPriceSen])).toEqual([["RN-PAINTING", "PAINTING- LIVING TV", 50_000], ["", "Wallpaper", 50_000], ["", "PAINTING- LIVING TV", 50_000]]);
  });
  it("carries the customer", () => {
    expect(make().customer).toEqual({ name: "Lim", phone: "0123", email: "", building: "Vista", unitNo: "A-1", address: "", propertyType: "Condominium", builtUpSqft: "1200", project: "", layout: "" });
    expect(make({ so: { project: "Astrum", layout: "2 bed 2 bath" } }).customer).toMatchObject({ project: "Astrum", layout: "2 bed 2 bath" });
  });
});

it("hands over only the connected ERP's product photos", () => {
  const ok = "https://api.erp.example/api/scm/mfg-products/p1/photo/mfg-product-photos%2Fp1%2Fa.jpg";
  expect(contsPhotoUrl(ok, "https://api.erp.example")).toBe(ok);
  expect(viaThisOrigin(ok)).toMatch(/^\/member\/irq-photo\?u=/);
  for (const bad of [ok.replace("api.erp", "evil"), "https://api.erp.example/api/users", ok + "?x=1", "https://api.erp.example/api/scm/mfg-products/p1/photo/%2e%2e%2fsecret"])
    expect(contsPhotoUrl(bad, "https://api.erp.example"), bad).toBeNull();
  expect(contsPhotoUrl(ok, null)).toBeNull();
});

// 2026-12-31: "改成ERP 的图" — a room type's item prints the photo of the SKU it is sold as.
describe("skuPhoto", () => {
  const items = [{ src: "b2b", code: "FAN-1", img: "b2b.jpg" }, { src: "conts", code: "FAN-1", img: "erp.jpg" }, { src: "conts", code: "RN-PAINTING", img: "" }];
  const orig = { name: "FAN", code: "WHITE", sku: "FAN-1" }, line = { ci: 0, name: "FAN", code: "WHITE", qty: 1, orig };
  it("is the SKU's, on the line and on the room type's own row", () => {
    expect(skuPhoto(line, items)).toBe("erp.jpg");
    expect(skuPhoto({ ci: 0, name: "FAN", code: "WHITE", qty: 1, sku: " FAN-1 " }, items)).toBe("erp.jpg");
  });
  it("leaves the item's own photo alone when swapped, with no SKU, or when the SKU has none", () => {
    expect(skuPhoto({ ...line, name: "LAMP", code: "L1", sku: "FAN-1" }, items)).toBe("");
    expect(skuPhoto({ ...line, src: "conts" }, items)).toBe("");
    expect(skuPhoto({ ...line, orig: { name: "FAN", code: "WHITE" } }, items)).toBe("");
    expect(skuPhoto({ ...line, orig: { ...orig, sku: "RN-PAINTING" } }, items)).toBe("");
    expect(skuPhoto({ ...line, orig: { ...orig, sku: "GONE" } }, items)).toBe("");
  });
});
