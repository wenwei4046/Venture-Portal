"use client";
/**
 * Two more of Assignment's pages in IR's simpler phone CRM (ir-simple.ts; 2026-12-27, the owner: "Work type 和广告分配页都
 * 改成简化版"): Work type, which stands as a tab like the others, and an ad's split with its Adjust split sheet. phone4a.tsx
 * picks these over the generated drawing on IR's view (tools/crm-design/ir-marks.cjs wraps it) — the same view models, so
 * every switch, share and Save is the same.
 */
import { useState, type ChangeEvent, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { PanelAppVM } from "../panel/vm/app";
import { Ic } from "./icons4a";
import { IrTabs } from "./ir-insight";
import { BTN, CUT, GLASS, NUM, RULE, WORDS, fs, irSwitch } from "./ir-pages";

const CHEV = (on: boolean): CSSProperties => ({ flex: "none", display: "flex", color: WORDS, transform: on ? "rotate(180deg)" : "none", transition: "transform 160ms" });
const Dot = ({ c }: { c: string }) => <span style={{ flex: "none", width: "9px", height: "9px", borderRadius: "50%", background: c }} />;
const MAIN_BTN = (on: boolean): CSSProperties => ({ ...BTN, flex: 1.6, height: "50px", borderRadius: "25px", textAlign: "center", fontSize: fs(16), fontWeight: 600, background: on ? "var(--crm-rust)" : "var(--crm-field)", color: on ? "var(--crm-on)" : WORDS });
const SIDE_BTN: CSSProperties = { ...BTN, flex: 1, height: "50px", borderRadius: "25px", textAlign: "center", fontSize: fs(16), fontWeight: 600, background: "var(--crm-field)" };

type WorkVM = PanelAppVM["fts"]; type Tab = PanelAppVM["asx"]["tabs4"][number];
/** Work type: Assignment's own title and tabs over it, a card a team, a switch a person; Save in the title row. */
export function IrWorkType({ v, tabs }: { v: WorkVM; tabs: Tab[] }) {
  return (
    <main data-ir-worktype="" style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", scrollbarWidth: "none", padding: "6px 20px 28px", display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "36px" }}>
          <h1 style={{ flex: 1, minWidth: 0, margin: 0, letterSpacing: "-0.025em", lineHeight: 1.2 }}>Assignment</h1>
          {v.dirty && <button type="button" onClick={v.cancel} style={{ ...BTN, height: "36px", padding: "0 14px", borderRadius: "18px", background: "var(--crm-field)", fontSize: fs(13), fontWeight: 600 }}>Cancel</button>}
          <button type="button" onClick={v.save} disabled={!v.dirty} style={{ ...BTN, height: "36px", padding: "0 18px", borderRadius: "18px", background: v.dirty ? "var(--crm-rust)" : "var(--crm-field)", color: v.dirty ? "var(--crm-on)" : WORDS, fontSize: fs(13), fontWeight: 600, whiteSpace: "nowrap" }}>{v.dirty ? v.saveLabel : "Save"}</button>
        </div>
        <div data-assign-tabs="" style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
          {tabs.map(t => { const on = t.label === "Work type"; return (
            <span key={t.label} role="button" onClick={on ? undefined : () => { v.close(); t.pick(); }} style={{ flex: "none", fontSize: fs(14), fontWeight: on ? 600 : 500, color: on ? "var(--crm-ink)" : WORDS, whiteSpace: "nowrap", cursor: "pointer" }}>{t.label}</span>); })}
        </div>
      </div>
      <span style={{ flex: "none", fontSize: fs(14), lineHeight: 1.45, color: WORDS }}>Who works full time. Pick their days in Full time.</span>
      {v.groups.map(g => (
        <div key={g.name} style={{ ...GLASS, padding: "0 16px" }}>
          <button type="button" aria-expanded={g.open} onClick={g.fold} style={{ ...BTN, width: "100%", minHeight: "54px", display: "flex", alignItems: "center", gap: "10px" }}>
            <Dot c={g.c} /><span style={{ ...CUT, flex: 1, fontSize: fs(16), fontWeight: 600 }}>{g.name}</span>
            <span style={{ ...NUM, fontSize: fs(14), color: WORDS }}>{g.count}</span>
            <span style={CHEV(g.open)}><Ic name="chevron-down" size={16} /></span>
          </button>
          {g.open && g.people.map((p, i) => (
            <button key={i} type="button" aria-pressed={p.on} onClick={p.toggle} style={{ ...BTN, width: "100%", minHeight: "56px", display: "flex", alignItems: "center", gap: "12px", borderTop: RULE }}>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
                <span style={{ ...CUT, fontSize: fs(16) }}>{p.name}</span>
                <span style={{ ...CUT, fontSize: fs(13), color: WORDS }}>{p.title} · {p.on ? "Full time" : "Part time"}</span>
              </span>
              {irSwitch(p.on)}
            </button>
          ))}
        </div>
      ))}
    </main>
  );
}

/** A share's slider: a 6 px line in a 30 px strip, so a finger finds it. */
const SLIDE = (pct: number, c: string): CSSProperties => ({ width: "100%", height: "30px", margin: 0, appearance: "none", WebkitAppearance: "none", border: 0, boxSizing: "border-box", touchAction: "pan-y",
  background: `linear-gradient(to right, ${c} ${pct}%, var(--crm-line) ${pct}%) center / 100% 6px no-repeat`, ["--thumb" as string]: c });
const Share = ({ label, unit, v, mode = "decimal", mine, set, enter }: { label: string; unit: string; v: string; mode?: "decimal" | "numeric"; mine?: boolean; set: (e: ChangeEvent<HTMLInputElement>) => void; enter?: (e: KeyboardEvent<HTMLInputElement>) => void }) => (
  <label style={{ flex: "none", width: "92px", height: "44px", padding: "0 12px 0 8px", boxSizing: "border-box", borderRadius: "14px", background: "var(--crm-field)", boxShadow: mine ? "inset 0 0 0 1.5px var(--crm-rust)" : "none", display: "flex", alignItems: "center", gap: "4px" }}>
    <input type="text" inputMode={mode} aria-label={`${label} share`} value={v} onChange={set} onFocus={e => e.currentTarget.select()} enterKeyHint="next" onKeyDown={enter}
      style={{ ...NUM, width: "100%", minWidth: 0, border: 0, background: "transparent", textAlign: "right", font: "inherit", fontSize: fs(17), fontWeight: 600, color: "var(--crm-ink)", outline: "none", padding: 0 }} />
    <span style={{ flex: "none", fontSize: fs(13), color: WORDS }}>{unit}</span>
  </label>
);
const Foot = ({ children }: { children: ReactNode }) => (
  <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: "4px", padding: "12px 20px calc(12px + var(--safe-bottom, 0px))", background: "var(--rv-glass-sheet)", boxShadow: "var(--rv-glass-edge)" }}>{children}</div>
);

