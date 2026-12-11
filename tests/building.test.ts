import test from 'node:test'
import assert from 'node:assert/strict'
import { World, defaultGen } from '../src/generation/world'
import { solve, point, type Built } from '../src/shared/building'
import { Simulation, idle } from '../src/shared/simulation'
import { give } from '../src/shared/inventory'
const world = new World({ ...defaultGen, relief: 0 })
const base: Built = {
  id: 'wall-1',
  part: 'wall',
  owner: 'a',
  pos: [0, 0, 12],
  yaw: 0.38,
  support: { kind: 'terrain' },
}
test('Endpoint attachment rotates about the joint and rejects folding back', () => {
  const q = point(base, 2, 0),
    yaw = 1.15
  const p = solve(world, [base], [2, 0, 8], { part: 'wall', x: q[0], z: q[2], yaw })
  assert.ok(p.valid, p.reason)
  assert.deepEqual(p.obj.support, { kind: 'joint', parent: base.id, socket: 1 })
  const joint = point(p.obj, -2, 0)
  assert.ok(Math.hypot(q[0] - joint[0], q[2] - joint[2]) < 1e-8)
  assert.equal(
    solve(world, [base], [2, 0, 8], { part: 'wall', x: q[0], z: q[2], yaw: base.yaw + Math.PI })
      .valid,
    false,
  )
})
test('Roofs require a wall, stacked walls align, overlaps and unreachable placement fail', () => {
  assert.equal(solve(world, [], [0, 0, 8], { part: 'roof', x: 0, z: 12, yaw: 0 }).valid, false)
  const p = solve(world, [base], [0, 0, 8], { part: 'roof', x: 0, z: 12, yaw: 0 })
  assert.ok(p.valid, p.reason)
  assert.equal(p.obj.pos[1], 2.7)
  assert.equal(p.obj.support.kind, 'top')
  assert.equal(
    solve(world, [base], [0, 0, 8], { part: 'wall', x: 0, z: 12, yaw: 2, stack: true }).obj.yaw,
    base.yaw,
  )
  assert.equal(
    solve(world, [base], [0, 0, 8], { part: 'wall', x: 0, z: 12, yaw: base.yaw }).valid,
    false,
  )
  assert.equal(solve(world, [], [0, 0, 8], { part: 'floor', x: 12, z: 12, yaw: 0 }).valid, false)
})
test('Construction consumes a kit once, blocks movement, saves attachments and never grades terrain', () => {
  const sim = new Simulation()
  sim.state.config.relief = 0
  const p = sim.join('a')
  p.pos = [0, 0, 8]
  give(p.slots, 'wall', 4)
  p.slot = 1
  const h = sim.world.height(0, 12),
    c = {
      player: 'a',
      seq: 1,
      action: { type: 'place' as const, intent: { part: 'wall' as const, x: 0, z: 12, yaw: 0 } },
    }
  assert.ok(sim.apply(c))
  assert.equal(sim.apply(c), false)
  assert.equal(p.slots[1]?.qty, 3)
  sim.apply({ player: 'a', seq: 2, action: { type: 'input', input: { ...idle(), f: 1 } } })
  for (let i = 0; i < 90; i++) sim.step()
  assert.ok(p.pos[2] < 12 && p.pos[2] > 11)
  assert.equal(sim.world.height(0, 12), h)
  const restored = new Simulation(structuredClone(sim.state))
  assert.deepEqual(restored.state.builds, sim.state.builds)
  assert.deepEqual(restored.state.players, sim.state.players)
})

test('Two walls share a deck corner and support a roof and interior fixture across reload', () => {
  const sim = new Simulation(),
    p = sim.join('builder'),
    x = -6,
    z = 13
  const actions = [
    ['floor', x, z, x, z - 4.3],
    ['wall', x, z + 1.93, x, z - 2.6],
    ['wall', x - 1.94, z, x + 2.7, z],
    ['roof', x, z + 1.3, x, z - 2.8],
    ['lamp', x + 0.8, z + 0.4, x, z - 2.8],
  ] as const
  for (const [part, tx, tz, fx, fz] of actions) {
    p.pos = [fx, sim.world.height(fx, fz), fz]
    give(p.slots, part, 1)
    p.slot = p.slots.findIndex((s) => s?.item === part)
    const intent = { part, x: tx, z: tz, yaw: 0 },
      preview = sim.placement(p, intent)
    assert.ok(preview.valid, preview.reason)
    assert.ok(sim.apply({ player: p.id, seq: p.seq + 1, action: { type: 'place', intent } }))
    const placed = Object.values(sim.state.builds).at(-1)!
    assert.deepEqual(placed.pos, preview.obj.pos)
    assert.deepEqual(placed.support, preview.obj.support)
  }
  const reloaded = new Simulation(structuredClone(sim.state))
  const parts = Object.values(reloaded.state.builds)
  assert.equal(parts.length, 5)
  for (const b of parts) {
    if (b.support.kind !== 'terrain') assert.ok(reloaded.state.builds[b.support.parent])
  }
})
