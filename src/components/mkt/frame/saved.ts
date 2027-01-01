// The original of a picture (its address in the bucket, `fileRoute`): opened beside the page, or saved under its own name — what
// the browser's own list did for it until this page's took its place.

/** Said by what shows a file: a right click on it opens and saves the original. */
export const original = (href: string, name: string) => ({ 'data-original': href, 'data-original-name': name })
export function originalAt(el: Element) {
  const { original: href, originalName: name = '' } = el.closest<HTMLElement>('[data-original]')?.dataset ?? {}
  return href ? { href, name } : null
}
/** Where it is saved from. */
export const savedAs = (file: string, name: string) => `${file}${file.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`
export const openFile = (file: string) => { window.open(file, '_blank', 'noopener') }
export function saveFile(file: string, name: string) {
  const a = document.createElement('a')
  a.href = savedAs(file, name)
  a.download = name
  a.click()
}
/** A picture the page made itself, saved under this name: on a phone through its share sheet, which is the way into its photos; on a computer downloaded. */
export async function savePicture(jpg: Blob, name: string) {
  const file = new File([jpg], name, { type: jpg.type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    // Closed without a choice: nothing is saved, and nothing was wrong. Refused, for the press was too long ago by then: downloaded after all.
    const over = await navigator.share({ files: [file] }).then(() => true, e => (e as Error)?.name === 'AbortError')
    if (over) return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
