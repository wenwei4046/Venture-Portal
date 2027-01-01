'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import type { User } from '@/types'
import { useCurrentToast } from '@/components/hrv/toast'
import { ChangePasswordDialog, RequestEmailDialog, SignOutDialog } from '@/components/layout/AccountMenu'
import { FinViewProvider } from '@/components/layout/fin-view'
import { useMemoBell } from '@/components/layout/MemoBell'
import RouteFreshener from '@/components/layout/RouteFreshener'
import { useOnItsWay } from '@/components/layout/useOnItsWay'
import ViewingAsBanner from '@/components/layout/ViewingAsBanner'
import { MePanel, type MeNow } from '@/components/me/MeDesktop'
import type { AppOwn, AppToday } from '@/components/mkt-app/app'
import { OwnProvider } from '@/components/mkt-app/app'
import AppMe from '@/components/mkt-app/AppMe'
import AppTabs from '@/components/mkt-app/AppTabs'
import { useAppFrame } from '@/components/mkt-app/useAppFrame'
import PortalPushAsk from '@/components/pwa/PortalPushAsk'
import { drawnByWrite } from '@/lib/fresh'
import { writeCookie } from '@/lib/hr-view'
import { LOOK_ZOOM, lookToCookie, PHONE_SIZES, phoneLook, type Look } from '@/lib/marketing/look'
import { mayNewTask } from '@/lib/marketing/may'
import { mktFinancePage, mktFramedPage, mktNavActive, mktNavRows, mktOwnPage, mktTaskPage, mktTitle, type MktNavKey } from '@/lib/marketing/nav'
import { calledName, initialOf, personHue, titleWords } from '@/lib/marketing/shell'
import { MKT_APP_COOKIE, MKT_LOOK_COOKIE, MKT_NAV_COOKIE } from '@/lib/marketing-view'
import { appTabAt, appTabOf, appTabs, MKT_MORE, moreRows, type AppTab, type AppTabRow } from '@/lib/mkt-app/tabs'
import { canDo } from '@/lib/permission-actions'
import BuddyHost from '../buddy/BuddyHost'
import { useBuddies } from '../buddy/store'
import NewCampaign from '../campaign/NewCampaign'
import Bar, { FrameProvider, type Frame } from '../frame/Bar'
import { LogosProvider } from '../frame/CoMark'
import { DropHost } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { GroundProvider, Layer } from '../frame/Layer'
import NewMinutes from '../minutes/NewMinutes'
import NewTaskHost from '../newtask/NewTaskHost'
import { MAKE, NOTHING } from './make'
import MktAccount, { type MktAccountWindow } from './MktAccount'
import MktMenu from './MktMenu'
import MktNotices from './MktNotices'
import Coming, { anotherPage } from './Coming'
import { groundStyle, MKT_GROUND, MktBare, MktCard } from './MktPage'
import MktSettings, { type SettingsTab } from './MktSettings'
import MktViewName from './MktViewName'
import { tell, useChannel } from './pulse'
import { useCame } from './useCame'
import { countAgain, useMktShell } from './useMktShell'
import s from './shell.module.css'

// Marketing's shell (Marketing View v2, 2026-12-26 — docs/design_handoff_marketing_view_v2, note 01): the white menu, and
// beside it the page under its floating bar. A page of the new look brings its own frame (frame/Page.tsx) and fills the
// place; one still in its former dress stands on a white card below the bar, the portal's own pages (one's claims, the
// documents, IT support) on the white sheet in the same place. Drawers and windows
// of the HR kit open over the card (`data-hrv-overlay`). The menu's fold and the Appearance are cookies, so the server
// draws them as chosen.
//
// On a phone it is the Marketing app (`phone` — .claude/rules/marketing/marketing-app.md): the same pages at the same addresses,
// the five tabs in the menu's place, Me over the whole screen, and the phone's Back a step a layer.

