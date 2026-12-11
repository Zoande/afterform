import test from 'node:test'
import assert from 'node:assert/strict'
import {
  World,
  defaultGen,
  spawns,
  elevation,
  ground,
  landmarks,
  region,
} from '../src/generation/world'
import { terrainMesh, geometry } from '../src/client/geometry'
test('Seed, order and cache eviction preserve species, positions and identities', () => {
  const a = new World(defaultGen),
    b = new World({ ...defaultGen }),
    first = a.chunk(-2, 3)
  for (let i = 0; i < 280; i++) a.chunk(i, 6)
  b.chunk(0, 0)
  assert.deepEqual(a.chunk(-2, 3), first)
  assert.deepEqual(b.chunk(-2, 3), first)
  const cells = [...first, ...a.chunk(-1, 3), ...landmarks(defaultGen)]
  assert.equal(new Set(cells.map((o) => o.id)).size, cells.length)
  assert.notDeepEqual(first, spawns(-2, 3, { ...defaultGen, seed: 9941 }))
})
test('Canonical collision matches the high-resolution render triangle across a negative chunk boundary', () => {
  const a = terrainMesh(-1, 0, 2, defaultGen),
    b = terrainMesh(0, 0, 2, defaultGen)
  for (let z = 0; z < 33; z++) {
    const y = a.vertices[(z * 33 + 32) * 8 + 1]
    assert.equal(y, b.vertices[z * 33 * 8 + 1])
    assert.ok(Math.abs(y - ground(0, z * 2, defaultGen)) < 0.00001)
  }
  const y = ground(-0.5, 23, defaultGen)
  assert.ok(
    Math.abs(
      y -
        (elevation(-2, 22, defaultGen) * 0.25 +
          elevation(0, 22, defaultGen) * 0.25 +
          elevation(0, 24, defaultGen) * 0.5),
    ) < 1e-8,
  )
  terrainMesh(-1, 0, 8, defaultGen)
  assert.equal(y, ground(-0.5, 23, defaultGen))
})
test('Reserved sites keep the cave approach clear and lead to three distinct regions', () => {
  assert.equal(region(0, 12, 7319), 'basin')
  assert.equal(region(163, 46, 7319), 'plains')
  assert.equal(region(-179, 38, 7319), 'trench')
  for (const s of new World(defaultGen).near(0, -7, 19)) assert.ok(s.id.includes(':site:'), s.id)
})
test('All organism and landmark LODs have finite vertices and valid triangles', () => {
  for (const k of [
    'tree',
    'spore',
    'sac',
    'lumen',
    'rib',
    'arch',
    'mesa',
    'rock',
    'cave',
    'stump',
    'log',
    'wall',
    'floor',
    'roof',
    'lamp',
    'cutter',
    'relic',
  ] as const)
    for (const low of [false, true]) {
      const m = geometry(k, 2, low)
      assert.ok(m.vertices.length > 0 && m.vertices.every(Number.isFinite), k)
      assert.ok(m.indices.every((i) => i < m.vertices.length / 8))
      assert.equal(m.indices.length % 3, 0)
    }
})

test('The arch has solid buttresses and a traversable opening', async () => {
  const { SiteCollision, archPoint } = await import('../src/generation/landmark-geometry')
  const s = landmarks(defaultGen).find((x) => x.kind === 'arch')!,
    colliders = new SiteCollision([s]),
    p = archPoint(0.04, 2)
  const x = s.pos[0] + p[0] * Math.cos(s.yaw) + p[2] * Math.sin(s.yaw),
    z = s.pos[2] - p[0] * Math.sin(s.yaw) + p[2] * Math.cos(s.yaw)
  assert.ok(colliders.intersects(x, s.pos[1] + p[1], z))
  assert.equal(colliders.intersects(s.pos[0], s.pos[1] + 1, s.pos[2]), false)
})
