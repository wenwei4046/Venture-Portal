// Working Buddy, the bodies (InHub's js/buddy-bodies.js, its shapes, paint and light unchanged): twelve little animals like
// toys from a studio — a big lump of mochi on a tiny dressed body. Each was sculpted by InHub's own tools and lies in
// public/buddies as one file; here it gets its paint, a face that can feel something, joints and studio light. The
// colours are the toys' paint, not the page's, so they stand here and not among the tokens. three.js is fetched when
// the first buddy comes on.

import type * as THREE from 'three'
import type { BuddyKind } from './rules'

type Three = typeof THREE
export const TAU = Math.PI * 2
const HALF = Math.PI / 2
export const lim = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
type P3 = readonly [number, number, number]

/** How a body stands: every number a pose is made of. */
export const REST = {
  y: 0,
  lean: 0,
  tip: 0,
  yaw: 0,
  flip: 0,
  sq: 0,
  armL: 0.3,
  armR: 0.3,
  swL: 0,
  swR: 0,
  legL: 0,
  legR: 0,
  lid: 0,
  low: 0,
  arc: 0,
  wink: 0,
  brow: 0,
  browY: 0,
  mw: 0.6,
  mc: 0.4,
  mo: 0,
  grit: 0,
  blush: 0,
  lx: 0,
  ly: 0,
  focus: 0,
  off: 0,
  fix: 0,
  sniff: 0,
  wag: 0,
  roll: 0,
  cup: 0,
  bowl: 0,
  sip: 0,
}
export type Pose = typeof REST

interface Face {
  cy: number
  ink: string
  mouth: { y: number; w: number; h: number; cav: string[]; tongue: string[] }
  tooth: number
  blush: [string, number, number, number]
}
interface Animal {
  /** The middle it turns about, how tall, how wide. */
  c: number
  h: number
  w: number
  bend: number
  tail: number
  f: Face
  base: Partial<Pose>
  glasses?: boolean
}
interface PartInfo {
  eyes: number[][]
  whisk: number[]
}
interface Part {
  g: THREE.BufferGeometry
  at: [number, number, number]
  info: PartInfo
}
interface Free {
  dispose: () => void
}

/* ---------- the twelve, in the order of the years ----------
     h: how tall. bend: where the soft part of the ears begins. tail: how much it swings.
     f: the printed part of the face. ink: every line. mouth: height and half width. tooth: where the sculpted one hangs. blush: colour, x, y, size.
     The eyes are beads and the brows are felt: those are real pieces. base: how this one stands. */
const CAV = ['#8E4A44', '#6E3330'],
  TONGUE = ['#FFB3AB', '#F58E89']
