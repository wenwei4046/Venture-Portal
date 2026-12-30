// A folder from the disk (2026-12-31 — the user, of the Library: "like google drive"): let go on the page, or picked. What is in
// it is read here in the browser, as it stands there, folders in folders — what goes up is asked for elsewhere (useLibrary.ts).

/** One folder on its way in: the names down to it, itself last, and the files of its own. */
export interface DiskDir { way: string[]; files: File[] }
/** What was let go, or picked: files by themselves, and folders — each after the one it stands in. */
export interface Disk { files: File[]; dirs: DiskDir[] }

/** What a computer keeps in a folder for itself: hidden files, a preview's cache, what Office writes beside an open file. */
const isJunk = (name: string) => /^(\.|~\$)/.test(name) || /^(thumbs\.db|desktop\.ini|__macosx|icon\r)$/i.test(name)
/** A folder's name as the Library keeps one: 60 characters (mkt_lib_folders). */
export const dirName = (name: string) => name.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Folder'
/** Two names are one folder's, however they are written. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export const wayKey = (way: readonly string[]) => JSON.stringify(way).toLowerCase()

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare
const byWay = (a: DiskDir, b: DiskDir) => {
  for (let i = 0; i < a.way.length && i < b.way.length; i++) {
    const c = byName(a.way[i], b.way[i]) || (a.way[i] < b.way[i] ? -1 : a.way[i] > b.way[i] ? 1 : 0)
    if (c) return c
  }
  return a.way.length - b.way.length
}

/** As the Library names them, by their names, each after the one it stands in; two that are one by then are one. */
function tidy({ files, dirs }: Disk): Disk {
  const by = new Map<string, DiskDir>()
  const put = (way: string[], own: readonly File[]) => {
    if (way.length > 1) put(way.slice(0, -1), [])
    const key = wayKey(way)
    const there = by.get(key)
    if (there) there.files.push(...own)
    else by.set(key, { way: way.length > 1 ? [...by.get(wayKey(way.slice(0, -1)))!.way, way.at(-1)!] : way, files: [...own] })
  }
  for (const d of dirs) if (!d.way.some(isJunk)) put(d.way.map(dirName), d.files.filter(f => !isJunk(f.name)))
  return { files: files.filter(f => !isJunk(f.name)), dirs: [...by.values()].sort(byWay) }
}

/** What was let go, asked for while it is still in the hand: null where no folder is among it. */
export function entriesOf(held: DataTransfer): FileSystemEntry[] | null {
  const all = [...held.items].flatMap(x => (x.kind === 'file' ? x.webkitGetAsEntry?.() ?? [] : []))
  return all.some(x => x.isDirectory) ? all : null
}

/** Reads what was let go, all the way down. It throws where a folder cannot be read. */
export async function droppedDisk(entries: readonly FileSystemEntry[]): Promise<Disk> {
  const out: Disk = { files: [], dirs: [] }
  const file = (e: FileSystemEntry) => new Promise<File>((yes, no) => (e as FileSystemFileEntry).file(yes, no))
  const inside = async (e: FileSystemEntry) => {
    const reader = (e as FileSystemDirectoryEntry).createReader()
    const all: FileSystemEntry[] = []
    // A hundred at a time, until there are none.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((yes, no) => reader.readEntries(yes, no))
      if (!some.length) return all
      all.push(...some)
    }
  }
  const walk = async (list: readonly FileSystemEntry[], way: string[]) => {
    const own: DiskDir | null = way.length ? { way, files: [] } : null
    if (own) out.dirs.push(own)
    for (const e of list) if (e.isFile && !isJunk(e.name)) (own ?? out).files.push(await file(e))
    for (const e of list) if (e.isDirectory && !isJunk(e.name)) await walk(await inside(e), [...way, e.name])
  }
  await walk(entries, [])
  return tidy(out)
}

/** A folder picked from the browser's own window: its files come in one line, each saying where it stands. */
export function pickedDisk(list: readonly File[]): Disk {
  const dirs = list.flatMap((f): DiskDir[] => {
    const way = f.webkitRelativePath.split('/').slice(0, -1).filter(Boolean)
    return way.length ? [{ way, files: [f] }] : []
  })
  return tidy({ files: list.filter(f => !f.webkitRelativePath.includes('/')), dirs })
}

/** Whether this browser hands over a whole folder — under a finger there is none to pick. */
export const picksFolders = () => typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input') && !window.matchMedia?.('(hover: none)').matches
