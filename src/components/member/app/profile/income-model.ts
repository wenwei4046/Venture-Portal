import type { MemberBand } from "@/lib/member/types";
import type { MemberBookOrder, MemberOrderBook } from "@/lib/member/order-book";
import { payLinesTotal, type IncomeBill, type IncomeMonth, type IncomeOverride, type IncomePayout, type MemberIncome } from "@/lib/member/income";
import { shareLabel } from "@/lib/commission/payout-steps";
import { arenaWeekNo } from "@/lib/member/arena";
import { brandLadder, rowFor } from "../insight/ladder";
import { brandName, noSalesBill, OWN_SCHEME_PILL, ownSchemeBill } from "../insight/insight-model";
import { monthName, monthShort, rm, rm2, shortDay } from "../format";
import { ratioLabel } from "@/lib/commission/bill-comm-ratio";
import type { CoRowVM, CoSheetVM, IncomeOrdersVM, IncomePastVM, IncomeRowVM, IncomeVM, Tone } from "./profile-vm";

/**
 * My income and Commission by order from the member's month (`lib/member/income`)
 * and their order book — the prototype's screens on the engine's own figures.
 */

const PAY_LINE: Record<string, string> = { special_claim: "Special claim", allowance: "Allowance", incentive: "Incentive", deduction: "Deduction" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pct = (rate: number) => `${(Math.round(rate * 1000) / 10).toFixed(1)}%`;
/** `Incentive Tier 1` for `incentive_tier_1` — a band key the way the scheme names it. */
const bandText = (key: string) => key.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

/**
 * What an old bill topped up says of itself (2026-11-07, the user: "i want can
 * view, then mention no count in sales target (arena)"): a departed
 * salesperson's bill whose top-up the member collected — listed, paid its
 * commission, and counted nowhere else.
 */
export const OLD_BILL_NOTE = "An old bill you collected the top-up for: it pays you commission only, and is not counted in your sales, your target or the Arena.";

/**
 * A bill HR set to pay no commission (2026-11-14 — the user: "完全不出 commission，但他还是有算在 revenue，还有算在
 * margin 等等"; nobody is paid on it, "整张单谁都不拿钱"): listed at RM 0, and still in their sales and margin.
 */
export const NO_COMMISSION = "No commission";
export const NO_COMMISSION_NOTE = "HR set this bill to pay no commission. It still counts in your sales and your margin.";
/** A Revenue Director's ratio on the bill (2026-11-27): "A Revenue Director set its commission to 75%." */
export const commRatioNote = (ratio: number) => `A Revenue Director set its commission to ${ratioLabel(ratio)}.`;

/**
 * PAID OUT IN TRANCHES (2026-12-26 — IR and DC, Rules › Scheme rules): a bill's commission is the part its customer's payments
 * have opened; the rest is a Balance in a later month, no sale of that one's. Of an order cancelled since, what was paid is taken
 * back (2026-12-26, "need auto deduct"), as far as the month's commission covers it.
 */
const isBalance = (x: { payout?: IncomePayout }) => x.payout?.from !== undefined;
/** What the payment is of: "50% of RM 330.00"; a balance, "RM 330.00 less RM 165.00 paid". */
function partText(p: IncomePayout, money: (v: number) => string): string {
  const open = p.share < 1 ? `${shareLabel(p.share)} of ${money(p.whole)}` : money(p.whole);
  return p.from !== undefined ? `${open} less ${money(p.paidBefore)} paid` : open;
}
/** What a balance is of an order sold earlier — or that it was cancelled, and what this month (`pay`) takes back of what was paid. */
function balanceText(p: IncomePayout, pay: number, whose: string, order: string, money: (v: number) => string): string {
  const month = monthName(p.soldIn.slice(0, 7));
  if (p.share > 0) return `The rest of ${whose}${order} ${month}: ${partText(p, money)}.`;
  const rest = Math.round((p.paidBefore + pay) * 100) / 100;
  return `The order was cancelled. ${money(p.paidBefore)} was paid on it for ${month}, and it is taken back${rest > 0 ? `: ${money(-pay)} this month, ${money(rest)} later` : ""}.`;
}

/** A brand list the way the prototype writes it: "Akemi, Ergotex and Zanotti". */
function brandList(codes: readonly string[]): string {
  const names = codes.map(brandName);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function heroOf(m: IncomeMonth): { label: string; note: string } {
  const month = monthName(m.period);
  if (m.state === "manual") return { label: "Claim form month · portal's working", note: `${month} was paid from the claim form, before the portal paid commission. This is the portal's own working of your bills; your payslip shows what you were paid.` };
  if (m.payrollStatus === "paid") return { label: "Paid income", note: `Paid${m.paidOn ? ` ${shortDay(m.paidOn.slice(0, 10))}` : ""}. Your official payslip shows the deductions.` };
  if (m.state === "closed") return { label: "Closed income · final", note: `Closed${m.closedAt ? ` ${shortDay(m.closedAt.slice(0, 10))}` : ""}. It goes to payroll as it stands. Check your official payslip for payment.` };
  if (m.state === "none") return { label: "Estimated income · not settled", note: m.notice ?? "Nothing to work out for this month yet." };
  return { label: "Estimated income · not settled", note: "Settles after month-end costing. Check your official payslip for payment." };
}

/** The brands the month's margin incentive is judged on: one with no tier has not started (Zanotti, 2027-01-01). */
const judgedBrands = (m: IncomeMonth) => m.brands.filter(b => !b.noTiers);

/** A brand still waiting for a cost — never one given away and not sold, whose cost is known (2026-10-30). */
const pendingBrands = (m: IncomeMonth) => judgedBrands(m).filter(b => b.marginPct === null && !b.noSales).map(b => b.code);

function incentiveSub(m: IncomeMonth): string {
  const pending = pendingBrands(m);
  const judged = judgedBrands(m);
  const given = judged.filter(b => b.noSales).map(b => b.code);
  if (m.incentive > 0 && m.bandKey) return `${brandList(judged.map(b => b.code))} at ${bandText(m.bandKey).replace(/^Incentive /, "")}`;
  if (pending.length) return `Held · ${brandList(pending)} ${pending.length === 1 ? "has" : "have"} a bill without cost`;
  if (given.length) return `No tier · ${brandList(given)} ${given.length === 1 ? "has" : "have"} no sales`;
  if (judged.length) return "No incentive tier reached yet";
  if (m.brands.length) return `No incentive for ${brandList(m.brands.map(b => b.code))}`;
  // No brand in a margin: the month's bills are a brand's on its own scheme (2990s), or there are none.
  return m.bills.some(b => b.ownScheme === true) ? OWN_SCHEME_PILL : "No sales yet";
}

/** My income: the month's breakdown, then the months payroll has already paid. */
/** `hasTeam`: somebody reports to the member here — the override row stands even at RM 0. */
export function incomeVM(data: MemberIncome, hidden: boolean, hasTeam = false): IncomeVM {
  const m = data.month;
  const money = (v: number) => (hidden ? "RM ••••" : rm2(v));
  const signed = (v: number) => (hidden ? "RM ••••" : v < 0 ? `−${rm2(-v)}` : rm2(v));
  const basic = m.basic ?? 0;
  const pay = m.pay;
  const held = m.bills.filter(b => b.status === "deposit_pending");
  const minus = (label: string, sub: string, v: number): IncomeRowVM => ({ label, sub, amt: signed(-v), neg: true });
  // HR's pay (2026-10-20): the fixed salary is paid OUT OF the commission, so it is no row added on top —
  // Paid as shows it. Without the pay (a claim-form month payroll kept no row for), as before.
  const rows: IncomeRowVM[] = pay ? [] : [m.basic === null && m.state === "manual"
    ? { label: "Fixed salary", sub: "Paid outside the portal", amt: "—" }
    : { label: "Fixed salary", sub: m.basic === null ? "Not set" : basic === 0 ? "Commission only" : "Monthly base", amt: money(basic) }];
  // An old bill topped up pays here and is in no counted sales (2026-11-07): said, so the figures still add up.
  const oldBills = m.bills.filter(b => b.commissionOnly && !isBalance(b) && b.status === "eligible").length;
  const balances = m.bills.filter(isBalance).length;
  rows.push({ label: "Personal sales commission", sub: `${rm(m.countedSales)} counted sales${oldBills ? ` · ${plural(oldBills, "old bill")}` : ""}${balances ? ` · ${plural(balances, "balance")}` : ""}${held.length ? ` · ${plural(held.length, "order")} held` : ""}`, amt: money(m.personal) });
  if ((m.switches.override && hasTeam) || m.override !== 0 || m.overrides.length > 0) {
    const sellers = new Set(m.overrides.map(o => o.seller)).size;
    rows.push({ label: "Team override", sub: sellers ? `From ${plural(sellers, "person", "people")} in your team` : "From your team's sales", amt: money(m.override) });
  }
  if (m.switches.kpi || m.kpi !== 0) rows.push({ label: "KPI pay", sub: plural(m.kpiQty, "item"), amt: money(m.kpi) });
  if (m.switches.incentive || m.incentive !== 0) rows.push({ label: "Margin incentive", sub: incentiveSub(m), amt: money(m.incentive) });
  if (m.switches.group || m.group !== 0) rows.push({ label: "Group incentive", sub: "Your team's group reward", amt: money(m.group) });
  if (m.director !== 0) rows.push({ label: "Director pay", sub: "Fixed amount and incentive", amt: money(m.director) });
  // The member's other sub-departments: payroll pays their commission in the same row, the salary out of all of it.
  if (pay && pay.elsewhere !== 0) rows.push(pay.elsewhereFrom.length === 1
    ? { label: `${pay.elsewhereFrom[0]} commission`, sub: "In the same payroll", amt: signed(pay.elsewhere), neg: pay.elsewhere < 0 }
    : { label: "Other departments", sub: pay.elsewhereFrom.join(" · ") || "In the same payroll", amt: signed(pay.elsewhere), neg: pay.elsewhere < 0 });
  if (pay && pay.adjustment !== 0) rows.push({ label: "Payroll adjustment", sub: "Set by HR", amt: signed(pay.adjustment), neg: pay.adjustment < 0 });
  for (const l of m.payLines) {
    const v = l.kind === "deduction" ? -Math.abs(l.amount) : l.amount;
    rows.push({ label: PAY_LINE[l.kind] ?? l.kind, sub: l.description || "Added by HR", amt: signed(v), neg: v < 0 });
  }
  // Every figure below is payroll's own — on the payroll row, what HR set or typed (2026-10-20).
  if (pay) {
    if (pay.allowance !== 0) rows.push({ label: "Allowance", sub: "On payroll", amt: money(pay.allowance) });
    if (pay.overtime !== 0) rows.push({ label: "Overtime", sub: "On payroll", amt: money(pay.overtime) });
    if (pay.unpaid !== 0) rows.push(minus("Unpaid leave", "On payroll", pay.unpaid));
    if (pay.employer !== 0) rows.push(minus("Employer EPF · SOCSO · EIS", "On your fixed salary, from commission", pay.employer));
    if (pay.employee !== 0) rows.push(minus("Your EPF · SOCSO · EIS", "Off your fixed salary", pay.employee));
    if (pay.pcb !== 0) rows.push(minus("PCB", "Off your fixed salary", pay.pcb));
    if (pay.withholding !== 0) rows.push(minus("Withholding tax", "Off your pay", pay.withholding));
    if (pay.skbbk !== 0) rows.push(minus("SKBBK", "Off your pay", pay.skbbk));
  }
  const total = pay ? pay.net : Math.round((basic + m.commission + payLinesTotal(m.payLines)) * 100) / 100;
  // The two salary payments it reaches the bank as — HR's net basic and commission balance.
  const paidAs: IncomeRowVM[] | null = pay && pay.fixed > 0 ? [
    { label: "Net basic", sub: `Fixed salary ${money(pay.fixed)} less deductions`, amt: signed(pay.netBasic), neg: pay.netBasic < 0 },
    { label: "Balance commission", sub: "What your commission leaves", amt: signed(pay.balance), neg: pay.balance < 0 },
  ] : null;
  const hero = heroOf(m);
  const pending = pendingBrands(m);
  const past: IncomePastVM[] = data.past.filter(p => p.period !== m.period).map(p => ({
    period: p.period,
    month: `${monthName(p.period)} ${p.period.slice(0, 4)}`,
    paid: p.status === "paid" ? (p.paidOn ? `Paid ${shortDay(p.paidOn.slice(0, 10))}` : "Paid") : p.status === "submitted" ? "With Finance" : "Completed",
    // What reached the bank — the month's own Total (2026-10-20).
    amt: signed(p.net),
    status: p.status === "paid" ? "Paid" : p.status === "submitted" ? "With Finance" : "Completed",
    settled: p.status === "paid",
  }));
  return {
    period: m.period,
    periodLabel: monthShort(m.period),
    heroLabel: hero.label,
    amount: hidden ? "RM ••••••" : signed(total),
    heroNote: hero.note,
    rows,
    total: hidden ? "RM ••••••" : signed(total),
    paidAs,
    held: held.length
      ? { strong: `${plural(held.length, "order")} ${held.length === 1 ? "is" : "are"} waiting for a deposit.`, rest: "Their commission is added in the month the deposit clears." }
      : m.switches.incentive && pending.length
        ? { strong: `${brandList(pending)} ${pending.length === 1 ? "has" : "have"} a bill without cost.`, rest: "The margin incentive waits until every bill is costed." }
        : null,
    past,
    hasOrders: m.bills.length > 0 || m.overrides.length > 0,
    // With the pay worked out there is still a breakdown to show — the salary and what it costs, another
    // sub-department's commission — and the hero's note says no bills have arrived here.
    notice: m.state === "none" && !pay ? m.notice : null,
  };
}

/** "Week 2" — which week of its month a bill is in; a bill of a fair that opened the month before, that month's. */
function weekOf(order: MemberBookOrder | undefined): string | null {
  if (!order?.week) return null;
  const n = arenaWeekNo(order.sourceMonth, order.week) ?? arenaWeekNo(order.week.slice(0, 7), order.week);
  return n ? `Week ${n}` : null;
}

function toneOf(bill: IncomeBill, order: MemberBookOrder | undefined, bands: readonly MemberBand[]): Tone {
  // A gift on a bill of its own sits at the foot of its brand's ladder (2026-10-30).
  const gift = !!order && noSalesBill(order) && bill.marginPct === null;
  const margin = gift ? -Infinity : bill.marginPct ?? order?.margin ?? null;
  const brand = order?.brand ?? bill.brand ?? "";
  return rowFor(margin, brandLadder(bands.filter(b => b.brand === brand)))?.tone ?? (gift ? "bad" : "neutral");
}

/** Commission by order: the member's bills, then the override from their team. */
export function incomeOrdersVM(data: MemberIncome, book: MemberOrderBook | null, bands: readonly MemberBand[], hidden: boolean): IncomeOrdersVM {
  const m = data.month;
  const money = (v: number) => (hidden ? "RM ••" : rm2(v));
  const orders = new Map((book?.orders ?? []).map(o => [o.id, o]));
  const sheets: Record<string, CoSheetVM> = {};
  // KPI off for the scheme and nothing paid: a bill's KPI cell says so instead of RM 0.00.
  const kpiCounted = m.switches.kpi || m.bills.some(b => b.kpi !== 0);
  const bills = m.bills.filter(b => b.status !== "excluded" && b.status !== "already_released")
    .sort((a, b) => Number(a.status === "deposit_pending") - Number(b.status === "deposit_pending") || a.no.localeCompare(b.no));

  const mine: CoRowVM[] = bills.map(b => {
    const o = orders.get(b.orderId);
    const waiting = b.status === "deposit_pending";
    const id = `m:${b.orderId}`;
    const brand = brandName(o?.brand ?? b.brand ?? "UNCLASSIFIED");
    const kpiQtyTotal = (o?.lines ?? []).reduce((a, l) => a + l.kpiQty, 0);
    const goods = (o?.lines ?? []).filter(l => l.goods);
    const goodsTotal = goods.reduce((a, l) => a + l.amount, 0);
    const commission = Math.round(b.personal * 100) / 100;
    const margin = b.marginPct ?? o?.margin ?? null;
    const gift = margin === null && !!o && noSalesBill(o);
    // A bill of a brand on its own commission scheme (2990s, 2026-11-12): no margin to read — never *Cost pending*.
    const own = b.ownScheme === true || (!!o && ownSchemeBill(o));
    // An old bill topped up (2026-11-07): commission only, no sale of theirs — its margin cuts its commission as any
    // bill's does ("need follow the margin as well"), so it is said beside it.
    const balance = isBalance(b) ? b.payout! : null;
    const old = b.commissionOnly === true && !balance;
    // Part of it this month, the rest when the customer has paid more.
    const part = b.payout && !balance && !waiting && b.payout.share < 1 ? b.payout : null;
    // A sub-department with no margin ladder (IR, DC) judges no margin: nothing there waits for a cost.
    const judged = bands.length > 0;
    // No commission (2026-11-14): HR took its commission off — it still counts in their sales and margin.
    const none = b.noCommission === true;
    sheets[id] = {
      no: b.no,
      // An old bill (2026-11-07) was sold at a fair months before: no week of this month is its.
      meta: balance ? `${monthShort(balance.soldIn.slice(0, 7))} order` : [o?.customer, old ? null : weekOf(o), o?.venue].filter(Boolean).join(" · ") || brand,
      // An upsell / drop is outside every margin (2026-11-15) — never *Cost pending*.
      tag: b.upsale ? (b.commissionable < 0 ? "Drop sales" : "Upsell")
        : balance ? (b.personal < 0 ? "Taken back" : "Balance")
        : waiting ? "Waiting for deposit"
        : none ? (margin === null || own ? NO_COMMISSION : `${NO_COMMISSION} · ${margin.toFixed(1)}% margin`)
        : old ? (margin === null || own ? "Commission only" : `Commission only · ${margin.toFixed(1)}% margin`)
        : part ? `${shareLabel(part.share)} paid out`
        : own ? OWN_SCHEME_PILL
        : gift ? "No sales" : margin === null && !judged ? "Counted" : margin === null ? "Cost pending" : `${margin.toFixed(1)}% margin`,
      tone: b.upsale || balance ? ((balance ? b.personal : b.commissionable) < 0 ? "warn" : "good") : waiting ? "warn" : none || own || part || (margin === null && (old || !judged)) ? "neutral" : margin === null && !gift ? "warn" : toneOf(b, o, bands),
      amt: rm(o?.total ?? b.orderTotal ?? b.commissionable),
      commLabel: "Commission",
      comm: waiting ? "Waiting" : money(commission),
      kpiPay: kpiCounted && !balance ? money(b.kpi) : "—",
      kpiSub: kpiCounted && !balance ? plural(b.kpiQty, "item") : "Not counted",
      kpiPaid: true,
      lines: (o?.lines ?? []).map(l => ({
        name: l.name, qty: String(l.qty), amt: l.amount ? rm(l.amount) : "Free",
        pay: waiting ? "Waiting" : l.goods && goodsTotal > 0 ? money(Math.round((l.amount / goodsTotal) * commission * 100) / 100) : "—",
        kpiPay: l.kpiQty > 0 && kpiQtyTotal > 0 && b.kpi > 0 ? money(Math.round((l.kpiQty / kpiQtyTotal) * b.kpi * 100) / 100) : "—",
        kpi: l.kpiQty > 0 && b.kpi > 0,
      })),
      total: money(waiting ? 0 : b.pay),
      note: waiting ? "Its commission is added in the month the deposit clears."
        : none ? NO_COMMISSION_NOTE
        : balance ? `${balanceText(balance, b.personal, "", "an order you sold in", money)}${balance.share > 0 ? " That month counted the sale, so this one does not." : ""}`
        : part ? `This month pays ${partText(part, money)}.${part.nextAt !== undefined ? ` The next part comes when the customer has paid ${shareLabel(part.nextAt)}.` : ""}${b.sharePct !== null ? ` Your ${Math.round(b.sharePct * 100)}% of a shared bill.` : ""}`
        : old ? `${OLD_BILL_NOTE} Commission is shared across lines by line amount.`
        // A Revenue Director's ratio (2026-11-27): it paid at that in its margin's place.
        : `${b.commRatio !== undefined ? `${commRatioNote(b.commRatio)} ` : ""}${b.sharePct !== null ? `Your ${Math.round(b.sharePct * 100)}% of a shared bill. ` : ""}Commission is shared across lines by line amount.${b.kpi > 0 ? " Each KPI item pays as listed." : ""}`,
    };
    return {
      id, no: b.no, meta: balance ? `${monthShort(balance.soldIn.slice(0, 7))} order` : [o?.customer, old ? null : weekOf(o), brand].filter(Boolean).join(" · "),
      pay: waiting ? "Waiting" : money(b.pay), held: waiting,
      sub: waiting ? "Deposit due" : none ? NO_COMMISSION : balance ? (b.personal < 0 ? "Taken back" : "Balance") : part ? partText(part, money) : old ? "Not in sales" : b.kpi > 0 ? `incl. KPI ${money(b.kpi)}` : `of ${rm(b.commissionable)}`,
    };
  });

  const ov: CoRowVM[] = m.overrides.map((x: IncomeOverride, i) => {
    const id = `o:${x.orderId || i}`;
    const brand = x.brand ? brandName(x.brand) : null;
    sheets[id] = {
      no: x.no, meta: [x.seller, brand].filter(Boolean).join(" · "), tag: x.amount < 0 ? "Taken back" : "Override", tone: x.amount < 0 ? "warn" : "good",
      amt: rm(x.orderTotal ?? x.basis), commLabel: "Override", comm: money(x.amount), kpiPay: "—", kpiSub: "Paid to seller", kpiPaid: true,
      lines: [{ name: "Order total", qty: "1", amt: rm(x.orderTotal ?? x.basis), pay: money(x.amount), kpiPay: "—", kpi: false }],
      total: money(x.amount),
      note: x.payout && isBalance(x) ? balanceText(x.payout, x.amount, "your override on ", "an order of", money)
        : `You earn ${pct(x.rate)} override on deposit-cleared orders from your team.${x.payout && x.payout.share < 1 ? ` This month pays ${partText(x.payout, money)}.` : ""} KPI pay goes to the seller.`,
    };
    return { id, no: x.no, meta: [x.seller, brand].filter(Boolean).join(" · "), pay: money(x.amount), held: false, sub: x.payout && isBalance(x) ? `${x.amount < 0 ? "Taken back" : "Balance"} · ${monthShort(x.payout.soldIn.slice(0, 7))} order` : `of ${rm(x.basis)}` };
  });

  const counted = bills.filter(b => b.status !== "deposit_pending");
  const held = bills.length - counted.length;
  const commission = counted.reduce((a, b) => a + b.personal, 0);
  const kpi = counted.reduce((a, b) => a + b.kpi, 0);
  const rates = [...new Set(m.overrides.map(o => o.rate))];
  const kpiOn = m.switches.kpi || kpi > 0;
  return {
    periodLabel: monthShort(m.period),
    mine: {
      tab: `My orders · ${bills.length}`,
      label: kpiOn ? "Commission + KPI pay" : "Commission",
      total: money(commission + kpi),
      base: `${money(commission)} commission`,
      rate: [kpiOn ? `${money(kpi)} KPI` : `${plural(counted.length, "bill")} counted`, held ? `${plural(held, "order")} held` : ""].filter(Boolean).join(" · "),
      rows: mine,
      note: kpiOn ? "Tap an order to see each product line, its commission and its KPI pay." : "Tap an order to see each product line and its commission.",
    },
    override: {
      tab: `Override · ${ov.length}`,
      label: "Team override",
      total: money(m.override),
      base: `${plural(ov.length, "order")} · ${rm(m.overrides.reduce((a, o) => a + o.basis, 0))}`,
      rate: rates.length === 1 ? `${pct(rates[0])} of your team's sales` : "of your team's sales",
      rows: ov,
      note: "Override is paid on deposit-cleared orders from your team, in the same commission month.",
    },
    sheets,
  };
}
