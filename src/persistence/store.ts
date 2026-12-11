import type { State } from '../shared/simulation'
export interface Storage {
  load(seed: number): Promise<State | undefined>
  save(s: State): Promise<void>
}
let opening: Promise<IDBDatabase> | undefined
function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('afterform-expeditions', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('worlds')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  }))
}
export const storage: Storage = {
  async load(seed) {
    const db = await database()
    return new Promise((resolve, reject) => {
      const r = db.transaction('worlds').objectStore('worlds').get(seed)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
  },
  async save(state) {
    const copy = structuredClone(state),
      db = await database()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('worlds', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
      tx.objectStore('worlds').put(copy, copy.config.seed)
    })
  },
}
