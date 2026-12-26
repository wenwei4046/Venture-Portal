import type { ContsBook, ContsOrder, ContsStep } from "@/lib/member/conts-book";

/** Sales orders for the tests: shaped as Dream Crafter's December (2026-12-26), the customers made up, as `member_conts_orders` hands them. */
export const LIM = "11111111-1111-4111-8111-111111111111";
export const STAN = "22222222-2222-4222-8222-222222222222";
export const KRIS = "33333333-3333-4333-8333-333333333333";

/** 15 · 35 · 45 · 5 of the total, as much of it paid as `paid` covers, in order. */
export function fourSteps(total: number, paid: number, waiting = 0): ContsStep[] {
  let left = paid;
  return [1500, 3500, 4500, 500].map((bp, i) => {
    const amount = Math.round(total * bp) / 10_000, got = Math.min(amount, left);
    left = Math.round((left - got) * 100) / 100;
    return { label: ["1ST PAYMENT", "2ND PAYMENT", "3RD PAYMENT", "4TH PAYMENT"][i], bp, amount, paid: got, waiting: i === 0 ? waiting : 0, received: got >= amount };
  });
}

export function order(o: Partial<ContsOrder> & Pick<ContsOrder, "doc" | "total">): ContsOrder {
  const paid = o.paid ?? 0, seller = o.seller ?? { id: LIM, name: "LIM YAU WEI" }, steps = o.steps ?? fourSteps(o.total, paid);
  return {
    id: `bill-${o.doc}`, date: "2026-12-18", month: "2026-12", customer: "Wong", project: "Villa Satu", paid, balance: o.total - paid, collected: paid, steps,
    payments: paid ? [{ on: "2026-12-18", amount: paid }] : [], firstIn: !!steps[0]?.received, firstOn: null, paidUp: steps.length > 0 && paid >= o.total, fullOn: null, stopped: null,
    seller, holders: [{ ...seller, part: 1 }], chat: null, canLink: true, ...o,
  };
}

/** Three signed in December — none with its 1st payment in, one with no terms — and one of November's part paid. */
export const book = (orders: ContsOrder[] = [
  order({ doc: "TC-SO-2612-008", total: 85_594, paid: 3_000 }),
  order({ doc: "TC-SO-2612-006", total: 55_855.5, paid: 1_000, customer: "Janice O'Lim", steps: [], date: "2026-12-12" }),
  order({ doc: "TC-SO-2612-005", total: 41_930, paid: 41_930, customer: "Ms Mei Fong", date: "2026-12-11", seller: { id: STAN, name: "STANLEY" } }),
  order({ doc: "TC-SO-2611-002", total: 20_000, paid: 5_000, customer: "Old Tan", date: "2026-11-20", month: "2026-11" }),
], tranches: ContsBook["tranches"] = null): ContsBook => ({ syncedAt: "2026-12-26T07:38:00Z", tranches, orders });
