import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({
  user: null as null | { name: string },
  mine: { data: { allowed: true } as unknown },
  details: vi.fn(), approve: vi.fn(), deny: vi.fn(),
  redirect: vi.fn((to: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { to }) }),
}))
vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('@/lib/auth', () => ({ getAccountUser: async () => m.user }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ rpc: async () => m.mine, auth: { oauth: { getAuthorizationDetails: m.details, approveAuthorization: m.approve, denyAuthorization: m.deny } } }),
}))
vi.mock('@/components/member/MemberLoginScreen', () => ({
  default: ({ panel }: { panel: { title: string; intro: string; body: React.ReactNode } }) => <div><h1>{panel.title}</h1><p>{panel.intro}</p>{panel.body}</div>,
}))

import Page from './page'

const ID = 'request-12345'
const open = async (id: string | undefined = ID) => render(await Page({ searchParams: Promise.resolve({ authorization_id: id }) }))
const asks = (redirect_uri: string) => ({ data: { authorization_id: ID, redirect_uri, client: { name: 'Claude' }, scope: 'email' }, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  m.user = { name: 'WEI' }
  m.mine = { data: { allowed: true } }
  m.details.mockResolvedValue(asks('https://claude.ai/api/mcp/auth_callback'))
  m.approve.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=1' }, error: null })
  m.deny.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?error=access_denied' }, error: null })
})

describe('/oauth/consent', () => {
  it('sends a stranger to sign in and back here', async () => {
    m.user = null
    await expect(open()).rejects.toMatchObject({ to: `/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${ID}`)}` })
  })

  it.each([['not allowed', { allowed: false }], ['no answer', null]])('refuses an account (%s) before asking anything', async (_, data) => {
    m.mine = { data }
    await open()
    expect(screen.getByText('This account cannot connect an AI agent yet.')).toBeTruthy()
    expect(m.details).not.toHaveBeenCalled()
  })

  it('refuses an app whose key would go anywhere but Claude, whatever it calls itself — allowed before or not', async () => {
    m.details.mockResolvedValue(asks('https://evil.test/cb'))
    await open()
    expect(screen.getByText('This app is not allowed.')).toBeTruthy()
    m.details.mockResolvedValue({ data: { redirect_url: 'https://evil.test/cb?code=1' }, error: null })
    await open()
    expect(m.redirect).not.toHaveBeenCalled()
  })

  it.each([['Allow', 'approve', 'deny'], ['Cancel', 'deny', 'approve']] as const)('%s', async (button, called, not) => {
    await open()
    expect(screen.getByText(/claude\.ai/)).toBeTruthy()
    expect(m.approve).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: button }))
    await waitFor(() => expect(m[called]).toHaveBeenCalledWith(ID, { skipBrowserRedirect: true }))
    expect(m[not]).not.toHaveBeenCalled()
  })
})
