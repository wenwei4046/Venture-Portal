"use client";
/**
 * Both Inboxes in IR's simpler phone CRM (ir-simple.ts): the title with plain icons, Team | Mine as words, one Filter on
 * the Team side (the same sheet, People and Status both in it), and rows without boxes — who, what they wrote, where they
 * stand. The ad and the channel are on the chat's own head (and read out here). View models, swipes, long press and every
 * tap are inbox-v4.tsx's own.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { ShellExtras } from "../sales/vm/header";
import type { InboxVM as MineVM } from "../sales/vm/inbox";
import type { InboxVM as TeamVM } from "../panel/vm/inbox";
import { Ic, type Icon4a } from "./icons4a";
import { FilterSheet, RowActs, SearchField, ViewBtn } from "./inbox-v4";
import { IrTabs } from "./ir-insight";
import type { TeamMineSwap } from "./team-mine";
import { PHONE_TYPE, typePx } from "./type";

const fs = (px: number) => typePx(Math.round((px / PHONE_TYPE) * 100) / 100);
const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", padding: 0, margin: 0, boxSizing: "border-box", textAlign: "left" };
const CUT: CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const WORDS = "var(--crm-muted)";

function IconBtn({ name, label, go, dot }: { name: Icon4a; label: string; go: () => void; dot?: boolean }) {
  return (
    <button type="button" onClick={go} title={label} aria-label={label} style={{ ...BTN, flex: "none", position: "relative", width: "44px", height: "44px", display: "grid", placeItems: "center" }}>
      <Ic name={name} size={22} sw={1.8} />
      {dot && <span style={{ position: "absolute", top: "9px", right: "10px", width: "9px", height: "9px", borderRadius: "50%", background: "var(--crm-rust)" }} />}
    </button>
  );
}
const Head = ({ children }: { children: ReactNode }) => (
  <div style={{ flex: "none", display: "flex", alignItems: "center", minHeight: "44px", marginRight: "-11px" }}>
    <h1 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: fs(28), fontWeight: 600, letterSpacing: "-0.025em", lineHeight: 1.2 }}>Inbox</h1>
    {children}
  </div>
);

export interface IrRow {
  name: string; ini: string; nameW: number; nameC: string; tags: { t: string; c: string }[]; preview: string; cold: boolean; unread: string | number;
  waitShow: boolean; waitTxt: string; waitC: string; at: string; status: string; dot: string; visit: string; who: string; toAssign?: boolean; ad: string; chanName: string; marks?: ReactNode;
}
/** One chat: the name and its labels, the message, then its status and whose it is; the time or the wait, and the unread count. */
export function IrChatRow({ r }: { r: IrRow }) {
  const at = [r.status, r.visit].filter(Boolean).join(", ");
  return (
    <span style={{ flex: 1, minWidth: 0, display: "grid", gridTemplateColumns: "46px minmax(0,1fr) auto", columnGap: "14px", alignItems: "center", minHeight: "88px" }}>
      <span style={{ width: "46px", height: "46px", borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--rv-glass-card)", boxShadow: "inset 0 0 0 1px var(--crm-rule)", fontSize: fs(14), fontWeight: 600, color: WORDS }}>{r.ini}</span>
      <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
        <span style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden" }}>
          <strong style={{ flex: "0 1 auto", ...CUT, fontSize: fs(17), fontWeight: 600, color: r.nameC }}>{r.name}</strong>
          {r.tags.map(t => <span key={t.t} style={{ flex: "none", display: "inline-flex", alignItems: "center", gap: "5px", fontSize: fs(12), fontWeight: 500, color: WORDS, whiteSpace: "nowrap" }}><span style={{ width: "7px", height: "7px", borderRadius: "50%", background: t.c }} />{t.t}</span>)}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0, fontSize: fs(15), color: r.unread ? "var(--crm-ink)" : WORDS }}>
          {r.cold && <span aria-label="Reply window closed" style={{ flex: "none", display: "inline-flex" }}><Ic name="lock" size={13} /></span>}
          <span style={CUT}>{r.preview}</span>
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0, fontSize: fs(13), color: WORDS, whiteSpace: "nowrap" }}>
          {at && <span style={{ flex: "none", width: "7px", height: "7px", borderRadius: "50%", background: r.dot }} />}
          {at && <span style={{ flex: "0 0 auto" }}>{at}</span>}
          {at && r.who && <span aria-hidden>·</span>}
          {r.who && <span style={{ ...CUT, fontWeight: r.toAssign ? 600 : 400, color: r.toAssign ? "var(--crm-warn)" : "inherit" }}>{r.who}</span>}
        </span>
      </span>
      <span style={{ alignSelf: "start", paddingTop: "13px", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "7px", fontSize: fs(13), fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", fontWeight: r.waitShow ? 600 : 400, color: r.waitShow ? r.waitC : WORDS }}>
        <span aria-label={r.waitShow ? `Waiting ${r.waitTxt}` : undefined}>{r.waitShow ? r.waitTxt : r.at}</span>
        <span style={{ display: "flex", alignItems: "center", gap: "6px", color: WORDS }}>
          {r.marks}
          {!!r.unread && <span style={{ minWidth: "20px", height: "20px", padding: "0 6px", boxSizing: "border-box", borderRadius: "10px", display: "grid", placeItems: "center", background: "var(--crm-rust)", color: "var(--crm-on)", fontSize: fs(12), fontWeight: 700 }}>{r.unread}</span>}
        </span>
      </span>
      <span style={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" }}>{[r.ad, r.chanName].filter(Boolean).join(", ")}</span>
    </span>
  );
}

export function IrTeamInbox({ ib, tm, bl, bell }: { ib: TeamVM; tm: TeamMineSwap; bl: { openNotifs: () => void; notifUnread: string }; bell: boolean }) {
  const t = ib.t2, picked = t.peopleN + t.statusN, swap = bell && tm.on;
  return (
    <main style={{ flex: "1 1 auto", minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ flex: "none", padding: "6px 20px 0", display: "flex", flexDirection: "column", gap: "6px" }}>
        <Head>
          <IconBtn name="search" label="Search" go={t.openSearch} />
          <IconBtn name="contact" label="Contacts" go={ib.openPc} />
          {bell && (t.vs.on ? <span style={{ padding: "0 6px" }}><ViewBtn vs={t.vs} /></span> : <IconBtn name="bell" label={bl.notifUnread ? `Notifications · ${bl.notifUnread} new` : "Notifications"} go={bl.openNotifs} dot={!!bl.notifUnread} />)}
        </Head>
        {t.searchOpen ? <SearchField q={t.q} setQ={t.setQ} clear={t.clearQ} cancel={t.cancelSearch} h={44} r={22} /> : (
          <div style={{ display: "flex", alignItems: "center", height: "44px", fontSize: fs(15) }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {swap ? <IrTabs items={[{ label: "Team", on: true, pick: () => {}, n: picked ? undefined : t.cards.length }, { label: "Mine", on: false, pick: tm.swap, aria: tm.title }]} />
                : <span style={{ color: WORDS }}>{t.count}</span>}
            </div>
            <button type="button" onClick={t.peopleN || !t.statusN ? t.openPeople : t.openStatus} aria-label={picked ? `Filter by people or status · ${picked} picked` : "Filter by people or status"} style={{ ...BTN, flex: "none", height: "44px", paddingLeft: "12px", display: "flex", alignItems: "center", gap: "7px", fontWeight: 500, color: picked ? "var(--crm-rust)" : WORDS }}>
              <svg aria-hidden width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
              Filter{picked ? ` ${picked}` : ""}
            </button>
          </div>
        )}
        {!!t.tags.length && (
          <div data-drag-scroll="1" style={{ display: "flex", gap: "8px", margin: "0 -20px", padding: "0 20px", overflowX: "auto", scrollbarWidth: "none" }}>
            {t.tags.map(g => (
              <button key={g.key} type="button" onClick={g.remove} aria-label={`Remove ${g.label}`} style={{ ...BTN, flex: "none", height: "40px", padding: "0 12px 0 14px", borderRadius: "20px", display: "flex", alignItems: "center", gap: "7px", fontSize: fs(14), fontWeight: 500, whiteSpace: "nowrap", background: "var(--crm-sel)" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: g.dot }} />{g.label}<span style={{ display: "flex", color: WORDS }}><Ic name="x" size={13} /></span>
              </button>
            ))}
          </div>
        )}
        {(picked > 0 || t.searchOpen) && (
          <div style={{ display: "flex", alignItems: "center", gap: "5px", minHeight: "32px", fontSize: fs(14), color: WORDS }}>
            <span style={{ fontWeight: 600, color: "var(--crm-ink)" }}>{t.count}</span>{t.of}
            {t.canClear && <button type="button" onClick={t.clearAll} style={{ ...BTN, marginLeft: "auto", height: "32px", fontWeight: 600, color: "var(--crm-rust)" }}>Clear all</button>}
          </div>
        )}
      </div>
      {/* The list keeps its place across a chat (shared/inbox-scroll.ts reads data-inb-board and its first child). */}
      <div data-inb-board="1" style={{ flex: "1 1 0", minHeight: 0, display: "flex" }}>
        <div style={{ flex: 1, minWidth: 0, height: "100%", overflowY: "auto", scrollbarWidth: "none", display: "flex", flexDirection: "column", padding: "4px 20px 16px", boxSizing: "border-box" }}>
          {t.cards.map(r => (
            <div key={r.id} onClick={r.open} onClickCapture={r.guard} onPointerDown={r.down} onPointerMove={r.move} onPointerUp={r.up} onPointerCancel={r.cancel} onContextMenu={r.noMenu}
              style={{ WebkitTouchCallout: "none", userSelect: "none", position: "relative", flex: "none", display: "flex", cursor: "pointer" }}>
              <IrChatRow r={{ ...r, status: r.stShow ? r.st : "", dot: r.stDot }} />
            </div>
          ))}
          {t.empty && <span style={{ padding: "28px 0", textAlign: "center", fontSize: fs(15), color: WORDS }}>No chats here</span>}
        </div>
      </div>
      {t.sheet && <FilterSheet s={t.sheet} />}
    </main>
  );
}

type MineHead = Pick<MineVM, "searchOpen" | "openSearch" | "cancelSearch" | "q" | "setQ" | "clearQ" | "adLabel" | "openAd" | "chips3b"> & Partial<ShellExtras>;
export function IrMineHead({ v }: { v: MineHead }) {
  const row = useRef<HTMLDivElement>(null), on = v.chips3b.find(c => c.on)?.label;
  // A status picked past the row's edge slides into view (the row scrolls; the page does not).
  useEffect(() => { row.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [on]);
  return (
    <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
      <Head>
        <IconBtn name="search" label="Search" go={v.openSearch} />
        {!!v.tb && <>
          {v.vs?.on ? <span style={{ padding: "0 6px" }}><ViewBtn vs={v.vs} /></span> : <IconBtn name="bell" label={v.tb.has ? `Notifications · ${v.tb.n} new` : "Notifications"} go={v.tb.open} dot={!!v.tb.has} />}
          <IconBtn name="house" label="Back to Revenue app" go={() => v.exitCrm?.()} />
        </>}
      </Head>
      {!!v.tm?.on && !v.searchOpen && <IrTabs items={[{ label: "Team", on: false, pick: v.tm.swap, aria: v.tm.title }, { label: "Mine", on: true, pick: () => {} }]} />}
      {v.searchOpen ? <SearchField q={v.q} setQ={v.setQ} clear={v.clearQ} cancel={v.cancelSearch} h={44} r={22} /> : (
        <div ref={row} data-drag-scroll="1" style={{ display: "flex", alignItems: "center", gap: "18px", margin: "0 -20px", padding: "0 20px", overflowX: "auto", scrollbarWidth: "none", userSelect: "none", fontSize: fs(14), whiteSpace: "nowrap" }}>
          <button type="button" onClick={v.openAd} aria-label={`Ads: ${v.adLabel}`} style={{ ...BTN, flex: "none", maxWidth: "170px", height: "44px", display: "flex", alignItems: "center", gap: "4px", fontWeight: 500, color: "var(--crm-rust)" }}><span style={CUT}>{v.adLabel}</span><Ic name="chevron-down" size={14} /></button>
          {v.chips3b.map(c => (
            <button key={c.label} type="button" onClick={c.pick} aria-pressed={c.on} style={{ ...BTN, flex: "none", height: "44px", display: "flex", alignItems: "center", gap: "5px", fontWeight: c.on ? 650 : 500, color: c.on ? "var(--crm-ink)" : WORDS }}>
              {c.label}<span style={{ fontWeight: 500, fontVariantNumeric: "tabular-nums", color: c.hot && c.n ? "var(--crm-warn)" : WORDS }}>{c.n}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Mine's rows with their swipes; the actions show, and the row takes a solid ground, only while it is moved (crm.module.css). */
export function IrMineRows({ rows }: { rows: MineVM["leadsView"] }) {
  return (
    <section style={{ flex: "none", margin: "0 -20px" }}>
      {rows.map((l, i) => (
        <div key={i} data-inbox-row="1" data-ir-row="" style={{ position: "relative", overflow: "hidden" }}>
          <RowActs l={l} />
          <div data-ir-slide="" onClick={l.open} onPointerDown={l.down} onPointerMove={l.move} onPointerUp={l.up} onPointerCancel={l.cancel} onContextMenu={l.noMenu}
            style={{ WebkitTouchCallout: "none", position: "relative", display: "flex", padding: "0 20px", transform: `translateX(${l.tx})`, transition: "transform 220ms cubic-bezier(.2,.8,.2,1)", touchAction: "pan-y", userSelect: "none", cursor: "pointer" }}>
            <IrChatRow r={{ ...l, at: l.when, status: l.stName, dot: l.stDot, who: l.ownerTag ? `${l.ownerTag} · ${l.ad}` : l.ad,
              marks: (l.isMuted || l.isPinned) && <>
                {l.isMuted && <span aria-label="Muted" style={{ display: "flex" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4M3 3l18 18" /></svg></span>}
                {l.isPinned && <span aria-label="Pinned" style={{ display: "flex" }}><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z" /></svg></span>}
              </> }} />
          </div>
        </div>
      ))}
    </section>
  );
}
