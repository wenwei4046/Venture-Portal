"use client";
/**
 * Insight › Overview on the phone (the owner, 2026-11-17: "我想在 insight 加 Overview，主要是整合 ads performance + team
 * performance"; both screens): under Insight's head and its period row, the brand (All · The Conts · Dream Crafter — the
 * phone's Insight has no brand switch of its own, so the Overview carries one, as the desktop's top), the figures as a
 * 2-column hero (the ads' money, then the team's work, each against the period before), the ads by brand and ad by ad
 * (an ad opens to the teams its leads went to) and the teams (a team opens to its people). The figures are
 * shared/insight-overview.ts's, the same as the desktop's; Meta's spend is read on the server (CRM · Manage) as the
 * phone's Ads performance reads it, and kept on the phone for the next open.
 */
import { CntPct } from "./cnt-pct";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { readAdFigures } from "./ad-figures-read";
import type { MetaFig } from "@/lib/member/crm-ad-names-meta";
import { withoutHiddenAds, type CrmData } from "@/lib/member/crm-data";
import { salesOf } from "@/lib/member/crm-orders";
import { inSource, type SourcePick } from "@/lib/member/crm-source";
import { Ic } from "./icons4a";
import { PHONE_TYPE, typePx } from "./type";
import { FeeEdit } from "./fee-edit";
import { IrOverview, type OvPeriod } from "./ir-insight";
import { useIrSimple } from "./ir-simple";
import { ReplyBar } from "./reply-bar";
import { cntPct, mins, overviewFigures, overviewTiles, pctOf, rm, rm2, salesMonths, type OvRange, type OvTeamIn } from "./insight-overview";
import type { ClosedDays } from "./won";

const TIGHT = "var(--font-display-rv), 'Inter Tight', Inter, sans-serif";
const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", padding: 0, margin: 0, boxSizing: "border-box" };
const NUM = (bold: boolean): CSSProperties => ({ textAlign: "right", fontWeight: bold ? 500 : 400, whiteSpace: "nowrap" });
const BRANDS: [SourcePick, string][] = [["all", "All"], ["conts", "The Conts"], ["dc", "Dream Crafter"]];
const KEPT = "crm-ov-meta";
/** How often a range still running is read again while the screen is open (the server keeps Meta's answer as long). */
export const REFRESH_MS = 10 * 60_000;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The phone's type, as phone4a.tsx's `fs` (not imported: phone4a.tsx mounts this file). */
const fs = (px: number) => typePx(Math.round((px / PHONE_TYPE) * 100) / 100);

export interface PhoneOverviewProps {
  data: CrmData; closed?: ClosedDays; r: OvRange; prev: OvRange; now: Date;
  teams: (OvTeamIn & { c?: string })[]; directors: { id: string; name: string }[]; directorTeam: string; directorColour: string;
  live: boolean; money: boolean;
  openAds?: () => void; openTeam?: () => void;
  /** An ad's leads or appointments in the panel's list sheet (2026-11-27, "overview 也要"). */
  openList?: (title: string, ids: string[]) => void;
  /** The viewer's own marketing fee a brand a month and its save (absent while viewing as somebody). */
  fee?: { value: number; save?: (n: number) => void };
  /** IR's simpler phone (ir-insight.tsx): the period row's own taps, and All figures open or not (kept in PanelUi, so Back closes it). */
  period?: OvPeriod;
  all?: boolean; setAll?: (on: boolean) => void;
}

function kept(): Record<string, Record<string, MetaFig | null>> { try { return JSON.parse(localStorage.getItem(KEPT) || "{}"); } catch { return {}; } }
function keep(v: Record<string, Record<string, MetaFig | null>>) {
  try { const ks = Object.keys(v); const out = Object.fromEntries(ks.slice(Math.max(0, ks.length - 16)).map(k => [k, v[k]])); localStorage.setItem(KEPT, JSON.stringify(out)); } catch { /* storage off */ }
}

