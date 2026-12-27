import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { User } from '@/types'
import { SWITCH_VIEWS } from '@/lib/view-switch'

// EVERY VIEW SWITCHER LISTS EVERY VIEW (2026-10-27 — the user, the Principal's top-bar menu beside Marketing's, which had
// no Lead View and the browser's own list: "marketing 的这个 dropdown 就照它的那个设计风格 … 它有显示到全部的 view 能够选"):
// the portal's bars — HR's, Finance's and the Principal's, Marketing's, the phone's — draw the same switch: the words,
// the soft menu (the picked row peach with a ✓), every view.

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/marketing' }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signOut: vi.fn() } }) }))
vi.mock('./view-as-actions', () => ({ setViewAs: vi.fn() }))
vi.mock('./ViewAsPersonPicker', () => ({ default: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="View as a person" /> : null) }))
vi.mock('@/components/me/MeDesktop', () => ({ MeDesktop: () => null }))
vi.mock('./MemoBell', () => ({ default: () => null }))

import HrTopBar from './HrTopBar'
import PortalViewSwitcher from './PortalViewSwitcher'
import { DropHost } from '@/components/mkt/frame/Drop'
import MktViewName from '@/components/mkt/shell/MktViewName'
import { setViewAs } from './view-as-actions'

const principal = (over: Partial<User> = {}): User =>
  ({ id: 'p1', email: 'principal@venture.my', name: 'Principal', role: 'principal', permissions: [], actions: {}, closed: [], is_active: true, canSwitchView: true, ...over }) as unknown as User

const LABELS = SWITCH_VIEWS.map(v => v.label)

afterEach(cleanup)

const select = () => screen.getByLabelText('View portal as role') as HTMLSelectElement
const options = () => Array.from(select().options).map(o => o.text)
/** The soft menu, as a press opens it. */
const menu = () => {
  fireEvent.mouseDown(select(), { button: 0 })
  return screen.getByRole('listbox')
}

describe('the view switch on every portal bar', () => {
  it('HR’s, Finance’s and the Principal’s bar: every view, in the soft menu, the one drawn picked', () => {
    render(<HrTopBar user={principal()} viewLabel="Principal view" />)
    expect(options()).toEqual(LABELS)
    const list = menu()
    expect(within(list).getAllByRole('option').map(o => o.textContent)).toEqual(LABELS.map(l => `${l}✓`))
    expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('Principal')
  })

  // 2026-12-26 — Marketing View v2: the view's name over the menu is the switch, its list the frame's one list.
  it('Marketing’s menu: every view under the view’s name, Lead View too, and View as a person', () => {
    render(<DropHost><MktViewName user={principal({ role: 'marketing' as User['role'] })} /></DropHost>)
    const name = screen.getByRole('button', { name: 'Venture Marketing' })
    fireEvent.click(name)
    const list = screen.getByRole('listbox', { name: 'Change view' })
    expect(within(list).getAllByRole('option').map(o => o.textContent)).toEqual([
      'Venture Principal', 'Venture Finance', 'Venture HR', 'Venture Marketing', 'Venture Revenue', 'Venture Lead', 'View as a person',
    ])
    expect(within(list).getAllByRole('option')).toHaveLength(SWITCH_VIEWS.length)
    expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('Venture Marketing')
    fireEvent.click(within(list).getByRole('option', { name: 'View as a person' }))
    expect(screen.getByRole('dialog', { name: 'View as a person' })).toBeInTheDocument()
    fireEvent.click(name)
    fireEvent.click(screen.getByRole('option', { name: 'Venture Lead' }))
    expect(vi.mocked(setViewAs).mock.lastCall?.[0].get('role')).toBe('lead')
  })

  it('the phone’s bar: every view, and the person drawn while viewing as somebody', () => {
    render(<PortalViewSwitcher value="finance" viewingAs="ONG MEI SHUANG" />)
    expect(options()).toEqual(['Viewing as ONG MEI SHUANG', ...LABELS])
    expect(within(menu()).getByRole('option', { selected: true })).toHaveTextContent('Viewing as ONG MEI SHUANG')
  })

  it('View as a person… opens the picker and keeps the view drawn', () => {
    render(<HrTopBar user={principal({ role: 'hr' })} />)
    fireEvent.mouseDown(within(menu()).getByRole('option', { name: /^View as a person…/ }))
    expect(screen.getByRole('dialog', { name: 'View as a person' })).toBeInTheDocument()
    expect(select().value).toBe('hr')
  })

  it('is not there for an account that may not switch', () => {
    render(<DropHost><MktViewName user={principal({ canSwitchView: false })} /></DropHost>)
    expect(screen.getByText('Venture Marketing').closest('button')).toBeNull()
  })

  // 2026-11-11 — Change view: a Marketing login the CRM was opened to (CRM · View in People › Permissions).
  it('offers Marketing and the CRM to a Marketing login with the cross-team permission', () => {
    render(<DropHost><MktViewName user={principal({ canSwitchView: false, permissions: ['marketing', 'member_crm'], actions: { 'marketing.view': 'all', 'crm.view': 'all' } } as Partial<User>)} /></DropHost>)
    fireEvent.click(screen.getByRole('button', { name: 'Venture Marketing' }))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Venture Marketing', 'Venture CRM'])
  })
})
