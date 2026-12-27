"use client";
/**
 * v4 (docs/design_handoff_crm_redesign_v4): the sand menu chip — the Inbox's Brand beside Search (D5a) and Reports' All
 * brands ▾ / All ads ▾ (D6a) — and the Inbox's People / Status filter (D5a, the phone's 2c / 2c·2 brought to the desktop):
 * two buttons with the number picked, the picked ones as removable tags, "N chats of M · Clear all", and a popover where
 * teams, people and statuses are picked several at once and "Show N chats" applies them.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Ic } from "../shared/icons4a";

const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", textAlign: "left", margin: 0, padding: 0, boxSizing: "border-box" };
const TIGHT = "var(--font-display-rv), 'Inter Tight', Inter, sans-serif";

export interface MenuOpt { label: string; on: boolean; pick: () => void; n?: number | string; title?: string }

/** A sand chip (36 px) that opens its list: one pick, ticked. D5a draws it r 9 / 0 10 / chevron 11, D6a r 10 / 0 12 / 12. */
export function MenuChip({ label, opts, aria, radius = 9, pad = "0 10px", gap = 6, chev = 11, maxW, menuW = 240, on = false }: {
  label: string; opts: MenuOpt[]; aria: string; radius?: number; pad?: string; gap?: number; chev?: number; maxW?: number; menuW?: number; on?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span style={{ position: "relative", flex: "none", minWidth: 0, maxWidth: maxW ? `${maxW}px` : undefined, display: "flex" }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`${aria}: ${label}`} style={{ ...BTN, height: "36px", maxWidth: "100%", padding: pad, borderRadius: `${radius}px`, display: "flex", alignItems: "center", gap: `${gap}px`,
        font: "500 13px Inter, sans-serif", whiteSpace: "nowrap", background: "var(--crm-field)", color: "var(--crm-ink)", boxShadow: on ? "inset 0 0 0 1px var(--crm-line)" : "none" }}>
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span><Ic name="chevron-down" size={chev} />
      </button>
      {open && (<>
        <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 20 }} />
        <div role="listbox" aria-label={aria} style={{ position: "absolute", top: "42px", left: 0, zIndex: 21, width: `${menuW}px`, maxHeight: "420px", overflow: "auto", padding: "6px", boxSizing: "border-box", background: "var(--crm-card)", borderRadius: "10px",
          boxShadow: "0 14px 36px rgba(42,22,12,.18)", display: "grid", gridAutoRows: "max-content", gap: "1px" }}>
          {opts.map(o => (
            <button key={o.label} type="button" role="option" aria-selected={o.on} title={o.title ?? o.label} onClick={() => { o.pick(); setOpen(false); }} style={{ ...BTN, minHeight: "34px", padding: "6px 8px", borderRadius: "7px", display: "flex", alignItems: "center", gap: "10px",
              font: `${o.on ? 600 : 400} 13px Inter, sans-serif`, background: o.on ? "var(--crm-sel)" : "transparent", color: "var(--crm-ink)" }} className="crm4a-row">
              <span style={{ flex: 1, minWidth: 0, lineHeight: 1.35 }}>{o.label}</span>
              {o.n != null && <span style={{ flex: "none", font: "400 12px Inter, sans-serif", color: "var(--crm-faint)", fontVariantNumeric: "tabular-nums" }}>{o.n}</span>}
              <span style={{ flex: "none", width: "16px", display: "flex", color: "var(--crm-rust)" }}>{o.on && <Ic name="check" size={14} />}</span>
            </button>
          ))}
        </div>
      </>)}
    </span>
  );
}

export interface InboxFilterBits {
  peopleN: number; statusN: number; who: string[]; st: string[];
  teams: { key: string; val: string | null; label: string; dot: string; n: number; people: { id: string; label: string; n: number }[] }[];
  statuses: { label: string; dot: string; n: number; hot: boolean }[];
  chips: { key: string; label: string; dot: string; round: boolean; remove: () => void }[];
  shownN: number; totalN: number;
  count(who: string[], st: string[]): number;
  apply(who: string[], st: string[]): void;
  clear(): void;
}

