import { act } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { vi } from 'vitest'

/**
 * A page drawn by the server at one moment and taken over by the browser a little later. Answers what the server wrote, and
 * whatever React could not take over: then it throws the page away and draws it again (error #418 on production, 2026-12-26 —
 * the server's "49 s ago" against the browser's "50 s ago").
 */
export async function hydratesLater(ui: React.ReactElement, at: string, seconds: number): Promise<{ html: string; broken: string[] }> {
  vi.useFakeTimers({ now: new Date(at), toFake: ['Date'] })
  const page = document.createElement('div'), broken: string[] = []
  document.body.append(page)
  try {
    page.innerHTML = renderToString(ui)
    const html = page.textContent ?? ''
    vi.setSystemTime(Date.now() + seconds * 1000)
    const root = await act(async () => hydrateRoot(page, ui, { onRecoverableError: e => broken.push(String(e instanceof Error ? e.message : e).split('\n')[0]) }))
    await act(async () => root.unmount())
    return { html, broken }
  } finally { page.remove(); vi.useRealTimers() }
}
