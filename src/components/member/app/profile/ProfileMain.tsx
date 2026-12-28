"use client";

import { phoneWhere } from "@/lib/view-switch";
import { usePageScroll, type PageScrollStore } from "../shell/page-scroll";
import { ICON, Svg } from "../icons";
import { MODULES, type ModuleId } from "../shell/Chrome";
import InstallRow from "./InstallRow";
import PushRow from "./PushRow";
import AppearanceRow from "./AppearanceRow";
import type { Appearance } from "../look";
import type { ProfileMainVM, WorkKey } from "./profile-vm";
import s from "./profile.module.css";

const ROWS: { key: WorkKey; label: string; sub: string; d: string; tone: string }[] = [
  { key: "income", label: "My income", sub: "Commission, KPI and incentive", d: ICON.wallet, tone: s.toneIncome },
  { key: "honours", label: "My honours", sub: "Medals and Fair records", d: ICON.trophy, tone: s.toneHonours },
  { key: "team", label: "Team & capacity", sub: "Department map and your reporting tree", d: ICON.team, tone: s.toneTeam },
  { key: "requests", label: "Requests", sub: "Claims, team changes and waiting lists", d: ICON.receipt, tone: s.toneRequests },
  // The HR revamp (2026-10-10): where the waiting lists and replacements the member sent stand.
  { key: "track", label: "Waiting list & replacements", sub: "Queue position and status of what you sent", d: ICON.queue, tone: s.toneTrack },
  // The HR revamp's second package (2026-10-11, README 18.4): the meeting rooms, booked from the phone.
  { key: "rooms", label: "Book a room", sub: "See free meeting rooms and book a slot", d: ICON.room, tone: s.toneRooms },
  { key: "docs", label: "Documentation", sub: "Handbook, price list and files from HR", d: ICON.doc, tone: s.toneDocs },
  // IR's Free test and Library (2026-11-16): tests to check what they know, and reading to get up to speed.
  { key: "tests", label: "Free test", sub: "Check what you know — A, B or C", d: ICON.check, tone: s.toneRooms },
  { key: "library", label: "Library", sub: "Reading to get you up to speed", d: ICON.book, tone: s.toneDocs },
  // My leads & appointments (the CRM, 2026-10-09) is no row of Profile's since 2026-10-20 — the user: "这个我们不用留了，
  // 帮我 delete 掉，因为左边那个基本上已经有 CRM 了": Today's chat button and the desktop sidebar's CRM row open it.
  { key: "memos", label: "Memos & notifications", sub: "Read published team updates", d: ICON.bell, tone: s.toneMemos },
];

export interface ProfileMainActions {
  open: (key: WorkKey) => void;
  /** Absent while their ticks close the page (2026-10-11, People › Permissions › Revenue app): no chip. */
  scheme?: () => void;
  brandWeeks?: () => void;
  /** Absent while My income is closed (2026-10-11): the income stays hidden, so Settings draws no eye. */
  toggleHide?: () => void;
  signOut: () => void;
  /** A Principal not viewing anybody yet: the way into View as. */
  viewAs?: () => void;
  /**
   * Change password (2026-10-12 — the user: "in their profile tab", "just for that personal acc"): present only for a
   * login of their own, never a shared one, never while viewing a member, never on the preview's demo.
   */
  changePassword?: () => void;
  /**
   * Request to change email (2026-10-16 — the user: their email is the one they sign in with, changed only by their
   * own request): beside Change password, on the same terms.
   */
  changeEmail?: () => void;
  /**
   * IT support: the account's own, in Your workspace right under Memos & notifications.
   */
  itSupport?: () => void;
}

const NO_ROWS: readonly WorkKey[] = [];

/**
 * Profile — the peach card, Your workspace, and Settings (lines 1132–1187: Privacy and Sign out, one section since
 * 2026-10-16).
 * `closedRows`: the workspace's pages their ticks close (2026-10-11) — not listed.
 */
