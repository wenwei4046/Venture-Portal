"use client";
// Quote settings › Customer info: every field step 1 asks, in one list (the user, 2026-12-30: "这个部分让我灵活可以调整，
// 比方调整顺序，下拉式的内容"). Drawn into the generated template at `{{ ciFields }}`; SettingsLogic owns the settings and
// hands each row what it may do. Colours are the screens' own tokens (irq-css.ts).
import { Fragment, type CSSProperties, type DragEvent, type ReactNode } from "react";

interface Drag { line: string; op: number; dragStart: (e: DragEvent) => void; dragOver: (e: DragEvent) => void; drop: (e: DragEvent) => void; dragEnd: () => void }
export interface CustFieldRow {
  id: string; label: string;
  /** The CRM's answer fills it. */ crm: boolean;
  /** Goes to the sales order with Convert to Sales Order. */ so: boolean;
  type: string; typeLocked: boolean;
  /** A drop-down's choices as typed, null when the field is typed. */ opts: string[] | null;
  open: boolean; toggleOpen: () => void;
  drag: Drag; move: (by: number) => void;
  onLabel: ((v: string) => void) | null; onType: (v: string) => void;
  required: boolean; requiredLocked: boolean; toggleReq: () => void;
  print: boolean; togglePrint: () => void;
  armed: boolean; remove: (() => void) | null;
  optDrag: (i: number) => Drag; setOpt: (i: number, v: string) => void; addOpt: (v: string) => void; delOpt: (i: number) => void;
}
interface Props { rows: CustFieldRow[]; more: { label: string; busy?: boolean; pick: () => void }[]; moreOpen: boolean; toggleMore: () => void; add: (label: string) => void }

const TYPES = [["short", "Short text"], ["long", "Long text"], ["number", "Number"], ["date", "Date"], ["choice", "Drop-down"]] as const;
const GRID: CSSProperties = { display: "grid", gridTemplateColumns: "34px minmax(0,1fr) 138px 44px 44px 34px", alignItems: "center", padding: "0 14px 0 8px" };
const INK = "var(--irq-c-1f1f1c)", SOFT = "var(--irq-c-6b6b66)", LINE = "var(--irq-c-eeeeea)";
const box: CSSProperties = { height: 34, minWidth: 0, width: "100%", boxSizing: "border-box", padding: "0 8px", borderRadius: 8, border: "1px solid transparent", background: "transparent", fontSize: 14, fontWeight: 600, color: INK, fontFamily: "inherit", outlineColor: "var(--irq-c-111111)" };
const plain: CSSProperties = { border: 0, background: "transparent", color: SOFT, padding: 0, display: "grid", placeItems: "center", cursor: "pointer", fontFamily: "inherit" };

const Icon = ({ d, size = 16, style }: { d: string; size?: number; style?: CSSProperties }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden><path d={d} /></svg>
);
const Chip = ({ children, title }: { children: ReactNode; title: string }) => (
  <span title={title} style={{ flex: "none", height: 20, padding: "0 7px", borderRadius: 10, background: LINE, color: SOFT, fontSize: 10.5, fontWeight: 700, lineHeight: "20px" }}>{children}</span>
);
/** Dragged with the mouse; with the keyboard, the arrow keys. A span: Firefox drags no button. */
const Grip = ({ drag, label, move }: { drag: Drag; label: string; move?: (by: number) => void }) => (
  <span role="button" tabIndex={0} draggable onDragStart={drag.dragStart} onDragEnd={drag.dragEnd} aria-label={`Move ${label}`} title="Drag to move"
    onKeyDown={e => { const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; if (by && move) { e.preventDefault(); move(by); } }}
    style={{ ...plain, flex: "none", width: 28, height: 34, cursor: "grab" }}>
    <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden>{[5, 12, 19].flatMap(y => [8, 16].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r={2} />))}</svg>
  </span>
);
function Tick({ on, locked, label, onClick }: { on: boolean; locked?: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} disabled={locked} onClick={onClick}
      style={{ justifySelf: "center", width: 22, height: 22, borderRadius: 6, padding: 0, boxSizing: "border-box", display: "grid", placeItems: "center", cursor: locked ? "default" : "pointer", opacity: locked ? 0.45 : 1,
        border: `1.5px solid var(--irq-c-${on ? "111111" : "d2d2cb"})`, background: `var(--irq-c-${on ? "111111" : "ffffff"})`, color: "var(--irq-on)" }}>
      {on && <Icon d="m5 12 5 5 9-10" size={12} />}
    </button>
  );
}