export interface AdSplitProps { ae: PanelAppVM["as"]["ae"]; inner: PanelAppVM["bp"]["inner"]; sheet: PanelAppVM["bp"]["sheet"]; enterNext: (e: KeyboardEvent<HTMLInputElement>) => void }
/** An ad's split: its name, Evenly or By team, a card a team that opens to its people; Save, and on to the other ads. */
export function IrAdSplit({ ae, inner, sheet, enterNext }: AdSplitProps) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div data-ir-split="" style={{ position: "absolute", inset: 0, zIndex: 9, background: "var(--rv-ambient)", display: "flex", flexDirection: "column", animation: "slideIn 280ms cubic-bezier(.2,.8,.2,1)" }}>
      <div style={{ flex: "none", display: "flex", alignItems: "center", padding: "6px 20px 0 9px" }}>
        <button type="button" onClick={ae.close} aria-label="Back to Assignment" title="Back" style={{ ...BTN, flex: "none", width: "44px", height: "44px", display: "grid", placeItems: "center" }}><Ic name="chevron-left" size={24} /></button>
        <h1 style={{ margin: 0, fontSize: fs(22), fontWeight: 600, letterSpacing: "-0.02em" }}>Split leads</h1>
      </div>
      <div data-scroll-keep="" style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", scrollbarWidth: "none", padding: "6px 20px 24px", display: "flex", flexDirection: "column", gap: "12px" }}>
        {ae.canName
          ? <label style={{ ...GLASS, minHeight: "64px", padding: "9px 16px", display: "flex", flexDirection: "column", gap: "2px" }}>
              <span style={{ fontSize: fs(13), color: WORDS }}>Ad name</span>
              <input aria-label="Ad name" value={ae.nameDraft} onChange={ae.onName} onBlur={ae.saveName} onKeyDown={ae.nameKey} placeholder={ae.headline} maxLength={120}
                style={{ width: "100%", boxSizing: "border-box", margin: 0, padding: 0, height: "28px", border: 0, background: "transparent", font: "inherit", fontSize: fs(18), fontWeight: 600, color: "var(--crm-ink)", outline: "none" }} />
            </label>
          : <h2 style={{ margin: 0, fontSize: fs(18), fontWeight: 600, overflowWrap: "anywhere" }}>{ae.name}</h2>}
        <div style={{ flex: "none" }}><IrTabs items={ae.modes.map(m => ({ label: m.label, on: m.w > 450, pick: m.pick }))} /></div>
        {ae.isEven && <section style={{ ...GLASS, padding: "4px 16px" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: "10px", padding: "10px 0 12px" }}>
            <span style={{ ...NUM, fontSize: fs(38), fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{ae.evenN}</span><span style={{ fontSize: fs(16), color: WORDS }}>people share equally</span>
          </div>
          {ae.evenTeams.map(t => (
            <div key={t.team} style={{ display: "flex", alignItems: "center", gap: "12px", minHeight: "58px", padding: "8px 0", boxSizing: "border-box", borderTop: RULE }}>
              <Dot c={t.c} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
                <span style={{ ...CUT, fontSize: fs(16) }}>{t.team}</span><span style={{ ...CUT, fontSize: fs(13), color: WORDS }}>{t.names}</span>
              </span>
              <span style={{ ...NUM, flex: "none", fontSize: fs(15), color: WORDS }}>{t.av.length}</span>
            </div>
          ))}
        </section>}
        {ae.isSplit && <>
          <div style={{ flex: "none", display: "flex", gap: "2px", height: "8px", borderRadius: "4px", overflow: "hidden", background: "var(--crm-line)" }}>
            {ae.splits.filter(r => r.range > 0).map(r => <span key={r.team} style={{ flex: `${r.range} 1 0px`, background: r.c, transition: "flex-grow 200ms" }} />)}
          </div>
          {ae.splits.map(r => {
            const g = inner.find(x => x.name === r.team), dir = /director/i.test(r.team), on = !!g && open === g.id;
            const line = g?.held ? `Over the limit · holding ${g.held} lead${g.held === 1 ? "" : "s"}` : g ? (dir ? `${g.people.map(p => p.name).join(", ")} · always first` : `${g.count} ${g.count === 1 ? "person" : "people"} · ${g.modeLbl}`) : "No share";
            return (
              <section key={r.team} style={{ ...GLASS, padding: "8px 16px 6px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <button type="button" aria-expanded={g ? on : undefined} disabled={!g} onClick={() => g && setOpen(on ? null : g.id)} style={{ ...BTN, flex: 1, minWidth: 0, minHeight: "48px", display: "flex", alignItems: "center", gap: "10px" }}>
                    <Dot c={r.c} />
                    <span style={{ flex: "0 1 auto", minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
                      <span style={{ ...CUT, fontSize: fs(16), fontWeight: 600 }}>{r.team}</span>
                      <span style={{ ...CUT, fontSize: fs(13), color: g?.held ? "var(--crm-warn)" : WORDS }}>{line}</span>
                    </span>
                    {g && <span style={CHEV(on)}><Ic name="chevron-down" size={15} /></span>}
                  </button>
                  <Share label={r.team} unit="%" v={r.v} set={r.setN} enter={enterNext} />
                </div>
                <input type="range" data-crm-range="" aria-label={`${r.team} slider`} min="0" max="100" step="5" value={r.range} onChange={r.set} style={SLIDE(r.range, r.c)} />
                {on && g && <div style={{ borderTop: RULE, padding: "2px 0 8px" }}>
                  <IrTabs items={g.modes.map(m => ({ label: m.label, on: m.w > 500, pick: m.pick }))} />
                  {g.isEven && <span style={{ display: "block", padding: "2px 0 6px", fontSize: fs(14), lineHeight: 1.45, color: WORDS }}>{g.evenLine}</span>}
                  {g.custom && g.people.map(p => (
                    <div key={p.name} style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "38px", fontSize: fs(15), color: p.locked ? WORDS : "inherit" }}>
                      <span style={{ ...CUT, flex: 1 }}>{p.name}</span>
                      <span style={{ ...NUM, flex: "none", display: "flex", fontWeight: 600 }}>{p.locked ? <Ic name="lock" size={14} /> : p.txt}</span>
                    </div>))}
                  {g.custom && !g.ok && <span style={{ display: "block", padding: "4px 0", fontSize: fs(14), color: "var(--crm-warn)" }}>{g.sum}</span>}
                  {g.custom && <button type="button" onClick={g.adjust} style={{ ...BTN, width: "100%", height: "44px", marginTop: "6px", borderRadius: "22px", textAlign: "center", fontSize: fs(15), fontWeight: 600, background: "var(--crm-field)" }}>Adjust split</button>}
                </div>}
              </section>
            );
          })}
        </>}
      </div>
      {sheet && <IrAdjust s={sheet} />}
      <Foot>
        {ae.why && <span role="status" style={{ paddingBottom: "6px", fontSize: fs(14), lineHeight: 1.4, color: "var(--crm-warn)", textAlign: "center" }}>{ae.why}</span>}
        <div style={{ display: "flex", gap: "10px" }}>
          <button type="button" onClick={ae.close} style={SIDE_BTN}>Cancel</button>
          <button type="button" onClick={ae.save} disabled={!ae.save} style={MAIN_BTN(!!ae.save)}>Save</button>
        </div>
        <button type="button" onClick={ae.applyAll} disabled={!ae.applyAll} style={{ ...BTN, height: "44px", textAlign: "center", fontSize: fs(15), fontWeight: 600, color: ae.applyAll ? "var(--crm-rust)" : WORDS }}>{ae.applyLabel}</button>
      </Foot>
    </div>
  );
}

/** Adjust split: one team's people, a share each; Cancel or Apply. */
function IrAdjust({ s }: { s: NonNullable<AdSplitProps["sheet"]> }) {
  const pct = s.modeLbl === "By %", even = s.modeLbl === "Evenly";
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 20, display: "flex", flexDirection: "column", justifyContent: "flex-end", background: "rgba(0,0,0,.45)" }} onClick={s.cancel}>
      <div role="dialog" aria-label={`Adjust split · ${s.name}`} onClick={e => e.stopPropagation()} style={{ maxHeight: "82%", display: "flex", flexDirection: "column", borderRadius: "24px 24px 0 0", background: "var(--crm-card)" }}>
        <div style={{ flex: "none", display: "flex", alignItems: "center", gap: "10px", padding: "14px 9px 0 20px" }}>
          <Dot c={s.c} />
          <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
            <span style={{ ...CUT, fontSize: fs(18), fontWeight: 600 }}>{s.name}</span><span style={{ ...CUT, fontSize: fs(13), color: WORDS }}>{s.sub}</span>
          </span>
          <button type="button" aria-label="Close" onClick={s.cancel} style={{ ...BTN, flex: "none", width: "44px", height: "44px", display: "grid", placeItems: "center", color: WORDS }}><Ic name="x" size={20} /></button>
        </div>
        <div style={{ flex: "none", padding: "2px 20px 0" }}><IrTabs items={s.modes.map(m => ({ label: m.label, on: m.w > 500, pick: m.pick }))} /></div>
        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: "0 20px" }}>
          {s.people.map(p => (
            <div key={p.name} style={{ padding: "7px 0 4px", borderTop: RULE }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "44px" }}>
                <span style={{ ...CUT, flex: 1, fontSize: fs(16), color: p.locked ? WORDS : "inherit" }}>{p.name}</span>
                {(p.mine || p.locked) && <span title={p.locked ? "Locked · no new leads" : "Set by you"} style={{ flex: "none", display: "flex", color: WORDS }}><Ic name="lock" size={14} /></span>}
                {even || p.locked ? <span style={{ flex: "none", fontSize: fs(14), color: WORDS }}>{p.locked ? "Locked" : "In turn"}</span>
                  : <Share label={p.name} unit={s.unit} v={p.v} mode={pct ? "decimal" : "numeric"} mine={p.mine} set={p.set} />}
              </div>
              {!even && !p.locked && <input type="range" data-crm-range="" aria-label={`${p.name} slider`} min="0" max={p.max} step={pct ? 0.5 : 1} value={p.range} onChange={p.slide} style={SLIDE((p.range / p.max) * 100, "var(--crm-rust)")} />}
            </div>
          ))}
        </div>
        <Foot>
          {!even && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: "36px", fontSize: fs(15) }}>
            <span style={{ color: WORDS }}>Total</span>
            <span style={{ ...NUM, display: "flex", alignItems: "center", gap: "6px", fontWeight: 600, color: s.ok ? "inherit" : "var(--crm-warn)" }}>{pct ? s.total : `up to ${s.total}`}{s.ok && <Ic name="check" size={15} />}</span>
          </div>}
          <div style={{ display: "flex", gap: "10px" }}>
            <button type="button" onClick={s.cancel} style={SIDE_BTN}>Cancel</button>
            <button type="button" onClick={s.apply} disabled={!s.apply} style={MAIN_BTN(!!s.apply)}>Apply</button>
          </div>
        </Foot>
      </div>
    </div>
  );
}
