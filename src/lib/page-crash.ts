import { isStaleAppError } from '@/components/member/app/shell/pull-refresh'
import { logPageCrash } from './page-view'

/**
 * What ends on the error page too, and is no fault of the page's: a button's answer that did not come — the network, a time-out on the way, a
 * file too large —, and a window older than the version that is live, whose pieces and actions are not there any more.
 */
const ON_THE_WAY = /failed to fetch|load failed|network ?error|(network|internet) connection|request timed out|unexpected response was received/i
const notThePage = (error: Error) => error.name === 'ChunkLoadError' || ON_THE_WAY.test(error.message) || isStaleAppError(error)

/**
 * An error page has come up (2027-01-02, System Health › Problems): the console says what broke, and it is written down that this page broke
 * in the browser. What broke on the server comes with its number, and has been told there (src/instrumentation.ts).
 */
export function pageBroke(error: Error & { digest?: string }): void {
  console.error('[page did not open]', error)
  if (!error.digest && !notThePage(error)) logPageCrash(window.location.pathname, /^\w{1,40}$/.test(error.name) ? error.name : 'Error')
}
