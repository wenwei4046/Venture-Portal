"use client";

import { useEffect, useRef, useState } from "react";
import { ICON, Svg } from "../icons";
import t from "./share/share.module.css";

/** The bill's share request still open (2026-10-21): its id, and its state in words. */
export interface OrderShareRequest { id: string; status: string }
/** The bill's Not my order request still with HR (2026-11-14): its id, and its state in words. */
export interface OrderNotMineRequest { id: string; status: string }

/** What a bill's ⋯ may do, on Fair's sheet and on IR's and DC's (conts/ContsOrderSheet) alike. */
export interface OrderActions {
  /** Share order is in the ⋯: the reader's own bill, and a sender (or View as, whose sheet sends nothing). */
  canShare?: boolean;
  request?: OrderShareRequest | null;
  onShare?: () => void;
  onRequest?: (id: string) => void;
  /** Not my order is in the ⋯ too: the reader's own bill, and a sender (or View as, whose sheet sends nothing). */
  canNotMine?: boolean;
  notMine?: OrderNotMineRequest | null;
  onNotMine?: () => void;
  onNotMineRequest?: (id: string) => void;
  /** Adjust commission is in the ⋯: a holder of Commission ratio · Edit, on a bill that is not theirs (2026-11-27). */
  canAdjust?: boolean;
  onAdjust?: () => void;
}
export interface MenuItem { key: string; icon: string; label: string; onClick: () => void }

/** The items `own` and the actions give, in the order they came: Share order, Not my order, Adjust commission. */
export function orderItems(own: boolean | undefined, a: OrderActions): MenuItem[] {
  const { request, notMine } = a;
  return [
    ...(!own || !(a.canShare || request) ? [] : [request ? { key: "share", icon: ICON.share, label: "Share request", onClick: () => a.onRequest?.(request.id) }
      : { key: "share", icon: ICON.share, label: "Share order", onClick: () => a.onShare?.() }]),
    ...(!own || !(a.canNotMine || notMine) ? [] : [notMine ? { key: "notMine", icon: ICON.notMine, label: "Not my order request", onClick: () => a.onNotMineRequest?.(notMine.id) }
      : { key: "notMine", icon: ICON.notMine, label: "Not my order", onClick: () => a.onNotMine?.() }]),
    ...(a.canAdjust ? [{ key: "adjust", icon: ICON.percent, label: "Adjust commission", onClick: () => a.onAdjust?.() }] : []),
  ];
}

/** The bill's ⋯ beside its status. `of`: the bill on show — another one, or none, shuts the menu. Nothing to offer: no ⋯. */
export function OrderMenu({ items, of }: { items: MenuItem[]; of: string | null }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { setMenu(false); }, [of]);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", key); };
  }, [menu]);
  if (!items.length) return null;
  return (
    <div className={t.menuWrap} ref={ref}>
      <button className={t.more} aria-label="More actions" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
        <Svg d={ICON.more} size={18} sw={3} />
      </button>
      {menu && (
        <div className={t.menu} role="menu">
          {items.map(i => (
            <button key={i.key} className={t.menuItem} role="menuitem" onClick={() => { setMenu(false); i.onClick(); }}>
              <Svg d={i.icon} size={18} sw={1.9} /><span className={t.menuText}>{i.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The reader's own bill's open requests, each a row that opens it. */
export function RequestRows({ own, request, onRequest, notMine, onNotMineRequest }: { own: boolean | undefined } & Pick<OrderActions, "request" | "onRequest" | "notMine" | "onNotMineRequest">) {
  if (!own) return null;
  const row = (icon: string, label: string, status: string, open: () => void) => (
    <button className={t.shareRow} onClick={open}>
      <span className={t.shareIcon}><Svg d={icon} size={18} sw={1.9} /></span>
      <span className={t.shareText}><span className={t.shareLabel}>{label}</span><span className={t.shareWait}>{status}</span></span>
      <Svg d={ICON.chevronRight} size={16} sw={2} />
    </button>
  );
  return (
    <>
      {request && row(ICON.share, "SHARE REQUEST", request.status, () => onRequest?.(request.id))}
      {notMine && row(ICON.notMine, "NOT MY ORDER", notMine.status, () => onNotMineRequest?.(notMine.id))}
    </>
  );
}
