import type * as THREE from 'three'
import { load, studio } from '@/lib/marketing/buddy/bodies'
import type { Shots } from '@/lib/marketing/home/room'
import { blobOf } from './pictures'

// The small photo studio (Marketing View v2, note 03 — pictures 03c and 03d): a model of one's own, opened by three's own
// loaders, turned by hand, tipped over by quarter turns, then photographed from eight sides in the light the furniture was
// made in. The room draws those pictures and never the model. Loaded — `three` with it — only when a file is opened.

/** Why a file is not shown, in plain words. */
export const WHY = {
  kind: 'This file cannot be opened here. Save it as GLB first',
  apart: 'This file needs other files. Save it as one GLB',
  packed: 'This one is compressed in a way that cannot be opened here. Save it again without compression',
  big: 'That is over 60 MB. Save a lighter one',
  webgl: 'This browser cannot show 3D',
  empty: 'There is nothing to show in this file',
} as const
export type Why = keyof typeof WHY
export class Refused extends Error {
  constructor(readonly why: Why) { super(why) }
}
export const MAX = 60 * 1024 * 1024
export type FileKind = 'glb' | 'gltf' | 'obj' | 'stl'

/** What a file is, by what it begins with and how it is called; an FBX, a ZIP or a picture is none of them. */
export function kindOf(name: string, head: ArrayBuffer): FileKind | null {
  if (head.byteLength >= 4 && new DataView(head).getUint32(0, true) === 0x46546c67) return 'glb'
  const end = /\.(\w+)$/.exec(name.toLowerCase())?.[1]
  return end === 'gltf' || end === 'obj' || end === 'stl' ? end : null
}
/** A GLTF in one piece carries its corners and its pictures in itself. */
export function inOnePiece(json: unknown): boolean {
  const j = json as { buffers?: { uri?: string }[]; images?: { uri?: string }[] } | null
  const apart = (x: { uri?: string }) => typeof x.uri === 'string' && !x.uri.startsWith('data:')
  return !!j && !(j.buffers ?? []).some(apart) && !(j.images ?? []).some(apart)
}
/** The words of a GLB, without its corners. */
function jsonOf(buf: ArrayBuffer): unknown {
  const d = new DataView(buf)
  return d.getUint32(16, true) === 0x4e4f534a ? JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, d.getUint32(12, true)))) : null
}
const nameFrom = (file: string) => (file.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim() || 'My model').slice(0, 24).trim()

