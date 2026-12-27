// The two pages as they were: does the new test fail there?
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { ROOT, swap } from './f1.mjs'
const files = ['src/components/mkt/perf/useDays.ts', 'src/components/mkt/perf/Products.tsx'].map(f => [f, fs.readFileSync(`${ROOT}/${f}`)])
try {
  swap(files[0][0], [['reading.ask(() => onAgain(missing || at.asked.to < addMonths(today, 0)))', 'start(() => onAgain(missing || at.asked.to < addMonths(today, 0)))']])
  swap(files[1][0], [["  const again = useReadAgain(read)\n", "  const [busy, start] = useTransition()\n  const again = { busy, failed: false, ask: (f: () => Promise<void>) => start(f) }\n"], ['useRef, useState, type CSSProperties', 'useRef, useState, useTransition, type CSSProperties'], ['keptDays, useReadAgain, type', 'keptDays, type']])
  try { execFileSync('npx', ['vitest', 'run', '--testTimeout=20000', '--maxWorkers=2', 'src/components/mkt/perf/SocialMedia.test.tsx', 'src/components/mkt/perf/Products.test.tsx', '-t', '"read again, while|when it was read"'], { cwd: ROOT, shell: true, stdio: 'pipe', timeout: 90000 }); console.log('NOTHING FAILED') }
  catch (e) { console.log(String(e.stdout).split('\n').filter(l => /×|Tests |AssertionError|Expected|Received|marketing\/perf/.test(l)).slice(0, 16).join('\n')) }
} finally { for (const [f, b] of files) fs.writeFileSync(`${ROOT}/${f}`, b) }
