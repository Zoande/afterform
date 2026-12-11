import { terrainMesh } from '../client/geometry'
import type { GenConfig } from '../generation/world'
self.onmessage = (
  event: MessageEvent<{ key: string; x: number; z: number; step: number; config: GenConfig }>,
) => {
  const { key, x, z, step, config } = event.data,
    mesh = terrainMesh(x, z, step, config)
  self.postMessage({ key, ...mesh }, { transfer: [mesh.indices.buffer, mesh.vertices.buffer] })
}
