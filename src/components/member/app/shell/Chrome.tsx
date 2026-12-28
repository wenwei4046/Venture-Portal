"use client";

import { useRef, useState } from "react";
import { useTuckOnScroll } from "@/components/pwa/tuck";
import tuck from "@/components/pwa/tuck.module.css";
import { REVENUE_APP_VIEWS, type ViewTarget } from "@/lib/view-switch";
import { ICON, Svg } from "../icons";
import type { Screen } from "../route";
import s from "../shell.module.css";
import { usePageScroll, type PageScrollStore } from "./page-scroll";
import { pressFeedback } from "./ViewSwitchCurtain";

export interface Me {
  name: string;
  first: string;
  ini: string;
  title: string;
  rank: string;
}

/** A badge's figure: the count, `99+` above 99. */
export const badgeCount = (n: number) => (n > 99 ? "99+" : String(n));

/**
 * The phone header (`header-style="d"`): wordmark, then Fair ▾ · bell · avatar in one capsule — and, on Today for an
 * account in the CRM (2026-10-14, the refresh handoff §2; the user: the header stays Today's), the CRM chat button
 * between the rule and the bell, its badge the customers' messages not read yet. Without it the capsule is as before.
 */
export function MobileHeader({ scroll, back, subName, count, me, crm, onLogo, onBack, onSubDept, onBell, onProfile }: {
  /** A line under it once the page is off its top. */
  scroll: PageScrollStore;
  back: boolean;
  subName: string;
  count: number;
  me: Me;
  /** The CRM chat button: `unread` = their own chats' unread messages (the CRM's own Inbox figure). */
  crm?: { unread: number; onOpen: () => void } | null;
  onLogo: () => void;
  onBack: () => void;
  /** Opens the sub-department switch — absent when the person has only one to be in (2026-11-24): the name, nothing to press. */
  onSubDept?: () => void;
  onBell: () => void;
  onProfile: () => void;
}) {
  const ripple = useRef<HTMLSpanElement>(null);
  const ruled = usePageScroll(scroll, p => p.scrolled);
  return (
    <header className={`${s.header} ${ruled ? s.headerRuled : ""}`}>
      {back ? (
        <button className={s.headerBack} onClick={onBack}><Svg d={ICON.arrowLeft} size={20} sw={1.9} />Products</button>
      ) : (
        <button className={s.headerLogo} onClick={onLogo}>
          <span className={s.headerWord}>HOUZS VENTURE</span>
          <span className={s.headerDept}>Revenue</span>
        </button>
      )}
      <div className={`${s.capsule} ${crm ? s.capsuleWithCrm : ""}`}>
        {onSubDept ? (
          <button className={s.capsuleSd} onClick={onSubDept} aria-label="Switch sub-department">
            {subName}<Svg d={ICON.chevronDown} size={15} sw={2.2} stroke="var(--rv-accent)" />
          </button>
        ) : (
          <span className={s.capsuleSd} data-sub-only>{subName}</span>
        )}
        <span className={s.capsuleRule} />
        {crm && (
          <button className={s.capsuleCrm} onClick={e => { pressFeedback(e.currentTarget, ripple.current); crm.onOpen(); }} aria-label="Open CRM">
            <span className={s.capsuleRippleClip} aria-hidden="true"><span ref={ripple} className={s.capsuleRipple} /></span>
            <Svg d={ICON.chat} size={21} sw={1.8} />
            {crm.unread > 0 && <span className={s.capsuleBadge}>{badgeCount(crm.unread)}</span>}
          </button>
        )}
        <button className={s.capsuleBell} onClick={onBell} aria-label="Notifications">
          <Svg d={ICON.bell} size={20} sw={1.7} />
          {count > 0 && <span className={s.capsuleBadge}>{count}</span>}
        </button>
        <button className={s.capsuleAvatar} onClick={onProfile} aria-label="Profile">{me.ini}</button>
      </div>
    </header>
  );
}

const NAV: { id: Exclude<Screen, "quote" | "calc">; label: string; d: string }[] = [
  { id: "today", label: "Today", d: ICON.home },
  { id: "insight", label: "Insight", d: ICON.chart },
  { id: "arena", label: "Arena", d: ICON.trophy },
  { id: "account", label: "Profile", d: ICON.user },
];

const NONE: readonly Screen[] = [];

