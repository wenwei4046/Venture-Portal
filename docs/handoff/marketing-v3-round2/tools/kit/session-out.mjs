// Signs one kept session out (scope local: this session only) and empties its file. node session-out.mjs <state.json> <.env.local>
import fs from 'node:fs'
const [file, envFile] = process.argv.slice(2)
const env = Object.fromEntries(fs.readFileSync(envFile, 'utf8').split(/\r?\n/).filter(l => /^[A-Z0-9_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]))
const s = JSON.parse(fs.readFileSync(file, 'utf8'))
const raw = s.cookies.filter(c => /auth-token/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name)).map(c => c.value).join('')
const t = JSON.parse(Buffer.from(decodeURIComponent(raw).replace(/^base64-/, ''), 'base64').toString())
console.log('minutes left:', Math.round((t.expires_at - Date.now() / 1000) / 60), '| account:', (t.user?.email ?? '').replace(/^(.{3}).*@/, '$1…@'))
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
let access = t.access_token
if (t.expires_at < Date.now() / 1000 + 20) {
  const r = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: t.refresh_token }) })
  console.log('renewed first:', r.status); access = (await r.json()).access_token
}
const out = await fetch(`${url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, authorization: `Bearer ${access}` } })
console.log('sign out:', out.status)
const again = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${access}` } })
console.log('the session afterwards:', again.status)
if (out.ok) fs.writeFileSync(file, JSON.stringify({ cookies: [], origins: [] }))