const pill = (on: boolean, h: number): CSSProperties => ({ ...BTN, height: `${h}px`, padding: h === 34 ? "0 11px" : "0 13px", borderRadius: `${h / 2}px`, display: "flex", alignItems: "center", gap: h === 34 ? "6px" : "7px",
  font: "500 13px Inter, sans-serif", background: on ? "var(--crm-sel)" : "var(--crm-card)", border: `1px solid ${on ? "var(--crm-rust)" : "var(--crm-line)"}`, color: "var(--crm-ink)", whiteSpace: "nowrap" });

/** A People picker row (a team or a person), drawn as MenuChip's options: 34 px, sand when picked, the count, the tick. */
const pickRow = (on: boolean): CSSProperties => ({ ...BTN, minHeight: "34px", padding: "6px 8px", borderRadius: "7px", display: "flex", alignItems: "center", gap: "10px",
  background: on ? "var(--crm-sel)" : "transparent", color: "var(--crm-ink)" });
const COUNT: CSSProperties = { flex: "none", font: "400 12px Inter, sans-serif", color: "var(--crm-faint)", fontVariantNumeric: "tabular-nums" };
/** A picker's list: the one part of it that scrolls. */
const PICKS: CSSProperties = { flex: "1 1 auto", minHeight: 0, overflow: "auto", overscrollBehavior: "contain", boxSizing: "border-box", padding: "0 20px 14px", display: "flex", flexDirection: "column", gap: "10px" };
const TICK: CSSProperties = { flex: "none", width: "16px", display: "flex", color: "var(--crm-rust)" };

/** D5a's filter: People / Status buttons, the tags, the result line; each button opens its own picker (People: teams and people; Status: statuses; 2026-11-11). */
const POP_W = 400;

