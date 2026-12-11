import type { Vec } from '../core/math'
import type { Spawn } from './world'
export const archPoint = (t: number, j: number): Vec => {
  const a = t * Math.PI
  return [
    28 * Math.cos(a) + 7 * Math.sin(a * 2) + j * 0.66,
    -3 + 37 * Math.sin(a) ** 0.79 + 3.1 * Math.sin(a * 3.7) * Math.sin(a) + j * 0.55,
    Math.sin(a * 2.5) * 4 + j * 1.25,
  ]
}
export const archWidth = (t: number, j: number) =>
  (1.05 + 6.6 * Math.abs(Math.cos(t * Math.PI)) ** 3 + 1.8 * Math.exp(-((t - 0.68) ** 2) / 0.013)) *
  (1 + 0.18 * Math.sin(t * 37 + j))
export const ribPoint = (t: number, i: number, sign: number): Vec => {
  const x = (i - 5) * 2.65,
    h = (9 + 9 * Math.sin(((i + 1) / 13) * Math.PI)) * (sign < 0 ? 0.85 : 1),
    z = sign * (3.1 + 3.1 * Math.sin(i * 0.3))
  return [
    x + 3.4 * t * t + 0.48 * Math.sin(t * 4 + i),
    -1 + h * Math.sin(t * 1.83),
    z + sign * (4 * Math.sin(t * 3.8) - 4 * t * t),
  ]
}
export const ribWidth = (t: number, i: number) =>
  (1.18 - 0.96 * t) * (0.95 + 0.08 * Math.sin(t * 29 + i))
type Ball = { p: Vec; r: number }
const CELL = 8
/** Overlapping local spheres follow the same swept axes as the visible span and ribs.
 * A spatial index keeps ordinary movement independent of the number of distant landmarks. */
export class SiteCollision {
  private cells = new Map<string, Ball[]>()
  constructor(sites: Spawn[]) {
    for (const s of sites) {
      const insert = (p: Vec, r: number) => {
        const cs = Math.cos(s.yaw),
          sn = Math.sin(s.yaw),
          k = s.size
        const world: Vec = [
          s.pos[0] + (p[0] * cs + p[2] * sn) * k,
          s.pos[1] + p[1] * k,
          s.pos[2] + (-p[0] * sn + p[2] * cs) * k,
        ]
        const ball = { p: world, r: r * k },
          margin = ball.r + 0.65
        for (
          let x = Math.floor((world[0] - margin) / CELL);
          x <= Math.floor((world[0] + margin) / CELL);
          x++
        )
          for (
            let z = Math.floor((world[2] - margin) / CELL);
            z <= Math.floor((world[2] + margin) / CELL);
            z++
          ) {
            const id = x + ',' + z
            let list = this.cells.get(id)
            if (!list) {
              list = []
              this.cells.set(id, list)
            }
            list.push(ball)
          }
      }
      if (s.kind === 'arch')
        for (const j of [0, 2, 4])
          for (let n = 0; n <= 100; n++) insert(archPoint(n / 100, j), archWidth(n / 100, j) * 0.91)
      if (s.kind === 'rib')
        for (let i = 0; i < 11; i++)
          for (const side of [-1, 1])
            for (let n = 0; n <= 48; n++)
              insert(ribPoint(n / 48, i, side), ribWidth(n / 48, i) * 0.77)
      if (s.kind === 'relic') {
        for (const x of [-4, 4]) for (let i = 0; i <= 22; i++) insert([x, i * 0.57, 0], 0.7)
        for (let i = 0; i <= 15; i++) insert([-4.4 + i * 0.58, 11, 0], 0.66)
      }
    }
  }
  private at(x: number, z: number) {
    return this.cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL))
  }
  intersects(x: number, y: number, z: number, r = 0.3, h = 1.72) {
    const balls = this.at(x, z)
    if (!balls) return false
    for (const b of balls) {
      const dy = Math.max(
        y + Math.min(r, h * 0.5) - b.p[1],
        b.p[1] - (y + h - Math.min(r, h * 0.5)),
        0,
      )
      if ((x - b.p[0]) ** 2 + (z - b.p[2]) ** 2 + dy * dy < (b.r + r) ** 2) return true
    }
    return false
  }
  surfaces(x: number, z: number, feet: number, head: number) {
    let floor = -Infinity,
      ceiling = Infinity
    for (const b of this.at(x, z) ?? []) {
      const v = b.r * b.r - (x - b.p[0]) ** 2 - (z - b.p[2]) ** 2
      if (v <= 0) continue
      const rise = Math.sqrt(v),
        top = b.p[1] + rise,
        bottom = b.p[1] - rise
      if (top <= feet + 0.25) floor = Math.max(floor, top)
      if (bottom >= head - 0.04) ceiling = Math.min(ceiling, bottom)
    }
    return { floor, ceiling }
  }
}
