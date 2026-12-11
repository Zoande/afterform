import { type Vec } from '../core/math'
import { caveBlocked, type World } from '../generation/world'
export type Part = 'wall' | 'roof' | 'floor' | 'lamp'
export const dims: Record<Part, Vec> = {
  wall: [4, 2.7, 0.24],
  floor: [4, 0.24, 4],
  roof: [4, 0.24, 4],
  lamp: [0.52, 1.73, 0.52],
}
export type Support =
  | { kind: 'terrain' }
  | { kind: 'joint' | 'top' | 'edge' | 'deck'; parent: string; socket: number }
export interface Built {
  id: string
  owner: string
  part: Part
  pos: Vec
  yaw: number
  support: Support
}
export interface Intent {
  part: Part
  x: number
  z: number
  yaw: number
  stack?: boolean
}
export function local(b: Built, x: number, z: number) {
  const dx = x - b.pos[0],
    dz = z - b.pos[2],
    c = Math.cos(b.yaw),
    s = Math.sin(b.yaw)
  return [dx * c - dz * s, dx * s + dz * c]
}
export function point(b: Built, x: number, z: number): Vec {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw)
  return [b.pos[0] + x * c + z * s, b.pos[1], b.pos[2] - x * s + z * c]
}
export function contains(b: Built, x: number, z: number, pad = 0) {
  const [u, v] = local(b, x, z),
    d = dims[b.part]
  return Math.abs(u) <= d[0] / 2 + pad && Math.abs(v) <= d[2] / 2 + pad
}
function overlap(a: Built, b: Built, tolerance = 0.055) {
  if (
    a.pos[1] >= b.pos[1] + dims[b.part][1] - 0.035 ||
    b.pos[1] >= a.pos[1] + dims[a.part][1] - 0.035
  )
    return false
  for (const axis of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const radius = (o: Built) =>
      (Math.abs(Math.cos(axis - o.yaw)) * dims[o.part][0]) / 2 +
      (Math.abs(Math.sin(axis - o.yaw)) * dims[o.part][2]) / 2
    if (
      Math.abs((a.pos[0] - b.pos[0]) * Math.cos(axis) - (a.pos[2] - b.pos[2]) * Math.sin(axis)) >=
      radius(a) + radius(b) - tolerance
    )
      return false
  }
  return true
}
export function solve(world: World, all: Built[], feet: Vec, intent: Intent) {
  const { part, x, z, yaw } = intent
  const obj: Built = {
    id: 'preview',
    owner: '',
    part,
    pos: [x, 0, z],
    yaw,
    support: { kind: 'terrain' },
  }
  const result = (reason = '') => ({ obj, valid: !reason, reason })
  if (
    !(part in dims) ||
    ![x, z, yaw].every(Number.isFinite) ||
    Math.hypot(x - feet[0], z - feet[2]) > 6
  )
    return result('Beyond reach')
  obj.pos[1] = world.height(x, z)
  let best = Infinity
  const attach = (
    b: Built,
    pt: Vec,
    d: number,
    angle: number,
    kind: Exclude<Support['kind'], 'terrain'>,
    socket: number,
  ) => {
    if (d >= best) return
    best = d
    obj.pos = pt
    obj.yaw = angle
    obj.support = { kind, parent: b.id, socket }
  }
  for (const b of all) {
    if (b.part === 'wall' && (part === 'roof' || (part === 'wall' && intent.stack))) {
      const [u, v] = local(b, x, z),
        d = Math.hypot(Math.max(0, Math.abs(u) - 2), v)
      if (d < 2.8) {
        const pt = point(b, 0, part === 'roof' ? (v >= 0 ? 2 : -2) : 0)
        pt[1] += dims.wall[1]
        attach(b, pt, d, b.yaw, 'top', v >= 0 ? 1 : -1)
      }
    } else if (b.part === 'wall' && part === 'wall') {
      for (const sign of [-1, 1]) {
        const p = point(b, sign * 2, 0),
          d = Math.hypot(p[0] - x, p[2] - z)
        if (d < 1.35) {
          p[0] += 2 * Math.cos(yaw)
          p[2] -= 2 * Math.sin(yaw)
          attach(b, p, d, yaw, 'joint', sign)
        }
      }
    } else if (b.part === 'floor') {
      if (part === 'floor') {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2,
            edge = point(b, Math.cos(a) * 2, Math.sin(a) * 2),
            d = Math.hypot(edge[0] - x, edge[2] - z)
          if (d < 1.1) attach(b, point(b, Math.cos(a) * 4, Math.sin(a) * 4), d, b.yaw, 'edge', i)
        }
      }
      if ((part === 'wall' || part === 'lamp') && contains(b, x, z, 0.08)) {
        const [u, v] = local(b, x, z),
          i = Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3
        const p: Vec =
          part === 'lamp'
            ? [x, b.pos[1], z]
            : point(b, 2 * Math.cos((i * Math.PI) / 2), 2 * Math.sin((i * Math.PI) / 2))
        p[1] += dims.floor[1]
        attach(
          b,
          p,
          part === 'lamp' ? 0 : 0.4,
          b.yaw + (part === 'wall' && i % 2 === 0 ? Math.PI / 2 : 0),
          'deck',
          i,
        )
      }
    }
  }
  if (part === 'roof' && obj.support.kind !== 'top') return result('A wall top is required')
  if (part === 'wall' && intent.stack && obj.support.kind !== 'top')
    return result('Aim at a supporting wall')
  const d = dims[part],
    corners = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ].map(([i, j]) => point(obj, (i * d[0]) / 2, (j * d[2]) / 2))
  const h = corners.map((p) => world.height(p[0], p[2]))
  if (obj.support.kind === 'terrain') {
    if (Math.max(...h) - Math.min(...h) > 0.65) return result('Uneven ground')
    obj.pos[1] = Math.max(...h) - 0.055
  } else if (Math.max(...h) > obj.pos[1] + 0.55) return result('Buried edge')
  if (Math.hypot(obj.pos[0] - feet[0], obj.pos[1] - feet[1], obj.pos[2] - feet[2]) > 7)
    return result('Beyond reach')
  if (
    contains(obj, feet[0], feet[2], 0.32) &&
    obj.pos[1] < feet[1] + 1.8 &&
    obj.pos[1] + d[1] > feet[1] + 0.05
  )
    return result('Leave room for yourself')
  for (const b of all) {
    const joint = obj.support.kind === 'joint' && obj.support.parent === b.id
    if (
      joint &&
      Math.cos(obj.yaw - b.yaw) * (obj.support.kind === 'joint' ? obj.support.socket : 0) < -0.91
    )
      return result('Wall folds through its support')
    const corner =
      part === 'wall' &&
      b.part === 'wall' &&
      [-2, 2].some((u) =>
        [-2, 2].some((v) => {
          const a = point(obj, u, 0),
            q = point(b, v, 0)
          return Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2]) < 0.06
        }),
      )
    // Perpendicular panel ends overlap by half their thickness at a shared deck corner.
    const tolerance =
      corner && Math.abs(Math.cos(obj.yaw - b.yaw)) < 0.55 ? 0.17 : joint ? 0.115 : 0.055
    if (overlap(obj, b, tolerance)) return result('Occupied space')
  }
  for (const p of [...corners, obj.pos])
    if (caveBlocked(p[0], p[1], p[2])) return result('Cave wall')
  return result()
}