export function InboxFilter({ f }: { f: InboxFilterBits }) {
  // Each button opens its own picker (the owner, 2026-11-11: "people 跟 status 分开 filter"): People shows the teams and
  // people only, Status the statuses only, and its Show / Clear touch that one; the other stays as applied.
  const [draft, setDraft] = useState<{ sec: "people" | "status"; who: string[]; st: string[] } | null>(null);
  // Where the popover stands on the screen: fixed under the buttons, so the 340 px list column (overflow: auto) never cuts
  // it (the owner, 2026-11-10, a screenshot: "overlap") — kept inside the window, its height to the window's foot.
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number; maxH: number } | null>(null);
  const place = () => {
    const r = row.current?.getBoundingClientRect();
    if (!r) return;
    const top = r.bottom + 8, left = Math.max(12, Math.min(r.left, window.innerWidth - POP_W - 12));
    setAt({ top, left, maxH: Math.max(240, Math.min(620, window.innerHeight - top - 16)) });
  };
  const isOpen = !!draft;
  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [isOpen]);
  const open = (sec: "people" | "status") => { if (draft?.sec === sec) { setDraft(null); return; } place(); setDraft({ sec, who: f.who, st: f.st }); };
  const tg = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const Btn = ({ sec, label, n }: { sec: "people" | "status"; label: string; n: number }) => (
    <button type="button" onClick={() => open(sec)} aria-expanded={draft?.sec === sec} aria-haspopup="dialog" style={{ ...BTN, flex: 1, minWidth: 0, height: "36px", padding: "0 10px", borderRadius: "9px", display: "flex", alignItems: "center", gap: "7px",
      background: "var(--crm-field)", border: "1px solid transparent", color: "var(--crm-ink)" }}>
      {sec === "people" ? <span style={{ display: "flex", flex: "none" }}><Ic name="users" size={14} /></span> : <span style={{ width: "9px", height: "9px", flex: "none", borderRadius: "3px", background: "var(--crm-ink)" }} />}
      <span style={{ flex: 1, minWidth: 0, font: "600 13px Inter, sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
      {n > 0 && <span style={{ minWidth: "18px", height: "18px", padding: "0 5px", boxSizing: "border-box", borderRadius: "9px", display: "flex", alignItems: "center", justifyContent: "center", font: `600 10.5px ${TIGHT}`, background: "var(--crm-ink)", color: "var(--crm-on)" }}>{n}</span>}
      <span style={{ display: "flex", flex: "none", color: "var(--crm-muted)" }}><Ic name="chevron-down" size={11} /></span>
    </button>
  );
  const d = draft;
  return (
    <>
      <div ref={row} style={{ display: "flex", gap: "8px", position: "relative" }}>
        <Btn sec="people" label="People" n={f.peopleN} /><Btn sec="status" label="Status" n={f.statusN} />
        {d && (<>
          <div onClick={() => setDraft(null)} style={{ position: "fixed", inset: 0, zIndex: 59 }} />
          <div role="dialog" aria-label={d.sec === "people" ? "Filter by people" : "Filter by status"} style={{ position: "fixed", top: `${at?.top ?? 0}px`, left: `${at?.left ?? 0}px`, zIndex: 60, width: `${POP_W}px`, maxWidth: "calc(100vw - 24px)", maxHeight: `${at?.maxH ?? 620}px`, overflow: "hidden", boxSizing: "border-box",
            background: "var(--crm-card)", borderRadius: "16px", boxShadow: "0 16px 36px rgba(42,22,12,.16)", display: "flex", flexDirection: "column" }}>
            {/* The title and the buttons stand still and only the list between them scrolls, as the phone's sheet (the owner,
                2026-12-25: "show chat 本身还是 lock 在下面" — Show N chats was under thirty names). */}
            <div style={{ flex: "none", display: "flex", alignItems: "center", padding: "18px 20px 8px" }}>
              <span style={{ font: `500 20px ${TIGHT}`, letterSpacing: "-0.01em", color: "var(--crm-ink)" }}>{d.sec === "people" ? "People" : "Status"}</span>
              <button type="button" onClick={() => setDraft(d.sec === "people" ? { ...d, who: [] } : { ...d, st: [] })} style={{ ...BTN, marginLeft: "auto", font: "500 14px Inter, sans-serif", color: "var(--crm-rust)" }}>Clear</button>
            </div>
            {d.sec === "people" && <div data-ib-sec="people" style={PICKS}>
              <span style={{ font: "400 12px Inter, sans-serif", color: "var(--crm-faint)" }}>Pick a whole team or its people</span>
              {/* Grouped by team (the owner, 2026-11-16: "Team Anthony" then Anthony, Lawrence … one a row): the team's row
                  picks the whole team, a person's row that person. A picked team ticks its people too; picking one of
                  them then narrows the team to them (the team goes, the person stays). */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {f.teams.map(t => { const on = t.val ? d.who.includes(t.val) : t.people.length > 0 && t.people.every(p => d.who.includes(p.id));
                  return (
                    <div key={t.key} role="group" aria-label={t.label} style={{ display: "flex", flexDirection: "column", gap: "1px" }}>
                      <button type="button" aria-pressed={on} data-ib-team={t.key} onClick={() => setDraft({ ...d, who: t.val ? tg(d.who, t.val) : on ? d.who.filter(x => !t.people.some(p => p.id === x)) : [...d.who, ...t.people.map(p => p.id).filter(id => !d.who.includes(id))] })}
                        style={pickRow(on)} className="crm4a-row">
                        <span style={{ width: "8px", height: "8px", flex: "none", borderRadius: "50%", background: t.dot }} />
                        <span style={{ flex: 1, minWidth: 0, font: "600 13.5px Inter, sans-serif", color: "var(--crm-ink)" }}>{t.label}</span>
                        <span style={COUNT}>{t.n}</span>
                        <span style={TICK}>{on && <Ic name="check" size={14} />}</span>
                      </button>
                      {t.people.map(p => { const mine = d.who.includes(p.id), via = !mine && on && !!t.val;
                        return <button key={p.id} type="button" aria-pressed={mine || via} data-ib-person={p.id}
                          onClick={() => setDraft({ ...d, who: mine ? d.who.filter(x => x !== p.id) : [...d.who.filter(x => x !== t.val), p.id] })}
                          style={{ ...pickRow(mine), paddingLeft: "26px" }} className="crm4a-row">
                          <span style={{ flex: 1, minWidth: 0, font: `${mine ? 600 : 400} 13px Inter, sans-serif`, color: "var(--crm-ink)" }}>{p.label}</span>
                          <span style={COUNT}>{p.n}</span>
                          <span style={{ ...TICK, opacity: via ? 0.45 : 1 }}>{(mine || via) && <Ic name="check" size={14} />}</span>
                        </button>; })}
                    </div>
                  ); })}
              </div>
            </div>}
            {d.sec === "status" && <div data-ib-sec="status" style={PICKS}>
              <span style={{ font: "400 12px Inter, sans-serif", color: "var(--crm-faint)" }}>Pick one or more</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {f.statuses.map(s => { const on = d.st.includes(s.label);
                  return <button key={s.label} type="button" aria-pressed={on} onClick={() => setDraft({ ...d, st: tg(d.st, s.label) })} style={pill(on, 38)}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "2px", background: s.dot }} />{s.label}<span style={{ fontVariantNumeric: "tabular-nums", color: s.hot && s.n ? "var(--crm-oxblood)" : "var(--crm-faint)" }}>{s.n}</span>
                    {on && <span style={{ display: "flex", color: "var(--crm-rust)" }}><Ic name="check" size={13} /></span>}</button>; })}
              </div>
            </div>}
            <div style={{ flex: "none", display: "flex", gap: "8px", padding: "14px 20px 20px", borderTop: "1px solid var(--crm-rule)" }}>
              <button type="button" onClick={() => setDraft(null)} style={{ ...BTN, flex: 1, height: "44px", borderRadius: "22px", textAlign: "center", font: "500 14px Inter, sans-serif", border: "1px solid var(--crm-line)", color: "var(--crm-ink)" }}>Cancel</button>
              <button type="button" onClick={() => { f.apply(d.who, d.st); setDraft(null); }} style={{ ...BTN, flex: 1.6, height: "44px", borderRadius: "22px", textAlign: "center", font: "500 14px Inter, sans-serif", background: "var(--crm-rust)", color: "var(--crm-on)" }}>
                {(() => { const n = f.count(d.who, d.st); return `Show ${n} chat${n === 1 ? "" : "s"}`; })()}</button>
            </div>
          </div>
        </>)}
      </div>
      {f.chips.length > 0 && (
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {f.chips.map(c => (
            <span key={c.key} style={{ flex: "none", height: "28px", padding: "0 6px 0 10px", boxSizing: "border-box", borderRadius: "14px", display: "flex", alignItems: "center", gap: "5px", font: "500 12px Inter, sans-serif", background: "var(--crm-field)", color: "var(--crm-ink)" }}>
              <span style={{ width: "7px", height: "7px", borderRadius: c.round ? "50%" : "2px", background: c.dot }} />{c.label}
              <button type="button" onClick={c.remove} aria-label={`Remove ${c.label}`} style={{ ...BTN, width: "16px", height: "16px", display: "grid", placeItems: "center", color: "var(--crm-muted)" }}><Ic name="x" size={10} /></button>
            </span>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "baseline", gap: "5px", font: "400 12.5px Inter, sans-serif", color: "var(--crm-muted)" }}>
        <b style={{ fontWeight: 600, color: "var(--crm-ink)" }}>{f.shownN} chat{f.shownN === 1 ? "" : "s"}</b>of {f.totalN}
        {(f.chips.length > 0) && <button type="button" onClick={f.clear} style={{ ...BTN, marginLeft: "auto", font: "500 12.5px Inter, sans-serif", color: "var(--crm-rust)" }}>Clear all</button>}
      </div>
    </>
  );
}
