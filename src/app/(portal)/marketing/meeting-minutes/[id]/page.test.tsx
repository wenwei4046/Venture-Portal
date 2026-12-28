import { beforeEach, expect, it, vi } from 'vitest'
import { boardFromRow } from '@/lib/marketing/board'
import { sampleSpaceBoard } from '@/test/mkt-sample-space'

// 2026-12-28 — Loo's live test, his B10: whoever writes minutes and is on nobody's team (a director) is called on them as on everything they do. What the page draws is
// MinutesPage.test.tsx's.

const m = vi.hoisted(() => ({ doc: vi.fn(), board: vi.fn(), picks: vi.fn(), own: vi.fn() }))
const USER = { id: 'login-loo', name: 'LOO WEN WEI', role: 'principal', permissions: ['marketing'], actions: { 'marketing.view': 'all', 'marketing.create': 'all', 'marketing.edit': 'all' } }
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requireAuth: async () => USER, mayActOn: async () => true }))
vi.mock('@/lib/marketing/server', () => ({ readBoard: m.board, readMinutesDoc: m.doc, readMinutesPicks: m.picks, readCampaigns: vi.fn(), readTask: vi.fn() }))
vi.mock('@/lib/marketing/own-name', () => ({ readOwnName: m.own }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) }, notFound: () => { throw new Error('not there') } }))
vi.mock('@/components/mkt/minutes/MinutesPage', () => ({ default: () => null }))

import MarketingMinutesPage from './page'

const NEW = '3f0e6a54-0000-4000-8000-000000000001', LOO = '00000000-0000-4000-8000-0000000000b0'
interface Drawn { me: { id: string; name: string } | null; initial: { names: Record<string, string> } }
const open = async () => ((await MarketingMinutesPage({ params: Promise.resolve({ id: NEW }), searchParams: Promise.resolve({ template: 't1' }) })) as { props: Drawn }).props

beforeEach(() => {
  m.doc.mockResolvedValue(null)
  m.board.mockResolvedValue(boardFromRow({ ...sampleSpaceBoard('Ali'), me: LOO }))
  m.picks.mockResolvedValue([{ id: 't1', name: 'Kickoff', icon: '', version: 1, title: 'Kickoff', people: [], parts: [], crew: [] }])
})

it('new minutes are written by Loo, as he is called; by the login’s name when it could not be asked', async () => {
  m.own.mockResolvedValue({ called: 'Loo', preferred: 'Loo' })
  const now = await open()
  expect([now.me, now.initial.names]).toEqual([{ id: LOO, name: 'Loo' }, { [LOO]: 'Loo' }])
  m.own.mockResolvedValue({ called: null, preferred: null })
  expect((await open()).me).toEqual({ id: LOO, name: 'LOO WEN WEI' })
})
