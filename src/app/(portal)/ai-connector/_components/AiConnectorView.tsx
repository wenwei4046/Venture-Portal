'use client'

import { useMemo, useState, useTransition } from 'react'
import { btn } from '@/components/hrv/kit'
import { Tabs, useTabParam } from '@/components/hrv/tabs'
import { flash } from '@/components/hrv/toast'
import { StatCard, StatCards } from '@/components/sheet/StatCard'
import { EVERYTHING, type ActivityFilter, type ActivityPage, type AskedLine } from '@/lib/mcp/activity'
import type { WithoutTool } from '@/lib/mcp/coverage'
import { stateOf, type ConnectorPerson } from '@/lib/mcp/people'
import type { ToolRow } from '@/lib/mcp/tool-list'
import { loadConnectorActivity, loadConnectorSwitches, setConnectorMain, setConnectorTools } from '../actions'
import ActivityTab from './ActivityTab'
import PeopleTab from './PeopleTab'
import PermissionTab from './PermissionTab'
import ToolsTab from './ToolsTab'
import { useSaved } from './useSaved'
import s from './ai-connector.module.css'

const TABS = ['people', 'permission', 'activity', 'tools'] as const
type Tab = (typeof TABS)[number]

type Switch = 'on' | 'off'
const turned = (moved: Array<[string, Switch]>, to: Switch) => moved.filter(([, v]) => v === to).map(([name]) => name)
async function switchesNow() {
  const r = await loadConnectorSwitches()
  if (!r.ok) throw new Error(r.reason)
  return r
}
const mainAt = (on: boolean): ReadonlyMap<string, Switch> => new Map([['main', on ? 'on' : 'off']])

/** The tab the address names — turned at the press, though Next holds the address back until a running action answers. */
function useTab(): [Tab, (next: Tab) => void] {
  const [named, push] = useTabParam(TABS, 'people')
  const [shown, setShown] = useState({ named, tab: named })
  if (shown.named !== named) setShown({ named, tab: named })
  return [shown.named === named ? shown.tab : named, next => { setShown({ named, tab: next }); push(next) }]
}

/** Everybody's AI: who is linked, what each may do, what it asked, and every tool it could ask (2026-12-25). */
export default function AiConnectorView({ people, activity, tools: asLoaded, main, without, address, canEdit }: {
  people: ConnectorPerson[]
  activity: ActivityPage
  tools: ToolRow[]
  /** The main switch: may anybody's AI change anything? */
  main: boolean
  without: WithoutTool[]
  address: string
  canEdit: boolean
}) {
  const [tab, go] = useTab()
  const [filter, setFilter] = useState<ActivityFilter>(EVERYTHING)
  const [page, setPage] = useState(activity)
  const [toolsOf, setToolsOf] = useState<string | null>(null)
  const [permissionOf, setPermissionOf] = useState<string | null>(null)
  const [loading, start] = useTransition()
  // Everybody's switches are held here, not by their tabs: one still being saved is not forgotten with the tab.
  const mainSwitch = useSaved<Switch>(([[, to]]) => setConnectorMain(to === 'on'), async () => mainAt((await switchesNow()).main), mainAt(main))
  const toolSwitch = useSaved<Switch>(moved => setConnectorTools(turned(moved, 'off'), turned(moved, 'on')), async () => {
    const { off } = await switchesNow()
    return new Map(asLoaded.map(t => [t.name, off.includes(t.name) ? 'off' : 'on']))
  }, new Map(asLoaded.map(t => [t.name, t.on ? 'on' : 'off'])))
  const mayChange = mainSwitch.shown.get('main') === 'on'
  const tools = useMemo(() => asLoaded.map(t => ({ ...t, on: (toolSwitch.shown.get(t.name) ?? (t.on ? 'on' : 'off')) === 'on' })), [asLoaded, toolSwitch.shown])

  const sum = (of: (p: ConnectorPerson) => number) => people.reduce((n, p) => n + of(p), 0)
  const connected = people.filter(p => stateOf(p) === 'connected').length
  const unanswered = sum(p => p.unanswered_week)

  /** The questions a filter finds — or, `after` a line, the older ones under it. */
  function load(next: ActivityFilter, after: AskedLine | null = null) {
    setFilter(next)
    start(async () => {
      try {
        const r = await loadConnectorActivity(next, after && { at: after.at, id: after.id })
        if (!r.ok) return flash(r.reason)
        setPage(had => ({ more: r.more, lines: after ? [...had.lines, ...r.lines] : r.lines }))
      } catch {
        flash('The questions could not be read. Try again.')
      }
    })
  }

  function open(next: Tab) {
    go(next)
    // The page itself may be minutes old by now.
    if (next === 'activity' && tab !== 'activity') load(filter)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      flash('Link copied')
    } catch {
      flash('Select the link and copy it.')
    }
  }

  return (
    <>
      <StatCards label="AI Connector">
        <StatCard label="Connected" value={connected} note={`of ${people.filter(p => p.allowed).length} allowed`} icon="check" tone="primary" />
        <StatCard label="Questions today" value={sum(p => p.asked_today)} icon="chart" />
        <StatCard label="Questions, 7 days" value={sum(p => p.asked_week)} icon="chart" />
        <StatCard label="No answer, 7 days" value={unanswered} icon="alert" tone={unanswered ? 'alert' : 'default'} />
      </StatCards>

      <div className={s.link}>
        <span className={s.linkLabel}>Connector link</span>
        <code className={s.address}>{address}</code>
        <button type="button" className={btn('outline')} onClick={copy}>Copy</button>
      </div>

      <Tabs
        label="AI Connector"
        active={tab}
        onSelect={key => open(key as Tab)}
        items={[{ key: 'people', label: 'People', count: people.filter(p => p.allowed).length }, { key: 'permission', label: 'Permission' }, { key: 'activity', label: 'Activity' }, { key: 'tools', label: 'Tools', count: tools.filter(t => t.on).length }]}
      />
      {tab === 'people' ? (
        <PeopleTab
          people={people} tools={tools} canEdit={canEdit}
          onActivity={id => { go('activity'); load({ ...EVERYTHING, person: id }) }}
          onTools={id => { setToolsOf(id); go('tools') }}
          onPermission={id => { setPermissionOf(id); go('permission') }}
        />
      ) : null}
      {tab === 'permission' ? <PermissionTab people={people} tools={tools} main={mayChange} onMain={on => mainSwitch.put(['main'], on ? 'on' : 'off')} person={permissionOf} canEdit={canEdit} onPerson={setPermissionOf} /> : null}
      {tab === 'activity' ? <ActivityTab people={people} page={page} filter={filter} loading={loading} onLoad={load} /> : null}
      {tab === 'tools' ? <ToolsTab people={people} tools={tools} without={without} person={toolsOf} canEdit={canEdit} onPerson={setToolsOf} onTurn={(name, on) => toolSwitch.put([name], on ? 'on' : 'off')} /> : null}
    </>
  )
}