/** Enter or leaving the box adds what was typed. */
function AddLine({ name, placeholder, add }: { name: string; placeholder: string; add: (v: string) => void }) {
  return (
    <form style={{ display: "flex", gap: 8 }} onSubmit={e => { e.preventDefault(); const el = e.currentTarget.elements.namedItem(name) as HTMLInputElement, v = el.value.trim(); if (v) add(v); el.value = ""; }}>
      <input name={name} aria-label={placeholder} placeholder={placeholder} style={{ ...box, flex: 1, height: 38, fontWeight: 500, border: "1px dashed var(--irq-c-d2d2cb)", background: "var(--irq-c-ffffff)", padding: "0 12px" }} />
      <button type="submit" aria-label={`Add: ${placeholder}`} style={{ ...plain, width: 38, height: 38, flex: "none", borderRadius: 10, background: "var(--irq-c-111111)", color: "var(--irq-on)" }}><Icon d="M12 5v14M5 12h14" /></button>
    </form>
  );
}

function Choices({ row }: { row: CustFieldRow }) {
  return (
    <div role="group" aria-label={`${row.label} choices`} style={{ margin: "0 14px 12px 42px", padding: 8, borderRadius: 12, background: "var(--irq-c-f2f2ef)" }}>
      {(row.opts ?? []).map((o, i) => {
        const d = row.optDrag(i);
        return (
          <div key={i} onDragOver={d.dragOver} onDrop={d.drop} style={{ display: "flex", alignItems: "center", gap: 4, boxShadow: d.line, opacity: d.op }}>
            <Grip drag={d} label={o} />
            <input value={o} aria-label={`Choice ${i + 1}`} onChange={e => row.setOpt(i, e.target.value)} style={{ ...box, flex: 1, fontWeight: 500 }} />
            <button type="button" aria-label={`Delete ${o}`} onClick={() => row.delOpt(i)} style={{ ...plain, width: 30, height: 30, color: "var(--irq-c-8a2e1c)" }}><Icon d="M6 6l12 12M18 6 6 18" size={14} /></button>
          </div>
        );
      })}
      <div style={{ paddingTop: 6 }}><AddLine name="choice" placeholder="New choice" add={row.addOpt} /></div>
    </div>
  );
}

