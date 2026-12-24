// Writes src/lib/mcp/tab-reads.generated.ts again: the tables and reports each tab's pages read, which is what the AI
// connector lets a person's AI ask for (.claude/rules/portal-wide/ai-connector.md). Run after a page reads something new.
import { spawnSync } from 'node:child_process'
const run = spawnSync('npx vitest run src/lib/mcp/tab-reads.test.ts', { shell: true, stdio: 'inherit', env: { ...process.env, AI_PAGES: 'write' } })
process.exit(run.status ?? 1)
