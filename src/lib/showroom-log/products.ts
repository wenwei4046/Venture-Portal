// A product as the showrooms' lists write it — "[2990's] Sofa - Trrbu", "[Mattress] L1201S", "Bedframe" — in the words a page shows:
// its kind, its name, and whose it is where the list says so. Pure: the showroom's link and Performance › Inquiries read it alike.

export type ShownKind = 'Sofa' | 'Mattress' | 'Bed frame' | 'Dining' | 'Other'
export const SHOWN_KINDS: readonly ShownKind[] = ['Sofa', 'Mattress', 'Bed frame', 'Dining', 'Other']

export interface Shown {
  kind: ShownKind
  /** "Trrbu", "L1201S". */
  name: string
  /** "2990's", "Happi Sleep"; '' where the list names only the kind. */
  line: string
}

const kindOf = (s: string): ShownKind | null => {
  const k = s.toLowerCase().replace(/[^a-z]/g, '')
  return k.startsWith('sofa') ? 'Sofa' : k.startsWith('mattress') ? 'Mattress' : k.startsWith('bedframe') ? 'Bed frame' : k.startsWith('dining') ? 'Dining' : null
}

export function shownProduct(said: string): Shown {
  const text = said.trim()
  const m = /^\[([^\]]+)\]\s*(.*)$/.exec(text)
  if (!m) return { kind: kindOf(text) ?? 'Other', name: kindOf(text) === 'Bed frame' ? 'Bed frame' : text, line: '' }
  const [, tag, rest] = m
  const own = kindOf(tag)
  const part = /^([A-Za-z ]+?)\s*-\s*(.+)$/.exec(rest)
  const kind = part ? kindOf(part[1]) : null
  if (own) return { kind: own, name: (kind === own && part![2]) || rest || own, line: '' }
  // Akemi's list names its models alone, and sells mattresses.
  return kind ? { kind, name: part![2], line: tag } : { kind: /akemi/i.test(tag) ? 'Mattress' : 'Other', name: rest || tag, line: tag }
}

/** What somebody typed, as one name of a list: no comma, no bracket. */
export const typedName = (s: string) => s.replace(/[,[\]]/g, ' ').replace(/\s+/g, ' ').trim()

/** One typed under a kind, written so that the reports put it under that kind too: "[Dining] Dining - Marble 6-seater". */
export const typedAs = (kind: ShownKind | null, name: string): string => {
  if (!kind || kind === 'Other') return name
  const k = kind.replace(' ', '').toLowerCase()
  const word = k[0].toUpperCase() + k.slice(1)
  return `[${word}] ${word} - ${name}`
}

/** A name as a showroom's list keeps it: under one of the reports' kinds, written so that they read it there. */
export const listed = (category: string, name: string, line = ''): string => {
  const kind = SHOWN_KINDS.find(k => k === category && k !== 'Other') ?? null
  if (!line || !kind) return line ? `[${line}] ${typedName(name)}` : typedAs(kind, typedName(name))
  return typedAs(kind, typedName(name)).replace(/^\[[^\]]+\]/, `[${line}]`)
}
/** The same product by another name, its brand and kind as they were. */
export const renamed = (was: string, name: string): string => {
  const now = shownProduct(was).name
  return was.endsWith(now) ? was.slice(0, was.length - now.length) + typedName(name) : typedName(name)
}

/** Its name as the showroom's list has it now, else as it was written. */
export const nameIn = (all: readonly { name: string; label?: string }[], n: string): string => all.find(x => same(x.name, n))?.label ?? shownProduct(n).name
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** A cell's names, each as the list writes it: a sheet's "[Mattress] FORTE" is the list's "[Mattress] Forte". */
export const listedIn = (all: readonly { name: string }[], cell: string): string[] => [...new Set(namesIn(cell).map(n => all.find(x => same(x.name, n))?.name ?? n))]

/** The names in a visit's cell, each once. */
export const namesIn = (cell: string | null | undefined): string[] => [...new Set((cell ?? '').split(',').map(x => x.trim()).filter(Boolean))]