/** The bottom bar: Today · Insight · Quote (raised) · Arena · Profile — less any their ticks close (2026-10-11). */
export function BottomNav({ active, page, android, live, hidden = NONE, onGo, onQuote }: {
  active: Screen;
  /** The page shown, a Profile page or a board included: another one brings the bar back (2026-10-11). */
  page?: string;
  android: boolean;
  live: boolean;
  /** Screens their ticks close: not in the bar (Profile never is). */
  hidden?: readonly Screen[];
  onGo: (screen: Screen) => void;
  onQuote: () => void;
}) {
  const tab = active === "calc" ? "quote" : active;
  const left = NAV.slice(0, 2).filter(n => !hidden.includes(n.id));
  const right = NAV.slice(2).filter(n => !hidden.includes(n.id));
  const quote = !hidden.includes("quote");
  const columns = left.length + right.length + (quote ? 1 : 0);
  // The bar steps out of the way while reading on, back on scrolling up or on another page (2026-10-11) — the live app only.
  const navRef = useRef<HTMLElement>(null);
  const tucked = useTuckOnScroll(navRef, live, page ?? active);
  const item = (n: (typeof NAV)[number]) => {
    const on = tab === n.id;
    return (
      <button key={n.id} className={`${s.navItem} ${on ? s.navItemOn : ""}`} onClick={() => onGo(n.id)} aria-current={on ? "page" : undefined}>
        <span className={`${s.navPill} ${on && android ? s.navPillOn : ""}`}><Svg d={n.d} size={24} sw={on ? 2 : 1.65} /></span>
        <span className={`${s.navLabel} ${on ? s.navLabelOn : ""}`}>{n.label}</span>
      </button>
    );
  };
  return (
    <nav ref={navRef} className={`${s.nav} ${live ? s.navLive : ""} ${tuck.tuckable}`} data-tucked={tucked ? "" : undefined} inert={tucked || undefined}>
      <div className={s.navGrid} style={columns === 5 ? undefined : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {left.map(item)}
        {quote && (
          <button className={`${s.navQuote} ${tab === "quote" ? s.navQuoteOn : ""}`} onClick={onQuote} aria-label="Quote">
            <span className={s.navQuoteCircle}><Svg d={ICON.quote} size={25} sw={1.8} /></span>
            <span className={s.navQuoteLabel}>Quote</span>
          </button>
        )}
        {right.map(item)}
      </div>
      {!live && (android
        ? <div className={s.homeAndroid}><span className={s.homeAndroidBar} /></div>
        : <div className={s.homeIos}><span className={s.homeIosBar} /></div>)}
    </nav>
  );
}

const DESK_NAV: { id: Screen; label: string; d: string }[] = [
  { id: "today", label: "Today", d: ICON.home },
  { id: "insight", label: "Insight", d: ICON.chart },
  { id: "quote", label: "Quote", d: ICON.quoteDesk },
  { id: "arena", label: "Arena", d: ICON.trophy },
  { id: "account", label: "Profile", d: ICON.user },
];

/**
 * The views a Principal switches to — every view, as every switcher lists them (lib/view-switch.ts, 2026-10-27: the
 * Principal's order, the apps' names), but View as a person…: here a team member is viewed with Profile's View as —
 * and the dot each wears (Profile's Switch view on a phone reads them too).
 */
export type ModuleId = ViewTarget;
const DOT: Record<ModuleId, string> = {
  principal: s.moduleDotPrincipal, finance: s.moduleDotFinance, hr: s.moduleDotHr, marketing: s.moduleDotMarketing,
  revenue_member: s.moduleDotRevenue, lead: s.moduleDotLead,
};
export const MODULES: { id: ModuleId; label: string; dot: string }[] = REVENUE_APP_VIEWS.map(v => ({ id: v.value, label: v.short, dot: DOT[v.value] }));

/**
 * The foot of the sidebar (2026-10-08): which part of the portal this is, and
 * the others a Principal can switch to. The menu opens upward; a click outside
 * it closes it.
 */
function ModuleSwitcher({ current, onPick }: { current: ModuleId; onPick: (id: ModuleId) => void }) {
  const [open, setOpen] = useState(false);
  const name = MODULES.find(m => m.id === current)?.label ?? "";
  return (
    <div className={s.module}>
      {open && (
        <>
          <div className={s.moduleScrim} onClick={() => setOpen(false)} />
          <div className={s.moduleMenu} role="menu" aria-label="Switch module">
            <span className={s.moduleMenuLabel}>SWITCH MODULE</span>
            {MODULES.map(m => {
              const on = m.id === current;
              return (
                <button key={m.id} type="button" role="menuitemradio" aria-checked={on} className={`${s.moduleRow} ${on ? s.moduleRowOn : ""}`}
                  onClick={() => { setOpen(false); if (!on) onPick(m.id); }}>
                  <span className={`${s.moduleDot} ${m.dot}`} />
                  <span className={s.moduleRowLabel}>{m.label}</span>
                  <Svg d={ICON.check} size={15} sw={2.4} stroke="var(--rv-accent)" style={{ opacity: on ? 1 : 0 }} />
                </button>
              );
            })}
          </div>
        </>
      )}
      <button type="button" className={s.moduleButton} aria-label="Switch module" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Svg d={ICON.modules} size={17} sw={1.8} stroke="var(--rv-sub)" />
        <span className={s.moduleText}>
          <span className={s.moduleLabel}>MODULE</span>
          <span className={s.moduleName}>{name}</span>
        </span>
        <Svg d={ICON.chevronUp} size={15} sw={2.2} stroke="var(--rv-sub)" />
      </button>
    </div>
  );
}

/** Desktop: the 240px sidebar. */
export function DeskAside({ active, count, notifOpen, me, products, quoteSettings, it, modules, crm, hidden = NONE, home = "today", onGo, onQuote, onNotif, onProfile }: {
  active: Screen;
  /** Screens their ticks close: not listed (2026-10-11). */
  hidden?: readonly Screen[];
  /** Where the wordmark goes: Today, unless their ticks close it. */
  home?: Screen;
  count: number;
  notifOpen: boolean;
  /** Absent while /member is still loading (`AppLoading`): no card at the foot. */
  me?: Me;
  /** The Product List row under its group label — only for an account holding `product_list`. */
  products?: { group: string; onOpen: () => void } | null;
  /**
   * IR Quote's Quotation settings (2026-11-05, the handoff's sidebar: PRINCIPAL › Product List, Quote settings) — for
   * whoever may edit the Product List, under its group label.
   */
  quoteSettings?: { on: boolean; onOpen: () => void } | null;
  /**
   * IT requests (2026-10-20 — the user: "log in 进去的时候，左边这里 category 就会多一个 IT request" … "just principal or
   * ulitmate full access"): everybody's, for IT requests · View — under the Product List's group label, its New ones
   * counted.
   */
  it?: { group: string; count: number; on: boolean; onOpen: () => void } | null;
  /** The module switcher — a Principal's, who can open the other modules. */
  modules?: { current: ModuleId; onPick: (id: ModuleId) => void } | null;
  /** The CRM, a row under Arena with its unread messages — for an account the CRM is open to (the owner, 2026-10-16). */
  crm?: { unread: number; onOpen: () => void } | null;
  onGo: (screen: Screen) => void;
  onQuote: () => void;
  onNotif: () => void;
  onProfile: () => void;
}) {
  const tab = active === "calc" ? "quote" : active;
  // Quote settings lie over whichever screen they were opened from: they are lit, that screen's row is not.
  const settingsOn = !!quoteSettings?.on;
  const productsOn = active === "products" && !settingsOn;
  return (
    <aside className={s.aside}>
      <button className={s.asideLogo} onClick={() => onGo(home)}>
        <span className={s.asideWord}>HOUZS VENTURE</span>
        <span className={s.asideDept}>Revenue</span>
      </button>
      {DESK_NAV.filter(n => !hidden.includes(n.id)).map((n, i, shown) => {
        const on = tab === n.id && !settingsOn;
        // The CRM sits right under Arena (the owner, 2026-10-16: "把 crm 的入口拉出來，加到 Revenue app, arena 的下面"),
        // or before Profile when their ticks close Arena.
        const crmHere = !!crm && (n.id === "arena" || (n.id === "account" && !shown.some(x => x.id === "arena")));
        const crmRow = crmHere && crm ? (
          <button key="crm" className={`${s.asideNav} ${s.asideNotif}`} onClick={crm.onOpen}>
            <Svg d={ICON.chat} size={20} sw={1.8} /><span className={s.asideNotifLabel}>CRM</span>
            {crm.unread > 0 && <span className={s.asideCount}>{crm.unread > 99 ? "99+" : crm.unread}</span>}
          </button>
        ) : null;
        const row = (
          <button key={n.id} className={`${s.asideNav} ${on ? s.asideNavOn : ""}`} onClick={() => (n.id === "quote" ? onQuote() : onGo(n.id))} aria-current={on ? "page" : undefined}>
            <Svg d={n.d} size={20} sw={1.8} />{n.label}
          </button>
        );
        return n.id === "arena" ? [row, crmRow] : [crmRow, row];
      })}
      <button className={`${s.asideNav} ${s.asideNotif} ${notifOpen ? s.asideNotifOn : ""}`} onClick={onNotif}>
        <Svg d={ICON.bell} size={20} sw={1.8} /><span className={s.asideNotifLabel}>Notifications</span>
        {count > 0 && <span className={s.asideCount}>{count}</span>}
      </button>
      {products && (
        <>
          <span className={s.asideGroup}>{products.group}</span>
          <button className={`${s.asideNav} ${productsOn ? s.asideNavOn : ""}`} onClick={products.onOpen} aria-current={productsOn ? "page" : undefined}>
            <Svg d={ICON.cube} size={20} sw={1.8} />Product List
          </button>
          {quoteSettings && (
            <button className={`${s.asideNav} ${quoteSettings.on ? s.asideNavOn : ""}`} onClick={quoteSettings.onOpen} aria-current={quoteSettings.on ? "page" : undefined}>
              <Svg d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8ZM14 3v5h5M9 13h6M9 17h4" size={20} sw={1.8} />Quote settings
            </button>
          )}
        </>
      )}
      {it && (
        <>
          {products?.group === it.group ? null : <span className={s.asideGroup}>{it.group}</span>}
          <button className={`${s.asideNav} ${s.asideNotif} ${it.on && !settingsOn ? s.asideNavOn : ""}`} onClick={it.onOpen} aria-current={it.on && !settingsOn ? "page" : undefined}>
            <Svg d={ICON.help} size={20} sw={1.8} /><span className={s.asideNotifLabel}>IT requests</span>
            {it.count > 0 && <span className={s.asideCount}>{badgeCount(it.count)}</span>}
          </button>
        </>
      )}
      <div className={s.asideSpacer} />
      {modules && <ModuleSwitcher current={modules.current} onPick={modules.onPick} />}
      {me && (
        <button className={s.asideMe} onClick={onProfile}>
          <span className={s.asideAvatar}>{me.ini}</span>
          <span className={s.asideMeText}>
            <span className={s.asideMeName}>{me.name}</span>
            <span className={s.asideMeSub}>{[me.title, me.rank].filter(Boolean).join(" · ")}</span>
          </span>
        </button>
      )}
    </aside>
  );
}

/** Desktop: the 60px top bar. */
export function DeskHeader({ greet, me, subName, dateLine, unread, onSubDept, onNotif, onSignOut }: {
  greet: string;
  me: Me;
  subName: string;
  dateLine: string;
  unread: boolean;
  /** Absent when the person has only one sub-department (2026-11-24): "IR view" is a label, not a switch. */
  onSubDept?: () => void;
  onNotif: () => void;
  onSignOut: () => void;
}) {
  return (
    <header className={s.deskHeader}>
      <span className={s.deskGreet}>{greet}, <span className={s.deskGreetName}>{me.first}</span>.</span>
      {onSubDept ? (
        <button className={s.deskSd} onClick={onSubDept} aria-label="Switch sub-department">
          <span className={s.deskSdDot} />{subName} view<Svg d={ICON.chevronDown} size={15} sw={2.2} stroke="var(--rv-sub)" />
        </button>
      ) : (
        <span className={s.deskSd} data-sub-only><span className={s.deskSdDot} />{subName} view</span>
      )}
      <span className={s.deskDate}>{dateLine}</span>
      <button className={s.deskBell} onClick={onNotif} aria-label="Notifications">
        <Svg d={ICON.bell} size={20} sw={1.7} />
        {unread && <span className={s.deskBellDot} />}
      </button>
      <button className={s.deskSignOut} onClick={onSignOut}>SIGN OUT</button>
    </header>
  );
}

/** A Principal viewing the app as somebody: on every screen, read-only. */
export function ViewingAsBar({ me, onSwitch, onExit }: { me: Me; onSwitch: () => void; onExit: () => void }) {
  return (
    <div className={s.vaBar}>
      <Svg d={ICON.viewing} size={17} sw={1.9} stroke="var(--rv-peach)" className={s.vaIcon} />
      <span className={s.vaText}>
        <span className={s.vaName}>Viewing as {me.name}</span>
        <span className={s.vaSub}>{me.title} · read-only</span>
      </span>
      <button className={s.vaSwitch} onClick={onSwitch}>Switch</button>
      <button className={s.vaExit} onClick={onExit}>Exit</button>
    </div>
  );
}
