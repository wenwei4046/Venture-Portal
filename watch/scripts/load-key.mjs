// The key that opens health_load() and nothing else (src/load.ts): made here, put straight into the Worker's secrets, and never shown or
// written down. Only its SHA-256 is printed: it goes into the function (supabase/migrations/*_health_load.sql), the one place that checks it.
//
//   cd watch && npx wrangler login && npm run load-key
//
// It makes a new version of the Worker, as every secret does: the owner says yes first. Lost or leaked, run it again and put the new hash
// into the function; until both are there nothing is asked that is answered, and everything else of the watch goes on.
import { createHash, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const key = randomBytes(32).toString('base64url')
// Through stdin: an argument would stand in the process list and the shell's history.
const put = spawnSync(process.execPath, [fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)), 'secret', 'bulk'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  input: JSON.stringify({ WATCH_LOAD_KEY: key }),
  stdio: ['pipe', 'inherit', 'inherit'],
})
if (put.status !== 0) {
  console.error('\nThe key was NOT set (see above), and is gone. Run it again.')
  process.exit(1)
}
console.log(`\nSHA-256 for health_load(): ${createHash('sha256').update(key).digest('hex')}`)
