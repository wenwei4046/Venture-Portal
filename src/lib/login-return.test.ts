import { describe, expect, it } from 'vitest'
import { loginFrom, marketingReturn } from './login-return'

// Loo, 28 Dec 2026 (B13): whoever opens a page of Marketing's without being signed in comes back to it. The address is given from outside: nothing
// leads off the portal, nor to another part of it.
describe('the way back after the sign-in', () => {
  it('a page of Marketing’s, whole: what it was opened with, and where on it', () => {
    for (const at of ['/marketing', '/marketing/', '/marketing/projects/TSK-CAR-2612-004', '/marketing/billing?co=CAR&month=2026-12', '/marketing/projects/TSK-CAR-2612-004-S1#now']) {
      expect([marketingReturn(at), decodeURIComponent(loginFrom(at))]).toEqual([at, `/login?next=${at}`])
    }
    expect(loginFrom('/marketing/projects?q=a&b=1')).toBe('/login?next=%2Fmarketing%2Fprojects%3Fq%3Da%26b%3D1')
  })
  it('nothing else: another part, another place, or an address made to look like one', () => {
    for (const at of ['', '/', '/payments', '/dashboard', '/marketings', '/marketing-x', '/marketing/../payments', '/marketing/%2e%2e/payments', '/marketing/a/../../hr-costing', '//evil.example/marketing', 'https://evil.example/marketing',
      'javascript:alert(1)', '/\\evil.example/marketing', ' /marketing', `/marketing/${'a'.repeat(500)}`, null, undefined]) {
      expect(marketingReturn(at)).toBeNull()
      expect(loginFrom(at ?? '')).toBe('/login')
    }
  })
  it('what comes out never leaves the portal, whatever stands behind /marketing', () => {
    for (const at of ['/marketing//evil.example', '/marketing/\\evil.example', '/marketing?next=https://evil.example', '/marketing#//evil.example', '/marketing\t//evil.example', '/marketing/%5cevil.example']) {
      const back = marketingReturn(at)
      if (back !== null) expect([new URL(back, 'https://portal.test').origin, new URL(back, 'https://portal.test').pathname.startsWith('/marketing')]).toEqual(['https://portal.test', true])
    }
  })
})
