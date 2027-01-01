"use client";

import Sheet, { SheetHandle } from "../Sheet";
import { ICON, Svg } from "../icons";
import { TONES } from "./ladder";
import type { BrandPageVM, OrderSheetVM } from "./insight-model";
import type { PeriodKind, PeriodOption } from "./period";
import { OrderMenu, RequestRows, orderItems, type OrderActions } from "./OrderMenu";
import s from "./insight.module.css";
import t from "./share/share.module.css";

const TITLES: Record<PeriodKind, string> = { monthly: "Choose a month", quarterly: "Choose a quarter", annual: "Choose a year" };
const SEG: [PeriodKind, string][] = [["monthly", "Month"], ["quarterly", "Quarter"], ["annual", "Year"]];

/**
 * Choose a month / quarter / year (1509–1529). Insight's variant has the
 * Month / Quarter / Year control; Arena's has none (the board's own hero
 * switches the kind), names the board, and marks the pick in its colour.
 */
export function DateSheet({ open, kind, options, selected, onKind, onPick, onClose, ctx = "Insight", segmented = true, themeClass }: {
  open: boolean;
  kind: PeriodKind;
  options: PeriodOption[];
  /** `from` of the selected period. */
  selected: string;
  onKind?: (kind: PeriodKind) => void;
  onPick: (option: PeriodOption) => void;
  onClose: () => void;
  ctx?: string;
  segmented?: boolean;
  /** Sets `--d-solid` / `--d-ink` / `--d-sub` for the picked option. */
  themeClass?: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} z={21} dim="a" className={`${s.datePanel} ${themeClass ?? ""}`} label={TITLES[kind]}>
      <SheetHandle />
      <div className={s.sheetHead}><h2 className={s.sheetTitle}>{TITLES[kind]}</h2><span className={s.sheetCtx}>{ctx}</span></div>
      {segmented && (
        <div className={s.dateSeg}>
          {SEG.map(([id, label]) => (
            <button key={id} className={`${s.dateSegBtn} ${kind === id ? s.dateSegOn : ""}`} onClick={() => onKind?.(id)} aria-pressed={kind === id}>{label}</button>
          ))}
        </div>
      )}
      <div className={s.dateGrid}>
        {options.map(o => {
          const on = o.period.from === selected && o.period.kind === kind;
          return (
            <button key={o.period.from} className={`${s.dateOpt} ${on ? s.dateOptOn : ""}`} onClick={() => onPick(o)} aria-pressed={on}>
              <span>{o.period.label}</span>
              {o.sub && <span className={`${s.dateOptSub} ${o.live ? s.dateOptLive : ""}`}>{o.sub}</span>}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

/** All of a brand's margin tiers (1760–1778). */
export function TiersSheet({ open, vm, onClose }: { open: boolean; vm: BrandPageVM | null; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} z={21} dim="a" maxHeight="84%" scroll className={s.tiersPanel} label="Margin tiers">
      <SheetHandle />
      <div className={s.sheetHead}><h2 className={s.sheetTitle}>Margin tiers</h2><span className={s.sheetCtx}>{vm ? `${vm.title} · ${vm.pct}` : ""}</span></div>
      <div className={s.tiersList}>
        {vm?.ladder.map(l => (
          <div key={l.name} className={s.ladderRow} style={l.on ? { background: vm.tint } : undefined}>
            <span className={s.ladderDot} style={{ background: l.dot }} />
            <span className={s.ladderText}><span className={`${s.ladderName} ${l.on ? s.ladderNameOn : ""}`}>{l.name}</span><span className={s.ladderEffect}>{l.effect}</span></span>
            <span className={s.ladderRange}>{l.range}</span>
          </div>
        ))}
      </div>
      <button className={s.done} onClick={onClose}>Done</button>
    </Sheet>
  );
}

/**
 * One bill: amount, margin, KPI items and every product line (1779–1805). Its ⋯ (2026-10-21 — the user, circling the
 * deposit chip: "加一个三点，可以 share order request") shares the reader's own bill with colleagues, or opens the request
 * already open on it; a shared bill says who holds what. Beside it (2026-11-14 — the user: "现在是多了一个 function"), *Not my
 * order* sends HR a request to take the reader's own bill off them, or opens the one already with HR. And for a Revenue
 * Director (2026-11-27 — the user: "点三个点后可以调动 commission"), *Adjust commission* on a bill that is not theirs: a
 * team member's, the whole sub-department's.
 */
export function OrderSheet({ open, vm, onClose, ...actions }: { open: boolean; vm: OrderSheetVM | null; onClose: () => void } & OrderActions) {
  const st = vm ? TONES[vm.statusTone] : TONES.none;
  return (
    <Sheet open={open} onClose={onClose} z={22} dim="a" maxHeight="86%" scroll peek className={s.soPanel} label="Sales order">
      <SheetHandle />
      {vm && (
        <>
          <div className={s.soHead}>
            <div className={s.soNoWrap}>
              <span className={s.soNo}>{vm.no}</span>
              <span className={s.soWhere}>{vm.cust} · {vm.where}</span>
            </div>
            <div className={t.headEnd}>
              <span className={s.soStatus} style={{ color: st.ink, background: st.bg }}>{vm.status}</span>
              <OrderMenu items={orderItems(vm.own, actions)} of={open ? vm.no : null} />
            </div>
          </div>
          <RequestRows own={vm.own} {...actions} />
          {vm.share && (
            <div className={t.shareRow}>
              <span className={t.shareIcon}><Svg d={ICON.share} size={18} sw={1.9} /></span>
              <span className={t.shareText}><span className={t.shareLabel}>SHARED</span><span className={t.shareLine}>{vm.share.line}</span><span className={t.shareSub}>{vm.share.sub}</span></span>
            </div>
          )}
          {/* A Revenue Director's ratio (2026-11-27): it pays and counts at that, in its margin's place. */}
          {vm.ratio && (
            <div className={t.shareRow}>
              <span className={t.shareIcon}><Svg d={ICON.percent} size={18} sw={1.9} /></span>
              <span className={t.shareText}><span className={t.shareLabel}>COMMISSION</span><span className={t.shareLine}>{vm.ratio.line}</span><span className={t.shareSub}>{vm.ratio.sub}</span></span>
            </div>
          )}
          {/* A margin cut (2026-11-07): what of the bill counts in their sales, cut as its commission is. */}
          {vm.arena && (
            <div className={t.shareRow}>
              <span className={t.shareIcon}><Svg d={ICON.trophy} size={18} sw={1.9} /></span>
              <span className={t.shareText}><span className={t.shareLabel}>ARENA</span><span className={t.shareLine}>{vm.arena.line}</span><span className={t.shareSub}>{vm.arena.sub}</span></span>
            </div>
          )}
          {/* An old bill topped up (2026-11-07): whose it was, and that it counts in nothing but commission. */}
          {vm.oldBill && (
            <div className={t.shareRow}>
              <span className={t.shareIcon}><Svg d={ICON.receipt} size={18} sw={1.9} /></span>
              <span className={t.shareText}><span className={t.shareLabel}>OLD BILL</span><span className={t.shareLine}>{vm.oldBill.line}</span><span className={t.shareSub}>{vm.oldBill.sub}</span></span>
            </div>
          )}
          <div className={s.soCells}>
            <div className={s.soCell}><span className={s.soCellLabel}>Order amount</span><span className={`${s.soCellValue} ${s.soCellNum}`}>{vm.amt}</span></div>
            <div className={s.soCell}><span className={s.soCellLabel}>Margin</span><span className={s.soCellValue} style={{ color: vm.marginInk }}>{vm.margin}</span><span className={s.soCellSub}>{vm.tier}</span></div>
            <div className={s.soCell}><span className={s.soCellLabel}>KPI items</span><span className={s.soCellValue}>{vm.kpi}</span></div>
          </div>
          <div>
            <p className={s.soLinesHead}>PRODUCT LINES</p>
            {vm.lines.map((l, i) => (
              <div key={i} className={s.soLine}>
                <span className={s.soLineText}>
                  <span className={s.soLineName}>{l.name}</span>
                  <span className={s.soLineMeta}><span className={s.soLineQty}>Qty {l.qty}</span>{l.isKpi && <span className={s.soLineKpi}>KPI × {l.kpi}</span>}</span>
                </span>
                <span className={s.soLineAmt}>{l.amt}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <button className={s.done} onClick={onClose}>Done</button>
    </Sheet>
  );
}
