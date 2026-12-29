/**
 * Insight (design 1a): "Hello, {name}", the Director's Control panel | My
 * CRM, the period, the rust hero (appt rate, leads, show-up, replied within
 * 24 h), the Comparison, Needs your action (Organic Leads, Awaiting reply)
 * and Team performance — the Director first, then each team; a team opens to
 * its people, a person opens their own CRM.
 */
import { showUpOnce, withoutHiddenAds, type CrmCustomer, type CrmVisit } from "@/lib/member/crm-data";
import { urgencyOf } from "../../sales/vm/common";
import { jobTitle } from "../../shared/people";
import { replied24 } from "../../shared/replied";
import { closedOf, type ClosedDays } from "../../shared/won";
import type { Range } from "../ui";
import { comparisonVM, dateSheetVM, DIRECTOR, first, gb, inRange, ini, numbersOf, pct, periodRange, seatOf, tagOf, type Numbers, type PanelCtx } from "./common";

export function overviewVM(ctx: PanelCtx) {
  const { ui, set, patch, me, now, teams, directors } = ctx, data = withoutHiddenAds(ctx.data);
  const cur = periodRange(ui.period, ui.ovRange, now);
  const isC = ui.period === "custom" && !!ui.ovRange;
  const all = numbersOf(data.customers, data.visits, cur, now, ctx.closed);
  const ofStaff = (ids: string[]) => numbersOf(data.customers.filter(c => c.assignedTo && ids.includes(c.assignedTo)), data.visits, cur, now, ctx.closed);
  const waiting = data.customers.filter(c => urgencyOf(c, now).level !== "none");
  const owners = [...new Set(waiting.map(c => c.assignedTo).filter((x): x is string => !!x))];
  const organic = data.customers.filter(c => !c.assignedTo && !c.teamId).length;
  const cmp = comparisonVM(ctx, r => {
    const n = numbersOf(data.customers, data.visits, r, now);
    return [
      { label: "Leads", a: n.leads, fmt: x => String(x), rate: false },
      { label: "Appt rate", a: n.leads ? n.booked / n.leads : 0, fmt: x => `${Math.round(x * 100)}%`, rate: true },
      { label: "Show-up", a: n.due ? n.came / n.due : 0, fmt: x => `${Math.round(x * 100)}%`, rate: true },
      { label: "Reply 24 h", a: n.waits ? n.replied24 / n.waits : 0, fmt: x => `${Math.round(x * 100)}%`, rate: true },
    ];
  });
  // IR's Team reads people, never a % (the owner, 2026-12-27: "改成个数并加上 Won"), as the computer's does; Fair and DC keep the rates.
  const cells = (n: Numbers) => (ctx.closed ? { appt: String(n.booked), show: String(n.came) } : { appt: pct(n.booked, n.leads), show: pct(n.came, n.due) });
  const row = (id: string, name: string, who: string, c: string, ids: string[], people: typeof teams[number]["people"], tints: [string, string], list?: () => void) => {
    const s = ofStaff(ids), canOpen = people.length > 0 || !!list, open = !list && !!ui.openT[id];
    return {
      name, who, c, lead: ini(who.replace(/^(Senior TL|TL|Own customers ·)\s*/, "")), leads: s.leads, ...cells(s), won: s.won,
      canOpen, open: canOpen && open, rot: open ? "90deg" : "0deg", cur: canOpen ? "pointer" : "default",
      toggle: list ?? (canOpen ? () => set(u => ({ ...u, openT: { ...u.openT, [id]: !open } })) : undefined),
      people: people.map(p => {
        const v = ofStaff([p.id]), w = waiting.filter(x => x.assignedTo === p.id).length, lead = p.role === "tl" || p.role === "stl";
        return { name: p.name, ini: ini(p.name), aBg: lead ? tints[1] : tints[0], aFg: lead ? "var(--crm-on)" : tints[1], tag: tagOf(p), waiting: w ? ` · ${w} waiting` : "",
          pad: `${p.role === "tl" ? 0 : 12}px`, leads: v.leads, ...cells(v), won: v.won,
          // The owner, 2026-10-23: a member opens the Team inbox filtered to them, still as oneself — never as them (View as is Profile's).
          open: () => set(u => ({ ...u, tab: "inbox", lead: null, inbTeam: seatOf(ctx, p.id)?.id ?? "", inbWho: p.id, inbCol: 0 })) };
      }),
    };
  };
  const dirRows = directors.length
    ? [row("hod", "Revenue Director", `Own customers · ${directors.map(d => d.name).join(", ")}`, // The Revenue Director opens the Leads list of the directors' customers, as the hero's Leads does (the owner, 2026-10-24:
      // "點rd 之後的lead 可以長這樣，再點看customer info > open chat").
      DIRECTOR.c, directors.map(d => d.id), [], [DIRECTOR.tint, DIRECTOR.c], () => patch({ cLs: "leads", cLsWho: directors.map(d => d.id) }))]
    : [];
  // 4a (T01, change list 19): the hero's four figures with their change on the comparison period — the one picked, else
  // the period before — and "vs Sep" on the period card; the greeting by the time of day.
  const D1 = 86_400_000, prevR = ui.cmp ?? (ui.period === "month" && !isC
    ? { a: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), b: new Date(now.getFullYear(), now.getMonth(), 0).getTime() }
    : { a: cur.a - (cur.b - cur.a + D1), b: cur.a - D1 });
  const P = numbersOf(data.customers, data.visits, prevR, now);
  const r100 = (x: number, y: number) => (y ? (x / y) * 100 : null);
  const pts = (a: number | null, b: number | null) => { if (a == null || b == null) return { delta: "", good: true }; const d = Math.round((a - b) * 10) / 10;
    return { delta: `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d)}`, good: d >= 0 }; };
  const grow = all.leads - P.leads, growP = P.leads ? Math.round((grow / P.leads) * 100) : null;
  const hero4 = ctx.closed ? heroCounts(ctx, data.customers, data.visits, ctx.closed, { all, P, cur, prevR }) : [
    { label: "Appt rate", value: pct(all.booked, all.leads), ...pts(r100(all.booked, all.leads), r100(P.booked, P.leads)) },
    { label: "Leads", open: () => patch({ cLs: "leads", cLsWho: null }), value: String(all.leads), delta: growP == null ? "" : `${growP > 0 ? "+" : growP < 0 ? "−" : "±"}${Math.abs(growP)}%`, good: grow >= 0 },
    { label: "Show-up", value: pct(all.came, all.due), ...pts(r100(all.came, all.due), r100(P.came, P.due)) },
    { label: "Reply 24 h", value: pct(all.replied24, all.waits), ...pts(r100(all.replied24, all.waits), r100(P.replied24, P.waits)) },
  ];
  const vsLabel = "vs " + (ui.cmp ? gb(new Date(prevR.a), { day: "numeric", month: "short" }) : ui.period === "month" && !isC ? gb(new Date(prevR.a), { month: "short" }) : "last");
  const h = now.getHours(), greet = `Hello, ${me.role === "boss" ? "Principal" : first(me.name)}`; void h; // the owner, 2026-10-18: "改成 hello"
  return {
    hero4, byCount: !!ctx.closed, vsLabel, greet,
    // The period's leads, for the list Leads opens (the owner, 2026-10-24: "點20，可以看到list").
    leadIds: data.customers.filter(c => inRange(c.createdAt, cur)).map(c => c.id),
    ...dateSheetVM(ctx),
    onOverview: ui.tab === "overview",
    exitApp: ctx.exitApp,
    meIni: ini(me.name), meFirst: me.role === "boss" ? "Principal" : first(me.name), meTitle: me.role === "boss" ? "Principal" : jobTitle(me),
    todayLabel: gb(now, { weekday: "short", day: "numeric", month: "short" }),
    rdToggle: !!ctx.toMyCrm, rdPanelBg: "var(--crm-card)", rdPanelFg: "var(--crm-ink)", rdPanelSh: "0 1px 3px rgba(42,22,12,.14)",
    rdCrmBg: "transparent", rdCrmFg: "var(--crm-muted)", rdCrmSh: "none", toPanel: () => {}, toCrm: () => ctx.toMyCrm?.(),
    heroLabel: isC && ui.ovRange ? `${gb(ui.ovRange.a, { day: "numeric", month: "short" })} – ${gb(ui.ovRange.b, { day: "numeric", month: "short" })}` : { day: "Today", week: "This week", month: gb(now, { month: "long" }), custom: "" }[ui.period],
    all: { leads: all.leads, rate: pct(all.booked, all.leads), booked: all.booked },
    heroStats: ([["Leads", String(all.leads)], ["Show-up", pct(all.came, all.due)], ["Reply 24 h", pct(all.replied24, all.waits)]] as const).map(([label, v], k) => ({ label, v, fg: "var(--crm-on)", bl: k ? "1px solid rgba(255,255,255,.25)" : "0" })),
    ...cmp, cmpRows: cmp.rows,
    waitingN: organic, goAssign: () => patch({ tab: "assign", lead: null }),
    awaitN: waiting.length, openAtt: () => patch({ att: true }),
    attOwners: owners.map((id, k) => ({ name: ctx.nameOf(id), ini: ini(ctx.nameOf(id)), ml: k ? "-6px" : "0" })),
    attOwnersText: owners.map(id => ctx.nameOf(id)).join(", "),
    teamRows: [...dirRows, ...teams.map(t => row(t.id, t.name, t.who, t.c, t.people.map(p => p.id), t.people, [t.tint, t.c]))],
  };
}

