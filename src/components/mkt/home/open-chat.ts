'use client'

// The team's chat asked for from elsewhere — the bell's line of one's name in it, the buddy that brings it (Marketing View v3, 27 Dec 2026):
// the Home that is on the screen opens it, or its address leads there (lib/marketing/talk.ts › talkPage).

type Host = (to: string) => void
let host: Host | null = null

export function hostChat(f: Host): () => void {
  host = f
  return () => { if (host === f) host = null }
}
/** Opened where one is; false: no Home is on the screen. */
export function openChat(to: string): boolean {
  host?.(to)
  return !!host
}