export function CustFields({ rows, more, moreOpen, toggleMore, add }: Props) {
  return (
    <section style={{ borderRadius: 16, border: "1px solid var(--irq-c-e7e7e2)", background: "var(--irq-card)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 14px 12px 18px" }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>Customer info</h3>
        {more.length > 0 && (
          <button type="button" onClick={toggleMore} aria-label="Add a CRM field" title="Add a CRM field" aria-expanded={moreOpen}
            style={{ ...plain, width: 36, height: 36, borderRadius: 11, background: "var(--irq-c-111111)", color: "var(--irq-on)" }}>
            <Icon d="M12 5v14M5 12h14" size={18} style={{ transform: moreOpen ? "rotate(45deg)" : "none", transition: "transform .18s" }} />
          </button>
        )}
      </div>
      {moreOpen && more.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "0 18px 14px" }}>
          {more.map(m => (
            <button key={m.label} type="button" onClick={m.pick} disabled={m.busy}
              style={{ height: 36, padding: "0 14px", borderRadius: 11, border: "1px solid var(--irq-c-deded8)", background: "var(--irq-c-ffffff)", color: INK, fontSize: 13, fontWeight: 650, fontFamily: "inherit", cursor: "pointer", opacity: m.busy ? 0.45 : 1 }}>
              + {m.label}
            </button>
          ))}
        </div>
      )}
      <div style={{ ...GRID, minHeight: 34, background: "var(--irq-c-f2f2ef)", fontSize: 11, fontWeight: 700, letterSpacing: ".08em", color: SOFT }}>
        <span /><span style={{ paddingLeft: 8 }}>FIELD</span><span style={{ paddingLeft: 8 }}>ANSWER</span>
        <span title="Required" style={{ display: "grid", placeItems: "center" }}><Icon d="M12 4v16M5 8l14 8M19 8 5 16" /></span>
        <span title="Print on quotation" style={{ display: "grid", placeItems: "center" }}><Icon d="M6 9V3h12v6M6 18H4v-6h16v6h-2M6 14h12v7H6z" /></span>
        <span />
      </div>
      {rows.map(r => (
        <Fragment key={r.id}>
          <div data-field={r.id} onDragOver={r.drag.dragOver} onDrop={r.drag.drop} style={{ ...GRID, minHeight: 48, borderTop: `1px solid ${LINE}`, boxShadow: r.drag.line, opacity: r.drag.op }}>
            <Grip drag={r.drag} label={r.label} move={r.move} />
            <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, paddingRight: 8 }}>
              {r.onLabel
                ? <input value={r.label} aria-label="Field name" onChange={e => r.onLabel?.(e.target.value)} style={{ ...box, flex: 1 }} />
                : <span style={{ flex: 1, minWidth: 0, padding: "0 9px", fontSize: 14, fontWeight: 600, color: INK }}>{r.label}</span>}
              {r.crm && <Chip title="Filled from the CRM">CRM</Chip>}
              {r.so && <Chip title="Goes to the sales order">SO</Chip>}
            </span>
            <span style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
              {r.typeLocked
                ? <span style={{ flex: 1, padding: "0 9px", fontSize: 12.5, color: SOFT }}>{r.opts ? "Drop-down" : r.type === "date" ? "Date" : "Text"}</span>
                : <select value={r.type} aria-label={`${r.label} answer type`} onChange={e => r.onType(e.target.value)} style={{ ...box, flex: 1, padding: "0 4px", fontSize: 12.5, fontWeight: 500, color: SOFT }}>
                    {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>}
              {r.opts && (
                <button type="button" onClick={r.toggleOpen} aria-expanded={r.open} aria-label={`${r.label} choices`} title="Choices" style={{ ...plain, width: 30, height: 30, flex: "none", borderRadius: 8, color: INK, background: r.open ? LINE : "transparent" }}>
                  <Icon d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
                </button>
              )}
            </span>
            <Tick on={r.required} locked={r.requiredLocked} label={`${r.label} required`} onClick={r.toggleReq} />
            <Tick on={r.print} label={`Print ${r.label}`} onClick={r.togglePrint} />
            {r.remove
              ? <button type="button" onClick={r.remove} aria-label={r.armed ? `Press again to delete ${r.label}` : `Delete ${r.label}`} title={r.armed ? "Press again to delete" : "Delete"}
                  style={{ ...plain, width: 30, height: 30, borderRadius: 8, color: "var(--irq-c-8a2e1c)", background: r.armed ? "var(--irq-c-f6e1da)" : "transparent" }}><Icon d="M6 6l12 12M18 6 6 18" size={14} /></button>
              : <span />}
          </div>
          {r.open && r.opts && <Choices row={r} />}
        </Fragment>
      ))}
      <div style={{ padding: "12px 14px 14px 18px", borderTop: `1px solid ${LINE}` }}><AddLine name="nf" placeholder="New field" add={add} /></div>
    </section>
  );
}