/**
 * IR's five figures: the people behind each and how many more or fewer than the period before, worked out as the
 * computer's Team performance does (desk/vm/insight.ts) — so Reply 24 h is the period's leads first answered within a day,
 * and Won the deals closed in the period. Leads, Appts, Show-up and Won open their customers (the owner, 2026-12-29:
 * "appt, show up 也需要导到可以看到的地方"): the same people numbersOf counts, Appts and Show-up with their visit's day and time.
 */
function heroCounts(ctx: PanelCtx, cs: CrmCustomer[], visits: CrmVisit[], closed: ClosedDays, { all, P, cur, prevR }: { all: Numbers; P: Numbers; cur: Range; prevR: Range }) {
  const more = (a: number, b: number) => ({ value: String(a), delta: a === b ? "" : `${a > b ? "+" : "−"}${Math.abs(a - b)}`, good: a >= b });
  const quick = (r: Range) => cs.filter(c => inRange(c.createdAt, r) && replied24(c)).length;
  const won = closedOf(cs, closed, cur.a, cur.b);
  const kept = visits.filter(v => v.state !== "cancelled"), known = new Set(cs.map(c => c.id));
  // Each customer once, at their latest visit among these.
  const listOf = (title: string, ids: Set<string>, vs: CrmVisit[]) => () => {
    const at: Record<string, string> = {};
    for (const v of vs) if (ids.has(v.customerId) && (!at[v.customerId] || new Date(v.start) > new Date(at[v.customerId]))) at[v.customerId] = v.start;
    ctx.patch({ cLs: "ad" as const, cLsAd: { title, ids: Object.keys(at), at }, calInfo: null });
  };
  const leadIds = new Set(cs.filter(c => inRange(c.createdAt, cur)).map(c => c.id));
  const inPeriod = kept.filter(v => known.has(v.customerId) && inRange(v.start, cur));
  return [
    { label: "Leads", ...more(all.leads, P.leads), open: () => ctx.patch({ cLs: "leads" as const, cLsWho: null }) },
    { label: "Appts", ...more(all.booked, P.booked), open: listOf("Appts", leadIds, kept) },
    { label: "Show-up", ...more(all.came, P.came), open: listOf("Show-up", showUpOnce(inPeriod, ctx.now).came, inPeriod.filter(v => v.state === "attended")) },
    { label: "Reply 24 h", ...more(quick(cur), quick(prevR)) },
    { label: "Won", ...more(won.length, closedOf(cs, closed, prevR.a, prevR.b).length), open: () => ctx.patch({ cLs: "ad" as const, cLsAd: { title: "Won", ids: won.map(c => c.id) }, calInfo: null }) },
  ];
}
export type OverviewVM = ReturnType<typeof overviewVM>;
