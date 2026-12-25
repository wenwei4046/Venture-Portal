import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'

/**
 * What each page READS under the reader's own session (2026-12-24, the AI connector per page): from its page.tsx down
 * through what it uses — declaration by declaration, so a file of twenty readers gives a page only the ones it names.
 * The other scan (scan-reads.ts) goes up, from a read to its gates; this one goes down, from a page to its reads.
 *
 * Left out: the service role's reads, storage, and any Server Action that writes (what it reads is for its own check).
 */
export interface PageReads { tables: Set<string>; rpcs: Set<string> }

interface Decl { uses: Set<string>; tables: Set<string>; rpcs: Set<string>; writes: boolean }
interface File { decls: Map<string, Decl>; imports: Map<string, { from: string; name: string }>; reexports: Map<string, { from: string; name: string }>; stars: string[]; server: boolean }

const WRITE_OPS = new Set(['insert', 'update', 'upsert', 'delete'])
const WRITE_GATE = /^require\w*On$/

/** Who is signed in is every page's question, not what a page shows; and AI Connector lists every tool, report and table by name, and reads none of them (2026-12-26). */
const NOT_FOLLOWED = /^src\/lib\/(auth\.ts|supabase\/|mcp\/)/

export function pageReads(pages: readonly string[], functions: ReadonlySet<string>, root: string = process.cwd()): Map<string, PageReads> {
  const rel = (p: string) => relative(root, p).replace(/\\/g, '/')
  const moduleOf = (from: string, spec: string): string | null => {
    const base = spec.startsWith('@/') ? join(root, 'src', spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(join(root, from)), spec) : null
    if (!base) return null
    for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) if (/\.tsx?$/.test(c) && existsSync(c)) return rel(c)
    return null
  }
  const textOf = (n: ts.Node | undefined): string | null => {
    while (n && (ts.isAsExpression(n) || ts.isParenthesizedExpression(n))) n = n.expression
    return n && ts.isStringLiteralLike(n) ? n.text : null
  }

  const files = new Map<string, File>()
  const read = (file: string): File => {
    const had = files.get(file)
    if (had) return had
    const sf = ts.createSourceFile(file, readFileSync(join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const out: File = { decls: new Map(), imports: new Map(), reexports: new Map(), stars: [], server: /^\s*(?:(?:\/\/.*|\/\*[\s\S]*?\*\/)\s*)*['"]use server['"]/.test(sf.text) }
    files.set(file, out)

    const look = (name: string, node: ts.Node) => {
      const d: Decl = out.decls.get(name) ?? { uses: new Set(), tables: new Set(), rpcs: new Set(), writes: false }
      out.decls.set(name, d)
      const visit = (n: ts.Node) => {
        if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n)) return
        if (ts.isIdentifier(n)) d.uses.add(n.text)
        // A function by its name wherever it is written: modules call theirs through a helper (`call('att_month', …)`).
        if (ts.isStringLiteralLike(n) && functions.has(n.text)) d.rpcs.add(n.text)
        if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
          // A relation a select() embeds — `*, companies(name)`, `owner:users!fk(name)`; names that are no table drop out later.
          for (const m of n.text.matchAll(/(?:^|[\s,(:])([a-z_][a-z_0-9]*)(?:![a-z_0-9]+)?\s*\(/g)) d.tables.add(m[1])
        }
        if (ts.isCallExpression(n)) {
          if (ts.isIdentifier(n.expression) && WRITE_GATE.test(n.expression.text)) d.writes = true
          if (ts.isPropertyAccessExpression(n.expression)) {
            const op = n.expression.name.text
            const arg = textOf(n.arguments[0])
            const storage = ts.isPropertyAccessExpression(n.expression.expression) && n.expression.expression.name.text === 'storage'
            if (op === 'from' && arg && !storage) {
              d.tables.add(arg)
              if (ts.isPropertyAccessExpression(n.parent) && WRITE_OPS.has(n.parent.name.text)) d.writes = true
            }
          }
        }
        ts.forEachChild(n, visit)
      }
      visit(node)
    }

    for (const st of sf.statements) {
      if (ts.isImportDeclaration(st)) {
        const from = moduleOf(file, (st.moduleSpecifier as ts.StringLiteral).text)
        const clause = st.importClause
        if (!from || !clause || clause.isTypeOnly) continue
        if (clause.name) out.imports.set(clause.name.text, { from, name: 'default' })
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          for (const el of clause.namedBindings.elements) if (!el.isTypeOnly) out.imports.set(el.name.text, { from, name: (el.propertyName ?? el.name).text })
        } else if (clause.namedBindings) out.imports.set(clause.namedBindings.name.text, { from, name: '*' })
      } else if (ts.isExportDeclaration(st) && st.moduleSpecifier && !st.isTypeOnly) {
        const from = moduleOf(file, (st.moduleSpecifier as ts.StringLiteral).text)
        if (!from) continue
        if (!st.exportClause) out.stars.push(from)
        else if (ts.isNamedExports(st.exportClause)) for (const el of st.exportClause.elements) out.reexports.set(el.name.text, { from, name: (el.propertyName ?? el.name).text })
      } else if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && (st.name || st.modifiers)) {
        const isDefault = st.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)
        if (st.name) look(st.name.text, st)
        if (isDefault) {
          if (st.name) out.decls.set('default', out.decls.get(st.name.text)!)
          else look('default', st)
        }
      } else if (ts.isVariableStatement(st)) {
        for (const v of st.declarationList.declarations) if (ts.isIdentifier(v.name)) look(v.name.text, v)
      } else if (ts.isExportAssignment(st)) look('default', st)
    }
    return out
  }

  const down = (file: string, name: string, seen: Set<string>, found: PageReads) => {
    const key = `${file}#${name}`
    if (seen.has(key) || NOT_FOLLOWED.test(file)) return
    seen.add(key)
    const f = read(file)
    if (name === '*') {
      for (const n of [...f.decls.keys(), ...f.reexports.keys()]) down(file, n, seen, found)
      return
    }
    const re = f.reexports.get(name)
    if (re) return down(re.from, re.name, seen, found)
    const d = f.decls.get(name)
    if (!d) {
      const imported = f.imports.get(name)
      if (imported) return down(imported.from, imported.name, seen, found)
      for (const from of f.stars) down(from, name, seen, found)
      return
    }
    if (f.server && d.writes) return
    if (!d.uses.has('adminClient')) {
      d.tables.forEach(t => found.tables.add(t))
      d.rpcs.forEach(r => found.rpcs.add(r))
    }
    for (const u of d.uses) {
      const imp = f.imports.get(u)
      if (imp) down(imp.from, imp.name, seen, found)
      else if (u !== name && f.decls.has(u)) down(file, u, seen, found)
    }
  }

  return new Map(pages.map(file => {
    const found: PageReads = { tables: new Set(), rpcs: new Set() }
    down(file, 'default', new Set(), found)
    return [file, found]
  }))
}
