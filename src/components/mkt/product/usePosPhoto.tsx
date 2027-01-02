'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { leftBehind } from '@/lib/marketing/library'
import { isFilm, type Shot } from '@/lib/marketing/stories'
import { fileRoute } from '@/lib/storage/browser'
import type { Tell } from '../campaign/useTell'
import { makeFront } from '../deliveries/make'
import type { DropItem } from '../frame/Drop'
import { srcOf } from './photo'

// The photo a product has in its POS's catalogue (2027-01-02 — Loo: "POS system 是从 Marketing View 这边来 upload 那个 product 的照片 … 以后换照片只能从 Marketing 这边换"): one of this
// computer, one of the Library's, or one its story has already. Whatever it is made of, what is kept is a version of its own (deliveries/make.ts): the POS has it from nowhere
// else, and no change of the story moves it. Pressed on the product's own page and in the list of them all.

/** The Library's window: read the first time it is asked for. */
const Pick = dynamic(() => import('../library/Pick'), { ssr: false })
/** What a browser draws and a phone takes. */
const TAKES = 'image/*'

export interface PosPhotoOf { key: string; name: string }

export function usePosPhoto<T extends PosPhotoOf>({ co, tell, onPhoto }: {
  /** Whose files the Library opens on. */
  co: string | null
  tell: Tell
  /** Its new one; null: none any more. */
  onPhoto: (of: T, photo: Shot | null) => void
}): {
  /** One is being made for it. */
  busy: (key: string) => boolean
  /** What can be done: `now` the one it has, `its` the photos of its story. */
  lines: (of: T, now: Shot | null, its?: readonly Shot[]) => DropItem[]
  /** Drawn once, wherever these lines open. */
  parts: ReactNode
} {
  const [going, setGoing] = useState<readonly string[]>([])
  const [picking, setPicking] = useState<T | null>(null)
  const disk = useRef<HTMLInputElement>(null)
  const wants = useRef<T | null>(null)
  useEffect(() => {
    if (!going.length) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [going.length])

  const make = async (of: T, name: string, blob: () => Promise<Blob>) => {
    setGoing(l => [...l, of.key])
    try {
      const made = await blob().then(b => makeFront(b, name)).catch(() => ({ ok: false as const, why: 'it could not be read. Please try again' }))
      if (made.ok) onPhoto(of, made.photo)
      else tell(`${name} is not added: ${made.why}`)
    } finally {
      setGoing(l => l.filter((k, i) => i !== l.indexOf(of.key)))
    }
  }
  const from = (src: string) => () => fetch(src, { cache: 'no-store' }).then(r => (r.ok ? r.blob() : Promise.reject(new Error(src))))

  return {
    busy: key => going.includes(key),
    lines: (of, now, its = []) => {
      const photos = its.filter(x => !isFilm(x) && srcOf(x))
      const src = srcOf(now)
      return [
        { name: 'Upload', icon: 'upload', do: () => { wants.current = of; disk.current?.click() } },
        { name: 'Library', icon: 'lib', do: () => setPicking(of) },
        ...(photos.length ? [{ name: 'Its photos', icon: 'photo' as const, way: 'next' as const, do: (next: Parameters<NonNullable<DropItem['do']>>[0]) => next({
          label: 'Its photos', items: photos.map((x, i) => ({ v: x.id, name: `Photo ${i + 1}`, pic: srcOf(x, true)! })),
          pick: id => { const x = photos.find(y => y.id === id); if (x) void make(of, x.name || `${of.name}.jpg`, from(srcOf(x)!)) },
        }) }] : []),
        ...(now ? [
          ...(src ? [{ name: 'Open', icon: 'eye' as const, gap: true, do: () => { window.open(src, '_blank', 'noopener') } }] : []),
          { name: 'Delete', icon: 'trash' as const, do: () => onPhoto(of, null) },
        ] : []),
      ]
    },
    parts: (
      <>
        <input
          ref={disk} type="file" hidden accept={TAKES} aria-label="Upload the photo"
          onChange={e => { const file = e.target.files?.[0]; const of = wants.current; e.target.value = ''; if (file && of) void make(of, file.name, async () => file) }}
        />
        {picking ? (
          <Pick
            co={co} kinds={['photo']}
            onDone={(add, _, late) => {
              const of = picking, file = add[0]
              setPicking(null)
              if (late.length) tell(leftBehind(late, 'product'))
              if (file?.path) void make(of, file.name, from(fileRoute('marketing', file.path)))
            }}
          />
        ) : null}
      </>
    ),
  }
}
