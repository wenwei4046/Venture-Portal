"use client";

import Sheet, { SheetHandle } from "../../Sheet";
import { ICON, Svg } from "../../icons";
import { TONES } from "../ladder";
import { OrderMenu, RequestRows, orderItems, type MenuItem, type OrderActions } from "../OrderMenu";
import type { ContsSheetVM, ContsStepVM } from "./conts-model";
import { PaymentBar } from "./ContsInsight";
import s from "../insight.module.css";
import t from "../share/share.module.css";
import c from "./conts.module.css";

/**
 * One of IR's or DC's sales orders (2026-12-26): what was signed, each payment of its terms — the 1st lets its commission
 * be paid, the last the balance of it; or our own tranches do, listed apart — and the chat it came from. Its ⋯ links it to one of the CRM's customers (the user:
 * "可能点那个三个点之类的，去 link 其中一个 conversation，或者其中一个 chat contact"), and holds what any bill's does.
 */
export default function ContsOrderSheet({ open, vm, onClose, onLink, onUnlink, onChat, error, ...actions }: {
  open: boolean;
  vm: ContsSheetVM | null;
  onClose: () => void;
  /** Link to chat, or change the one it is linked to; absent, the order is only read. */
  onLink?: () => void;
  onUnlink?: () => void;
  /** The linked customer's chat, in the CRM; absent for whoever has no CRM. */
  onChat?: (contactId: string) => void;
  /** Why the link could not be taken off. */
  error?: string | null;
} & OrderActions) {
  const st = vm ? TONES[vm.tone] : TONES.none;
  const may = !!vm?.canLink && !!onLink;
  const links: MenuItem[] = !vm || !may ? [] : [
    { key: "link", icon: ICON.chat, label: vm.chat ? "Change chat" : "Link to chat", onClick: () => onLink?.() },
    ...(vm.chat && onUnlink ? [{ key: "unlink", icon: ICON.x, label: "Remove link", onClick: onUnlink }] : []),
  ];
  return (
    <Sheet open={open} onClose={onClose} z={22} dim="a" maxHeight="86%" scroll peek className={s.soPanel} label="Sales order">
      <SheetHandle />
      {vm && (
        <>
          <div className={s.soHead}>
            <div className={s.soNoWrap}>
              <span className={s.soNo}>{vm.doc}</span>
              <span className={s.soWhere}>{vm.where}</span>
              <span className={c.sold}>{vm.sold}</span>
            </div>
            <div className={t.headEnd}>
              <OrderMenu items={[...links, ...(vm.id ? orderItems(vm.own, actions) : [])]} of={open ? vm.doc : null} />
            </div>
          </div>
          <div>
            <span className={s.soStatus} style={{ color: st.ink, background: st.bg }}>{vm.status}</span>
            <PaymentBar parts={vm.bar} />
          </div>
          <div className={s.soCells}>
            {([["Total", vm.total], ["Received", vm.received], ["To come", vm.toCome]] as const).map(([label, value]) => (
              <div key={label} className={s.soCell}><span className={s.soCellLabel}>{label}</span><span className={`${s.soCellValue} ${c.cell}`}>{value}</span></div>
            ))}
          </div>
          <ChatRow vm={vm} onLink={may ? onLink : undefined} onChat={onChat} />
          {error && <p className={t.blocked}>{error}</p>}
          <RequestRows own={vm.own} {...actions} />
          {vm.shared && (
            <div className={t.shareRow}>
              <span className={t.shareIcon}><Svg d={ICON.share} size={18} sw={1.9} /></span>
              <span className={t.shareText}><span className={t.shareLabel}>SHARED</span><span className={t.shareLine}>{vm.shared.line}</span>{vm.shared.sub && <span className={t.shareSub}>{vm.shared.sub}</span>}</span>
            </div>
          )}
          {vm.noTerms && <p className={t.blocked}>{vm.noTerms}</p>}
          {vm.tranches.length > 0 && <div><p className={s.soLinesHead}>COMMISSION</p>{vm.tranches.map((p, i) => <Step key={i} vm={p} />)}</div>}
          {vm.steps.length > 0 && <div><p className={s.soLinesHead}>PAYMENTS</p>{vm.steps.map((p, i) => <Step key={i} vm={p} />)}</div>}
          {vm.payments.length > 0 && (
            <div>
              <p className={s.soLinesHead}>RECEIVED</p>
              {vm.payments.map((p, i) => <div key={i} className={c.paid}><span>{p.on}</span><span className={c.paidAmt}>{p.amount}</span></div>)}
            </div>
          )}
        </>
      )}
      <button className={s.done} onClick={onClose}>Done</button>
    </Sheet>
  );
}

function Step({ vm }: { vm: ContsStepVM }) {
  return (
    <div className={c.step}>
      <span className={`${c.dot} ${vm.state === "in" ? c.dotIn : vm.state === "part" ? c.dotPart : ""}`}>{vm.state === "in" && <Svg d={ICON.check} size={13} sw={2.8} />}</span>
      <span className={c.stepText}>
        <span className={c.stepName}>{vm.name}{vm.pct && <span className={c.stepPct}> · {vm.pct}</span>}</span>
        {vm.line && <span className={c.stepLine}>{vm.line}</span>}
        {vm.pays && <span className={`${c.stepPays} ${vm.state === "in" ? c.stepPaysIn : ""}`}>{vm.pays}</span>}
      </span>
      <span className={c.stepAmt}>{vm.amount}</span>
    </div>
  );
}

/** The customer it is linked to, their chat a tap away; else Link to chat. */
function ChatRow({ vm, onLink, onChat }: { vm: ContsSheetVM; onLink?: () => void; onChat?: (contactId: string) => void }) {
  const chat = vm.chat;
  if (!chat && !onLink) return null;
  const body = (
    <>
      <span className={t.shareIcon}><Svg d={ICON.chat} size={18} sw={1.9} /></span>
      <span className={t.shareText}><span className={t.shareLabel}>CHAT</span><span className={t.shareLine}>{chat ? chat.name : "Link to chat"}</span>{chat && <span className={t.shareSub}>{chat.sub}</span>}</span>
    </>
  );
  const open = !chat ? onLink : chat.seen && onChat ? () => onChat(chat.contact) : undefined;
  return open
    ? <button className={`${t.shareRow} ${c.chatRow}`} onClick={open} aria-label={chat ? `Open ${chat.name}’s chat` : "Link to chat"}>{body}<Svg d={ICON.chevronRight} size={16} sw={2} /></button>
    : <div className={t.shareRow}>{body}</div>;
}
