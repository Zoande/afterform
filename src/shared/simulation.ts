import { SiteCollision } from '../generation/landmark-geometry'
import { add, clamp, closestRayPoint, heading, mul, type Vec } from '../core/math'
import {
  World,
  LIMIT,
  GEN,
  caveBlocked,
  defaultGen,
  type GenConfig,
  type Spawn,
} from '../generation/world'
import { give, inventory, move, take, type Inventory, type Stack } from './inventory'
import { contains, dims, solve, type Built, type Intent } from './building'
export const TICK = 1 / 30
export interface Input {
  f: number
  s: number
  yaw: number
  pitch: number
  run: boolean
  jump: boolean
}
export const idle = (): Input => ({ f: 0, s: 0, yaw: 0, pitch: 0, run: false, jump: false })
export interface Player {
  id: string
  pos: Vec
  spawn: Vec
  vY: number
  grounded: boolean
  yaw: number
  pitch: number
  hp: number
  exposure: number
  dead: boolean
  flash: boolean
  slots: Inventory
  slot: number
  seq: number
  lastHit: number
}
export interface Drop extends Stack {
  id: string
  pos: Vec
  vel: Vec
  yaw: number
  asleep: boolean
}
export interface Edit {
  hits: number
  felled?: number
  logs?: boolean
  pos: Vec
  yaw: number
  size: number
}
export interface State {
  version: 1
  generator: 1
  config: GenConfig
  time: number
  clock: number
  dayLength: number
  storm: number
  weather: 'auto' | 'calm' | 'storm'
  serial: number
  players: Record<string, Player>
  drops: Record<string, Drop>
  edits: Record<string, Edit>
  builds: Record<string, Built>
}
export type Action =
  | { type: 'input'; input: Input }
  | { type: 'select'; slot: number }
  | { type: 'flash' | 'respawn' }
  | { type: 'use'; id: string }
  | { type: 'drop'; slot: number; qty: number }
  | { type: 'move'; from: number; to: number; qty: number }
  | { type: 'place'; intent: Intent }
