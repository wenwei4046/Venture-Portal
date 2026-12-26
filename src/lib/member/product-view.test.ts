import { describe, expect, it } from "vitest";
import { productListOf, productListSub } from "./product-view";

const DC = { id: "d", name: "DC" }, FAIR = { id: "f", name: "Fair" }, IR = { id: "i", name: "IR" };

describe("whose Product List a view shows", () => {
  it("gives Fair and IR their own, and any other none", () => {
    expect([FAIR, IR, DC].map(s => productListOf(s.name))).toEqual(["fair", "ir", "none"]);
    expect(productListOf(undefined)).toBe("none");
  });

  it("opens on the view named, else Fair, else the first held", () => {
    expect(productListSub([DC, FAIR, IR], "i")).toBe(IR);
    expect(productListSub([DC, FAIR, IR], undefined)).toBe(FAIR);
    expect(productListSub([DC, IR], "f")).toBe(DC);
    expect(productListSub([], "f")).toBeUndefined();
  });
});
