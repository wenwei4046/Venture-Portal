// The watch's own push identity: made here, put straight into the Worker's secrets, and never shown or written down. Only the
// public half is printed: it goes into Vercel as NEXT_PUBLIC_WATCH_PUSH_KEY.
//
//   cd watch && npx wrangler login && npm run keys
//
// Lost or leaked, run it again: the new public half into Vercel, a deploy, and each phone signs itself up afresh the next time
// its app opens. There is nothing to back up.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const b64url = (bytes) => Buffer.from(bytes).toString('base64url')
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publicKey = b64url(await crypto.subtle.exportKey('raw', pair.publicKey))
const { d: privateKey } = await crypto.subtle.exportKey('jwk', pair.privateKey)

// Through stdin: an argument would stand in the process list and the shell's history.
const put = spawnSync(process.execPath, [fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)), 'secret', 'bulk'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  input: JSON.stringify({ WATCH_VAPID_PUBLIC_KEY: publicKey, WATCH_VAPID_PRIVATE_KEY: privateKey }),
  stdio: ['pipe', 'inherit', 'inherit'],
})
if (put.status !== 0) {
  console.error('\nThe keys were NOT set (see above), and are gone. Run it again.')
  process.exit(1)
}
console.log(`\nNEXT_PUBLIC_WATCH_PUSH_KEY=${publicKey}`)
