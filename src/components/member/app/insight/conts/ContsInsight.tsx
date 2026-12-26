"use client";

import { ICON, Svg } from "../../icons";
import { TONES } from "../ladder";
import { DateChip } from "../parts";
import type { InsightTab } from "../InsightMain";
import type { ContsMainVM, ContsRowVM, ContsTeamVM, ContsTileVM } from "./conts-model";
import s from "../insight.module.css";
import c from "./conts.module.css";

export interface ContsRowActions {
  openOrder: (doc: string) => void;
  /** Link to chat, straight from the list; absent, the orders are only read. */
  linkOrder?: (doc: string) => void;
}
export interface ContsInsightActions extends ContsRowActions {
  openDate: () => void;
  setTab: (tab: InsightTab) => void;
  openPerson?: (staffId: string) => void;
}

/**
 * Insight for IR and DC (2026-12-26 — the user: "只需要 track：1. Sales order 2. Sales amount 3. Payment status"), over The
 * Conts ERP's sales orders: what was sold, how many have their 1st payment in — its commission may be paid — and their last
 * — the balance of it; or, once Rules sets our own payment tranches, the first and the last of those — then each order
 * with its payments and the chat it came from. No margin, no KPI. `whole`: the
 * Principal viewing nobody — everybody's, as Insight's own.
 */
export default function ContsInsight({ vm, team, tab, dateLabel, failed, whole, actions }: {
  vm: ContsMainVM | null;
  team: ContsTeamVM | null;
  tab: InsightTab;
  dateLabel: string;
  /** The orders could not be read. */
  failed: boolean;
  whole?: string;
  actions: ContsInsightActions;
}) {
  return (
    <div className={s.page}>
      <div className={s.head}>
        <div>
          <h1 className={s.title}>Insight</h1>
          <p className={s.lede}>Sales orders and their payments.</p>
        </div>
        <DateChip label={dateLabel} onClick={actions.openDate} />
      </div>
      <div className={s.seg}>
        {(["personal", "team"] as const).map(id => (
          <button key={id} className={`${s.segBtn} ${tab === id ? s.segOn : ""}`} onClick={() => actions.setTab(id)} aria-pressed={tab === id}>
            {id === "personal" ? (whole ? `All of ${whole}` : "Personal") : whole ? "Members" : "My team"}
          </button>
        ))}
      </div>
      {failed ? <p className={s.empty}>The sales orders could not be read. Pull down to try again.</p>
        : !(tab === "personal" ? vm : team) ? <p className={s.empty}>{whole ? `Loading ${whole}’s sales orders…` : "Loading your sales orders…"}</p>
        : tab === "personal" ? <ContsOrders vm={vm!} period={dateLabel} actions={actions} />
        : <Team vm={team!} whole={whole} onPerson={actions.openPerson} />}
    </div>
  );
}

function SalesCard({ vm }: { vm: ContsMainVM["sales"] }) {
  return (
    <section className={s.teamCard}>
      <div className={s.cardTop}><span className={s.cardLabel}>{vm.label}</span><span className={s.cardRight}>{vm.right}</span></div>
      <div className={s.cardAmount}>{vm.amount}</div>
      <div className={s.track}><div className={s.trackFill} style={{ width: `${vm.bar}%` }} /></div>
      <p className={s.teamSub}>{vm.sub}</p>
    </section>
  );
}

function Tile({ vm }: { vm: ContsTileVM }) {
  const tone = vm.done ? TONES.good : null;
  return (
    <div className={s.miniStatic}>
      <span className={s.miniLabel}>{vm.label}</span>
      <div className={s.miniValue}>{vm.value}</div>
      <span className={s.miniPill} style={{ color: tone?.ink ?? "var(--rv-sub)", background: tone?.bg ?? "var(--rv-sand)" }}>{vm.pays}</span>
      <span className={s.miniSub}>{vm.sub}</span>
    </div>
  );
}

