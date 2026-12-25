import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

/**
 * What a server file pulls in that only a browser can run (2026-12-25). A tool of the AI connector runs a page's reader
 * inside a route handler: a module of hooks there stops the build, and a function out of a 'use client' file is no
 * function at all on the server. Vitest runs both without a word, so the imports are walked here.
 */
const ROOT = process.cwd()
const HOOKS = /import\s+(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]react['"]/g
const CLIENT_ONLY = /^(useState|useEffect|useLayoutEffect|useInsertionEffect|useReducer|useRef|useTransition|useDeferredValue|useSyncExternalStore|useImperativeHandle|useOptimistic|useActionState|createContext|useContext|Component|PureComponent)$/
const IMPORTS = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*(?:\/\*[^*]*\*\/\s*)?['"]([^'"]+)['"]\s*\)(?!\s*\.\s*[A-Z])/g

function fileOf(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(ROOT, 'src', spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null
  if (!base) return null
  return [base, ...['.ts', '.tsx', '.js', '/index.ts', '/index.tsx'].map(e => base + e)].find(f => existsSync(f) && statSync(f).isFile()) ?? null
}

/** Its first word, past the comments over it, is 'use client'. */
function isClient(source: string): boolean {
  let rest = source.trimStart()
  while (rest.startsWith('/*') || rest.startsWith('//')) rest = rest.slice(rest.startsWith('/*') ? rest.indexOf('*/') + 2 : rest.indexOf('\n') + 1).trimStart()
  return /^['"]use client['"]/.test(rest)
}

export interface BrowserOnly { file: string; why: string; by: string[] }

/** Every module a browser alone can run, with the way it is reached from `entry`. */
export function browserOnly(entry: string): BrowserOnly[] {
  const start = join(ROOT, entry)
  const came = new Map<string, string | null>([[start, null]])
  const queue = [start]
  const out: BrowserOnly[] = []
  const name = (f: string) => relative(ROOT, f).replace(/\\/g, '/')
  const way = (f: string): string[] => { const by = came.get(f); return by ? [...way(by), name(by)] : [] }
  for (let file = queue.shift(); file; file = queue.shift()) {
    if (!/\.(ts|tsx|js)$/.test(file)) continue
    const source = readFileSync(file, 'utf8')
    if (isClient(source)) {
      out.push({ file: name(file), why: "'use client'", by: way(file) })
      continue
    }
    const hooks = [...source.matchAll(HOOKS)].flatMap(m => m[1].split(',').map(x => x.trim().split(/\s+as\s+/)[0])).filter(x => CLIENT_ONLY.test(x))
    if (hooks.length) out.push({ file: name(file), why: hooks.join(', '), by: way(file) })
    // A Server Action's file is reached by its address, but a reader calls it as the plain function it is on the server.
    for (const m of source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(IMPORTS)) {
      const next = fileOf(file, m[1] ?? m[2])
      if (next && !came.has(next)) { came.set(next, file); queue.push(next) }
    }
  }
  return out
}
