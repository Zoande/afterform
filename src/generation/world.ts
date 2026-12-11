import { hash, mix, noise, smooth, type Vec } from '../core/math'
export const CHUNK = 64,
  LIMIT = 2048,
  GEN = 1
export const SITES = {
  cave: [0, -10],
  basin: [2, 12],
  plains: [163, 46],
  trench: [-179, 38],
} as const
export const biomes = {
  basin: {
    name: 'Oxide Basin',
    density: 0.27,
    species: ['tree', 'sac', 'spore'],
    mist: 0.38,
    wind: 0.6,
  },
  plains: {
    name: 'Failed Growth Plains',
    density: 0.87,
    species: ['tree', 'spore', 'sac'],
    mist: 0.8,
    wind: 0.35,
  },
  trench: {
    name: 'Shadow Trench',
    density: 0.44,
    species: ['lumen', 'sac', 'tree'],
    mist: 0.56,
    wind: 0.18,
  },
} as const
export type Kind =
  | 'tree'
  | 'spore'
  | 'sac'
  | 'lumen'
  | 'rock'
  | 'rib'
  | 'arch'
  | 'mesa'
  | 'cave'
  | 'relic'
  | 'gravel'
export interface Spawn {
  id: string
  kind: Kind
  pos: Vec
  size: number
  yaw: number
  variant: number
}
export interface GenConfig {
  seed: number
  relief: number
  density: number
  scale: number
}
export const defaultGen: GenConfig = { seed: 7319, relief: 1, density: 1, scale: 1 }
export function weights(x: number, z: number, seed: number) {
  const warp = (noise(x * 0.009, z * 0.009, seed + 21) - 0.5) * 39
  return {
    growth: smooth(65, 145, x + warp + 24 * Math.sin(z * 0.004)),
    shadow: smooth(78, 158, -x + warp + 12 * Math.sin(z * 0.014)),
  }
}
export function region(x: number, z: number, s: number) {
  const b = weights(x, z, s)
  return b.growth > 0.53 ? 'plains' : b.shadow > 0.53 ? 'trench' : 'basin'
}
export function elevation(x: number, z: number, c: GenConfig) {
  const n = (f: number, k: number) => noise(x * f, z * f, c.seed + k)
  const { shadow, growth } = weights(x, z, c.seed)
  const channel = x - 26 * Math.sin(z * 0.024) - 12
  const ridge = Math.max(0, 1 - Math.abs(n(0.008, 2) * 2 - 1))
  const escarp = smooth(0.52, 0.72, n(0.009, 3)) * smooth(62, 185, Math.hypot(x, z)) * 21
  const mountains = smooth(120, 380, Math.hypot(x, z)) * (ridge ** 3 * 40 + escarp)
  const surface = (n(0.015, 1) - 0.5) * 8 + (n(0.047, 5) - 0.5) * 1.8 + (n(0.14, 8) - 0.5) * 0.54
  const relief =
    surface +
    mountains +
    escarp -
    5 * Math.exp((-channel * channel) / 150) +
    growth * ridge * 3 -
    shadow * (29 + 9 * Math.cos(z * 0.019))
  // A walkable shelf around the cave mouth blends back into the basin.
  return c.relief * mix(0, relief, smooth(7, 28, Math.hypot(x, z + 7)))
}
// The canonical two-metre triangles are independent of streaming and render LOD.
export function ground(x: number, z: number, c: GenConfig) {
  const a = Math.floor(x / 2) * 2,
    b = Math.floor(z / 2) * 2,
    u = (x - a) / 2,
    v = (z - b) / 2
  const h = elevation(a, b, c),
    d = elevation(a + 2, b + 2, c)
  return u >= v
    ? h * (1 - u) + elevation(a + 2, b, c) * (u - v) + d * v
    : h * (1 - v) + elevation(a, b + 2, c) * (v - u) + d * u
}
export function caveBlocked(x: number, y: number, z: number) {
  if (z > 1 || z < -19 || Math.abs(x) > 8 || y > 7.5) return false
  const inner = 4.8 + 0.35 * Math.sin(z * 0.6)
  return Math.abs(x) > inner - 0.38 || z < -16.8
}
export function landmarks(c: GenConfig): Spawn[] {
  const rows: [string, Kind, number, number, number, number, number][] = [
    ['threshold', 'cave', 0, -8, 1, 0, 0],
    ['witness', 'arch', 24, 91, 1, 0.12, 0],
    ['thorax', 'rib', -23, 58, 1, 0.38, 0],
    ['far-ribs', 'rib', 97, 161, 1.35, -0.52, 1],
    ['relay', 'relic', 33, 171, 1, -0.28, 0],
    ['first-tree', 'tree', 4.4, 6.6, 1.07, 0.6, 1],
    ['cave-light', 'lumen', -2.7, -8, 0.75, 0.2, 0],
    ['trench-light', 'lumen', -179, 44, 1.35, 0.8, 2],
    ['study-tree', 'tree', 165, 54, 1.65, 0.3, 2],
    ['study-spores', 'spore', 157, 51, 1.3, 1, 1],
  ]
  // The survey route crosses a windbreak of mature, multi-stemmed growths.
  for (let i = 0; i < 20; i++) {
    const x = 146 + hash(i, 32, c.seed) * 40,
      z = 62 + hash(i, 33, c.seed) * 43
    rows.push([
      'windbreak-' + i,
      i % 5 === 0 ? 'spore' : 'tree',
      x,
      z,
      (0.95 + hash(i, 34, c.seed) * 0.95) * c.scale,
      hash(i, 35, c.seed) * 6.28,
      i % 4,
    ])
  }
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2
    let r = 220 + hash(i, 8, c.seed) * 175
    if (
      Math.hypot(Math.sin(a) * r - 163, Math.cos(a) * r - 46) < 80 ||
      Math.hypot(Math.sin(a) * r + 179, Math.cos(a) * r - 38) < 65
    )
      r += 90
    rows.push([
      'butte-' + i,
      'mesa',
      Math.sin(a) * r,
      Math.cos(a) * r,
      0.55 + hash(i, 9, c.seed) * 1.9,
      a,
      i % 4,
    ])
  }
  return rows.map(([id, kind, x, z, size, yaw, variant]) => ({
    id: c.seed + ':' + GEN + ':site:' + id,
    kind,
    pos: [x, ground(x, z, c), z],
    size,
    yaw,
    variant,
  }))
}
export function spawns(cx: number, cz: number, c: GenConfig): Spawn[] {
  const result: Spawn[] = []
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      const ix = cx * 5 + i,
        iz = cz * 5 + j,
        r = (k: number) => hash(ix, iz, c.seed + k)
      const x = ((ix + 0.12 + 0.76 * r(0)) * CHUNK) / 5,
        z = ((iz + 0.12 + 0.76 * r(1)) * CHUNK) / 5
      if (
        Math.hypot(x, z + 7) < 19 ||
        Math.hypot(x - 24, z - 91) < 15 ||
        Math.hypot(x - 165, z - 54) < 5
      )
        continue
      const { growth, shadow } = weights(x, z, c.seed),
        patch = noise(x * 0.034, z * 0.034, c.seed + 20)
      const density = mix(
        mix(biomes.basin.density, biomes.plains.density, growth),
        biomes.trench.density,
        shadow,
      )
      let kind: Kind = 'rock'
      if (r(2) < density * c.density * (0.48 + patch * 0.85)) {
        const choice = r(4)
        kind =
          shadow > 0.5 && choice < 0.65
            ? 'lumen'
            : choice < 0.53
              ? 'tree'
              : choice < 0.78
                ? 'spore'
                : 'sac'
      } else if (r(6) > 0.38) continue
      const size = kind === 'rock' ? 0.26 + r(7) ** 3 * 2.7 : (0.52 + r(7) ** 2 * 1.35) * c.scale
      result.push({
        id: [c.seed, GEN, cx, cz, i, j].join(':'),
        pos: [x, ground(x, z, c), z],
        kind,
        size,
        yaw: r(8) * 6.283,
        variant: Math.floor(r(9) * 4),
      })
    }
  return result
}
export function gravel(cx: number, cz: number, c: GenConfig): Spawn[] {
  const out: Spawn[] = []
  for (let i = 0; i < 115; i++) {
    const r = (k: number) => hash(cx * 127 + i, cz * 181, c.seed + 372 + k)
    const x = (cx + r(0)) * CHUNK,
      z = (cz + r(1)) * CHUNK
    if (noise(x * 0.065, z * 0.065, c.seed + 93) < 0.36) continue
    out.push({
      id: [c.seed, GEN, cx, cz, 'grit', i].join(':'),
      pos: [x, ground(x, z, c) - 0.018, z],
      kind: 'gravel',
      size: 0.42 + r(2) * 1.25,
      yaw: r(3) * 6.28,
      variant: i % 4,
    })
  }
  return out
}
export class World {
  readonly sites: Spawn[]
  private chunks = new Map<string, Spawn[]>()
  constructor(readonly config: GenConfig) {
    this.sites = landmarks(config)
  }
  height = (x: number, z: number) => ground(x, z, this.config)
  chunk(x: number, z: number) {
    const k = x + ',' + z
    let s = this.chunks.get(k)
    if (!s) {
      s = spawns(x, z, this.config)
      this.chunks.set(k, s)
      if (this.chunks.size > 256) this.chunks.delete(this.chunks.keys().next().value!)
    }
    return s
  }
  near(x: number, z: number, r: number) {
    const out: Spawn[] = []
    for (let i = Math.floor((x - r) / CHUNK); i <= Math.floor((x + r) / CHUNK); i++)
      for (let j = Math.floor((z - r) / CHUNK); j <= Math.floor((z + r) / CHUNK); j++)
        out.push(...this.chunk(i, j))
    return [...out, ...this.sites].filter((s) => Math.hypot(s.pos[0] - x, s.pos[2] - z) < r)
  }
}
