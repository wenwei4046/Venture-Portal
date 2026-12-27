// node app.mjs build|start <worktree> [port] — the app as production builds it, over the stand-in for its database (stand.mjs) and nothing else.
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
const [asked, wt, port = '3165'] = process.argv.slice(2)
const what = asked === 'next-build' ? 'build' : asked
// The types are GitHub's to check (pace.md): the config says so for the length of this build, and is put back as it was.
const cfg = wt + '/next.config.ts', was = what === 'build' ? fs.readFileSync(cfg) : null
if (was) fs.writeFileSync(cfg, was.toString().replace("tsconfigPath: 'tsconfig.build.json',", "tsconfigPath: 'tsconfig.build.json', ignoreBuildErrors: true,"))
const putBack = () => { if (was) fs.writeFileSync(cfg, was) }
const here = 'C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/a/r2-speed/px'
const none = Object.fromEntries(['NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BUCKET', 'META_SYSTEM_USER_TOKEN', 'CRON_SECRET', 'ERP_SYNC_SECRET', 'ANTHROPIC_API_KEY', 'CONTS_ERP_KEY', 'CONTS_ERP_API', 'META_APP_SECRET', 'META_APP_ID', 'SLACK_WEBHOOK_URL'].map(k => [k, '']))
const env = {
  ...process.env, ...none,
  NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:8165',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_sample',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_sample',
  NEXT_TELEMETRY_DISABLED: '1',
  GUARD_ALSO: what === 'build' ? 'fonts.googleapis.com,fonts.gstatic.com' : '',
  NODE_OPTIONS: `--require=${path.posix.normalize(here)}/guard.cjs${what === 'build' ? ' --max-old-space-size=6500' : ''}`,
}
const c = spawn(process.execPath, ['node_modules/next/dist/bin/next', what, ...(what === 'start' ? ['-p', port] : [])], { cwd: wt, env, stdio: 'inherit' })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { putBack(); c.kill() })
c.on('exit', code => { putBack(); process.exit(code ?? 1) })
