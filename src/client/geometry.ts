import { archPoint, archWidth, ribPoint, ribWidth } from '../generation/landmark-geometry'
import { add, sub, mul, cross, norm, dot, mix, hash, stream, type Vec } from '../core/math'
import { CHUNK, elevation, type GenConfig, type Kind } from '../generation/world'
export type Model = Kind | 'stump' | 'log' | 'wall' | 'floor' | 'roof' | 'lamp' | 'cutter'
export type Mesh = { vertices: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> }
const TAU = Math.PI * 2
export const MAT = {
  ground: 0,
  shale: 1,
  bone: 2,
  bark: 3,
  vein: 4,
  sac: 5,
  lumen: 6,
  metal: 7,
  cloth: 8,
  amber: 9,
}
class Builder {
  v: number[] = []
  i: number[] = []
  vertex(p: Vec, n: Vec, m: number, tint = 1) {
    this.v.push(...p, ...n, m, tint)
    return this.v.length / 8 - 1
  }
  finish(): Mesh {
    return { vertices: new Float32Array(this.v), indices: new Uint32Array(this.i) }
  }
  quad(a: number, b: number, c: number, d: number) {
    this.i.push(a, b, c, a, c, d)
  }
  tube(
    path: Vec[],
    radii: number[],
    sides: number,
    mat: number,
    rough = 0.08,
    stretch = 1,
    seed = 1,
  ) {
    const base = this.v.length / 8,
      ring: Vec[][] = [],
      centres: Vec[] = path
    let ux: Vec = [1, 0, 0]
    for (let k = 0; k < path.length; k++) {
      const tangent = norm(sub(path[Math.min(k + 1, path.length - 1)], path[Math.max(0, k - 1)]))
      if (Math.abs(dot(tangent, ux)) > 0.96) ux = [0, 0, 1]
      ux = norm(sub(ux, mul(tangent, dot(ux, tangent))))
      const uy = cross(tangent, ux),
        points: Vec[] = []
      for (let j = 0; j < sides; j++) {
        const a = (TAU * j) / sides,
          r =
            radii[k] *
            (1 +
              rough *
                (Math.sin(a * 3 + seed + k * 0.16) * 0.45 +
                  Math.sin(a * 7 - seed) * 0.32 +
                  (hash(j, k, seed) - 0.5) * 0.8))
        points.push(add(path[k], add(mul(ux, Math.cos(a) * r), mul(uy, Math.sin(a) * r * stretch))))
      }
      ring.push(points)
    }
    for (let k = 0; k < path.length; k++)
      for (let j = 0; j < sides; j++) {
        const a = ring[k][j],
          around = sub(ring[k][(j + 1) % sides], ring[k][(j + sides - 1) % sides])
        const along = sub(ring[Math.min(path.length - 1, k + 1)][j], ring[Math.max(0, k - 1)][j])
        let n = norm(cross(around, along))
        if (dot(n, sub(a, centres[k])) < 0) n = mul(n, -1)
        this.vertex(a, n, mat, 0.96 + 0.08 * hash(j, k, seed))
        if (k < path.length - 1) {
          const ix = base + k * sides + j,
            nx = base + k * sides + ((j + 1) % sides)
          this.quad(ix, nx, nx + sides, ix + sides)
        }
      }
    for (const k of [0, path.length - 1]) {
      const n = norm(sub(path[k], path[k === 0 ? 1 : k - 1])),
        cap = this.vertex(path[k], n, mat)
      for (let j = 0; j < sides; j++)
        this.i.push(cap, base + k * sides + j, base + k * sides + ((j + 1) % sides))
    }
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: number) {
    const p: Vec[] = []
    for (let i = 0; i < 8; i++)
      p.push([x + (i & 1 ? w : -w) / 2, y + (i & 2 ? h : -h) / 2, z + (i & 4 ? d : -d) / 2])
    for (const [a, b, c, e] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
      [2, 6, 7, 3],
      [0, 1, 5, 4],
    ]) {
      const n = norm(sub(mul(add(add(p[a], p[b]), add(p[c], p[e])), 0.25), [x, y, z]))
      const v = [a, b, c, e].map((i) => this.vertex(p[i], n, mat))
      this.quad(v[0], v[1], v[2], v[3])
    }
  }
}
function sweep(
  b: Builder,
  count: number,
  sides: number,
  mat: number,
  fn: (t: number) => Vec,
  radius: (t: number) => number,
  rough = 0.08,
  stretch = 1,
  seed = 1,
) {
  const pts = Array.from({ length: count + 1 }, (_, i) => fn(i / count))
  b.tube(
    pts,
    pts.map((_, i) => Math.max(0.009, radius(i / count))),
    sides,
    mat,
    rough,
    stretch,
    seed,
  )
}
export function geometry(kind: Model, variant = 0, low = false): Mesh {
  const b = new Builder(),
    rng = stream(variant * 703 + kind.charCodeAt(0)),
    m = MAT,
    S = low ? 7 : 13,
    V = variant
  const stalk = (t: number): Vec => [
    Math.sin(t * 3.1 + V) * t * 1.25,
    t * (5.7 + V * 0.55),
    Math.sin(t * 4.3) * t * 0.8,
  ]
  if (kind === 'tree' || kind === 'stump') {
    const end = kind === 'stump' ? 0.105 : 1
    sweep(
      b,
      low ? 7 : 17,
      S,
      m.bark,
      (t) => stalk(t * end),
      (t) => 0.08 + 0.43 * (1 - t * end) ** 1.4 + 0.22 * Math.exp(-t * end * 18),
      0.28,
    )
    for (let i = 0; i < (low ? 4 : 7); i++) {
      const a = i * 2.399 + V,
        L = 1.15 + rng() * 1.8
      sweep(
        b,
        7,
        low ? 4 : 7,
        m.bark,
        (t) => [
          Math.cos(a + t * 0.35) * L * t,
          0.74 * (1 - t) ** 2 - 0.22 * t,
          Math.sin(a + t * 0.35) * L * t,
        ],
        (t) => 0.31 * (1 - t) + 0.025,
        0.23,
      )
    }
    if (kind === 'tree') {
      for (let i = 0; i < 5 + V; i++) {
        const t0 = 0.32 + i * 0.075,
          at = stalk(t0),
          a = i * 2.399 + V * 0.9,
          L = 1.6 + rng() * 1.4
        const branch = (t: number): Vec =>
          add(at, [
            Math.cos(a + t * 0.52) * Math.sin(t * 1.62) * L,
            t * t * 2.5 + t * 0.2,
            Math.sin(a + t * 0.52) * Math.sin(t * 1.62) * L,
          ])
        sweep(b, 9, low ? 5 : 9, m.bone, branch, (t) => 0.24 * (1 - t) ** 0.8 + 0.012, 0.14)
        if (!low)
          for (let j = 0; j < 2; j++) {
            const v = branch(0.45 + j * 0.24)
            sweep(
              b,
              6,
              5,
              m.bark,
              (t) =>
                add(v, [
                  Math.cos(a + 0.9) * t * 0.7,
                  t * (1 + t) * 0.62,
                  Math.sin(a + 0.9) * t * 0.7,
                ]),
              (t) => 0.1 * (1 - t) + 0.009,
            )
          }
      }
      if (V >= 1) {
        // Suture-like bridges between two axial tendons form a slitted, tilted crown.
        for (let l = 0; l < (V === 3 ? 3 : 2); l++) {
          const start = stalk(0.36 + l * 0.12),
            a = V * 1.7 + l * 2.37,
            axis: Vec = [Math.cos(a), 0, Math.sin(a)]
          const tendon = (t: number, bend: number): Vec =>
            add(
              start,
              add(mul(axis, 1.14 * t + Math.sin(t * Math.PI) * bend), [
                Math.sin(t * 3.5) * 0.24,
                t * (3.25 + V * 0.24),
                0,
              ]),
            )
          sweep(
            b,
            12,
            low ? 5 : 8,
            m.bark,
            (t) => tendon(t, 1.14),
            (t) => 0.12 * (1 - t) + 0.025,
            0.18,
          )
          sweep(
            b,
            12,
            low ? 5 : 8,
            m.bone,
            (t) => tendon(t, -0.31),
            (t) => 0.13 * (1 - t) + 0.025,
            0.17,
          )
          for (let k = 1; k <= (low ? 4 : 9); k++) {
            const f = k / (low ? 5 : 10),
              v = tendon(f, -0.31),
              w = tendon(Math.min(0.97, f + 0.075), 1.14)
            sweep(
              b,
              4,
              4,
              m.vein,
              (t) => add(add(v, mul(sub(w, v), t)), [0, -Math.sin(t * Math.PI) * 0.17, 0]),
              (t) => 0.024 + 0.028 * Math.sin(t * Math.PI),
              0.07,
              0.75,
            )
          }
        }
      }
      if (!low)
        for (let j = 0; j < 6; j++) {
          const a = (j * TAU) / 6
          sweep(
            b,
            16,
            5,
            m.vein,
            (t) => {
              const r = 0.1 + 0.48 * (1 - t) ** 1.4
              return add(stalk(t), [Math.cos(a + t * 3) * r, 0, Math.sin(a + t * 3) * r])
            },
            (t) => 0.046 * (1 - t) + 0.012,
          )
        }
    }
  } else if (kind === 'lumen') {
    // Low colonial cups grow from one creeping runner; a warm-dark throat sits inside each lip.
    for (let j = 0; j < (low ? 6 : 11); j++) {
      const a = j * 2.399 + V,
        r = rng() * 1.55,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        h = 0.22 + rng() * 0.52
      const centre = (t: number): Vec => [
        x + t * t * Math.cos(a) * 0.12,
        h * t - 0.09,
        z + t * t * Math.sin(a) * 0.12,
      ]
      sweep(b, 7, 9, m.bark, centre, (t) => 0.055 + 0.16 * t ** 2, 0.22, 0.75, j)
      const lip = centre(1),
        pts: Vec[] = []
      for (let k = 0; k <= 13; k++) {
        const a = (k / 13) * TAU
        pts.push(add(lip, [Math.cos(a) * 0.2, 0.025 * Math.sin(a * 3 + V), Math.sin(a) * 0.15]))
      }
      b.tube(
        pts,
        pts.map(() => 0.024),
        5,
        m.lumen,
        0.1,
      )
      sweep(
        b,
        4,
        8,
        m.lumen,
        (t) => add(lip, [0.02 * Math.sin(t * 5), -0.11 + t * 0.095, 0]),
        (t) => 0.033 * (1 - t) + 0.015,
      )
      if (!low)
        sweep(
          b,
          6,
          5,
          m.vein,
          (t) => [x * t, 0.015 + 0.035 * Math.sin(t * 3), z * t + 0.1 * Math.sin(t * 4)],
          (t) => 0.024 + 0.025 * t,
        )
    }
  } else if (kind === 'spore') {
    const h = 3.1 + V * 0.5
    for (let j = 0; j < (low ? 3 : 5); j++) {
      const a = j * 2.4,
        r = j === 0 ? 0 : 0.35 + rng() * 0.6,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        H = h * (0.68 + rng() * 0.67)
      const curve = (t: number): Vec => [
        x + Math.cos(a + 0.6) * t * t * 0.83,
        H * t - 0.18,
        z + Math.sin(a + 0.6) * t * t * 0.83,
      ]
      sweep(
        b,
        16,
        S,
        m.bark,
        curve,
        (t) => 0.22 + 0.33 * t ** 2 + 0.1 * Math.sin(t * 10 + j) * t,
        0.3,
        0.76,
        j,
      )
      // Nested, incomplete gill flanges climb the reproductive column in a spiral.
      for (let k = 0; k < (low ? 4 : 9); k++) {
        const f = 0.28 + k / (low ? 6 : 12),
          at = curve(f),
          angle = a + k * 0.83,
          L = 0.34 + 0.44 * f
        sweep(
          b,
          9,
          low ? 4 : 7,
          m.cloth,
          (t) =>
            add(at, [
              Math.cos(angle + t * 2.9) * L * (0.37 + 0.63 * Math.sin(t * Math.PI)),
              0.32 * t + 0.18 * Math.sin(t * 3.1),
              Math.sin(angle + t * 2.9) * L * (0.37 + 0.63 * Math.sin(t * Math.PI)),
            ]),
          (t) => 0.025 + 0.14 * Math.sin(t * Math.PI),
          0.18,
          0.37,
          j,
        )
      }
    }
  } else if (kind === 'sac') {
    for (let j = 0; j < 3; j++) {
      const a = j * 2.4,
        r = j === 0 ? 0 : rng(),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        h = 2.15 * (0.55 + rng() * 0.7),
        width = h * 0.37
      const curve = (t: number): Vec => [
        x + t * t * Math.cos(a + 0.4) * h * 0.19,
        h * t - 0.1,
        z + t * t * Math.sin(a + 0.4) * h * 0.19,
      ]
      const radius = (t: number) =>
        width *
        (0.12 * (1 - t) +
          0.08 +
          Math.max(0, Math.sin(Math.PI * Math.max(0, (t - 0.41) / 0.59))) ** 0.78)
      sweep(b, 14, S, m.sac, curve, radius, 0.34, 0.81, V + j)
      if (!low)
        for (let k = 0; k < 7; k++) {
          const theta = (k * TAU) / 7
          sweep(
            b,
            10,
            4,
            m.vein,
            (t) => {
              const u = 0.32 + 0.67 * t,
                p = curve(u),
                rad = radius(u)
              return add(p, [
                Math.cos(theta + t * 0.55) * rad,
                0.015,
                Math.sin(theta + t * 0.55) * rad * 0.83,
              ])
            },
            (t) => 0.018 + 0.016 * Math.sin(t * Math.PI),
          )
        }
    }
  } else if (kind === 'rib') {
    for (let i = 0; i < 11; i++)
      for (const sign of [-1, 1]) {
        sweep(
          b,
          18,
          S,
          m.bone,
          (t) => ribPoint(t, i, sign),
          (t) => ribWidth(t, i),
          0.19,
          0.74,
          i,
        )
      }
  } else if (kind === 'arch') {
    // A broad eroded buttress carries an asymmetrical span; offset fins reveal its thickness.
    for (let j = 0; j < 5; j++)
      sweep(
        b,
        36,
        14,
        m.shale,
        (t) => archPoint(t, j),
        (t) => archWidth(t, j),
        0.29,
        0.95,
        j,
      )
    for (let j = 0; j < 8; j++) {
      const side = j % 2 === 0 ? -1 : 1,
        x = side * (21 + rng() * 13),
        h = 8 + rng() * 17
      sweep(
        b,
        12,
        10,
        m.shale,
        (t) => [x - side * t * 2, -2 + t * h, 4 + rng() * 0.36 + j * 0.45],
        (t) => (3.5 * (1 - t) ** 0.6 + 0.32) * (1 + 0.09 * Math.sin(t * 37)),
        0.38,
      )
    }
  } else if (kind === 'gravel') {
    // A wind-sorted patch of lenticular mineral fragments. The origin is at soil level.
    for (let j = 0; j < 7; j++) {
      const x = (rng() - 0.5) * 1.8,
        z = (rng() - 0.5) * 1.3,
        r = 0.045 + rng() ** 2 * 0.23,
        h = r * (0.45 + rng() * 0.52)
      sweep(
        b,
        3,
        6,
        m.shale,
        (t) => [x + t * r * 0.23, h * (t - 0.15), z],
        (t) => r * (0.58 + 0.42 * Math.sin(t * 3.1)),
        0.36,
        0.62,
        j,
      )
    }
  } else if (kind === 'mesa' || kind === 'rock') {
    const huge = kind === 'mesa',
      count = huge ? 7 : 3
    for (let j = 0; j < count; j++) {
      const x = (rng() - 0.5) * (huge ? 31 : 1.55),
        z = (rng() - 0.5) * (huge ? 14 : 1.1),
        h = (huge ? 29 : 1.1) * (0.48 + rng() * 1.28),
        w = (huge ? 8.2 : 1.1) * (0.7 + rng() * 0.8)
      sweep(
        b,
        huge ? 18 : 6,
        huge ? 13 : 8,
        m.shale,
        (t) => [
          x + t * h * 0.13 + Math.sin(t * 5 + V) * w * 0.15,
          t * h - h * 0.27,
          z + t * w * 0.21,
        ],
        (t) =>
          w *
          (1 - 0.59 * t) *
          (0.96 + 0.1 * Math.sin(t * 32 + j)) *
          (t > 0.91 ? mix(1, 0.38, (t - 0.91) / 0.09) : 1),
        0.43,
        huge ? 0.82 : 0.7,
        j,
      )
    }
  } else if (kind === 'cave') {
    const rings = 15,
      sides = 23
    for (let k = 0; k < rings; k++)
      for (let j = 0; j < sides; j++) {
        const z = -10 + k * 1.35,
          a = (j / (sides - 1)) * Math.PI,
          r = 5.45 + 0.32 * Math.sin(k * 0.8) + 0.22 * Math.sin(j * 1.73 + k * 0.33)
        const p: Vec = [
          Math.cos(a) * r,
          Math.sin(a) * (r * 0.86) - 0.42,
          z + Math.sin(j * 0.77) * 0.51,
        ]
        const i = b.vertex(
          p,
          norm([-Math.cos(a), -Math.sin(a), 0.12 * Math.cos(k)]),
          m.shale,
          0.74 + 0.16 * hash(k, j, 11),
        )
        if (k < rings - 1 && j < sides - 1) b.quad(i, i + 1, i + sides + 1, i + sides)
      }
    for (let j = 0; j < 25; j++) {
      const a = 0.1 + rng() * 2.9,
        z = -9 + rng() * 15,
        r = 5.28,
        x = Math.cos(a) * r,
        y = Math.sin(a) * r * 0.85 - 0.4
      sweep(
        b,
        6,
        8,
        m.shale,
        (t) => [x + Math.cos(a) * (0.1 + t * 0.3), y + Math.sin(a) * t * 0.25, z + 2.6 * t],
        (t) => 0.18 + 0.34 * Math.sin(Math.PI * t),
        0.47,
        0.65,
        j,
      )
    }
    b.box(0, 2, -10.4, 11, 6, 1, m.shale)
    for (let j = 0; j < 22; j++) {
      const a = (j / 21) * Math.PI,
        r = 5.55,
        x = Math.cos(a) * r,
        y = Math.sin(a) * r * 0.86 - 0.55
      sweep(
        b,
        7,
        9,
        m.shale,
        (t) => [x + Math.cos(a) * t * 0.4, y + Math.sin(a) * t * 0.55, 7 + t * 3.5],
        (t) => 0.83 + 0.24 * Math.sin(t * 5 + j),
        0.4,
      )
    }
  } else if (kind === 'relic') {
    for (const x of [-4, 4]) {
      b.box(x, 6, 0, 1.3, 13, 1.6, m.metal)
      b.box(x, 1, 0, 2.4, 2, 2.8, m.shale)
    }
    b.box(0, 11, 0, 9.3, 1.35, 1.6, m.metal)
    for (let i = 0; i < 7; i++) b.box(-3 + i, 9.9, 0, 0.14, 1.4, 0.4, m.metal)
  } else if (kind === 'log' || kind === 'cutter') {
    const tool = kind === 'cutter'
    sweep(
      b,
      8,
      9,
      tool ? m.metal : m.bark,
      (t) => [(t - 0.5) * (tool ? 0.5 : 1.2), 0.12 + 0.05 * Math.sin(t * 3), 0],
      (t) => (tool ? 0.06 : 0.16 + 0.03 * Math.sin(t * 4)),
      0.2,
    )
    if (tool) b.box(0.19, 0.16, 0, 0.18, 0.17, 0.08, m.amber)
  } else if (kind === 'wall' || kind === 'floor' || kind === 'roof') {
    const wall = kind === 'wall'
    b.box(0, wall ? 1.35 : 0.1, 0, 3.98, wall ? 2.7 : 0.2, wall ? 0.18 : 3.98, m.metal)
    for (let j = 0; j < 10; j++) {
      const u = -1.85 + j * 0.41
      b.box(
        u,
        wall ? 1.35 : 0.2,
        wall ? 0 : 0,
        0.085,
        wall ? 2.64 : 0.065,
        wall ? 0.235 : 3.94,
        m.bone,
      )
    }
    if (wall) for (const y of [0.15, 1.24, 2.55]) b.box(0, y, 0, 3.98, 0.12, 0.27, m.metal)
  } else if (kind === 'lamp') {
    b.box(0, 0.1, 0, 0.52, 0.2, 0.52, m.metal)
    b.box(0, 0.74, 0, 0.13, 1.3, 0.13, m.metal)
    b.box(0, 1.46, 0, 0.32, 0.4, 0.32, m.lumen)
    b.box(0, 1.68, 0, 0.42, 0.09, 0.42, m.metal)
  }
  return b.finish()
}
export function terrainMesh(cx: number, cz: number, step: number, c: GenConfig): Mesh {
  const b = new Builder(),
    n = CHUNK / step,
    edge = n + 1
  const heights = new Float32Array((n + 3) ** 2)
  for (let j = -1; j <= n + 1; j++)
    for (let i = -1; i <= n + 1; i++)
      heights[(j + 1) * (n + 3) + i + 1] = elevation(
        cx * CHUNK + i * step,
        cz * CHUNK + j * step,
        c,
      )
  const h = (i: number, j: number) => heights[(j + 1) * (n + 3) + i + 1]
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const ix = b.vertex(
        [cx * CHUNK + i * step, h(i, j), cz * CHUNK + j * step],
        norm([h(i - 1, j) - h(i + 1, j), 2 * step, h(i, j - 1) - h(i, j + 1)]),
        MAT.ground,
      )
      if (i < n && j < n) b.quad(ix, ix + 1, ix + edge + 1, ix + edge)
    }
  for (const border of [
    Array.from({ length: edge }, (_, i) => i),
    Array.from({ length: edge }, (_, i) => n * edge + i),
    Array.from({ length: edge }, (_, j) => j * edge),
    Array.from({ length: edge }, (_, j) => j * edge + n),
  ]) {
    let prev = -1
    for (let k = 0; k < border.length; k++) {
      const a = border[k],
        ix = a * 8,
        v = b.vertex([b.v[ix], b.v[ix + 1] - step * 1.4, b.v[ix + 2]], [0, 1, 0], MAT.ground)
      if (k) b.quad(border[k - 1], a, v, prev)
      prev = v
    }
  }
  return b.finish()
}
