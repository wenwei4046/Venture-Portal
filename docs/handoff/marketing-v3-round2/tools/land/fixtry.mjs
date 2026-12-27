import fs from 'node:fs'
const f = 'C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/land/lib-try2.mjs'
const s = fs.readFileSync(f, 'utf8')
const from = s.indexOf('const item = name =>'), to = s.indexOf('\ntry {\n', from)
const line = "const item = name => page.locator('[role^=\"menuitem\"], [role=\"option\"]').filter({ hasText: typeof name === 'string' ? new RegExp(`^\\\\s*${name}\\\\s*$`) : name })"
fs.writeFileSync(f, s.slice(0, from) + line + s.slice(to))
