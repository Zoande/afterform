export const items = {
  cutter: {
    name: 'Field cutter',
    description: 'A ceramic shear for severing vascular trunks.',
    limit: 1,
    icon: 'cutter',
  },
  log: {
    name: 'Vascular timber',
    description: 'A severed length of dense, fibrous tissue.',
    limit: 12,
    icon: 'log',
  },
  wall: {
    name: 'Wall panel',
    description: 'A reinforced four-metre partition. Snaps at either end.',
    limit: 12,
    icon: 'wall',
  },
  floor: {
    name: 'Deck plate',
    description: 'A four-metre foundation plate for firm ground.',
    limit: 12,
    icon: 'floor',
  },
  roof: {
    name: 'Roof panel',
    description: 'A lightweight canopy supported by a wall top.',
    limit: 12,
    icon: 'roof',
  },
  lamp: {
    name: 'Culture lamp',
    description: 'A standing fixture containing a living lumen culture.',
    limit: 8,
    icon: 'lamp',
  },
} as const
export type Item = keyof typeof items
export type Stack = { item: Item; qty: number }
export type Inventory = (Stack | null)[]
export function inventory(starter = false): Inventory {
  const a: Inventory = Array(27).fill(null)
  if (starter) a[0] = { item: 'cutter', qty: 1 }
  return a
}
export function give(a: Inventory, item: Item, count: number) {
  if (!Number.isSafeInteger(count) || count <= 0) return false
  let capacity = 0
  for (const s of a)
    capacity += !s ? items[item].limit : s.item === item ? items[item].limit - s.qty : 0
  if (capacity < count) return false
  for (const s of a) {
    if (s?.item !== item) continue
    const n = Math.min(count, items[item].limit - s.qty)
    s.qty += n
    count -= n
    if (!count) return true
  }
  for (let i = 0; i < a.length && count; i++) {
    if (a[i]) continue
    const n = Math.min(count, items[item].limit)
    a[i] = { item, qty: n }
    count -= n
  }
  return true
}
export function take(a: Inventory, i: number, n: number) {
  const s = a[i]
  if (!s || !Number.isInteger(n) || n <= 0 || n > s.qty) return null
  const result = { item: s.item, qty: n }
  s.qty -= n
  if (!s.qty) a[i] = null
  return result
}
export function move(a: Inventory, i: number, j: number, n: number) {
  if (![i, j, n].every(Number.isInteger) || i === j || j < 0 || j >= a.length) return false
  const s = a[i],
    t = a[j]
  if (!s || n <= 0 || n > s.qty) return false
  if (t && t.item !== s.item) {
    if (s.qty !== n) return false
    ;[a[i], a[j]] = [t, s]
    return true
  }
  const k = Math.min(n, items[s.item].limit - (t?.qty ?? 0))
  if (!k) return false
  const result = take(a, i, k)!
  if (t) t.qty += k
  else a[j] = result
  return true
}
