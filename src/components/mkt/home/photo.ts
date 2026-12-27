import { CELL, sheetOf } from '@/lib/marketing/buddy/figure'
import { CUPS, DYES, SHEET, pieceOf, type CupKind, type SheetKey } from '@/lib/marketing/home/catalogue'
import { standing, thingOf, type HomeModel, type Place } from '@/lib/marketing/home/room'
import { LIFT, stillSize } from '@/lib/marketing/home/size'
import { kitShot, modelShot, type Shot } from '@/lib/marketing/home/view'
import { fileRoute } from '@/lib/storage/browser'
import type { Posed } from './loop'
import { bitmap, blobOf } from './pictures'

// The camera (Marketing View v2, note 03): the same room again, small, on a canvas of its own — so the photo stays as it was
// taken when the room is moved about later. Its colours are read off the page.

export const PHOTO = { w: 864, h: 622 } as const
export interface Scenery {
  has: Record<string, Place>
  models: readonly HomeModel[]
  won: ReadonlySet<CupKind>
  /** The picture in the frame; none in the park. */
  art: string | null
  wall: string
  floor: string
  dark: boolean
  poses: readonly Posed[]
}
/** `on`: an element of the house, for its colours. */
export async function takePhoto(o: Scenery, on: HTMLElement): Promise<Blob | null> {
  const c = document.createElement('canvas')
  c.width = PHOTO.w
  c.height = PHOTO.h
  const x = c.getContext('2d')
  if (!x) return null
  const look = getComputedStyle(on)
  const hue = (k: string) => look.getPropertyValue(`--mv-hm-${k}`).trim()
  const rgb = (k: string, a: number) => `rgb(${hue(k)} / ${a})`
  const fade = (x0: number, y0: number, x1: number, y1: number, stops: readonly (readonly [number, string])[]) => {
    const g = x.createLinearGradient(x0, y0, x1, y1)
    for (const [at, col] of stops) g.addColorStop(at, col)
    return g
  }
  const z = stillSize(PHOTO.w, PHOTO.h)
  const { u, yf, K, deep, mid, W, H } = z
  const park = o.art === null

  // ── What stands behind them ──
  const pattern = async (k: string, w: number, h: number) => {
    const img = new Image()
    img.src = `/buddies/${k}.svg`
    try { await img.decode() } catch { return }
    for (let i = 0; i < W; i += w) for (let j = yf; j < H; j += h) x.drawImage(img, i, j, w + 0.5, h + 0.5)
  }
  x.fillStyle = park ? fade(0, 0, 0, yf, [[0, hue('park-1')], [0.7, hue('park-2')], [1, hue('park-3')]]) : hue(o.wall)
  x.fillRect(0, 0, W, yf)
  if (park) {
    x.fillStyle = rgb('sunball', 1)
    x.beginPath()
    x.arc(0.17 * W, 0.42 * yf, 1.1 * u, 0, 7)
    x.fill()
    for (const [cx, r, col] of [[0.98, 0.4, 'hill-3'], [0.52, 0.52, 'hill-3'], [0.22, 0.44, 'hill-2'], [0.74, 0.36, 'hill-1']] as const) {
      x.fillStyle = hue(col)
      x.beginPath()
      x.ellipse(cx * W, yf * 1.03, r * W, 0.44 * yf, 0, 0, 7)
      x.fill()
    }
    x.fillStyle = fade(0, yf, 0, H, [[0, hue('lawn')], [1, hue('lawn-near')]])
    x.fillRect(0, yf, W, H - yf)
    await pattern('grass', 7 * u, 2.6 * u)
  } else {
    x.fillStyle = hue(o.floor)
    x.fillRect(0, yf, W, H - yf)
    if (o.floor === 'oak' || o.floor === 'walnut') await pattern('planks', 6 * u, 5 * u)
    if (o.floor === 'tile') {
      x.fillStyle = hue('grout')
      for (let j = 0; yf + j * 0.475 * u < H; j++) for (let i = j % 2; i * 1.6 * u < W; i += 2) x.fillRect(i * 1.6 * u, yf + j * 0.475 * u, 1.6 * u, 0.475 * u)
    }
    x.fillStyle = fade(0, yf - 0.44 * u, 0, yf, [[0, hue('board')], [1, hue('board-2')]])
    x.fillRect(0, yf - 0.44 * u, W, 0.44 * u)
  }
  x.fillStyle = fade(0, yf, 0, yf + (H - yf) * 0.3, [[0, rgb('shade', 0.2)], [1, rgb('shade', 0)]])
  x.fillRect(0, yf, W, (H - yf) * 0.3)

  // ── The pieces and the buddies, the far ones first ──
  const pieces = await bitmap(SHEET.src)
  const todo: { z: number; draw: () => void }[] = []
  const place = (img: ImageBitmap | null, s: Shot, at: number, y: number, by: { flip?: boolean; dye?: number } = {}) => {
    if (!img) return
    x.save()
    if (by.dye && 'filter' in x) x.filter = DYES[by.dye] ?? 'none'
    x.translate(mid + at * u, y)
    if (by.flip) x.scale(-1, 1)
    x.drawImage(img, s.at[0], s.at[1], s.at[2], s.at[3], s.l * u, -s.t * u, s.w * u, s.h * u)
    x.restore()
  }
  const art = o.art && o.has.frame ? await bitmap(o.art) : null
  for (const k of standing(o, o.models)) {
    const t = o.has[k]
    const p = thingOf(k, o, o.models)
    if (!p) continue
    const y = p.wall ? yf - t[1] * u : yf + t[1] * deep * K
    const lvl = p.wall ? 1 : p.flat ? 2 : 20 + Math.round(t[1] * 100) * 4
    const m = p.model
    const img = m ? await bitmap(fileRoute('marketing', m.sheet)) : pieces
    const shot = m ? modelShot(m, t) : kitShot(k as SheetKey)
    const by = m ? {} : { flip: !!t[2], dye: p.dyes ? t[3] : 0 }
    if (k === 'window') todo.push({ z: 0.5, draw: () => {
      const [l, w, h] = [mid + (t[0] - 2.2) * u, 4.4 * u, 4.3 * u]
      x.fillStyle = o.dark ? fade(0, y - 2.15 * u, 0, y + 2.15 * u, [[0, hue('night-1')], [1, hue('night-2')]]) : fade(0, y - 2.15 * u, 0, y + 2.15 * u, [[0, hue('day-1')], [0.58, hue('day-2')], [1, hue('day-3')]])
      x.fillRect(l, y - 2.15 * u, w, h)
    } })
    todo.push({ z: lvl, draw: () => place(img, shot, t[0], y, by) })
    const { fore } = p
    if (fore) todo.push({ z: lvl + 3, draw: () => place(pieces, kitShot(fore), t[0], y, by) })
    if (k === 'frame' && art) todo.push({ z: 1.5, draw: () => x.drawImage(art, mid + (t[0] - 1.76) * u, y - 1.36 * u, 3.52 * u, 2.72 * u) })
    if (k === 'ledge') CUPS.forEach(([cup], i) => { if (o.won.has(cup)) todo.push({ z: 1.5, draw: () => place(pieces, kitShot(cup), t[0] - 2.9 + i * 1.16, y - 0.06 * u) }) })
  }
  const w = (u * CELL.w) / CELL.unit
  const h = (u * CELL.h) / CELL.unit
  for (const b of o.poses) {
    const img = await bitmap(sheetOf(b.kind))
    const on = b.over && pieceOf(b.over) ? o.has[b.over] : undefined
    if (img) todo.push({ z: on ? 21 + Math.round(on[1] * 100) * 4 : 22 + Math.round(b.d * 100) * 4, draw: () => {
      x.save()
      x.translate(mid + b.x * u, yf + b.d * deep * K - b.up * LIFT * u + CELL.low * u - h)
      if (b.flip < 0) x.scale(-1, 1)
      x.drawImage(img, (b.i % CELL.row) * CELL.w, Math.floor(b.i / CELL.row) * CELL.h, CELL.w, CELL.h, -w / 2, 0, w, h)
      x.restore()
    } })
  }
  for (const t of todo.sort((a, b) => a.z - b.z)) t.draw()

  if (o.dark) {
    const lamp = o.has.lamp
    const [lx, ly, lr] = [mid + (lamp?.[0] ?? 0) * u, lamp ? yf + lamp[1] * deep * K - 4.1 * u : yf - 6 * u, (lamp ? 9 : 5) * u]
    const g = x.createRadialGradient(lx, ly, 0, lx, ly, W)
    for (const [at, k] of [[0, 'lamp'], [(lr * 0.45) / W, 'glow'], [lr / W, 'dusk'], [1, 'dark']] as const) g.addColorStop(at, rgb(k, 1))
    x.globalCompositeOperation = 'multiply'
    x.globalAlpha = 0.86
    x.fillStyle = g
    x.fillRect(0, 0, W, H)
  }
  return blobOf(c, 0.88)
}