export default function ProfileMain({ vm, hidden, actions, closedRows = NO_ROWS, push = false, views = null, itReadOnly = false, look }: {
  vm: ProfileMainVM; hidden: boolean; actions: ProfileMainActions; closedRows?: readonly WorkKey[];
  /** Settings › Appearance (2026-12-27): IR's light and dark — its own look, so nowhere else (look.ts). */
  look?: { appearance: Appearance; pick: (next: Appearance) => void };
  /** Show where employees find support while viewing them, without opening or submitting their private requests. */
  itReadOnly?: boolean;
  /**
   * Settings › Notifications (2026-10-11; in Settings since 2026-10-16): their own app only — the Principal's too,
   * never while the Principal views a member.
   */
  push?: boolean;
  /**
   * Switch view (2026-10-11 — the user: "do a switch button for me to switch to hr and other view, in revenue view
   * don't have that button"): the app's other views for an account that may switch them, on a phone — the desktop
   * has the sidebar's module menu. Not while viewing a member.
   */
  views?: { current: ModuleId; pick: (id: ModuleId) => void } | null;
}) {
  return (
    <div className={s.main}>
      <div className={s.glow} />
      <div className={s.cardWrap}>
        <section className={s.card}>
          <div className={s.cardBody}>
            <div className={s.who}>
              <span className={s.avatar}>{vm.ini}</span>
              <div className={s.whoText}>
                <h1 className={s.name}>{vm.name}</h1>
                <p className={s.whoSub}>{vm.sub}</p>
              </div>
            </div>
            <div className={s.facts}>
              <div className={s.fact}><span className={s.factLabel}>Title</span><span className={s.factValue}>{vm.title}</span></div>
              <div className={s.fact}><span className={s.factLabel}>Rank</span><span className={s.factValue}>{vm.rank}</span></div>
            </div>
          </div>
          {actions.scheme || actions.brandWeeks ? (
            <div className={`${s.chips} ${actions.scheme && actions.brandWeeks ? "" : s.chipsOne}`}>
              {actions.scheme && <button className={s.chip} onClick={actions.scheme}><span className={s.chipIcon}><Svg d={ICON.receipt} size={18} sw={1.7} /></span>Commission scheme</button>}
              {actions.brandWeeks && <button className={s.chip} onClick={actions.brandWeeks}><span className={s.chipIcon}><Svg d={ICON.calendar} size={18} sw={1.7} /></span>My brand weeks</button>}
            </div>
          ) : null}
        </section>
      </div>
      {actions.viewAs && (
        <div className={s.vaEntry}>
          <button className={s.vaEntryBtn} onClick={actions.viewAs}>
            <span className={s.vaEntryIcon}><Svg d={ICON.viewing} size={20} sw={1.8} /></span>
            <span className={s.vaEntryText}>
              <span className={s.vaEntryTitle}>View as a team member</span>
              <span className={s.vaEntrySub}>Pick anyone in Revenue · read-only</span>
            </span>
            <Svg d={ICON.chevronRight} size={16} sw={1.9} stroke="var(--rv-blush)" />
          </button>
        </div>
      )}
      <div className={s.body}>
        {views ? (
          <section className={s.views} aria-label="Switch view">
            <h2 className={s.h2}>Switch view</h2>
            {/* Every view, as the module menu lists them (2026-10-27, lib/view-switch.ts), and where each opens on a phone. */}
            {MODULES.map(({ id, label, dot }) => {
              const here = id === views.current;
              const face = (
                <>
                  <span className={`${s.workIcon} ${s.toneView}`}><span className={`${s.viewDot} ${dot}`} /></span>
                  <span className={s.workText}>
                    <span className={s.workLabel}>{label}</span>
                    <span className={s.workSub}>{here ? "You are here" : phoneWhere(id, "revenue")}</span>
                  </span>
                  {here ? <span /> : <Svg d={ICON.chevronRight} size={16} sw={1.8} stroke="var(--rv-sub)" />}
                </>
              );
              return here
                ? <div key={id} className={s.workRow} aria-current="true">{face}</div>
                : <button key={id} className={s.workRow} onClick={() => views.pick(id)}>{face}</button>;
            })}
          </section>
        ) : null}
        <section className={s.work}>
          <h2 className={s.h2}>Your workspace</h2>
          {ROWS.filter(r => !closedRows.includes(r.key)).map(r => (
            <button key={r.key} className={s.workRow} onClick={() => actions.open(r.key)}>
              <span className={`${s.workIcon} ${r.tone}`}><Svg d={r.d} size={22} sw={1.8} /></span>
              <span className={s.workText}>
                <span className={s.workLabel}>{r.label}{vm.badges[r.key] && <span className={r.key === "track" || r.key === "docs" || r.key === "library" ? s.workCount : s.workBadge}>{vm.badges[r.key]}</span>}</span>
                <span className={s.workSub}>{r.sub}</span>
              </span>
              <Svg d={ICON.chevronRight} size={16} sw={1.8} stroke="var(--rv-sub)" />
            </button>
          ))}
          {/* Under Memos & notifications (2026-10-21 — the user, an arrow at Memos: "move the it support to below memo &
              notifications"); Memos has no box, so it is always the row above. */}
          {actions.itSupport || itReadOnly ? (
            <button className={s.workRow} onClick={actions.itSupport} disabled={itReadOnly} aria-label="IT support">
              <span className={`${s.workIcon} ${s.toneRequests}`}><Svg d={ICON.help} size={22} sw={1.8} /></span>
              <span className={s.workText}>
                <span className={s.workLabel}>IT support</span>
                <span className={s.workSub}>{itReadOnly ? "Exit View as to send your own request" : "Send a request and track its status"}</span>
              </span>
              <Svg d={itReadOnly ? ICON.lock : ICON.chevronRight} size={16} sw={1.8} stroke="var(--rv-sub)" />
            </button>
          ) : null}
          <InstallRow />
        </section>
        {/* Settings (2026-10-16 — the user, Privacy, Account and Sign out circled: "combine to one, name (settings),
            then add on one function is notification on"): this phone's notifications first, Sign out last. */}
        <section className={s.settings} aria-label="Settings">
          <h2 className={s.h2}>Settings</h2>
          {push ? <PushRow /> : null}
          {look ? <AppearanceRow value={look.appearance} onPick={look.pick} /> : null}
          {actions.toggleHide ? (
            <button className={s.hideBtn} onClick={actions.toggleHide}>
              {hidden ? "Show income amounts" : "Hide income amounts"}<Svg d={hidden ? ICON.eyeOff : ICON.eye} size={20} sw={1.7} />
            </button>
          ) : null}
          {/* Not in the prototype (2026-10-12): the login's own password and email, drawn as the eye's button. */}
          {actions.changePassword ? (
            <button className={s.hideBtn} onClick={actions.changePassword}>
              Change password<Svg d={ICON.lock} size={20} sw={1.7} />
            </button>
          ) : null}
          {actions.changeEmail ? (
            <button className={s.hideBtn} onClick={actions.changeEmail}>
              Request to change email<Svg d={ICON.mail} size={20} sw={1.7} />
            </button>
          ) : null}
          <button className={s.signOut} onClick={actions.signOut}>Sign out</button>
        </section>
      </div>
    </div>
  );
}

/** The bar that slides down over the page once Profile has scrolled past its card (lines 130–137). */
export function ProfileMini({ scroll, name, ini, title, rank }: { scroll: PageScrollStore; name: string; ini: string; title: string; rank: string }) {
  const on = usePageScroll(scroll, p => p.compact);
  return (
    <div className={`${s.mini} ${on ? s.miniOn : ""}`} aria-hidden={!on}>
      <div className={s.miniBar}>
        <span className={s.miniAvatar}>{ini}</span>
        <span className={s.miniText}>
          <span className={s.miniName}>{name}</span>
          <span className={s.miniSub}>{title} · {rank}</span>
        </span>
      </div>
    </div>
  );
}
