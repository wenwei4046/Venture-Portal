/** How much a person's AI may do on a page (2026-12-26). Off and Read are the page's own; the other two change something. Pure. */
export type Level = 'normal' | 'high'
export type PageLevel = 'off' | 'read' | Level

/** Does what a page was given let a change through that asks for this much? */
export const covers = (given: PageLevel | undefined, asks: Level): boolean => given === 'high' || (given === 'normal' && asks === 'normal')
