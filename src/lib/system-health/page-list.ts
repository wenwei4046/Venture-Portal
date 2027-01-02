/**
 * Which page is slow, and which breaks in the browser (`.claude/rules/portal-wide/system-health.md` › THE PAGES). pages.ts counts once an
 * hour what people's own browsers wrote down as they opened them, and the watch keeps it as it keeps a job's: one job, `pages`, whose steps
 * are the pages.
 */
export const PAGES = 'pages'
/** All of them together: the first step there is. */
export const EVERY_PAGE = 'every-page'

/** Its last so many openings are what a page is judged by, so that a repair shows the same day; of fewer than `ENOUGH` nothing is said. */
export const LATEST = 20
export const ENOUGH = 10
/** And all of them together by their last so many, of half as many at the least. */
export const LATEST_OF_ALL = 100
/** Slow, for one opening: from a press; and for the first page of a window, which brings the whole app with it. */
export const SLOW_MS = 3_000
export const SLOW_FIRST_MS = 6_000
/** Broken off so often within a day, and it is broken: for two people, or every other time it is opened. One browser may do it to itself. */
export const CRASHES = 3