/** The builders' own pages: a canvas to the edge. */
const BUILDER = /^\/marketing\/(workflows|products|minutes)\/[^/]+/

type Panel = 'none' | 'menu' | 'me' | 'bell'

/** What a page says it just did (`flash()`), over everything. */
function Said() {
  const said = useCurrentToast()
  if (!said) return null
  return (
    <Layer>
      <div className={`${f.mv} ${s.toast}`} data-mv=""><div key={said.id} role="status">{said.message}</div></div>
    </Layer>
  )
}

export default function MktShell({
  user,
  navUser,
  initialCollapsed,
  initialLook,
  phone = false,
  wrote = false,
  children,
}: {
  user: User
  /** The account as the lens lists it (lib/view-as.ts lensNav): its rows. */
  navUser: User
  initialCollapsed: boolean
  initialLook: Look
  /** On a phone: the Marketing app. */
  phone?: boolean
  /** The server drew it with a write's answer. */
  wrote?: boolean
  children: ReactNode
}) {
  const pathname = usePathname() ?? ''
  const search = useSearchParams()
  const query = search?.toString() ?? ''
  const here = `${pathname}${query ? `?${query}` : ''}`
  const shell = useMktShell(pathname)
  // What is new for the login is told on its own channel; viewing as somebody, it would be the login's, not theirs.
  useChannel(user.viewingAs ? null : user.id)
  // The layout hands over a new account object when the server drew it again: with a write's answer — it says so itself, whatever else
  // was on its way —, or because it was asked to, by whoever wrote or by the page alone.
  const drawn = useRef(user)
  useEffect(() => {
    if (drawn.current === user) return
    drawn.current = user
    if (wrote || drawnByWrite(user)) tell('wrote')
  }, [user, wrote])
  // The page pressed for: its skeleton stands from the press on, the menu and the tabs with it.
  const to = useOnItsWay(here, anotherPage)
  const [folded, setFolded] = useState(initialCollapsed)
  const [kept, setLook] = useState(initialLook)
  const look = useMemo(() => (phone ? phoneLook(kept) : kept), [phone, kept])
  const [panel, setPanel] = useState<Panel>('none')
  const [settings, setSettings] = useState<SettingsTab | null>(null)
  const [win, setWin] = useState<MktAccountWindow | null>(null)
  const [meOpen, setMeOpen] = useState(false)
  const [today, setToday] = useState<MeNow | null>(null)
  const [punch, setPunch] = useState<'in' | 'out' | null>(null)
  const [now, setNow] = useState<AppToday | null>(null)
  // The row just clicked lights at once — the page answers after.
  const [pending, setPending] = useState<MktNavKey | null>(null)
  const [going, setGoing] = useState<AppTab | null>(null)
  useEffect(() => {
    setPending(null)
    setGoing(null)
  }, [here, to])
  useEffect(() => setPanel('none'), [here])

  const rows = useMemo(() => mktNavRows(navUser.tabs, user.tabs), [navUser.tabs, user.tabs])
  // +: Marketing · Create as New Task's page keeps it — never while viewing as somebody.
  const makes = useMemo(() => mayNewTask(user, navUser.tabs), [user, navUser.tabs])
  const make = makes ? MAKE : NOTHING

  const own = mktOwnPage(pathname)
  // A page of the new look: its bar is its own.
  const framed = mktFramedPage(pathname)
  // Finance's own page kept here (the Pool) wears Finance's view as Dept Pool does: `.fin-view` on the frame for the
  // CSS, FinViewProvider for the shared parts — as PortalFrame sets them on Finance's shell.
  const finPage = mktFinancePage(pathname)
  // A login of one's own: Me, the memos, a password.
  const personal = user.personalLogin === true && !user.viewingAs
  const memo = useMemoBell({ memos: personal })
  // The Working Buddies (2026-12-23) stand on Marketing's own pages, and on Claim as it is here — never over a builder's canvas, nor while
  // viewing as somebody.
  const mayBuddies = !user.viewingAs && canDo(user, 'marketing', 'edit')
  const pets = useBuddies()?.set
  // My Space's Home, somebody's and the Park (note 03): they are in the house then, not at the bottom right.
  const space = pathname === '/marketing'
  const indoors = space && ['home', 'visit', 'chat'].some(k => search?.has(k))
  // Another page, or this one drawn again (the layout hands over a new account object): they look for their place again.
  const place = useMemo(() => ({ user, pathname, query }), [user, pathname, query])

  const me = shell?.me
  // What they want to be called, else their full name (Loo, 28 Dec 2026: one name on every page of Marketing).
  const name = calledName(user.called || me?.full || user.name || 'Marketing')
  const first = calledName(me?.first || name)
  const role = me ? me.role || titleWords(me.title ?? '') || 'Marketing' : 'Marketing view'

  const { tabs, ...title } = mktTitle(pathname, search)
  const { key: cameKey, came } = useCame(pathname, query)
  // A company's own page is called by its name.
  const company = /^\/marketing\/subsidiaries\/([^/]+)$/.exec(pathname)?.[1]
  const called = company ? shell?.subs.find(x => x.code === decodeURIComponent(company).toUpperCase())?.name : null

  const fold = () => {
    const next = !folded
    writeCookie(MKT_NAV_COOKIE, next ? 'collapsed' : null)
    setFolded(next)
  }
  const pickLook = (next: Look) => {
    writeCookie(MKT_LOOK_COOKIE, lookToCookie(next))
    setLook(next)
  }
  const close = useCallback(() => setPanel('none'), [])
  const toBell = useCallback(() => setPanel('bell'), [])
  const toBuddies = useCallback((at: Extract<SettingsTab, { on: 'buddy' }>['at']) => setSettings({ on: 'buddy', at }), [])

  // ── The Marketing app: its tabs, and the way back ──
  // The next page opens in its colour from the first byte (app/(portal)/layout.tsx › generateViewport), until another view stands here.
  useEffect(() => {
    if (!phone) return
    writeCookie(MKT_APP_COOKIE, '1')
    return () => writeCookie(MKT_APP_COOKIE, null)
  }, [phone])
  const root = useRef<HTMLDivElement>(null)
  const tab = phone ? appTabOf(pathname, search) : null
  const five = useMemo(() => appTabs(navUser.tabs), [navUser.tabs])
  const { way, unread } = useAppFrame({ on: phone, tab, root, me: meOpen })
  const openMe = useCallback((dir: 'in' | 'out' | null = null) => { setPunch(dir); setMeOpen(true) }, [])
  /** What was pressed for is called off: nothing of it is on the way one came yet, and one is where one was. */
  const stay = useCallback(() => way.swap(here), [way, here])
  /** …as a page has it: the one on the screen, or the one that is coming. */
  const appOn = useCallback((tab: AppTab | null, coming = false): Frame['app'] => {
    if (!phone) return undefined
    return {
      up: tab ? null : { href: MKT_MORE, label: 'More' },
      leave: (e, to) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        if (coming) return stay()
        const under = way.under()
        // Up to a place of the same page goes along the way only where that lies under this one. Else it takes this one's place:
        // put on top of it, the next ‹ would lead down again, and round and round.
        if (under !== null && (!to.go || under === to.href)) return void way.back()
        if (to.go) return void window.history.replaceState(null, '', to.href)
        way.swap(to.href)
      },
      clock: tab === 'tasks' && now?.word ? { says: now.word, late: now.late, press: () => openMe(now.punch) } : null,
    }
  }, [phone, way, now, openMe, stay])
  const toTab = phone && to ? appTabAt(to) : null
  /** From a tab to another: Tasks lies under each of them, so the phone's Back leads there. */
  const onTab = (e: MouseEvent<HTMLAnchorElement>, row: AppTabRow) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    if (row.key === tab) {
      e.preventDefault()
      if (to) return stay()
      return void root.current?.querySelector('[data-mv-scroll]')?.scrollTo({ top: 0, behavior: 'smooth' })
    }
    setGoing(row.key)
    if (tab === 'tasks') return
    e.preventDefault()
    if (row.key === 'tasks' && way.backTo(href => appTabAt(href) === 'tasks')) return
    way.swap(row.href)
  }

  const fresh = (shell?.notices ?? 0) + memo.count
  const photos = shell?.counts.product ?? 0
  const frame = useMemo<Frame>(
    () => ({
      menu: phone ? null : () => setPanel('menu'),
      // The app has its + among the tabs.
      make: tab ? NOTHING : make,
      bell: { fresh, open: panel === 'bell', press: () => setPanel(p => (p === 'bell' ? 'none' : 'bell')) },
      came,
      photos,
      app: appOn(tab),
    }),
    [phone, tab, make, fresh, panel, came, photos, appOn],
  )
  // A task opened from here leads back to where one is; the one before it is known once it is here.
  const next = to ? { ...frame, make: toTab ? NOTHING : make, came, app: appOn(toTab, true) } : null
  const ground = useMemo(() => ({ className: MKT_GROUND, style: groundStyle(look), zoom: LOOK_ZOOM[look.size] }), [look])
  // A logo given in the Library is drawn wherever that company is.
  const logos = useMemo(() => (shell?.subs ?? []).filter(x => x.logo), [shell])
  /** What the app's More shows of the person. */
  const mine = useMemo<AppOwn | null>(() => (phone ? {
    rows: moreRows(navUser.tabs, user.tabs), counts: shell?.counts ?? null, me: { name, role, letter: initialOf(first), hue: personHue(me?.id ?? user.id) }, personal,
    today: personal ? now : null, openMe, memos: memo.count, openMemos: () => memo.open(), buddies: mayBuddies ? (pets?.on ? pets.who : []) : null, openBuddies: () => toBuddies('who'),
    openLook: () => setSettings({ on: 'look' }), openWindow: setWin, view: <MktViewName user={user} />, looking: !!user.viewingAs,
  } : null), [phone, navUser.tabs, shell, name, role, first, me?.id, user, personal, now, openMe, memo, mayBuddies, pets, toBuddies])

  return (
    <div ref={root} className={`${MKT_GROUND} ${s.root}${folded ? ` ${s.folded}` : ''}`} style={ground.style} data-mkt-shell="" data-mkt-app={phone ? '' : undefined} data-density={look.density} data-mv-room="">
      <GroundProvider value={ground}>
        <DropHost at={pathname}>
          <FrameProvider value={frame}><LogosProvider value={logos}>
            <NewTaskHost who={user.id} may={makes} look={look}><OwnProvider value={mine}>
            {phone ? null : <div className="print:hidden contents">
              {panel === 'menu' ? <div className={s.dim} onClick={close} aria-hidden="true" /> : null}
              <MktMenu
                rows={rows}
                active={pending ?? (mktTaskPage(to ?? pathname) ? cameKey : mktNavActive(to ?? pathname, to ? new URLSearchParams(to.split('?')[1]) : search))}
                counts={shell?.counts ?? null}
                folded={folded}
                onFold={fold}
                open={panel === 'menu'}
                onClose={close}
                view={<MktViewName user={user} />}
                onPick={setPending}
                onSettings={() => { close(); setSettings(mayBuddies ? { on: 'buddy', at: 'who' } : { on: 'look' }) }}
                me={{ name: first, punch: today?.punch ? (today.late ? 'late' : 'due') : null, open: panel === 'me' }}
                onMe={() => setPanel(p => (p === 'me' ? 'none' : 'me'))}
              />
            </div>}
            <div className={s.stage} data-mv-stage="" inert={!!to}>
              <div className="print:hidden contents">
                {user.viewingAs ? <ViewingAsBanner name={user.viewingAs.name} /> : null}
                {framed ? null : (
                  <div className={`${f.mv} ${s.bar}`} style={{ '--mv-zoom': LOOK_ZOOM[look.size] } as CSSProperties} data-mv="">
                    <Bar {...title} title={called ?? title.title} plus={phone && tabs ? null : undefined} tabs={tabs?.map(t => ({ ...t, on: t.href === pathname || pathname.startsWith(t.href + '/') }))} />
                  </div>
                )}
              </div>
              <FinViewProvider value={finPage}>
                <div className={`${s.frame}${finPage ? ' fin-view' : ''}${framed ? ` ${s.whole}` : ''}`} data-hrv-overlay="">
                  {framed ? (
                    <MktBare look={look}>{children}</MktBare>
                  ) : own ? (
                    <MktCard>{children}</MktCard>
                  ) : (
                    <main className={`sheet-theme sheet hrv-sheet${finPage ? ' fin-sheet' : ''} route-surface page-enter print:p-0`}>{children}</main>
                  )}
                  {memo.drawer}
                </div>
              </FinViewProvider>
            </div>
            {to && next ? <FrameProvider value={next}><Coming to={to} look={look} /></FrameProvider> : null}
            {phone ? (
              <>
                <AppTabs tabs={five} at={to ? toTab : tab} going={going} make={make} resetKey={`${pathname}?${query}`} onTab={onTab}
                  badges={{ tasks: { n: shell?.counts.myspace ?? 0, word: 'to accept' }, space: { n: unread, word: 'unread' } }} />
                {user.viewingAs ? null : <PortalPushAsk />}
              </>
            ) : null}

            {panel === 'me' ? (
              <MktAccount
                name={name}
                role={role}
                face={{ letter: initialOf(first), hue: personHue(me?.id ?? user.id) }}
                personal={personal}
                today={personal ? today?.label ?? null : null}
                onToday={() => setMeOpen(true)}
                memos={personal ? memo.count : null}
                onMemos={() => memo.open()}
                buddies={mayBuddies ? (pets?.on ? pets.who : []) : null}
                onBuddies={() => toBuddies('who')}
                onWindow={setWin}
                onClose={close}
              />
            ) : null}
            {panel === 'bell' ? <MktNotices memos={memo.fresh} onMemo={memo.open} onRead={countAgain} onClose={close} /> : null}
            {settings ? <MktSettings tab={settings} onTab={setSettings} buddies={mayBuddies} look={look} sizes={phone ? PHONE_SIZES : undefined} onLook={pickLook} onClose={() => setSettings(null)} /> : null}
            {make.length ? <NewCampaign who={user.id} /> : null}
            {make.length ? <NewMinutes /> : null}

            {personal ? phone
              ? <AppMe open={meOpen} punch={punch} backLabel={five.find(t => t.key === tab)?.label ?? 'Back'} onOpen={setMeOpen} onToday={setNow} />
              : <MePanel hostLabel="Marketing" open={meOpen} onOpen={setMeOpen} onToday={setToday} /> : null}
            <ChangePasswordDialog open={win === 'password'} onClose={() => setWin(null)} />
            <RequestEmailDialog open={win === 'email'} onClose={() => setWin(null)} />
            <SignOutDialog open={win === 'signout'} onClose={() => setWin(null)} view="the Marketing view" />
            {/* On a phone they come out on My Space alone. */}
            {mayBuddies && (own || framed) && !BUILDER.test(pathname) && (!phone || space) ? <BuddyHost viewer={user.id} at={pathname} place={place} onSettings={toBuddies} onBell={toBell} page={{ indoors, space }} /> : null}
            <Said />
            <Suspense fallback={null}>
              <RouteFreshener drawn={user} />
            </Suspense>
            </OwnProvider></NewTaskHost>
          </LogosProvider></FrameProvider>
        </DropHost>
      </GroundProvider>
    </div>
  )
}