export interface Opened { object: THREE.Object3D; name: string; kind: FileKind }
export async function openModel(file: File): Promise<Opened> {
  if (file.size > MAX) throw new Refused('big')
  const buf = await file.arrayBuffer()
  const kind = kindOf(file.name, buf)
  if (!kind) throw new Refused('kind')
  const T = await load([])
  const name = nameFrom(file.name)
  // A material of its own where the file has none: clay. Seen from both sides — such a file may have a face inside out.
  const dyed = (g: THREE.BufferGeometry) => new T.MeshStandardMaterial({
    ...(g.hasAttribute('color') ? { vertexColors: true } : { color: new T.Color().setRGB(0.76, 0.31, 0.16) }), roughness: 0.6, side: T.DoubleSide,
  })
  let object: THREE.Object3D
  if (kind === 'stl') {
    const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js')
    const g = new STLLoader().parse(buf)
    // Many write 0 for the way each face looks — it would be black: reckoned from its corners instead.
    g.deleteAttribute('normal')
    object = new T.Mesh(g, dyed(g))
  } else if (kind === 'obj') {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js')
    object = new OBJLoader().parse(new TextDecoder().decode(buf))
    object.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = dyed((o as THREE.Mesh).geometry) })
  } else {
    const text = kind === 'gltf' ? new TextDecoder().decode(buf) : ''
    let json: unknown
    try { json = kind === 'gltf' ? JSON.parse(text) : jsonOf(buf) } catch { throw new Refused('kind') }
    if (!json) throw new Refused('kind')
    if (!inOnePiece(json)) throw new Refused('apart')
    const needs = (json as { extensionsRequired?: string[] }).extensionsRequired ?? []
    const [{ GLTFLoader }, { DRACOLoader, DRACO_GLTF_CONFIG }, { MeshoptDecoder }] = await Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/loaders/DRACOLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ])
    if (needs.includes('KHR_texture_basisu')) throw new Refused('packed')
    const draco = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG)
    try {
      const made = await new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).parseAsync(kind === 'gltf' ? text : buf, '')
      object = made.scene
    } catch {
      throw new Refused(needs.some(x => /draco|meshopt/i.test(x)) ? 'packed' : 'kind')
    } finally {
      draco.dispose()
    }
  }
  let n = 0
  object.traverse(o => {
    const m = o as THREE.Mesh
    // Lamps and cameras of the file stay out of the studio.
    if ((o as THREE.Light).isLight) o.visible = false
    if (!m.isMesh) return
    n += m.geometry.getAttribute('position')?.count ?? 0
    if (!m.geometry.hasAttribute('normal')) m.geometry.computeVertexNormals()
    m.castShadow = m.receiveShadow = true
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      const std = x as THREE.MeshStandardMaterial
      // A toy, not a mirror: bare metal is black in so small a room.
      if (std.isMeshStandardMaterial) std.metalness = Math.min(std.metalness, 0.3)
    }
  })
  if (!n) throw new Refused('empty')
  return { object, name, kind }
}

/** Seen from .3 rad above, as every piece. */
const LOOK = 0.3
const C = Math.cos(LOOK)
const S = Math.sin(LOOK)
const UNIT = 96
/** Small, medium, large: its longest side in units. */
const SIZES = [1.7, 2.9, 4.7]
type Box = [l: number, r: number, b: number, t: number]

