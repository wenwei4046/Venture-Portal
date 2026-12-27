// Where somebody who has to sign in first goes back to (Loo, 28 Dec 2026, of Marketing: "从 /marketing 被带去 login，登入后去了 /dashboard，应该回到原本那页").
// A page of Marketing's, and nothing else: the address comes from outside, so it is read as an address, and only one that stays under /marketing on
// this very portal is taken. The phone apps and the AI connector have lists of their own (app/(auth)/login/page.tsx). Pure.

const HERE = 'https://portal.invalid'
/** Longer than any page of ours. */
const MOST = 500

/** `?next=` of the sign-in, where it is one of Marketing's pages: as the browser reads it, so `/marketing/../payments` is /payments, and no. */
export function marketingReturn(next: string | null | undefined): string | null {
  if (!next || next.length > MOST || !next.startsWith('/marketing')) return null
  try {
    const to = new URL(next, HERE)
    return to.origin === HERE && /^\/marketing(\/|$)/.test(to.pathname) ? `${to.pathname}${to.search}${to.hash}` : null
  } catch {
    return null
  }
}

/** The sign-in, for whoever opened that page without being signed in. */
export function loginFrom(at: string): string {
  const back = marketingReturn(at)
  return back ? `/login?next=${encodeURIComponent(back)}` : '/login'
}