export function PhoneOverview(p: PhoneOverviewProps) {
  const simple = useIrSimple();
  const [src, setSrc] = useState<SourcePick>("all");
  const [openTeam, setOpenTeam] = useState<string | null>(null), [openAd, setOpenAd] = useState<string | null>(null), [allAds, setAllAds] = useState(false);
  const [meta, setMeta] = useState<Record<string, Record<string, MetaFig | null>>>(() => (p.live ? kept() : {}));
  const data = useMemo(() => { const d = withoutHiddenAds(p.data); return src === "all" ? d : { ...d, customers: d.customers.filter(c => inSource(c, src)), orders: d.orders?.filter(o => o.brand === src.split(":")[0]), ...(d.older ? { older: d.older.filter(o => o.brand === src.split(":")[0]) } : {}) }; }, [p.data, src]);
  // Up to date (2026-11-25, the owner: "所有的数据都要 up to date"): what the phone kept shows at once, but every range is read
  // again for every ad once each time the Overview opens, and a range still running again every 10 minutes while it is open.
  // Until then a range's kept figure was never asked again — "This month" kept the spend it first read all month (its fee,
  // read on a key that changes daily, was fresh: RM 6,901 spend against a fee worked out on RM 7,301).
  const askedAt = useRef(new Map<string, number>()), mounted = useRef(true);
  const [, setTick] = useState(0);
  useEffect(() => { mounted.current = true; const t = setInterval(() => setTick(x => x + 1), 60_000); return () => { mounted.current = false; clearInterval(t); }; }, []);
  const today = isoDay(p.now);
  const askAll = (key: string, until: string) => { const t = askedAt.current.get(key); return t == null || (until >= today && Date.now() - t > REFRESH_MS); };
  const f = overviewFigures({ data, closed: p.closed, r: p.r, prev: p.prev, now: p.now, teams: p.teams, directors: p.directors, directorTeam: p.directorTeam, src, meta, money: p.money && p.live, askAll, fee: p.fee?.value });
  const needKey = JSON.stringify(f.need);
  useEffect(() => {
    if (!p.live || !p.money || !f.need.length) return;
    const at = Date.now();
    for (const n of f.need) askedAt.current.set(n.key, at);
    // Every range in one GET (ad-figures-read.ts) — not a Server Action a range, queued behind the 5 s re-read. Not dropped
    // when the next drawing asks for less (the asked ranges leave `need` at once): only when the Overview closes.
    const put = (got: Record<string, Record<string, MetaFig | null>>) => { if (mounted.current) setMeta(m => { const v = { ...m }; for (const [k, figs] of Object.entries(got)) v[k] = { ...(m[k] ?? {}), ...figs }; keep(v); return v; }); };
    void readAdFigures(f.need, put).then(got => {
      // A range that could not be read reads "—" rather than waiting for ever (as before).
      const miss = Object.fromEntries(f.need.filter(n => !got[n.key]).map(n => [n.key, Object.fromEntries(n.ids.map(id => [id, (meta[n.key]?.[id] ?? null) as MetaFig | null]))]));
      if (Object.keys(miss).length) put(miss);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.live, p.money, needKey]);

  const money = p.money;
  const tiles = overviewTiles(f, money);
  const colourOf = (key: string) => (key === p.directorTeam ? p.directorColour : p.teams.find(t => t.id === key)?.c ?? "var(--crm-faint-2)");
  if (simple) return <IrOverview f={f} tiles={tiles} months={p.all ? salesMonths(salesOf(data), p.r.b, p.now) : []} money={money} src={src} setSrc={setSrc} brands={BRANDS} period={p.period} fee={p.fee} all={!!p.all} setAll={on => p.setAll?.(on)}
    openAds={p.openAds} openTeam={p.openTeam} openList={p.openList} colourOf={colourOf} />;
  const ads = allAds ? f.adRows : f.adRows.slice(0, 5);
  const ACOLS = money ? "minmax(0,1fr) 62px 40px 66px" : "minmax(0,1fr) 44px 44px 44px";
  const TCOLS = "minmax(0,1fr) 40px 58px 44px 36px";
  const head = (title: string, go?: () => void, goLabel?: string) => (
    <div style={{ display: "flex", alignItems: "baseline", paddingBottom: "8px", borderBottom: "1px solid var(--crm-rule)" }}>
      <h2 style={{ margin: 0, fontFamily: TIGHT, fontSize: fs(17), fontWeight: 500 }}>{title}</h2>
      {go && <button type="button" onClick={go} style={{ ...BTN, marginLeft: "auto", fontSize: fs(12), fontWeight: 500, color: "var(--crm-rust)" }}>{goLabel} ›</button>}
    </div>
  );
  // An ad's Leads / Appt open their customers in the list sheet (2026-11-27, "overview 也要"); their tap is not the row's fold.
  const fig = (title: string, ids: string[]) => (!p.openList || !ids.length ? {} : {
    role: "button" as const, tabIndex: 0, "aria-label": `${title} · ${ids.length}`,
    onClick: (e: { stopPropagation(): void }) => { e.stopPropagation(); p.openList!(title, ids); } });
  const link = (ids: string[]): CSSProperties => (p.openList && ids.length ? { cursor: "pointer", textDecoration: "underline", textUnderlineOffset: "3px", textDecorationColor: "var(--crm-faint-2)" } : {});
  const cols = (c: string, labels: string[]) => (
    <div style={{ display: "grid", gridTemplateColumns: c, columnGap: "6px", padding: "8px 0 6px", fontSize: fs(11), fontWeight: 500, color: "var(--crm-muted)" }}>
      {labels.map((l, i) => <span key={l} style={{ textAlign: i ? "right" : "left" }}>{l}</span>)}
    </div>
  );
  return (<>
    <div role="group" aria-label="Brand" data-ov-brand="" style={{ flex: "none", display: "flex", padding: "3px", borderRadius: "18px", background: "var(--crm-field)" }}>
      {BRANDS.map(([k, label]) => <button key={k} type="button" onClick={() => setSrc(k)} aria-pressed={src === k} style={{ ...BTN, flex: 1, height: "30px", borderRadius: "15px", fontSize: fs(12), fontWeight: src === k ? 600 : 500,
        background: src === k ? "var(--crm-card)" : "transparent", boxShadow: src === k ? "0 1px 2px #2A160C1F" : "none", color: src === k ? "var(--crm-ink)" : "var(--crm-muted)" }}>{label}</button>)}
    </div>
    {money && p.fee && <FeeEdit value={p.fee.value} save={p.fee.save} size={12} style={{ alignSelf: "flex-end", flex: "none" }} />}
    <div data-ov-sum="" style={{ flex: "none", display: "grid", gridTemplateColumns: "1fr 1fr", rowGap: "12px", padding: "14px 0", borderRadius: "16px", background: "var(--crm-rust)", color: "var(--crm-on)" }}>
      {tiles.map((m, i) => (
        <div key={m.label} style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0, padding: "0 16px", borderLeft: i % 2 ? "1px solid rgba(255,255,255,.22)" : "1px solid transparent" }}>
          <span style={{ fontSize: fs(12), fontWeight: 500, color: "var(--crm-hero-label)", whiteSpace: "nowrap" }}>{m.label}</span>
          <span style={{ display: "flex", alignItems: "baseline", gap: "8px", minWidth: 0, whiteSpace: "nowrap" }}>
            <span style={{ fontFamily: TIGHT, fontWeight: 500, fontSize: fs(m.value.length > 9 ? 18 : 22), letterSpacing: "-0.02em", lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{m.value}</span>
            {m.d !== "—" && <span style={{ fontSize: fs(11), fontWeight: 500, color: m.good ? "var(--crm-delta-good)" : "var(--crm-delta-bad)", overflow: "hidden", textOverflow: "ellipsis" }}>{m.d}</span>}
          </span>
          {m.sub && <span style={{ fontSize: fs(11), color: "var(--crm-hero-label)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.sub}</span>}
        </div>
      ))}
    </div>

    <section data-ov-ads="" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
      {head("Ads", p.openAds, "Ads performance")}
      {f.brands.length > 1 && (<>
        {cols(ACOLS, money ? ["Brand", "Spend", "Leads", "Per lead"] : ["Brand", "Leads", "Appt", "Won"])}
        {f.brands.map(b => (
          <div key={b.key} style={{ display: "grid", gridTemplateColumns: ACOLS, columnGap: "6px", alignItems: "center", minHeight: "40px", fontSize: fs(13), fontVariantNumeric: "tabular-nums", borderBottom: "1px solid var(--crm-rule-soft)" }}>
            <span style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{b.label}</span>
            {money ? <><span style={NUM(false)}>{rm(b.spend)}</span><span style={NUM(true)}>{b.leads}</span><span style={NUM(false)}>{rm2(b.cpl)}</span></>
              : <><span style={NUM(true)}>{b.leads}</span><span style={NUM(false)}>{b.appt}</span><span style={NUM(false)}>{b.won}</span></>}
          </div>
        ))}
        <div style={{ height: "10px" }} />
      </>)}
      {cols(ACOLS, money ? ["Ad", "Spend", "Leads", "Per lead"] : ["Ad", "Leads", "Appt", "Won"])}
      {ads.map(a => {
        const split = f.adTeams.find(x => x.id === a.id), canOpen = !!split?.teams.length, open = openAd === a.id && canOpen;
        return (
          <div key={a.id} style={{ display: "flex", flexDirection: "column", borderBottom: "1px solid var(--crm-rule-soft)" }}>
            <div onClick={canOpen ? () => setOpenAd(open ? null : a.id) : undefined} role={canOpen ? "button" : undefined} aria-expanded={canOpen ? open : undefined}
              style={{ display: "grid", gridTemplateColumns: ACOLS, columnGap: "6px", alignItems: "center", minHeight: "48px", fontSize: fs(13), fontVariantNumeric: "tabular-nums", cursor: canOpen ? "pointer" : "default" }}>
              <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <span style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.name}</span>
                  {a.brand && <span style={{ fontSize: fs(11), color: "var(--crm-muted)", whiteSpace: "nowrap" }}>{a.brand}</span>}
                </span>
                {canOpen && <span style={{ flex: "none", display: "flex", color: "var(--crm-faint-2)", transform: `rotate(${open ? 90 : 0}deg)`, transition: "transform 150ms" }}><Ic name="chevron-right" size={12} /></span>}
              </span>
              {money ? <><span style={NUM(false)}>{a.paid ? rm(a.spend) : "—"}</span><span {...fig(`Leads · ${a.name}`, a.leadIds)} style={{ ...NUM(true), ...link(a.leadIds) }}>{a.leads}</span><span style={NUM(false)}>{a.paid ? rm2(a.cpl) : "—"}</span></>
                : <><span {...fig(`Leads · ${a.name}`, a.leadIds)} style={{ ...NUM(true), ...link(a.leadIds) }}>{a.leads}</span><span {...fig(`Appointments · ${a.name}`, a.apptIds)} style={{ ...NUM(false), ...link(a.apptIds) }}>{a.appt}</span><span style={NUM(false)}>{a.won}</span></>}
            </div>
            {/* After our template: replied (cyan) · no reply (yellow), each to its customers (2026-11-28). */}
            {a.repliedIds.length + a.noReplyIds.length > 0 && <div data-ov-replies="" style={{ padding: "0 0 10px" }}>
              <ReplyBar replied={a.repliedIds} noReply={a.noReplyIds} appt={a.tplApptIds} won={a.tplWonIds} size={11} bar={44}
                openWon={p.openList && a.tplWonIds.length ? () => p.openList!(`Won · ${a.name}`, a.tplWonIds) : undefined}
                openAppt={p.openList && a.tplApptIds.length ? () => p.openList!(`Appointments · ${a.name}`, a.tplApptIds) : undefined}
                openReplied={p.openList && a.repliedIds.length ? () => p.openList!(`Replied · ${a.name}`, a.repliedIds) : undefined}
                openNoReply={p.openList && a.noReplyIds.length ? () => p.openList!(`No reply · ${a.name}`, a.noReplyIds) : undefined} />
            </div>}
            {open && split!.teams.map(t => (
              <div key={t.name} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 44px 44px 44px", columnGap: "6px", alignItems: "center", minHeight: "36px", padding: "0 0 0 12px", fontSize: fs(12), fontVariantNumeric: "tabular-nums", color: "var(--crm-ink-soft)" }}>
                <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ flex: "none", width: "8px", height: "8px", borderRadius: "50%", background: t.key ? colourOf(t.key) : "var(--crm-faint-2)" }} />
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.name}</span>
                </span>
                <span style={NUM(true)}>{t.leads}</span><span style={NUM(false)}>{t.booked} appt</span><span style={NUM(false)}>{t.won} won</span>
              </div>
            ))}
          </div>
        );
      })}
      {!f.adRows.length && <p style={{ margin: "12px 0 0", fontSize: fs(13), color: "var(--crm-muted)" }}>No ad brought a lead in this period.</p>}
      {f.adRows.length > 5 && <button type="button" onClick={() => setAllAds(!allAds)} style={{ ...BTN, alignSelf: "flex-start", padding: "10px 0 0", fontSize: fs(12), fontWeight: 500, color: "var(--crm-rust)" }}>{allAds ? "Show fewer" : `Show all ${f.adRows.length} ads`}</button>}
    </section>

    <section data-ov-team="" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
      {head("Teams", p.openTeam, "Team performance")}
      {cols(TCOLS, ["Team", "Leads", "Reply", "Appt", "Won"])}
      {f.teams.map(t => {
        const canOpen = t.people.length > 0, open = canOpen && openTeam === t.key;
        return (
          <div key={t.key || "nobody"} style={{ display: "flex", flexDirection: "column", borderBottom: "1px solid var(--crm-rule-soft)" }}>
            <div onClick={canOpen ? () => setOpenTeam(open ? null : t.key) : undefined} role={canOpen ? "button" : undefined} aria-expanded={canOpen ? open : undefined}
              style={{ display: "grid", gridTemplateColumns: TCOLS, columnGap: "6px", alignItems: "center", minHeight: "48px", fontSize: fs(13), fontWeight: 500, fontVariantNumeric: "tabular-nums", cursor: canOpen ? "pointer" : "default" }}>
              <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ flex: "none", width: "9px", height: "9px", borderRadius: "50%", background: t.key ? colourOf(t.key) : "var(--crm-faint-2)" }} />
                <span style={{ minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.name}</span>
                {canOpen && <span style={{ flex: "none", display: "flex", color: "var(--crm-faint-2)", transform: `rotate(${open ? 90 : 0}deg)`, transition: "transform 150ms" }}><Ic name="chevron-right" size={12} /></span>}
              </span>
              <span style={NUM(true)}>{t.leads}</span><span style={NUM(false)}>{mins(t.avgReply)}</span><span style={NUM(false)}><CntPct text={cntPct(t.booked, t.apptRate)} /></span><span style={NUM(false)}>{t.won}</span>
            </div>
            {open && t.people.map(x => (
              <div key={x.id} style={{ display: "grid", gridTemplateColumns: TCOLS, columnGap: "6px", alignItems: "center", minHeight: "40px", padding: "0 0 0 17px", fontSize: fs(12), fontVariantNumeric: "tabular-nums", color: "var(--crm-ink-soft)" }}>
                <span style={{ minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.name}</span>
                <span style={NUM(true)}>{x.leads}</span><span style={NUM(false)}>{mins(x.avgReply)}</span><span style={NUM(false)}><CntPct text={cntPct(x.booked, x.apptRate)} /></span><span style={NUM(false)}>{x.won}</span>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  </>);
}
