import type { D1Migration } from '@cloudflare/vitest-plugin'
import type { Env as WatchEnv } from '../src/env'

declare global {
  namespace Cloudflare {
    interface Env extends WatchEnv {
      MIGRATIONS: D1Migration[]
    }
  }
}