export class Studio {
  private readonly turn: THREE.Group
  private readonly pose: THREE.Group
  private readonly cam: THREE.OrthographicCamera
  private readonly key: THREE.DirectionalLight
  private points = new Float32Array(0)
  /** Its sides, the longest being 1. */
  size: [number, number, number] = [1, 1, 1]
  private constructor(private readonly T: typeof THREE, private readonly ren: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    this.turn = new T.Group()
    this.pose = new T.Group()
    this.turn.add(this.pose)
    scene.add(this.turn)
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, -60, 60)
    this.cam.rotation.x = -LOOK
    this.key = scene.children.find(o => (o as THREE.DirectionalLight).isDirectionalLight && o.castShadow) as THREE.DirectionalLight
    this.key.position.set(-3.4, 8.6, 6.2)
    this.key.shadow.mapSize.set(2048, 2048)
  }
  static async open(): Promise<Studio> {
    const T = await load([])
    let ren: THREE.WebGLRenderer
    try {
      ren = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    } catch {
      throw new Refused('webgl')
    }
    ren.setClearColor(0, 0)
    ren.setPixelRatio(1)
    return new Studio(T, ren, studio(ren).scene)
  }
  close() {
    this.drop()
    this.scene.environment?.dispose()
    this.ren.dispose()
    this.ren.forceContextLoss()
  }
  private drop() {
    for (const o of [...this.pose.children]) {
      this.pose.remove(o)
      o.traverse(x => {
        const m = x as THREE.Mesh
        if (!m.isMesh) return
        m.geometry.dispose()
        for (const y of Array.isArray(m.material) ? m.material : [m.material]) {
          for (const v of Object.values(y)) if ((v as THREE.Texture | null)?.isTexture) (v as THREE.Texture).dispose()
          y.dispose()
        }
      })
    }
  }
  /** On the floor: tipped over by quarter turns, its foot at 0, its longest side 1. */
  stand(o: THREE.Object3D, tip: number) {
    const { T, pose, turn } = this
    if (!pose.children.includes(o)) {
      this.drop()
      pose.add(o)
    }
    turn.rotation.y = 0
    turn.scale.setScalar(1)
    pose.position.set(0, 0, 0)
    pose.scale.setScalar(1)
    pose.rotation.x = (tip * Math.PI) / 2
    pose.updateMatrixWorld(true)
    // Its corners — all of them, or every so many of a very fine one.
    const all: THREE.Mesh[] = []
    let n = 0
    pose.traverse(x => { if ((x as THREE.Mesh).isMesh && x.visible) { all.push(x as THREE.Mesh); n += (x as THREE.Mesh).geometry.getAttribute('position').count } })
    const step = Math.max(1, Math.floor(n / 300_000))
    const pts: number[] = []
    const v = new T.Vector3()
    const box = new T.Box3()
    for (const m of all) {
      const count = m.geometry.getAttribute('position').count
      for (let i = 0; i < count; i += step) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld)
        if (!Number.isFinite(v.x + v.y + v.z)) continue
        box.expandByPoint(v)
        pts.push(v.x, v.y, v.z)
      }
    }
    if (box.isEmpty()) throw new Refused('empty')
    const d = box.getSize(new T.Vector3())
    const k = 1 / (Math.max(d.x, d.y, d.z) || 1)
    const mid = box.getCenter(new T.Vector3())
    pose.scale.setScalar(k)
    pose.position.set(-mid.x * k, -box.min.y * k, -mid.z * k)
    this.points = Float32Array.from(pts, (p, i) => (i % 3 === 0 ? p - mid.x : i % 3 === 1 ? p - box.min.y : p - mid.z) * k)
    this.size = [d.x * k, d.y * k, d.z * k]
  }
  /** Half its width and depth on the floor, turned. */
  private foot(yaw: number, size: number): [number, number] {
    const [c, s] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))]
    return [((this.size[0] * c + this.size[2] * s) / 2) * size, ((this.size[0] * s + this.size[2] * c) / 2) * size]
  }
  /** One picture: what stands between l, r, b and t of the view, on `out`, with the soft shadow under it. */
  private shoot(out: CanvasRenderingContext2D, at: { x: number; y: number; k: number }, yaw: number, size: number, [l, r, b, t]: Box) {
    const { ren, cam, key, turn, scene } = this
    const w = Math.ceil((r - l) * at.k)
    const h = Math.ceil((t - b) * at.k)
    const over = Math.min(2, 4096 / Math.max(w, h))
    turn.rotation.y = yaw
    turn.scale.setScalar(size)
    turn.updateMatrixWorld(true)
    Object.assign(cam, { left: l, right: l + w / at.k, bottom: b, top: b + h / at.k })
    cam.updateProjectionMatrix()
    const reach = (Math.hypot(...this.size) * size) / 2 + 0.4
    key.position.set(-3.4, 8.6, 6.2)
    key.target.position.set(0, (this.size[1] * size) / 2, 0)
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 40 })
    key.shadow.camera.updateProjectionMatrix()
    ren.setSize(Math.round(w * over), Math.round(h * over), false)
    ren.render(scene, cam)
    // The shadow it stands in.
    const [hx, hz] = this.foot(yaw, size)
    const [X, Y] = [at.x + (-l + size * 0.025) * at.k, at.y + (b + h / at.k) * at.k]
    out.save()
    out.beginPath()
    out.rect(at.x, at.y, w, h)
    out.clip()
    for (const [q, a] of [[1.3, 0.15], [1.04, 0.19]] as const) {
      const rx = (hx * q + 0.12) * at.k
      const ry = (hz * q + 0.16) * S * at.k
      out.save()
      out.translate(X, Y)
      out.scale(1, ry / rx)
      const g = out.createRadialGradient(0, 0, 0, 0, 0, rx)
      for (const [when, by] of [[0, 1], [0.62, 0.8], [1, 0]] as const) g.addColorStop(when, `rgba(74,42,16,${a * by})`)
      out.fillStyle = g
      out.fillRect(-rx, -rx, rx * 2, rx * 2)
      out.restore()
    }
    out.imageSmoothingQuality = 'high'
    out.drawImage(ren.domElement, at.x, at.y, w, h)
    out.restore()
    return { w, h, box: [l, b + h / at.k, w / at.k, h / at.k], foot: [hx, hz] }
  }
  /** In the window, as it is turned. */
  look(el: HTMLCanvasElement, yaw: number) {
    const x = el.getContext('2d')
    if (!x) return
    const round = Math.hypot(this.size[0], this.size[2]) / 2
    const top = this.size[1] * C + round * S
    const low = -round * S
    const half = Math.max(round * 1.06, 0.3, ((top - low) * 0.56 * el.width) / el.height) * 1.12
    const mid = (top + low) / 2
    const up = (half * el.height) / el.width
    x.clearRect(0, 0, el.width, el.height)
    this.shoot(x, { x: 0, y: 0, k: el.width / (half * 2) }, yaw, 1, [-half, half, mid - up, mid + up])
  }
  /** What it covers of the view, turned. */
  private cover(yaw: number, size: number): Box {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
    const p = this.points
    let [l, r, b, t] = [1e9, -1e9, 1e9, -1e9]
    for (let i = 0; i < p.length; i += 3) {
      const x = (c * p[i] + s * p[i + 2]) * size
      const y = p[i + 1] * size * C - (c * p[i + 2] - s * p[i]) * size * S
      if (x < l) l = x
      if (x > r) r = x
      if (y < b) b = y
      if (y > t) t = y
    }
    const [hx, hz] = this.foot(yaw, size)
    return [Math.min(l, -hx * 1.32 - 0.1) - 0.1, Math.max(r, hx * 1.32 + 0.3) + 0.1, Math.min(b, -(hz * 1.32 + 0.16) * S) - 0.05, t + 0.08]
  }
  /** Eight sides on one sheet, from the one it is turned to, at 96 px to a unit and 640 px at most. */
  async eight(yaw: number, size: 0 | 1 | 2): Promise<{ sheet: Blob; shots: Shots }> {
    // A flat, wide thing a little larger: it would look small beside the rest.
    const units = SIZES[size] * (this.size[1] > 0.95 || this.size[0] < 0.7 ? 1 : 1.25)
    const views = Array.from({ length: 8 }, (_, i) => {
      const at = yaw + (i * Math.PI) / 4
      const box = this.cover(at, units)
      const k = Math.min(UNIT, 640 / Math.max(box[1] - box[0], box[3] - box[2]))
      return { at, box, k, w: Math.ceil((box[1] - box[0]) * k), h: Math.ceil((box[3] - box[2]) * k) }
    })
    const GAP = 4
    const rows = [views.slice(0, 4), views.slice(4)]
    const high = rows.map(r => Math.max(...r.map(v => v.h)))
    const page = document.createElement('canvas')
    page.width = Math.max(...rows.map(r => r.reduce((n, v) => n + v.w + GAP, 0)))
    page.height = high[0] + GAP + high[1]
    const x = page.getContext('2d')
    if (!x) throw new Refused('webgl')
    const r3 = (n: number) => Math.round(n * 1000) / 1000
    const sides: Shots['sides'][number][] = []
    rows.forEach((r, j) => {
      let left = 0
      for (const v of r) {
        const at = { x: left, y: j ? high[0] + GAP : 0, k: v.k }
        const made = this.shoot(x, at, v.at, units, v.box)
        sides.push({ at: [at.x, at.y, made.w, made.h], box: made.box.map(r3), foot: made.foot.map(r3) })
        left += v.w + GAP
      }
    })
    const sheet = await blobOf(page, 0.9)
    if (!sheet) throw new Refused('webgl')
    return { sheet, shots: { w: page.width, h: page.height, sides } }
  }
}
