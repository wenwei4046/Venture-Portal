import { describe, expect, it } from 'vitest'
import type * as THREE from 'three'
import { inOnePiece, kindOf, MAX, openModel, Refused, WHY } from './studio'

// Upload 3D's files (Marketing View v2, 2026-12-27 — note 03): what is opened, what is refused and why. The studio itself —
// its light, the turning, the eight pictures — needs a graphics card; it was held against pictures 03c and 03d by eye.

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer
const file = (name: string, body: BlobPart) => new File([body], name)
const why = (f: File) => openModel(f).then(() => null, e => (e instanceof Refused ? e.why : e))
const meshes = (o: THREE.Object3D) => { const l: THREE.Mesh[] = []; o.traverse(x => { if ((x as THREE.Mesh).isMesh) l.push(x as THREE.Mesh) }); return l }

/** A printer's file as many write it: the way each face looks left at 0. */
function stl(tri: number[][][]) {
  const b = new ArrayBuffer(84 + 50 * tri.length)
  const d = new DataView(b)
  d.setUint32(80, tri.length, true)
  tri.forEach((t, i) => t.flat().forEach((n, j) => d.setFloat32(84 + 50 * i + 12 + 4 * j, n, true)))
  return b
}

describe('what a file is', () => {
  it('a GLB by what it begins with, whatever it is called; the others by their ending', () => {
    expect(kindOf('sofa.bin', bytes('glTF and more'))).toBe('glb')
    expect(['a.GLTF', 'a.obj', 'a.StL'].map(n => kindOf(n, bytes('x')))).toEqual(['gltf', 'obj', 'stl'])
    expect(['a.fbx', 'a.zip', 'a.jpg', 'glb', 'a.glb'].map(n => kindOf(n, bytes('x')))).toEqual([null, null, null, null, null])
  })
  it('a GLTF is one piece when its corners and pictures are inside it', () => {
    expect(inOnePiece({ buffers: [{ uri: 'data:application/octet-stream;base64,AA' }], images: [{}] })).toBe(true)
    expect(inOnePiece({ buffers: [{ uri: 'sofa.bin' }] })).toBe(false)
    expect(inOnePiece({ buffers: [{}], images: [{ uri: 'wood.png' }] })).toBe(false)
    expect(inOnePiece(null)).toBe(false)
  })
})

describe('refused, in plain words', () => {
  it('by its kind, its loose files, its weight, or for being empty', async () => {
    expect(await why(file('chair.fbx', 'Kaydara FBX Binary'))).toBe('kind')
    expect(await why(file('chair.gltf', JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'chair.bin' }] })))).toBe('apart')
    expect(await why(file('chair.gltf', '{ not json'))).toBe('kind')
    expect(await why(file('nothing.obj', '# nothing'))).toBe('empty')
    expect(await why(file('packed.gltf', JSON.stringify({ asset: { version: '2.0' }, extensionsRequired: ['KHR_texture_basisu'], scenes: [{}] })))).toBe('packed')
    const heavy = file('big.stl', 'x')
    Object.defineProperty(heavy, 'size', { value: MAX + 1 })
    expect(await why(heavy)).toBe('big')
    for (const w of Object.values(WHY)) expect(w).not.toMatch(/undefined|error|parse|\.$/i)
  }, 20_000)
})

describe('opened', () => {
  it('an STL whose faces say nothing of the way they look is lit all the same — it was black', async () => {
    const { object, name, kind } = await openModel(file('small_side-table.STL', stl([[[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [0, 1, 0], [0, 0, 1]]])))
    expect([name, kind]).toEqual(['small side table', 'stl'])
    const [m] = meshes(object)
    const n = m.geometry.getAttribute('normal')
    expect(Array.from({ length: n.count }, (_, i) => Math.round(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))))).toEqual([1, 1, 1, 1, 1, 1])
    // Clay, seen from both sides: a face may be inside out.
    const T = await import('three')
    expect((m.material as THREE.MeshStandardMaterial).side).toBe(T.DoubleSide)
  }, 20_000)
  it('an OBJ of its corners alone; a name of 24 letters at most', async () => {
    const { object, name, kind } = await openModel(file('a very long name for a very small stool.obj', 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4'))
    expect([name, kind, meshes(object).length]).toEqual(['a very long name for a v', 'obj', 1])
    expect(meshes(object)[0].geometry.hasAttribute('normal')).toBe(true)
  }, 20_000)
})
