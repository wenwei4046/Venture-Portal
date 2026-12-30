import { describe, expect, it } from 'vitest'
import { droppedDisk, entriesOf, pickedDisk, type Disk } from './disk'

// 2026-12-31 — a folder from the disk (the user, of the Library: "like google drive"): read as it stands there, folders in
// folders, less what a computer keeps in one for itself.

type Made = string | { [name: string]: readonly Made[] }
/** A thing on the disk, as the browser hands it over; a folder tells what is in it `most` at a time. */
const entry = (x: Made, most = 100): FileSystemEntry => {
  if (typeof x === 'string') return { name: x, isFile: true, isDirectory: false, file: (yes: (f: File) => void) => yes(new File(['x'], x)) } as unknown as FileSystemEntry
  const [[name, all]] = Object.entries(x)
  return {
    name, isFile: false, isDirectory: true,
    createReader: () => {
      const left = all.map(y => entry(y, most))
      return { readEntries: (yes: (l: FileSystemEntry[]) => void) => yes(left.splice(0, most)) }
    },
  } as unknown as FileSystemEntry
}
const said = (d: Disk) => ({ files: d.files.map(f => f.name), dirs: d.dirs.map(x => [x.way.join(' / '), ...x.files.map(f => f.name)]) })
const picked = (path: string) => Object.defineProperty(new File(['x'], path.split('/').at(-1)!), 'webkitRelativePath', { value: path })

describe('a folder from the disk', () => {
  it('let go on the page: each folder after the one it stands in, by their names, with the files of its own', async () => {
    const disk = await droppedDisk([entry({ 'Sofa 2026': ['Brief.pdf', { 'Shoot 10': ['b.jpg'] }, { 'Shoot 2': ['a.jpg', { Raw: ['c.cr3'] }] }, { Empty: [] }] }), entry('Loose.png')])
    expect(said(disk)).toEqual({
      files: ['Loose.png'],
      dirs: [['Sofa 2026', 'Brief.pdf'], ['Sofa 2026 / Empty'], ['Sofa 2026 / Shoot 2', 'a.jpg'], ['Sofa 2026 / Shoot 2 / Raw', 'c.cr3'], ['Sofa 2026 / Shoot 10', 'b.jpg']],
    })
  })

  it('a folder of thousands is asked until it has told all of it', async () => {
    const disk = await droppedDisk([entry({ Raw: Array.from({ length: 1234 }, (_, i) => `${i}.jpg`) })])
    expect(disk.dirs[0].files).toHaveLength(1234)
  })

  it('what a computer keeps there for itself stays behind', async () => {
    const disk = await droppedDisk([entry({ Photos: ['.DS_Store', 'Thumbs.db', 'desktop.ini', '~$Price list.xlsx', 'Price list.xlsx', { '.git': ['HEAD'] }, { __MACOSX: ['x'] }] })])
    expect(said(disk).dirs).toEqual([['Photos', 'Price list.xlsx']])
  })

  it('its name as the Library keeps one: sixty characters, no blanks beside each other; two that are one by then are one', async () => {
    const long = 'x'.repeat(70)
    const disk = await droppedDisk([entry({ '  Ads   & posters ': ['a.png'] }), entry({ 'ads & Posters': ['b.png', { [long]: ['c.png'] }, { [`${long}y`]: ['d.png'] }] })])
    expect(said(disk).dirs).toEqual([['Ads & posters', 'a.png', 'b.png'], [`Ads & posters / ${'x'.repeat(60)}`, 'c.png', 'd.png']])
  })

  it('one that cannot be read is said, not left out', async () => {
    const shut = { name: 'Shut', isFile: false, isDirectory: true, createReader: () => ({ readEntries: (_: unknown, no: (e: Error) => void) => no(new Error('NotReadable')) }) } as unknown as FileSystemEntry
    await expect(droppedDisk([entry({ Open: ['a.png'] }), shut])).rejects.toThrow('NotReadable')
  })

  it('picked in the browser’s own window, its files say where they stand', () => {
    const disk = pickedDisk(['Sofa/Makoto/Clay/1.jpg', 'Sofa/Makoto/Clay/2.jpg', 'Sofa/.DS_Store', 'Sofa/Brief.pdf'].map(picked))
    expect(said(disk)).toEqual({ files: [], dirs: [['Sofa', 'Brief.pdf'], ['Sofa / Makoto'], ['Sofa / Makoto / Clay', '1.jpg', '2.jpg']] })
  })

  it('files alone are no folder', () => {
    const held = (list: FileSystemEntry[]) => ({ items: list.map(e => ({ kind: 'file', webkitGetAsEntry: () => e })) }) as unknown as DataTransfer
    expect(entriesOf(held([entry('a.png'), entry('b.png')]))).toBeNull()
    expect(entriesOf(held([entry('a.png'), entry({ Photos: [] })]))).toHaveLength(2)
    expect(entriesOf({ items: [{ kind: 'string' }] } as unknown as DataTransfer)).toBeNull()
  })
})
