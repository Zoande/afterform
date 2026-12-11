import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Simulation,
  fresh,
  idle,
  LocalTransport,
  type Action,
  type Player,
} from '../src/shared/simulation'
import { give, inventory, move } from '../src/shared/inventory'
import type { Vec } from '../src/core/math'
const ticks = (s: Simulation, n: number) => {
  for (let i = 0; i < n; i++) s.step()
}
const send = (s: Simulation, p: Player, a: Action) =>
  s.apply({ player: p.id, seq: p.seq + 1, action: a })
function aim(p: Player, at: Vec) {
  const dx = at[0] - p.pos[0],
    dz = at[2] - p.pos[2]
  p.yaw = Math.atan2(dx, dz)
  p.pitch = Math.atan2(at[1] - p.pos[1] - 1.72, Math.hypot(dx, dz))
}
test('Movement exits the cave, rejects its side wall and lands after a jump', () => {
  const sim = new Simulation(),
    p = sim.join('a')
  send(sim, p, { type: 'input', input: { ...idle(), s: 1 } })
  ticks(sim, 90)
  assert.ok(p.pos[0] < 5 && p.pos[0] > 3)
  send(sim, p, { type: 'input', input: { ...idle(), s: -1 } })
  ticks(sim, 25)
  send(sim, p, { type: 'input', input: { ...idle(), f: 1, run: true } })
  ticks(sim, 100)
  assert.ok(p.pos[2] > 5)
  send(sim, p, { type: 'input', input: { ...idle(), jump: true } })
  ticks(sim, 3)
  assert.ok(p.pos[1] > sim.world.height(p.pos[0], p.pos[2]) + 0.2)
  ticks(sim, 100)
  assert.equal(p.grounded, true)
})
test('Stacks split, merge to capacity and preserve counts on rejected transfers', () => {
  const a = inventory()
  give(a, 'log', 17)
  assert.deepEqual(a.slice(0, 2), [
    { item: 'log', qty: 12 },
    { item: 'log', qty: 5 },
  ])
  assert.ok(move(a, 0, 9, 6))
  assert.ok(move(a, 1, 9, 4))
  assert.equal(a[9]?.qty, 10)
  assert.ok(move(a, 0, 9, 6))
  assert.equal(a[9]?.qty, 12)
  const copy = structuredClone(a)
  assert.equal(move(a, 9, 28, 2), false)
  assert.equal(give(a, 'log', 9999), false)
  assert.deepEqual(a, copy)
})
test('Two surveyors racing a physical pickup cannot duplicate the stack', () => {
  const sim = new Simulation(),
    a = sim.join('a'),
    b = sim.join('b'),
    id = sim.drop({ item: 'log', qty: 3 }, [0, 0.25, -8], 0, 0)
  aim(a, sim.state.drops[id].pos)
  aim(b, sim.state.drops[id].pos)
  const c = { player: a.id, seq: 1, action: { type: 'use', id } as Action }
  assert.ok(sim.apply(c))
  assert.equal(sim.apply(c), false)
  assert.equal(send(sim, b, { type: 'use', id }), false)
  assert.equal(a.slots[1]?.qty, 3)
  assert.equal(b.slots[1], null)
  assert.ok(send(sim, a, { type: 'drop', slot: 1, qty: 2 }))
  assert.equal(a.slots[1]?.qty, 1)
  ticks(sim, 180)
  const remaining = Object.values(sim.state.drops)
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].qty, 2)
  assert.equal(remaining[0].asleep, true)
})
test('Pickup requires reach, line of sight and capacity before world deletion', () => {
  const sim = new Simulation(),
    p = sim.join('a'),
    id = sim.drop({ item: 'log', qty: 1 }, [0, 0.5, -2], 0)
  aim(p, sim.state.drops[id].pos)
  assert.equal(send(sim, p, { type: 'use', id }), false)
  sim.state.drops[id].pos = [0, 1, -7]
  sim.state.builds.block = {
    id: 'block',
    owner: 'b',
    part: 'wall',
    pos: [0, 0, -8],
    yaw: 0,
    support: { kind: 'terrain' },
  }
  aim(p, sim.state.drops[id].pos)
  assert.equal(send(sim, p, { type: 'use', id }), false)
  delete sim.state.builds.block
  p.slots.fill({ item: 'cutter', qty: 1 })
  assert.equal(send(sim, p, { type: 'use', id }), false)
  assert.ok(sim.state.drops[id])
})
test('Harvesting severs once, animates, yields physical timber and reloads a stump', () => {
  let sim = new Simulation()
  const p = sim.join('a'),
    tree = sim.world.sites.find((s) => s.id.endsWith('first-tree'))!
  p.pos = [tree.pos[0], tree.pos[1], tree.pos[2] - 2.2]
  aim(p, [tree.pos[0], tree.pos[1] + 1.6, tree.pos[2]])
  for (let i = 0; i < 4; i++) {
    assert.ok(send(sim, p, { type: 'use', id: tree.id }))
    assert.equal(send(sim, p, { type: 'use', id: tree.id }), false)
    ticks(sim, 12)
  }
  assert.ok(sim.state.edits[tree.id].felled !== undefined)
  assert.equal(Object.keys(sim.state.drops).length, 0)
  sim = new Simulation(JSON.parse(JSON.stringify(sim.state)))
  ticks(sim, 130)
  assert.equal(sim.state.edits[tree.id].logs, true)
  assert.equal(Object.values(sim.state.drops).filter((x) => x.item === 'log').length, 3)
  const restored = new Simulation(structuredClone(sim.state))
  ticks(restored, 120)
  assert.equal(Object.keys(restored.state.drops).length, 3)
  assert.equal(restored.target(restored.state.players.a)?.kind === 'tree', false)
})
test('Death is atomic, retry-safe and preserves the world across respawn', () => {
  const sim = new Simulation(),
    p = sim.join('a')
  give(p.slots, 'log', 4)
  sim.damage(p, 105)
  assert.ok(p.dead)
  const copy = structuredClone(sim.state.drops)
  sim.damage(p, 5)
  assert.deepEqual(sim.state.drops, copy)
  assert.equal(send(sim, p, { type: 'flash' }), false)
  assert.ok(p.slots.every((s) => s === null))
  ticks(sim, 30)
  const clock = sim.state.clock
  assert.ok(send(sim, p, { type: 'respawn' }))
  assert.deepEqual(p.pos, p.spawn)
  assert.equal(sim.state.clock, clock)
  assert.equal(p.hp, 100)
  assert.equal(send(sim, p, { type: 'respawn' }), false)
})
test('Spores accumulate exposure, deal damage, and clear after leaving the colony', () => {
  const sim = new Simulation(),
    p = sim.join('a'),
    s = sim.world.sites.find((x) => x.id.endsWith('study-spores'))!
  p.pos = [s.pos[0] + 1, s.pos[1], s.pos[2]]
  ticks(sim, 400)
  assert.ok(p.exposure > 0.8 && p.hp < 100)
  p.pos = [...p.spawn]
  ticks(sim, 680)
  assert.equal(p.exposure, 0)
})
test('Weather and clock advance on the authority, snapshots detach and unknown versions fail', () => {
  const sim = new Simulation(),
    t = new LocalTransport(sim)
  sim.state.weather = 'storm'
  ticks(sim, 90)
  assert.ok(sim.state.storm > 0.3 && sim.state.storm < 1)
  const copy = t.snapshot()
  copy.clock = 0
  assert.notEqual(sim.state.clock, 0)
  assert.throws(() => new Simulation({ ...fresh(), version: 2 } as never))
})