export interface Command {
  player: string
  seq: number
  action: Action
}
export interface GameEvent {
  type: 'hit' | 'fall' | 'pickup' | 'drop' | 'damage' | 'death' | 'build'
  pos: Vec
  player?: string
  amount?: number
}
export function fresh(config = defaultGen): State {
  return {
    version: 1,
    generator: GEN,
    config: { ...config },
    time: 0,
    clock: 0.3,
    dayLength: 1500,
    storm: 0,
    weather: 'auto',
    serial: 0,
    players: {},
    drops: {},
    edits: {},
    builds: {},
  }
}
export function radius(s: Spawn) {
  return (
    {
      tree: 0.56,
      spore: 0.47,
      sac: 0.79,
      rock: 1.04,
      lumen: 0.15,
      mesa: 7,
      rib: 0.0,
      arch: 0,
      relic: 0,
      cave: 0,
      gravel: 0,
    }[s.kind] * s.size
  )
}
export class Simulation {
  world: World
  readonly siteCollision: SiteCollision
  readonly inputs = new Map<string, Input>()
  events: GameEvent[] = []
  readonly rules = { dropOnDeath: true }
  constructor(public state: State = fresh()) {
    if (state.version !== 1 || state.generator !== GEN) throw Error('Unsupported survey version')
    this.world = new World(state.config)
    this.siteCollision = new SiteCollision(this.world.sites)
  }
  join(id: string) {
    if (!this.state.players[id]) {
      const spawn: Vec = [0, this.world.height(0, -10), -10]
      this.state.players[id] = {
        id,
        pos: [...spawn],
        spawn,
        vY: 0,
        grounded: true,
        yaw: 0,
        pitch: 0.014,
        hp: 100,
        exposure: 0,
        dead: false,
        flash: false,
        slots: inventory(true),
        slot: 0,
        seq: 0,
        lastHit: -2,
      }
    }
    this.inputs.set(id, idle())
    return this.state.players[id]
  }
  private next(prefix: string) {
    return prefix + '-' + ++this.state.serial
  }
  private emit(type: GameEvent['type'], pos: Vec, player?: string, amount?: number) {
    this.events.push({ type, pos: [...pos], player, amount })
    if (this.events.length > 128) this.events.shift()
  }
  drop(s: Stack, pos: Vec, yaw: number, speed = 1.6) {
    const id = this.next('drop')
    this.state.drops[id] = {
      id,
      ...s,
      pos: [...pos],
      vel: [Math.sin(yaw) * speed, 1.1, Math.cos(yaw) * speed],
      yaw,
      asleep: false,
    }
    return id
  }
  damage(p: Player, amount: number) {
    if (p.dead || !Number.isFinite(amount)) return
    p.hp = clamp(p.hp - amount, 0, 100)
    if (amount > 0) this.emit('damage', p.pos, p.id, amount)
    if (p.hp === 0) {
      p.dead = true
      p.flash = false
      p.vY = 0
      this.inputs.set(p.id, idle())
      if (this.rules.dropOnDeath)
        p.slots.forEach((s, i) => {
          if (s) {
            this.drop(s, add(p.pos, [0, 1, 0]), i * 2.39)
            p.slots[i] = null
          }
        })
      this.emit('death', p.pos, p.id)
    }
  }
  private solids(x: number, z: number, r: number) {
    return this.world.near(x, z, r).filter((s) => radius(s) > 0)
  }
  obstruction(x: number, y: number, z: number, rad = 0.28) {
    if (caveBlocked(x, y, z) || this.siteCollision.intersects(x, y, z, rad)) return true
    for (const s of this.solids(x, z, 16)) {
      const top =
        s.pos[1] +
        (this.state.edits[s.id]?.felled !== undefined ? 0.52 : s.kind === 'rock' ? 1 : 4.7) * s.size
      if (y < top && y + 1.6 > s.pos[1] && Math.hypot(x - s.pos[0], z - s.pos[2]) < radius(s) + rad)
        return true
    }
    return Object.values(this.state.builds).some(
      (b) =>
        contains(b, x, z, rad) &&
        y < b.pos[1] + dims[b.part][1] - 0.24 &&
        y + 1.75 > b.pos[1] + 0.01,
    )
  }
  private clearSight(a: Vec, b: Vec) {
    const d: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      len = Math.hypot(...d)
    for (let i = 0.28; i < len - 0.24; i += 0.3) {
      const p = add(a, mul(d, i / len))
      if (
        p[1] < this.world.height(p[0], p[2]) ||
        caveBlocked(...p) ||
        this.siteCollision.intersects(p[0], p[1], p[2], 0.01, 0.02) ||
        Object.values(this.state.builds).some(
          (o) => contains(o, p[0], p[2]) && p[1] > o.pos[1] && p[1] < o.pos[1] + dims[o.part][1],
        )
      )
        return false
    }
    return true
  }
  target(p: Player) {
    const eye = add(p.pos, [0, 1.72, 0]),
      dir = heading(p.yaw, p.pitch)
    let best = Infinity,
      chosen: { id: string; kind: 'tree' | 'drop'; name: string } | null = null
    const check = (id: string, kind: 'tree' | 'drop', name: string, pos: Vec, r: number) => {
      const { t, r: off } = closestRayPoint(eye, dir, pos)
      if (t < 0 || t > 4.5 || off > r + 0.18 * t || t >= best || !this.clearSight(eye, pos)) return
      best = t
      chosen = { id, kind, name }
    }
    for (const s of this.world.near(p.pos[0], p.pos[2], 5)) {
      if (s.kind === 'tree' && this.state.edits[s.id]?.felled === undefined)
        check(
          s.id,
          'tree',
          'Vascular tree',
          [s.pos[0], clamp(eye[1] + dir[1] * 2, s.pos[1] + 0.2, s.pos[1] + 3 * s.size), s.pos[2]],
          0.55 * s.size,
        )
    }
    for (const s of Object.values(this.state.drops)) check(s.id, 'drop', s.item, s.pos, 0.42)
    return chosen as { id: string; kind: 'tree' | 'drop'; name: string } | null
  }
  placement(p: Player, intent: Intent) {
    const r = solve(this.world, Object.values(this.state.builds), p.pos, intent)
    if (r.valid) {
      const obj = r.obj,
        d = dims[obj.part],
        cs = Math.cos(obj.yaw),
        sn = Math.sin(obj.yaw)
      for (const u of [-0.48, 0, 0.48])
        for (const v of [-0.48, 0, 0.48]) {
          if (
            this.siteCollision.intersects(
              obj.pos[0] + u * d[0] * cs + v * d[2] * sn,
              obj.pos[1],
              obj.pos[2] - u * d[0] * sn + v * d[2] * cs,
              0.15,
              d[1],
            )
          ) {
            r.valid = false
            r.reason = 'Landmark blocks placement'
          }
        }
      if (!p.grounded) {
        r.valid = false
        r.reason = 'Stand on firm ground'
      }
      for (const s of this.solids(r.obj.pos[0], r.obj.pos[2], 8))
        if (
          contains(r.obj, s.pos[0], s.pos[2], radius(s)) &&
          r.obj.pos[1] < s.pos[1] + 3.5 * s.size
        ) {
          r.valid = false
          r.reason = 'Scenery blocks placement'
        }
      for (const q of Object.values(this.state.players))
        if (
          q.id !== p.id &&
          !q.dead &&
          contains(r.obj, q.pos[0], q.pos[2], 0.32) &&
          Math.abs(q.pos[1] - r.obj.pos[1]) < 1.8
        ) {
          r.valid = false
          r.reason = 'Another surveyor is here'
        }
    }
    return r
  }
  apply({ player, seq, action: a }: Command) {
    const p = this.state.players[player]
    if (!p || !Number.isSafeInteger(seq) || seq <= p.seq) return false
    p.seq = seq
    if (a.type === 'respawn') {
      if (!p.dead) return false
      Object.assign(p, {
        pos: [...p.spawn],
        hp: 100,
        exposure: 0,
        dead: false,
        vY: 0,
        yaw: 0,
        pitch: 0,
        grounded: true,
      })
      return true
    }
    if (p.dead) return false
    switch (a.type) {
      case 'input': {
        const i = a.input
        if (![i.f, i.s, i.yaw, i.pitch].every(Number.isFinite)) return false
        p.yaw = i.yaw
        p.pitch = clamp(i.pitch, -1.46, 1.46)
        this.inputs.set(p.id, { ...i, f: clamp(i.f, -1, 1), s: clamp(i.s, -1, 1) })
        return true
      }
      case 'select':
        if (!Number.isInteger(a.slot) || a.slot < 0 || a.slot > 8) return false
        p.slot = a.slot
        return true
      case 'flash':
        p.flash = !p.flash
        return true
      case 'move':
        return move(p.slots, a.from, a.to, a.qty)
      case 'drop': {
        const s = take(p.slots, a.slot, a.qty)
        if (!s) return false
        this.drop(s, add(p.pos, [0, 1.15, 0]), p.yaw)
        this.emit('drop', p.pos, p.id)
        return true
      }
      case 'use': {
        const t = this.target(p)
        if (!t || t.id !== a.id) return false
        if (t.kind === 'drop') {
          const d = this.state.drops[t.id]
          if (!d || !give(p.slots, d.item, d.qty)) return false
          delete this.state.drops[d.id]
          this.emit('pickup', d.pos, p.id)
          return true
        }
        if (p.slots[p.slot]?.item !== 'cutter' || this.state.time - p.lastHit < 0.37) return false
        p.lastHit = this.state.time
        const s = this.world.near(p.pos[0], p.pos[2], 5).find((s) => s.id === t.id)!
        const e = (this.state.edits[s.id] ??= {
          hits: 0,
          pos: [...s.pos],
          yaw: p.yaw,
          size: s.size,
        })
        e.hits++
        this.emit('hit', e.pos, p.id)
        if (e.hits >= 4) {
          e.felled = this.state.time
          e.yaw = p.yaw
          this.emit('fall', e.pos, p.id)
        }
        return true
      }
      case 'place': {
        if (p.slots[p.slot]?.item !== a.intent.part) return false
        const r = this.placement(p, a.intent)
        if (!r.valid) return false
        const id = this.next('build')
        take(p.slots, p.slot, 1)
        this.state.builds[id] = { ...r.obj, id, owner: p.id }
        this.emit('build', r.obj.pos, p.id)
        return true
      }
    }
  }
  private playerStep(p: Player, dt: number) {
    if (p.dead) return
    const i = this.inputs.get(p.id) ?? idle(),
      len = Math.max(1, Math.hypot(i.f, i.s)),
      s = ((i.run ? 6.7 : 3.85) * dt) / len
    const dx = (Math.sin(p.yaw) * i.f + Math.cos(p.yaw) * i.s) * s,
      dz = (Math.cos(p.yaw) * i.f - Math.sin(p.yaw) * i.s) * s
    for (const [vx, vz] of [
      [dx, 0],
      [0, dz],
    ]) {
      if (!vx && !vz) continue
      const x = clamp(p.pos[0] + vx, -LIMIT + 1, LIMIT - 1),
        z = clamp(p.pos[2] + vz, -LIMIT + 1, LIMIT - 1)
      if (
        this.world.height(x, z) > p.pos[1] + Math.hypot(vx, vz) * 1.12 + 0.025 ||
        this.obstruction(x, p.pos[1] + 0.02, z)
      )
        continue
      p.pos[0] = x
      p.pos[2] = z
    }
    if (i.jump && p.grounded) {
      p.vY = 5.1
      p.grounded = false
    }
    i.jump = false
    p.vY -= 14 * dt
    let next = p.pos[1] + p.vY * dt,
      ground = this.world.height(p.pos[0], p.pos[2])
    const site = this.siteCollision.surfaces(p.pos[0], p.pos[2], p.pos[1], p.pos[1] + 1.72)
    ground = Math.max(ground, site.floor)
    if (p.vY > 0 && next + 1.72 > site.ceiling) {
      next = site.ceiling - 1.72
      p.vY = 0
    }
    for (const b of Object.values(this.state.builds)) {
      if (!contains(b, p.pos[0], p.pos[2], 0.18)) continue
      const top = b.pos[1] + dims[b.part][1]
      if (top <= p.pos[1] + 0.28) ground = Math.max(ground, top)
      else if (p.vY > 0 && p.pos[1] + 1.75 <= b.pos[1] + 0.01 && next + 1.75 > b.pos[1]) {
        next = b.pos[1] - 1.75
        p.vY = 0
      }
    }
    if (p.pos[2] < 0 && p.pos[2] > -18 && Math.abs(p.pos[0]) < 5 && p.vY > 0) {
      const ceiling = 4.65 * Math.sqrt(Math.max(0, 1 - (p.pos[0] / 5.4) ** 2)) - 1.75
      if (next > ceiling) {
        p.vY = 0
        next = ceiling
      }
    }
    p.grounded = next <= ground + 0.006
    if (p.grounded) {
      if (p.vY < -10) this.damage(p, (-p.vY - 10) * 5)
      p.vY = 0
      next = ground
    }
    p.pos[1] = next
    const nearby = this.world.near(p.pos[0], p.pos[2], 7)
    const danger = nearby.some(
      (s) =>
        s.kind === 'spore' && Math.hypot(p.pos[0] - s.pos[0], p.pos[2] - s.pos[2]) < 4.2 * s.size,
    )
    p.exposure = clamp(p.exposure + dt * (danger ? 0.09 : -0.055))
    if (p.exposure > 0.77 && Math.floor(this.state.time) !== Math.floor(this.state.time - dt))
      this.damage(p, 4)
  }
  step(dt = TICK) {
    const s = this.state
    s.time += dt
    s.clock = (s.clock + dt / s.dayLength) % 1
    const target =
      s.weather === 'auto' ? (Math.sin(s.time / 92 - 1.6) > 0.53 ? 1 : 0) : +(s.weather === 'storm')
    s.storm += (target - s.storm) * (1 - Math.exp(-dt / 6))
    for (const p of Object.values(s.players)) this.playerStep(p, dt)
    for (const e of Object.values(s.edits))
      if (e.felled !== undefined && !e.logs && s.time - e.felled > 1.45) {
        e.logs = true
        for (let i = 0; i < 3; i++) {
          const d = (i + 1) * 1.28 * e.size,
            x = e.pos[0] + Math.sin(e.yaw) * d,
            z = e.pos[2] + Math.cos(e.yaw) * d
          this.drop(
            { item: 'log', qty: 1 },
            [x, Math.max(e.pos[1] + 0.62, this.world.height(x, z) + 0.51), z],
            e.yaw + i * 0.3,
            0.35,
          )
        }
      }
    for (const d of Object.values(s.drops)) {
      if (d.asleep) continue
      d.vel[1] -= 11 * dt
      const next = add(d.pos, mul(d.vel, dt))
      if (this.obstruction(next[0], next[1], next[2], 0.05)) {
        next[0] = d.pos[0]
        next[2] = d.pos[2]
        d.vel[0] = d.vel[2] = 0
      }
      let h = this.world.height(next[0], next[2]) + 0.05
      for (const b of Object.values(s.builds)) {
        const top = b.pos[1] + dims[b.part][1]
        if (contains(b, next[0], next[2]) && d.pos[1] >= top - 0.04) h = Math.max(h, top)
      }
      if (next[1] <= h) {
        next[1] = h
        d.vel = [d.vel[0] * 0.52, -d.vel[1] * 0.21, d.vel[2] * 0.52]
        if (d.vel[1] < 0.3) {
          d.asleep = true
          d.vel = [0, 0, 0]
        }
      }
      d.pos = next
    }
  }
}
export interface Transport {
  send(command: Command): boolean
  snapshot(): State
  drain(): GameEvent[]
}
export class LocalTransport implements Transport {
  constructor(readonly sim: Simulation) {}
  send(c: Command) {
    return this.sim.apply(c)
  }
  snapshot() {
    return structuredClone(this.sim.state)
  }
  drain() {
    return this.sim.events.splice(0)
  }
}
