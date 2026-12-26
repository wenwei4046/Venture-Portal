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