const one = (
  h: number,
  bend: number,
  tail: number,
  ink: string,
  my: number,
  tooth: number,
  blush: Face['blush'],
  base: Partial<Pose> = {},
  more: { mw?: number; glasses?: boolean } = {},
): Animal => ({
  c: 1.2,
  h,
  w: 1.05,
  bend,
  tail,
  f: { cy: 1.4, ink, mouth: { y: my, w: more.mw || 0.155, h: 0.27, cav: CAV, tongue: TONGUE }, tooth, blush },
  base: { mc: 0.32, mw: 0.46, ...base },
  glasses: more.glasses,
})
const ZOO: Record<BuddyKind, Animal> = {
  rat: one(2.6, 2.1, 1.6, '#3A3A5C', 1.295, 0.0, ['#FF9AA8', 0.74, 1.2, 0.17], { brow: -0.1, wink: 0 }),
  ox: one(2.5, 2.1, 1, '#5A2E22', 1.19, 0.06, ['#FF9C90', 0.78, 1.24, 0.15], { lid: 0.34, brow: -0.25 }),
  tiger: one(2.4, 2.0, 1, '#4E241A', 1.295, 0.055, ['#FF7F78', 0.74, 1.2, 0.16], { brow: 0.06 }),
  rabbit: one(2.86, 2.15, 0, '#6A4540', 1.295, 0.012, ['#FF9A9A', 0.74, 1.2, 0.18], { brow: -0.2, tip: 0.05 }),
  dragon: one(2.62, 2.1, 1, '#1F4A45', 1.175, -0.055, ['#FF9C86', 0.76, 1.17, 0.16], { armL: 0.24, armR: 0.24 }, { mw: 0.175, glasses: true }),
  snake: one(2.6, 2.6, 1, '#2F4A22', 1.25, 0.05, ['#FF9F8C', 0.76, 1.18, 0.15], { lid: 0.22, mc: 0.18, armL: 0.14, armR: 0.14 }),
  horse: one(2.8, 2.2, 1.6, '#3E2118', 1.2, 0.05, ['#FF9583', 0.76, 1.2, 0.16], { lid: -0.12, brow: -0.1 }),
  goat: one(2.5, 2.3, 0, '#5B4468', 1.27, -0.03, ['#FF9FB0', 0.72, 1.2, 0.17], { lid: 0.46, brow: -0.3, tip: 0.04 }),
  monkey: one(2.6, 2.2, 1.4, '#4A2618', 1.25, 0.06, ['#FF8F7C', 0.72, 1.2, 0.17], { brow: -0.1 }),
  rooster: one(2.8, 2.2, 1, '#7A3A12', 1.2, 0.04, ['#FF8A5C', 0.76, 1.18, 0.17], { brow: 0.3, mc: 0 }),
  dog: one(2.5, 2.2, 3, '#5A3620', 1.27, 0.05, ['#FF9C8C', 0.74, 1.2, 0.17], { lid: -0.1, brow: -0.2, mc: 0.5 }),
  pig: one(2.7, 2.3, 1.4, '#8A3E50', 1.18, 0.05, ['#FF7F97', 0.76, 1.2, 0.18], { brow: -0.15 }),
}
/* Unpacks what tools/buddies/pack.mjs made: gzip, then every number is the difference to the one before, low and high bytes apart. */
interface Packed {
  name: string
  at: [number, number, number]
  info: PartInfo
  n: number
  m: number
  s: number
}
type Numbers = Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array
export async function unpack(file: ArrayBuffer) {
  const b = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    n = new DataView(b.buffer).getUint32(0, true),
    list: Packed[] = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)))
  let o = 4 + n
  const take = <A extends Numbers>(out: A, w: number, bytes: number, s = 1): A => {
    const l = out.length
    if (o + l * bytes > b.length) throw new Error('cut off')
    let j = o
    for (let k = 0; k < w; k++) {
      let p = 0
      for (let i = k; i < l; i += w, j++) {
        let z = b[j]
        for (let a = 1; a < bytes; a++) z |= b[j + a * l] << (8 * a)
        p += (z >>> 1) ^ -(z & 1)
        out[i] = s === 1 ? p : p * s
      }
    }
    o += l * bytes
    return out
  }
  return list.map(q => ({
    ...q,
    position: take(new Float32Array(q.n * 3), 3, 2, q.s),
    normal: take(new Int8Array(q.n * 3), 3, 1),
    color: take(new Uint8Array(q.n * 3), 3, 1),
    aux: take(new Uint8Array(q.n * 2), 2, 1),
    index: take<Uint32Array | Uint16Array>(q.n > 65535 ? new Uint32Array(q.m) : new Uint16Array(q.m), 3, 3),
  }))
}
let T: Three
let ready = false
const CAST: Partial<Record<BuddyKind, Record<string, Part>>> = {},
  coming: Partial<Record<BuddyKind, Promise<void>>> = {},
  LIN = Float32Array.from({ length: 256 }, (_, i) => {
    const c = i / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
async function open(kind: BuddyKind) {
  const r = await fetch(`/buddies/${kind}.bin`)
  if (!r.ok) throw new Error(kind)
  const parts: Record<string, Part> = {}
  ;(await unpack(await r.arrayBuffer())).forEach(q => {
    const g = new T.BufferGeometry(),
      put = (n: string, a: Float32Array | Int8Array | Uint8Array, w: number, unit?: boolean) => g.setAttribute(n, new T.BufferAttribute(a, w, unit))
    put('position', q.position, 3)
    put('normal', q.normal, 3, true)
    put(
      'color',
      Float32Array.from(q.color, v => LIN[v]),
      3,
    )
    put('aux', q.aux, 2, true)
    g.setIndex(new T.BufferAttribute(q.index, 1))
    g.computeBoundingSphere()
    parts[q.name] = { g, at: q.at, info: q.info }
  })
  CAST[kind] = parts
}
/** three.js and the ones that are asked for: each is a file of its own. */
export async function load(kinds: readonly BuddyKind[]): Promise<Three> {
  if (!ready) {
    T = await import('three')
    ready = true
  }
  await Promise.all(
    kinds.map(
      k =>
        (coming[k] =
          coming[k] ??
          open(k).catch((e: unknown) => {
            delete coming[k]
            throw e
          })),
    ),
  )
  return T
}
export const has = (k: BuddyKind) => !!CAST[k]
export const picture = (k: BuddyKind) => `/buddies/${k}.webp`

/* ---------- vinyl ----------
     aux: how open to the light a point is, and how rough. A face is printed on top; its eyes are varnished. */
interface Printed {
  tex: THREE.Texture
  eyes: THREE.Vector4[]
  span: number
  cy: number
}
interface Uniforms {
  uBend: { value: THREE.Vector3 }
  uOpen?: { value: THREE.Vector2 }
  tFace?: { value: THREE.Texture }
  uFace?: { value: THREE.Vector3 }
  uEye?: { value: THREE.Vector4[] }
}
function vinyl(face?: Printed): { m: THREE.MeshPhysicalMaterial; u: Uniforms } {
  const m = new T.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 1,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: new T.Color('#FFF1E6'),
      clearcoat: 0,
    }),
    u: Uniforms = {
      uBend: { value: new T.Vector3(0, 0, 99) },
      ...(face
        ? {
            tFace: { value: face.tex },
            uFace: { value: new T.Vector3(face.span, face.cy, 0) },
            uEye: { value: face.eyes },
            uOpen: { value: new T.Vector2(1, 1) },
          }
        : {}),
    }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aux; varying vec2 vAux; varying vec3 vAt; varying vec3 vOut; uniform vec3 uBend;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvAux = aux; vAt = position; vOut = normal; { float k = max(0., position.y - uBend.z); transformed.x += uBend.x * k * k; transformed.z += uBend.y * k * k; transformed.y -= (uBend.x * uBend.x + uBend.y * uBend.y) * k * k * .4; }',
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec2 vAux; varying vec3 vAt; varying vec3 vOut;${face ? ' vec3 inkOf(vec4 f) { if (f.a < .004) return vec3(0.); vec3 c = min(mix(f.rgb * 12.92, 1.055 * pow(f.rgb, vec3(1. / 2.4)) - .055, step(.0031308, f.rgb)) / f.a, 1.); return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); } uniform sampler2D tFace; uniform vec3 uFace; uniform vec4 uEye[2]; uniform vec2 uOpen;' : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\nfloat rough = vAux.y > .5 ? (vAux.y * 255. - 128.) / 127. : vAux.y * 255. / 127., metal = step(.501, vAux.y), gloss = 0.;
          ${face ? 'if (vOut.z > .02) { vec4 f = texture2D(tFace, vec2(vAt.x / uFace.x + .5, (vAt.y - uFace.y) / uFace.x + .5)); float fade = smoothstep(.02, .14, vOut.z); diffuseColor.rgb = diffuseColor.rgb * (1. - f.a * fade) + inkOf(f) * f.a * fade; for (int i = 0; i < 2; i++) { vec2 q = (vAt.xy - uEye[i].xy) / uEye[i].zw; gloss = max(gloss, smoothstep(1.02, .94, length(q)) * uOpen[i]); } }' : ''}
          float ao = vAux.x; diffuseColor.rgb *= mix(vec3(.46, .27, .30), vec3(1.), smoothstep(-.05, .95, ao));`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(rough, .07, gloss);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metal;')
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight += diffuseColor.rgb * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * .28 * (1. - metal) * smoothstep(.2, 1., ao);\n#include <opaque_fragment>',
      )
  }
  m.customProgramCacheKey = () => 'vinyl' + (face ? 'face' : '')
  return { m, u }
}

/* ---------- the printed face ---------- */
const SPAN = 1.9
interface Drawn {
  shown: number[]
  tooth: number
}
function printer(F: Face, E: number[][], PX: number) {
  const c = document.createElement('canvas')
  c.width = c.height = PX
  const x = c.getContext('2d') as CanvasRenderingContext2D,
    tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.premultiplyAlpha = true
  tex.anisotropy = 4
  const eyes = E.map(([a, d, , r]) => new T.Vector4(a, d, r, r))
  const line = (w: number, color = F.ink) => {
      x.lineWidth = w
      x.strokeStyle = color
      x.lineCap = x.lineJoin = 'round'
      x.stroke()
    },
    alpha = (a: number) =>
      Math.round(a * 255)
        .toString(16)
        .padStart(2, '0'),
    glow = (cx: number, cy: number, r: number, color: string, a: number) => {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r)
      g.addColorStop(0, color + alpha(a))
      g.addColorStop(0.45, color + alpha(a * 0.55))
      g.addColorStop(1, color + '00')
      x.fillStyle = g
      x.beginPath()
      x.arc(cx, cy, r, 0, TAU)
      x.fill()
    },
    down = (y0: number, y1: number, l: string[]) => {
      const g = x.createLinearGradient(0, y0, 0, y1)
      g.addColorStop(0, l[0])
      g.addColorStop(1, l[1])
      return g
    }
  /* An eye that is shut: a rainbow when happy, a hammock when asleep. Tells whether the bead is to be seen. */
  function eye(s: number, p: Pose) {
    const { x: X, y: Y } = eyes[(s + 1) / 2],
      wink = p.wink > 0.5 && s > 0,
      smile = p.arc > 0.5 || wink
    if (!smile && p.lid <= 0.86) return 1
    const r = 0.135,
      k = smile ? 1 : -1
    x.beginPath()
    x.moveTo(X - r, Y - 0.05 * k)
    x.quadraticCurveTo(X, Y + 0.15 * k, X + r, Y - 0.05 * k)
    line(0.05)
    return 0
  }
  /* One soft hole, warm brown inside, and the tongue fills the bottom of it. Tells how far the sculpted tooth has to move. */
  function mouth(p: Pose) {
    const M = F.mouth,
      my = M.y,
      w = M.w * p.mw * 1.45,
      c = p.mc * 0.06,
      q = lim((F.tooth / w + 1) / 2, 0.05, 0.95),
      dip = 4 * q * (1 - q)
    if (p.grit > 0.4 && p.mo < 0.3) {
      const g = Math.min(w, 0.15)
      x.beginPath()
      x.moveTo(-g, my - 0.02)
      x.bezierCurveTo(-g * 0.7, my + 0.055, -g * 0.25, my + 0.055, 0, my + 0.01)
      x.bezierCurveTo(g * 0.25, my - 0.035, g * 0.6, my - 0.03, g, my + 0.015)
      line(0.038)
      return -0.004
    }
    if (p.mo < 0.2) {
      x.beginPath()
      x.moveTo(-w, my + c)
      x.quadraticCurveTo(0, my - c * 1.3, w, my + c)
      line(0.038)
      return c * (1 - 1.15 * dip) - 0.004
    }
    const o = p.mw < 0.55,
      h = p.mo * M.h,
      top = my + 0.03,
      path = () => {
        x.beginPath()
        if (o) {
          x.ellipse(0, top - h * 0.5, Math.max(w * 1.15, 0.1), h * 0.52, 0, 0, TAU)
          return
        }
        x.moveTo(-w, top + c * 0.5)
        x.quadraticCurveTo(0, top - c * 0.7, w, top + c * 0.5)
        x.bezierCurveTo(w * 1.02, top - h * 1.3, -w * 1.02, top - h * 1.3, -w, top + c * 0.5)
        x.closePath()
      }
    path()
    x.save()
    x.clip()
    x.fillStyle = down(top, top - h, M.cav)
    x.fillRect(-1, 0, 2, 3)
    x.fillStyle = down(top - h * 0.5, top - h, M.tongue)
    x.beginPath()
    x.ellipse(0, top - h * 0.94, w * 0.82, h * 0.4, 0, 0, TAU)
    x.fill()
    x.globalAlpha = 0.6
    x.fillStyle = '#FFD2CB'
    x.beginPath()
    x.ellipse(0, top - h * 0.66, w * 0.34, h * 0.05, 0, 0, TAU)
    x.fill()
    x.globalAlpha = 1
    x.restore()
    path()
    line(0.03)
    return o ? 0.02 : top + c * (0.5 - 0.6 * dip) - my - 0.008
  }
  let was = ''
  return {
    tex,
    eyes,
    span: SPAN,
    draw(p: Pose): Drawn | null {
      const key = (['lid', 'mw', 'mc', 'mo', 'grit', 'blush'] as const).map(k => Math.round(p[k] * 160)).join() + (p.arc > 0.5) + (p.wink > 0.5)
      if (key === was) return null
      was = key
      const S = PX / SPAN
      x.setTransform(1, 0, 0, 1, 0, 0)
      x.clearRect(0, 0, PX, PX)
      x.setTransform(S, 0, 0, -S, PX / 2, PX / 2 + F.cy * S)
      const [bc, bx, by, br] = F.blush
      ;[-1, 1].forEach(s => {
        x.save()
        x.translate(s * bx, by)
        x.scale(1, 0.72)
        glow(0, 0, br * 1.4, bc, 0.62 + p.blush * 0.3)
        x.restore()
      })
      const o = { shown: [-1, 1].map(s => eye(s, p)), tooth: mouth(p) }
      tex.needsUpdate = true
      return o
    },
  }
}

/* The parachute: eight puffed cushions in its own colour and white, on eight strings. The flames under its feet are for the way up. */
const SILK: Record<BuddyKind, string> = {
  rat: '#F7C948',
  ox: '#C99A6B',
  tiger: '#FF8A3D',
  rabbit: '#FF9BB8',
  dragon: '#4FC3A1',
  snake: '#9CCB5A',
  horse: '#E2574C',
  goat: '#B9A4F0',
  monkey: '#FFD23F',
  rooster: '#F0553B',
  dog: '#5AA9F0',
  pig: '#FF8FA3',
}
function chute(kind: BuddyKind) {
  const R = 1.55,
    EDGE = 1.24,
    FLAT = 0.86,
    N = 8,
    rim = R * Math.cos(EDGE) * FLAT,
    top = new T.Group(),
    geo: THREE.BufferGeometry[] = [],
    silk = (c: string) => new T.MeshPhysicalMaterial({ color: c, roughness: 0.42, sheen: 0.5, sheenRoughness: 0.5, side: T.DoubleSide }),
    mats: THREE.Material[] = [silk(SILK[kind]), silk('#FFFFFF'), new T.MeshStandardMaterial({ color: '#F4F1E8', roughness: 0.8 })]
  for (let i = 0; i < N; i++) {
    const g = new T.SphereGeometry(R, 10, 14, (i / N) * Math.PI * 2, (Math.PI * 2) / N, 0, EDGE),
      a = g.attributes.position,
      uv = g.attributes.uv
    for (let j = 0; j < a.count; j++) {
      const puff = Math.sin(uv.getX(j) * Math.PI),
        low = 1 - uv.getY(j),
        k = 1 + 0.085 * puff * Math.min(1, low * 2.4)
      a.setXYZ(j, a.getX(j) * k, a.getY(j) * FLAT * (1 + 0.03 * puff) + 0.1 * puff * low ** 4, a.getZ(j) * k)
    }
    g.computeVertexNormals()
    geo.push(g)
    top.add(new T.Mesh(g, mats[i % 2]))
    const at = (i / N) * Math.PI * 2,
      r = R * Math.sin(EDGE),
      from = new T.Vector3(-Math.cos(at) * r, rim, Math.sin(at) * r),
      to = new T.Vector3(Math.sign(from.x) * 0.34, -1.45, 0.1),
      s = new T.CylinderGeometry(0.014, 0.014, from.distanceTo(to), 6),
      m = new T.Mesh(s, mats[2])
    geo.push(s)
    m.position.copy(from).lerp(to, 0.5)
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), from.clone().sub(to).normalize())
    top.add(m)
  }
  const flame = (c: string, r: number, h: number) => {
      const g = new T.ConeGeometry(r, h, 18, 1, true).translate(0, h / 2, 0).rotateX(Math.PI),
        m = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.92, side: T.DoubleSide, toneMapped: false })
      geo.push(g)
      mats.push(m)
      return new T.Mesh(g, m)
    },
    fire = new T.Group()
  ;[-1, 1].forEach(s => {
    const f = new T.Group()
    f.add(flame('#FF7A2F', 0.2, 1), flame('#FFD75E', 0.12, 0.62))
    f.children[1].position.z = 0.22
    f.position.x = s * 0.3
    fire.add(f)
  })
  return {
    top,
    fire,
    free() {
      geo.forEach(g => g.dispose())
      mats.forEach(m => m.dispose())
    },
  }
}
export interface Wobble {
  x: number
  y: number
}
export function build(kind: BuddyKind, px = 768) {
  const Z = ZOO[kind],
    parts = CAST[kind] as Record<string, Part>,
    root = new T.Group(),
    turn = new T.Group(),
    rig = new T.Group(),
    plain = vinyl().m,
    E = parts.head.info.eyes,
    pr = printer(Z.f, E, px),
    ON = ['browL', 'browR', 'teeth', 'eyeL', 'eyeR'],
    { m: faceM, u: faceU } = vinyl({
      tex: pr.tex,
      eyes: pr.eyes.map(e => new T.Vector4(e.x, e.y - parts.head.at[1], e.z, e.w)),
      span: SPAN,
      cy: Z.f.cy - parts.head.at[1],
    }),
    J: Record<string, THREE.Group> = {},
    own: Free[] = [plain, faceM]
  turn.position.y = Z.c
  rig.position.y = -Z.c
  root.add(turn)
  turn.add(rig)
  for (const [n, q] of Object.entries(parts)) {
    const g = (J[n] = new T.Group())
    g.position.set(...q.at)
    if (ON.includes(n)) g.position.sub(new T.Vector3(...parts.head.at))
    const m = new T.Mesh(q.g, n === 'head' ? faceM : plain)
    m.castShadow = m.receiveShadow = true
    g.add(m)
    ;(ON.includes(n) ? J.head : rig).add(g)
  }
  faceU.uBend.value.z = Z.bend - parts.head.at[1]
  let cap: THREE.Group | null = null,
    air: ReturnType<typeof chute> | null = null,
    whisk: THREE.Group[] = [],
    seen = [1, 1]
  const specs = Z.glasses ? new T.Group() : null
  faceU.uOpen?.value.set(0, 0)
  if (specs) {
    const gold = new T.MeshStandardMaterial({ color: '#F0C060', metalness: 1, roughness: 0.22 }),
      glass = new T.MeshPhysicalMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.14,
        roughness: 0.02,
        metalness: 0,
        clearcoat: 1,
        depthWrite: false,
      }),
      geo: THREE.BufferGeometry[] = []
    own.push(gold, glass)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      geo.push(g)
      const o = new T.Mesh(g, m)
      o.position.set(x, y, z)
      return o
    }
    const hy = parts.head.at[1],
      tube = (p: P3[], r: number) => new T.TubeGeometry(new T.CatmullRomCurve3(p.map(v => new T.Vector3(...v))), 24, r, 8),
      ex = (E[1][0] - E[0][0]) / 2,
      ey = (E[0][1] + E[1][1]) / 2,
      ez = Math.max(...E.map(e => e[2])) + 0.11,
      r = 0.235
    specs.userData.y = specs.position.y = ey - hy
    J.head.add(specs)
    /* they sit crooked, until he puts them straight */
    ;[-1, 1].forEach(s => {
      const g = new T.Group()
      g.position.set(s * ex, 0, ez)
      g.rotation.y = s * 0.42
      g.add(add(new T.TorusGeometry(r, 0.021, 12, 56), gold, 0, 0, 0), add(new T.CircleGeometry(r, 40), glass, 0, 0, 0))
      specs.add(
        g,
        add(
          tube(
            [
              [s * (ex + r * 0.92), 0.01, ez - 0.1],
              [s * 1.0, 0.03, ez - 0.36],
              [s * 1.03, 0.02, -0.1],
            ],
            0.016,
          ),
          gold,
          0,
          0,
          0,
        ),
      )
    })
    specs.add(
      add(
        tube(
          [
            [-(ex - r * 0.92), 0.02, ez + 0.09],
            [-0.2, 0.06, ez + 0.22],
            [0, 0.075, ez + 0.25],
            [0.2, 0.06, ez + 0.22],
            [ex - r * 0.92, 0.02, ez + 0.09],
          ],
          0.019,
        ),
        gold,
        0,
        0,
        0,
      ),
    )
    const silk = new T.MeshPhysicalMaterial({ color: '#F9745A', roughness: 0.4, sheen: 0.3 }),
      W = parts.head.info.whisk
    own.push(silk)
    whisk = [-1, 1].map(s => {
      const p: P3[] = [
          [-s * 0.05, 0.03, -0.08],
          [s * 0.05, 0.02, 0.04],
          [s * 0.16, -0.02, 0.07],
          [s * 0.24, -0.1, 0.06],
          [s * 0.3, -0.19, 0.03],
          [s * 0.38, -0.23, -0.01],
          [s * 0.46, -0.2, -0.05],
        ],
        g = new T.Group(),
        k = tube(p, 0.034),
        a = k.attributes.position,
        c = new T.CatmullRomCurve3(p.map(v => new T.Vector3(...v)))
      for (let i = 0; i <= 24; i++) {
        const o = c.getPointAt(i / 24)
        for (let j = 0; j <= 8; j++) {
          const q = i * 9 + j,
            f = 1 - (0.72 * i) / 24
          a.setXYZ(q, o.x + (a.getX(q) - o.x) * f, o.y + (a.getY(q) - o.y) * f, o.z + (a.getZ(q) - o.z) * f)
        }
      }
      g.position.set(s * W[0], W[1] - hy, W[2])
      const m = add(k, silk, 0, 0, 0)
      m.castShadow = false
      g.add(m)
      J.head.add(g)
      return g
    })
    own.push({ dispose: () => geo.forEach(g => g.dispose()) })
  }
  /* A glass of water and a bowl of rice: only made when somebody needs them. */
  const things: Partial<Record<'cup' | 'bowl', THREE.Group>> = {},
    thing = (n: 'cup' | 'bowl') =>
      (things[n] =
        things[n] ||
        (() => {
          const g = new T.Group(),
            geo: THREE.BufferGeometry[] = [],
            add = (q: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, r = 0) => {
              geo.push(q)
              own.push(m)
              const o = new T.Mesh(q, m)
              o.position.set(x, y, z)
              o.rotation.z = r
              o.castShadow = true
              g.add(o)
              return o
            },
            mat = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.3, ...o })
          if (n === 'cup') {
            add(new T.CylinderGeometry(0.215, 0.18, 0.32, 36), mat('#3FA9F5', { roughness: 0.12, clearcoat: 1 }), 0, -0.05, 0)
            add(
              new T.CylinderGeometry(0.26, 0.21, 0.56, 36, 1, true),
              mat('#F4FBFF', { transparent: true, opacity: 0.42, roughness: 0.03, side: T.DoubleSide, depthWrite: false }),
              0,
              0.03,
              0,
            ).castShadow = false
            const lip = add(new T.TorusGeometry(0.26, 0.02, 10, 40), mat('#FFFFFF', { roughness: 0.1 }), 0, 0.31, 0)
            lip.rotation.x = HALF
            const foot = add(new T.CylinderGeometry(0.212, 0.212, 0.05, 36), mat('#EAF6FF', { roughness: 0.1 }), 0, -0.24, 0)
            foot.castShadow = false
            add(new T.CylinderGeometry(0.03, 0.03, 0.8, 14), mat('#FF5A6E'), 0.05, 0.24, 0, -0.2)
          } else {
            const line = [
              [0, -0.12],
              [0.1, -0.12],
              [0.11, -0.08],
              [0.2, -0.02],
              [0.255, 0.1],
              [0.235, 0.1],
              [0, 0.02],
            ].map(p => new T.Vector2(...p))
            add(new T.LatheGeometry(line, 40), mat('#EF5350', { clearcoat: 0.8, side: T.DoubleSide }), 0, 0, 0)
            const rice = add(new T.SphereGeometry(0.225, 28, 18), mat('#FFFDF6', { roughness: 0.8 }), 0, 0.07, 0)
            rice.scale.y = 0.72
            const leaf = add(new T.SphereGeometry(0.05, 12, 8), mat('#5CBF6A'), 0.07, 0.22, 0.1)
            leaf.scale.y = 0.5
            add(new T.CylinderGeometry(0.014, 0.01, 0.56, 8), mat('#8A5A3A'), 0.13, 0.3, -0.02, -0.5)
            add(new T.CylinderGeometry(0.014, 0.01, 0.56, 8), mat('#8A5A3A'), 0.19, 0.29, 0.03, -0.5)
          }
          own.push({ dispose: () => geo.forEach(q => q.dispose()) })
          rig.add(g)
          return g
        })()),
    spot = new T.Vector3()
  ;['armL', 'armR'].forEach(n => {
    J[n].rotation.order = 'YXZ'
  })
  const ease = (a: number, lo: number, hi: number) => {
      const t = lim((a - lo) / (hi - lo))
      return t * t * (3 - 2 * t)
    },
    arm = (a: number) => Math.min(a, 2.05)
  return {
    kind,
    root,
    c: Z.c,
    h: Z.h,
    w: Z.w,
    base: Z.base,
    pose(p: Pose, t: number, w: Wobble = { x: 0, y: 0 }) {
      root.position.y = p.y
      root.rotation.y = p.yaw * 0.8
      turn.rotation.set(p.lean * 0.7 + p.flip, 0, p.tip * 0.8 + (p.roll || 0))
      rig.scale.set(1 - p.sq * 0.5, 1 + p.sq, 1 - p.sq * 0.5)
      /* the head is heavy: it comes a little after the body */
      J.head.rotation.set(p.lean * 0.5 - p.ly * 0.1 + w.y * 0.1, p.yaw * 0.22 + p.lx * 0.12, p.tip * 0.5 - w.x * 0.22 + Math.sin(t * 1.1) * 0.012)
      faceU.uBend.value.set(-w.x * 0.9 + p.sniff * Math.sin(t * 22) * 0.06, -w.y * 0.5, faceU.uBend.value.z)
      const L = arm(p.armL),
        R = arm(p.armR),
        up = (a: number) => ease(a, 0.7, 1.7)
      J.armL.rotation.set(-p.swL * 0.8, up(L) * 0.55, -L - up(L) * 0.5)
      J.armR.rotation.set(-p.swR * 0.8, -up(R) * 0.55, R + up(R) * 0.5)
      ;[['armL', L, -1] as const, ['armR', R, 1] as const].forEach(([n, a, s]) => {
        const k = up(a),
          o = parts[n].at
        J[n].position.set(o[0] + s * k * 0.22, o[1] - k * 0.1, o[2] + k * 0.34)
      })
      if (J.legL) {
        J.legL.rotation.x = -p.legL * 0.75
        J.legR.rotation.x = -p.legR * 0.75
      }
      if (J.tail)
        J.tail.rotation.set(
          0,
          Math.sin(t * 2.4) * 0.1 * Z.tail + Math.sin(t * 21) * 0.42 * p.wag,
          -w.x * 0.5 + (Math.sin(t * 2.4) * 0.07 + w.y * 0.3) * Z.tail,
        )
      if (specs) {
        specs.rotation.z = -0.09 * (1 - lim(p.fix))
        specs.position.y = specs.userData.y + p.fix * 0.02
      }
      ;['browL', 'browR'].forEach((n, i) => {
        const a = parts[n].at,
          h = parts.head.at,
          m = Math.max(0, p.brow)
        J[n].position.set(
          a[0] - (i ? 1 : -1) * m * 0.03,
          a[1] - h[1] + p.browY * 1.2 - m * 0.05 + (p.arc > 0.5 ? 0.04 : 0),
          a[2] - h[2] - Math.max(0, p.browY) * 0.12 + m * 0.02,
        )
        J[n].rotation.z = (i ? 1 : -1) * lim(p.brow, -1, 1) * 0.62
      })
      whisk.forEach((g, i) => {
        g.rotation.z = (i ? 1 : -1) * (Math.sin(t * 1.9 + i) * 0.08 - w.y * 0.5) - w.x * 0.3
      })
      for (const n of ['cup', 'bowl'] as const) {
        const on = p[n] > 0.06
        if (on || things[n]) {
          const g = thing(n)
          g.visible = on
          if (on) {
            J.armR.updateWorldMatrix(true, false)
            J.armR.localToWorld(spot.set(0.02, -0.47, 0.04))
            rig.worldToLocal(spot)
            g.position.set(spot.x + 0.04, spot.y + 0.12, spot.z + 0.24)
            g.scale.setScalar(Math.min(1, p[n]))
            g.rotation.z = n === 'cup' ? 0.12 + Math.max(0, p.sip || 0) * 0.5 : 0
          }
        }
      }
      const o = pr.draw(p)
      if (o) seen = o.shown
      ;['eyeL', 'eyeR'].forEach((n, i) => {
        const e = J[n],
          a = parts[n].at,
          h = parts.head.at,
          l = lim(p.lid, -0.3, 0.86) * (p.brow < -0.4 && p.lid < 0.7 ? 0.2 : 1),
          k = (l < 0 ? 1 - l * 0.9 : 1) * (p.off > 0.5 ? 0.78 : 1)
        e.visible = !!seen[i]
        e.position.set(
          a[0] - h[0] + lim(p.lx, -1, 1) * 0.035,
          a[1] - h[1] + p.ly * 0.03 - Math.max(0, l) * 0.02,
          a[2] - h[2] - Math.abs(lim(p.lx, -1, 1)) * 0.008,
        )
        e.scale.set(k * (1 + Math.max(0, l) * 0.12), k * (1 - Math.max(0, l) * 0.92), 1)
      })
      if (o) {
        const a = parts.teeth.at,
          h = parts.head.at
        J.teeth.position.set(a[0] - h[0], a[1] - h[1] + o.tooth, a[2] - h[2] + Math.min(0, o.tooth) * 0.3)
      }
    },
    /* open: the parachute, jet: the flames, both 0 to 1. Only made for somebody who flies. */
    fly(open: number, jet: number, t: number) {
      if (!air) {
        if (open <= 0 && jet <= 0) return
        air = chute(kind)
        own.push({ dispose: air.free })
        turn.add(air.top, air.fire)
        air.fire.position.y = 0.06 - Z.c
      }
      const { top, fire } = air
      top.visible = open > 0.01
      fire.visible = jet > 0.01
      const k = open < 1 ? 1 + 2.2 * (open - 1) ** 3 + 1.2 * (open - 1) ** 2 : 1
      top.scale.set(Math.max(0.05, k), Math.max(0.05, open < 1 ? 0.6 * open + 0.4 * k : 1), Math.max(0.05, k))
      top.position.y = Z.h - Z.c + 0.05 + 0.35 * open
      fire.children.forEach((f, i) => f.scale.set(0.85 + 0.15 * Math.sin(t * 71 + i), jet * (1 + 0.25 * Math.sin(t * 53 + i * 2)), 1))
    },
    /* A paper hat for the birthday, made the first time it is needed. It sits where the head is, a little to the side of ears, horns and combs. */
    hat(on: boolean) {
      if (cap || !on) {
        if (cap) cap.visible = on
        return
      }
      const [x, z, tilt] = (
        {
          rat: [0, 0.1, 0],
          ox: [0.1, 0.12, 0],
          tiger: [0, 0.1, 0],
          rabbit: [0, 0.08, 0],
          dragon: [-0.42, 0.16, 0.3],
          snake: [0.1, 0.1, 0],
          horse: [0.02, 0.16, 0],
          goat: [0, 0.1, 0],
          monkey: [-0.4, 0.14, 0.32],
          rooster: [-0.42, 0.16, 0.34],
          dog: [0, 0.1, 0],
          pig: [0, 0.06, 0],
        } satisfies Record<BuddyKind, number[]>
      )[kind]
      /* From above: what is the first thing under it? */
      root.updateMatrixWorld(true)
      const mid = J.head.getWorldPosition(new T.Vector3()),
        ray = new T.Raycaster(new T.Vector3(mid.x + x, mid.y + 6, mid.z + z), new T.Vector3(0, -1, 0)),
        hit = ray.intersectObject(root, true)[0],
        top = hit ? J.head.worldToLocal(hit.point.clone()) : new T.Vector3(x, 0.9, z)
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 128
      const g = c.getContext('2d') as CanvasRenderingContext2D
      g.fillStyle = '#FF8FB4'
      g.fillRect(0, 0, 256, 128)
      g.fillStyle = '#FFF3C9'
      for (let i = -2; i < 10; i++) {
        g.beginPath()
        g.moveTo(i * 32, 128)
        g.lineTo(i * 32 + 14, 128)
        g.lineTo(i * 32 + 62, 0)
        g.lineTo(i * 32 + 48, 0)
        g.fill()
      }
      const tex = new T.CanvasTexture(c)
      tex.colorSpace = T.SRGBColorSpace
      tex.wrapS = T.RepeatWrapping
      const m = (q: THREE.MeshPhysicalMaterialParameters) =>
          new T.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3, ...q }),
        paper = m({ map: tex }),
        fluff = m({ color: '#FFD75E', roughness: 0.8, clearcoat: 0 }),
        R = 0.33,
        H = 0.66
      const geo = [
        new T.ConeGeometry(R, H, 40, 1, true).translate(0, H / 2, 0),
        new T.TorusGeometry(R, 0.055, 12, 40).rotateX(Math.PI / 2),
        new T.SphereGeometry(0.115, 20, 16).translate(0, H + 0.02, 0),
      ]
      const paperHat = new T.Group()
      cap = paperHat
      geo.forEach((q, i) => {
        const o = new T.Mesh(q, i ? fluff : paper)
        o.castShadow = true
        paperHat.add(o)
      })
      own.push(tex, paper, fluff, ...geo)
      paperHat.position.copy(top)
      paperHat.position.y -= 0.05
      paperHat.rotation.set(-0.06, 0, tilt || -0.1)
      J.head.add(paperHat)
    },
    free() {
      own.forEach(m => m.dispose())
      pr.tex.dispose()
    },
  }
}

export type Body = ReturnType<typeof build>

/* ---------- light: a photo studio, two big soft boxes and a rim from behind ---------- */
export function studio(renderer: THREE.WebGLRenderer): { scene: THREE.Scene; cover: (from: number, to: number) => void } {
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1
  const scene = new T.Scene(),
    room = new T.Scene(),
    wall = (c: P3, w: number, h: number, x: number, y: number, z: number) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(...c), side: T.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      room.add(m)
    }
  room.background = new T.Color('#B9BCC4')
  wall([7, 6.8, 6.5], 4.5, 5.5, -5.5, 5, 5)
  wall([2.6, 2.8, 3.1], 3, 6, 7, 2.5, 3)
  wall([4, 4, 4], 7, 3, 0, 8, -2)
  wall([0.5, 0.42, 0.42], 12, 12, 0, -5, 0)
  const pm = new T.PMREMGenerator(renderer)
  scene.environment = pm.fromScene(room, 0.035).texture
  scene.environmentIntensity = 0.5
  pm.dispose()
  const lamp = (c: string, i: number, x: number, y: number, z: number) => {
      const l = new T.DirectionalLight(c, i)
      l.position.set(x, y, z)
      scene.add(l)
      return l
    },
    key = lamp('#FFF2E2', 2.35, -3.4, 5.6, 5.2)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  key.castShadow = true
  key.shadow.mapSize.set(2048, 1024)
  key.shadow.radius = 5
  key.shadow.normalBias = 0.055
  key.shadow.bias = -0.0006
  key.shadow.intensity = 0.72
  scene.add(key.target)
  /* The shadow only has to cover the stretch where somebody stands. */
  const cover = (from: number, to: number) => {
    const c = (from + to) / 2,
      h = (to - from) / 2 + 2.6,
      s = key.shadow.camera
    key.position.x = c - 3.4
    key.target.position.set(c, 1.2, 0)
    Object.assign(s, { left: -h, right: h, top: 3.2, bottom: -3.2, near: 1, far: 20 })
    s.updateProjectionMatrix()
  }
  cover(0, 0)
  lamp('#DDE8FF', 0.5, 5, 2, 4)
  lamp('#FFFFFF', 1.7, 3, 4, -6)
  scene.add(new T.HemisphereLight('#FFFFFF', '#E9C7C0', 0.34))
  return { scene, cover }
}
