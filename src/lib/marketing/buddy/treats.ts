// Working Buddy, the snacks (InHub's js/buddy-food.js, unchanged): six of them and the plate, made like the buddies, from
// a toy studio — one for every kind of work (rules.ts). Each is about 1 high and stands on its own foot. Their paint is
// the toys', as the bodies' is.

import type * as THREE from 'three'
import { TAU } from './bodies'
import type { FoodKind } from './rules'

type Three = typeof THREE
type Paint = THREE.MeshPhysicalMaterialParameters
let T: Three
const done: Partial<Record<FoodKind, THREE.Group>> = {}
const mat = (color: string, o: Paint = {}) =>
  new T.MeshPhysicalMaterial({
    color,
    roughness: 0.46,
    clearcoat: 0.55,
    clearcoatRoughness: 0.28,
    sheen: 0.25,
    sheenColor: new T.Color('#FFF1E6'),
    ...o,
  })
const put = <M extends THREE.Material>(g: THREE.Group, geo: THREE.BufferGeometry, m: M, x = 0, y = 0, z = 0, r?: [number, number, number]) => {
  const o = new T.Mesh(geo, m)
  o.position.set(x, y, z)
  if (r) o.rotation.set(...r)
  o.castShadow = o.receiveShadow = true
  g.add(o)
  return o
}
const ball = (r: number, w = 24) => new T.SphereGeometry(r, w, Math.round(w * 0.7))
const MAKE: Record<FoodKind, (g: THREE.Group) => void> = {
  /* before anything is shot: breakfast */
  toast(g) {
    const s = (k: number) => {
      const p = new T.Shape()
      p.moveTo(-0.33 * k, 0.02)
      p.quadraticCurveTo(-0.37 * k, 0.02, -0.37 * k, 0.07)
      p.lineTo(-0.37 * k, 0.5 * k)
      p.bezierCurveTo(-0.54 * k, 0.6 * k, -0.46 * k, 0.9 * k, -0.2 * k, 0.88 * k)
      p.bezierCurveTo(-0.08 * k, 0.87 * k, 0.08 * k, 0.87 * k, 0.2 * k, 0.88 * k)
      p.bezierCurveTo(0.46 * k, 0.9 * k, 0.54 * k, 0.6 * k, 0.37 * k, 0.5 * k)
      p.lineTo(0.37 * k, 0.07)
      p.quadraticCurveTo(0.37 * k, 0.02, 0.33 * k, 0.02)
      p.closePath()
      return p
    }
    const slab = (k: number, d: number, b: number) =>
        new T.ExtrudeGeometry(s(k), { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: 18 }),
      crust = mat('#C9793A'),
      soft = mat('#FFE7B8', { roughness: 0.8, clearcoat: 0.1 }),
      kaya = mat('#7FBF4D', { roughness: 0.2, clearcoat: 1 }),
      inner = new T.Group()
    inner.rotation.set(-0.12, 0.34, 0)
    g.add(inner)
    put(inner, slab(0.98, 0.09, 0.035), crust, 0, 0.03, -0.2)
    put(inner, slab(0.99, 0.05, 0.03), kaya, 0, 0.03, -0.05)
    ;[-0.2, 0.12].forEach((x, i) => put(inner, ball(0.07), kaya, x, 0.06 + i * 0.03, 0.08).scale.set(1.2, 1, 0.7))
    put(inner, slab(0.98, 0.09, 0.035), crust, 0, 0.03, 0.08)
    put(inner, slab(0.84, 0.02, 0.012), soft, 0, 0.09, 0.185)
    put(inner, new T.BoxGeometry(0.24, 0.2, 0.07, 4, 4, 4), mat('#FFD54A', { roughness: 0.22, clearcoat: 1 }), 0.02, 0.5, 0.25, [0, 0, 0.24])
  },
  /* shot */
  popcorn(g) {
    const N = 14,
      red = mat('#E8433F'),
      white = mat('#FFFAF2')
    for (let i = 0; i < N; i++)
      put(g, new T.CylinderGeometry(0.37, 0.265, 0.56, 4, 1, true, (i / N) * TAU, TAU / N), i % 2 ? red : white, 0, 0.29, 0).material.side =
        T.DoubleSide
    put(g, new T.CylinderGeometry(0.265, 0.255, 0.03, 40), white, 0, 0.015, 0)
    put(g, new T.TorusGeometry(0.37, 0.018, 10, 48), white, 0, 0.57, 0, [Math.PI / 2, 0, 0])
    const corn = ['#FFF4D2', '#FFE7A3', '#FFFBEF'].map(c => mat(c, { roughness: 0.7, clearcoat: 0.15 }))
    let k = 7
    const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647
    ;[
      [0, 0.62, 0],
      [0.2, 0.6, 0.12],
      [-0.2, 0.6, 0.12],
      [0.02, 0.6, 0.27],
      [0.23, 0.6, -0.12],
      [-0.23, 0.6, -0.12],
      [0, 0.6, -0.22],
      [0.11, 0.75, 0.12],
      [-0.12, 0.75, 0.1],
      [0, 0.76, -0.08],
      [0.16, 0.72, 0],
      [-0.17, 0.73, -0.02],
      [0.01, 0.87, 0.04],
      [0.35, 0.57, 0.06],
      [-0.34, 0.58, 0.08],
    ].forEach(([x, y, z], i) => {
      for (let j = 0; j < 4; j++)
        put(g, ball(0.075 + rnd() * 0.03, 14), corn[(i + j) % 3], x + (rnd() - 0.5) * 0.13, y + (rnd() - 0.5) * 0.1, z + (rnd() - 0.5) * 0.13)
    })
  },
  /* assets handed over, before it melts */
  icecream(g) {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const x = c.getContext('2d') as CanvasRenderingContext2D
    x.fillStyle = '#E7AE62'
    x.fillRect(0, 0, 128, 128)
    x.strokeStyle = '#B9742F'
    x.lineWidth = 6
    for (let i = -128; i < 256; i += 32) {
      x.beginPath()
      x.moveTo(i, 0)
      x.lineTo(i + 128, 128)
      x.moveTo(i + 128, 0)
      x.lineTo(i, 128)
      x.stroke()
    }
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(3, 1)
    put(g, new T.ConeGeometry(0.235, 0.5, 36), mat('#FFFFFF', { map: t, roughness: 0.6, clearcoat: 0.2 }), 0, 0.25, 0, [Math.PI, 0, 0])
    const pink = mat('#FF9DB8', { roughness: 0.36 }),
      mint = mat('#9FE3CB', { roughness: 0.36 })
    put(g, ball(0.265, 32), pink, 0, 0.6, 0)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU
      put(g, ball(0.075), pink, Math.cos(a) * 0.215, 0.5 - (i % 3) * 0.022, Math.sin(a) * 0.215)
    }
    put(g, ball(0.215, 32), mint, 0.01, 0.88, 0)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU
      put(g, ball(0.055), mint, 0.01 + Math.cos(a) * 0.175, 0.8 - (i % 2) * 0.02, Math.sin(a) * 0.175)
    }
    put(g, ball(0.075), mat('#E5324B', { roughness: 0.12, clearcoat: 1 }), 0.03, 1.1, 0.02)
    put(g, new T.CylinderGeometry(0.009, 0.009, 0.13, 6), mat('#5E8F3C'), 0.06, 1.2, 0.02, [0, 0, -0.4])
    ;['#FFD23F', '#5AA9F0', '#FF6F61', '#FFFFFF'].forEach((q, i) =>
      put(g, new T.CapsuleGeometry(0.013, 0.045, 3, 8), mat(q), Math.sin(i * 1.7) * 0.13, 0.97 - i * 0.02, 0.15 + i * 0.008, [0.4, 0, i * 1.1]),
    )
  },
  /* edited: the drink of late evenings */
  boba(g) {
    const tea = mat('#D79C68', { roughness: 0.16, clearcoat: 1 }),
      pearl = mat('#33201C', { roughness: 0.12, clearcoat: 1 }),
      clear = mat('#FFFFFF', { transparent: true, opacity: 0.34, roughness: 0.04, depthWrite: false }),
      rim = mat('#FFFFFF')
    put(g, new T.CylinderGeometry(0.285, 0.215, 0.6, 44), tea, 0, 0.31, 0)
    put(g, new T.CylinderGeometry(0.287, 0.278, 0.07, 44), mat('#F5DDBE', { roughness: 0.3 }), 0, 0.585, 0)
    put(g, new T.CylinderGeometry(0.22, 0.2, 0.03, 40), rim, 0, 0.015, 0)
    ;[
      [0.055, 0.222, 13, 0],
      [0.125, 0.23, 13, 0.24],
      [0.19, 0.238, 9, 0.1],
    ].forEach(([y, r, n, o]) => {
      for (let i = 0; i < n; i++)
        put(g, ball(0.042, 14), pearl, Math.cos((i / n) * TAU + o) * (r - 0.012), y + 0.02, Math.sin((i / n) * TAU + o) * (r - 0.012))
    })
    put(g, new T.TorusGeometry(0.292, 0.026, 12, 48), rim, 0, 0.625, 0, [Math.PI / 2, 0, 0])
    put(g, new T.SphereGeometry(0.28, 36, 16, 0, TAU, 0, Math.PI / 2), clear, 0, 0.63, 0).castShadow = false
    put(g, new T.CylinderGeometry(0.05, 0.05, 0.78, 18), mat('#FF5A6E', { roughness: 0.25 }), 0.06, 0.84, 0.02, [0, 0, -0.2])
  },
  /* designed: the pretty one */
  cake(g) {
    const inner = new T.Group()
    inner.rotation.y = -0.5
    g.add(inner)
    const wedge = (h: number, r: number, b = 0.018) => {
      const s = new T.Shape(),
        a = 0.42
      s.moveTo(0, -0.46)
      s.lineTo(Math.sin(a) * r, -0.46 + Math.cos(a) * r)
      s.quadraticCurveTo(0, -0.46 + r * 1.1, -Math.sin(a) * r, -0.46 + Math.cos(a) * r)
      s.closePath()
      return new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 16 })
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI)
        .translate(0, h, 0)
    }
    const sponge = mat('#FFD98A', { roughness: 0.85, clearcoat: 0.05 }),
      cream = mat('#FFF8EE', { roughness: 0.35 }),
      jam = mat('#F0536E', { roughness: 0.16, clearcoat: 1 }),
      pink = mat('#FFB3C7', { roughness: 0.32 })
    put(inner, wedge(0.16, 0.92), sponge, 0, 0.02, 0)
    put(inner, wedge(0.045, 0.93), cream, 0, 0.2, 0)
    put(inner, wedge(0.03, 0.92), jam, 0, 0.26, 0)
    put(inner, wedge(0.14, 0.92), sponge, 0, 0.31, 0)
    put(inner, wedge(0.09, 0.95, 0.03), pink, 0, 0.49, 0)
    ;[
      [-0.2, 0.36],
      [0, 0.42],
      [0.2, 0.36],
    ].forEach(([x, z]) => put(inner, ball(0.085), cream, x, 0.63, -z))
    const b = new T.Group()
    b.position.set(0, 0.6, -0.06)
    inner.add(b)
    const berry = put(b, ball(0.165, 28), jam, 0, 0.15, 0)
    berry.scale.set(1, 1.18, 1)
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4,
        y = 0.92 - (i / 16) * 1.5,
        r = Math.sqrt(1 - Math.min(0.98, y * y))
      put(b, ball(0.013, 8), mat('#FFE08A'), Math.cos(a) * r * 0.166, 0.15 + y * 0.195, Math.sin(a) * r * 0.166)
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU,
        l = put(b, new T.ConeGeometry(0.038, 0.13, 8), mat('#5CB85A'), Math.cos(a) * 0.06, 0.35, Math.sin(a) * 0.06)
      l.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25)
    }
  },
  /* posted: the king of fruits */
  durian(g) {
    const R = 0.42,
      skin = mat('#93A83C', { roughness: 0.62, clearcoat: 0.25 }),
      tip = mat('#B7C456', { roughness: 0.55, clearcoat: 0.3 }),
      husk = mat('#FFF0C9', { roughness: 0.7, clearcoat: 0.1 }),
      flesh = mat('#FFD04A', { roughness: 0.24, clearcoat: 0.9 }),
      N = 210,
      up = new T.Vector3(0, 1, 0),
      open = new T.Vector3(-0.12, 0.12, 1).normalize(),
      v = new T.Vector3()
    const body = put(g, ball(R, 40), skin, 0, 0.47, 0)
    body.scale.set(1, 1.06, 1)
    const cone = new T.ConeGeometry(0.058, 0.13, 6)
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996
      v.set(Math.cos(a) * r, y, Math.sin(a) * r)
      if (v.dot(open) > 0.8) continue
      const o = put(g, cone, i % 3 ? skin : tip, v.x * R * 1.08, 0.47 + v.y * R * 1.14, v.z * R * 1.08)
      o.quaternion.setFromUnitVectors(up, v)
    }
    const face = new T.Group()
    face.position.set(open.x * R * 0.86, 0.47 + open.y * R, open.z * R * 0.8)
    g.add(face)
    const bed = put(face, ball(0.27, 30), husk)
    bed.scale.set(1, 1.08, 0.42)
    ;[
      [-0.085, 0.06, 0.1, 0.115, 0.14],
      [0.095, 0.01, 0.1, 0.1, 0.15],
      [-0.03, -0.13, 0.1, 0.1, 0.085],
    ].forEach(([x, y, z, a, b]) => put(face, ball(1, 24), flesh, x, y, z).scale.set(a, b, 0.085))
    put(g, new T.CylinderGeometry(0.045, 0.06, 0.16, 14), mat('#8A6A3A'), 0.02, 1.0, 0, [0, 0, -0.14])
  },
}
/* A durian is made of more than two hundred pieces. Everything of one material becomes one piece, or a phone would have to draw each of them. */
function pack(g: THREE.Group) {
  const by = new Map<THREE.Material, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>(),
    out = new T.Group()
  g.updateMatrixWorld(true)
  g.traverse(o => {
    if (!(o instanceof T.Mesh)) return
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
    by.set(mesh.material, [...(by.get(mesh.material) || []), mesh])
  })
  by.forEach((l, m) => {
    const parts = l.map(o => (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld)),
      geo = new T.BufferGeometry()
    ;(
      [
        ['position', 3],
        ['normal', 3],
        ['uv', 2],
      ] as const
    ).forEach(([n, w]) => {
      const a = new Float32Array(parts.reduce((s, p) => s + p.attributes.position.count, 0) * w)
      let at = 0
      parts.forEach(p => {
        a.set(p.attributes[n].array, at)
        at += p.attributes[n].array.length
      })
      geo.setAttribute(n, new T.BufferAttribute(a, w))
    })
    parts.forEach(p => p.dispose())
    l.forEach(o => o.geometry.dispose())
    const one = put(out, geo, m)
    one.castShadow = l[0].castShadow
  })
  return out
}
export function model(three: Three, kind: FoodKind): THREE.Group {
  T = three
  if (!done[kind]) {
    const g = new T.Group()
    MAKE[kind](g)
    done[kind] = pack(g)
  }
  return done[kind].clone(true)
}
/* A white plate with a rim, its middle at 0. */
export function plate(three: Three): THREE.Group {
  T = three
  const g = new T.Group(),
    p = [
      [0, 0.02],
      [0.5, 0.02],
      [0.56, 0.03],
      [0.86, 0.13],
      [0.9, 0.15],
      [0.88, 0.165],
      [0.82, 0.15],
      [0.54, 0.07],
      [0, 0.06],
    ].map(q => new T.Vector2(...q))
  put(g, new T.LatheGeometry(p, 56), mat('#FFFFFF', { roughness: 0.18, clearcoat: 1, side: T.DoubleSide }))
  put(g, new T.TorusGeometry(0.885, 0.016, 8, 64), mat('#0F8A7C'), 0, 0.158, 0, [Math.PI / 2, 0, 0])
  return g
}

/** What falls when somebody bites. */
export const CRUMB: Record<FoodKind, string> = {
  toast: '#E3A35C',
  popcorn: '#FFE7A3',
  icecream: '#FFB6CB',
  boba: '#5A3A30',
  cake: '#FFC4D2',
  durian: '#FFD04A',
}
