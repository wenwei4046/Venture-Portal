import { extOf, zipNames, type LibFile } from '@/lib/marketing/library'
import { fileRoute } from '@/lib/storage/browser'
import { createZip } from '@/lib/zip-store'

/** A file and the folders it stands in, inside the ZIP. */
export type ZipFile = LibFile & { in?: readonly string[] }

function saveAs(href: string, name: string) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
}

/** One file, under its name. */
export function saveFile(f: Pick<LibFile, 'name' | 'path'>) {
  if (!f.path) return
  const ext = extOf(f.path).toLowerCase()
  const name = f.name.toLowerCase().endsWith(`.${ext}`) ? f.name : `${f.name}.${ext}`
  saveAs(fileRoute('marketing', f.path, name), name)
}

/**
 * Files in one ZIP, made here in the browser (⑥-1 — a ZIP made by a function stops at 4.5 MB) and saved as
 * `<name>.zip`. Each file is fetched afresh from its own link: R2 answers a link loaded before without its CORS
 * headers, and the browser would hand that copy on (the screenshot annotator's way, components/it-requests). Its body
 * stays the Blob it came as and goes into the ZIP stored, not squeezed (photos and videos are compressed already), so
 * the page never holds the folder in its memory (lib/zip-store). `step` hears each file in. A link has no bytes to put in.
 */
export async function saveZip(files: readonly ZipFile[], name: string, step: (done: number, all: number) => void): Promise<void> {
  const zip = createZip()
  const all = files.filter(f => f.path)
  const names = zipNames(all)
  for (const [i, f] of all.entries()) {
    const r = await fetch(fileRoute('marketing', f.path!), { cache: 'no-store' })
    if (!r.ok) throw new Error(`${f.name}: HTTP ${r.status}`)
    await zip.add(names[i], await r.blob(), new Date(f.at || Date.now()))
    step(i + 1, all.length)
  }
  const url = URL.createObjectURL(zip.finish())
  saveAs(url, `${name}.zip`)
  // The download has its own copy once it starts.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