/** The sales card, the two payments that pay commission, and the orders — the reader's own, a person's, or everybody's. */
export function ContsOrders({ vm, period, actions }: { vm: ContsMainVM; period: string; actions: ContsRowActions }) {
  const list = (rows: ContsRowVM[]) => rows.map(r => <Order key={r.doc} vm={r} actions={actions} />);
  return (
    <div className={s.col20}>
      <SalesCard vm={vm.sales} />
      {vm.last ? <div className={s.pair}><Tile vm={vm.first} /><Tile vm={vm.last} /></div> : <Tile vm={vm.first} />}
      <section>
        <div className={s.sectHead}><h2 className={s.sectTitle}>Sales orders</h2><span className={s.sectNote}>{period}</span></div>
        {vm.rows.length ? list(vm.rows) : <p className={s.empty}>No sales orders yet.</p>}
      </section>
      {vm.earlier.length > 0 && (
        <section>
          <div className={s.sectHead}><h2 className={s.sectTitle}>Still being paid</h2><span className={s.sectNote}>Signed earlier</span></div>
          {list(vm.earlier)}
        </section>
      )}
      {vm.updated && <p className={c.updated}>{vm.updated}</p>}
    </div>
  );
}

function Order({ vm, actions }: { vm: ContsRowVM; actions: ContsRowActions }) {
  const link = actions.linkOrder;
  return (
    <div className={c.order}>
      <button className={c.open} onClick={() => actions.openOrder(vm.doc)} aria-label={`${vm.customer}, ${vm.doc}, ${vm.amount}, ${vm.status}`}>
        <span className={c.name}>{vm.customer}</span>
        <span className={c.sub}>{vm.sub}</span>
      </button>
      <span className={c.right}>
        <span className={`${c.amt} ${vm.muted ? c.muted : ""}`}>{vm.amount}</span>
        {vm.part && <span className={c.part}>{vm.part}</span>}
      </span>
      <PaymentBar parts={vm.bar} />
      <span className={c.foot}>
        <span className={c.status} style={{ color: TONES[vm.tone].ink }}>{vm.status}</span>
        {vm.chat && (vm.chat.state === "link" && link
          ? <button className={c.link} onClick={() => link(vm.doc)}><Svg d={ICON.chat} size={14} sw={2} />{vm.chat.text}</button>
          : <span className={c.chat}><Svg d={ICON.chat} size={13} sw={1.9} /><span className={c.chatText}>{vm.chat.state === "link" ? "No chat linked" : vm.chat.text}</span></span>)}
      </span>
    </div>
  );
}

/** One piece a payment, as much of it filled as is in: green once it is all in. */
export function PaymentBar({ parts }: { parts: number[] }) {
  return (
    <span className={c.bar} aria-hidden="true">
      {parts.map((part, i) => <span key={i} className={c.seg}><span className={`${c.segFill} ${part >= 1 ? c.segIn : ""}`} style={{ width: `${Math.round(part * 100)}%` }} /></span>)}
    </span>
  );
}

function Team({ vm, whole, onPerson }: { vm: ContsTeamVM; whole?: string; onPerson?: (staffId: string) => void }) {
  return (
    <div className={s.col20}>
      <SalesCard vm={vm.sales} />
      <div className={s.pair}>
        <div className={s.miniStatic}><span className={s.miniLabel}>Members</span><div className={s.miniValueTeam}>{vm.members.value}</div><p className={s.miniNote}>{vm.members.sub}</p></div>
        <div className={s.miniStatic}><span className={s.miniLabel}>{vm.first.label}</span><div className={s.miniValueTeam}>{vm.first.value}</div><p className={s.miniNote}>{vm.first.sub}</p></div>
      </div>
      <section>
        <div className={s.sectHead}><h2 className={s.sectTitle}>{whole ? "Members" : "Team members"}</h2><span className={s.sectNote}>By sales</span></div>
        {vm.rows.map(t => {
          const body = (
            <>
              <span className={`${s.av} ${t.mine ? s.avMine : ""}`}>{t.ini}</span>
              <span className={s.teamText}><span className={s.teamName}>{t.name}</span><span className={s.teamTitle}>{t.title}</span></span>
              <span className={s.teamRight}><span className={s.teamSales}>{t.sales}</span><span className={s.teamMeta}>{t.meta}</span></span>
            </>
          );
          return t.open && onPerson
            ? (
              <button key={t.id} className={`${s.teamRow} ${s.teamRowTap}`} onClick={() => onPerson(t.id)} aria-label={`View ${t.name}`}>
                {body}<Svg d={ICON.chevronRight} size={16} sw={1.8} stroke="var(--rv-sub)" />
              </button>
            )
            : <div key={t.id} className={s.teamRow}>{body}</div>;
        })}
      </section>
    </div>
  );
}
