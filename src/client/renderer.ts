import shared from './shaders/common.wgsl?raw'
import scene from './shaders/scene.wgsl?raw'
import sky from './shaders/sky.wgsl?raw'
import post from './shaders/post.wgsl?raw'
import { add, clamp, cross, dot, heading, norm, smooth, sub, type Vec } from '../core/math'
import { CHUNK, gravel, weights, type World, type Spawn } from '../generation/world'
import { geometry, terrainMesh, type Mesh, type Model } from './geometry'
import type { State } from '../shared/simulation'
import type { Built } from '../shared/building'
import type { Settings } from './settings'
type GMesh = { v: GPUBuffer; i: GPUBuffer; count: number }
type Camera = { eye: Vec; yaw: number; pitch: number; flash: boolean }
type Preview = { obj: Built; valid: boolean } | null
const ONE = [0, 0, 0, 1, 0, 0, 0, 0]
const vertexLayouts: GPUVertexBufferLayout[] = [
  {
    arrayStride: 32,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
      { shaderLocation: 2, offset: 24, format: 'float32x2' },
    ],
  },
  {
    arrayStride: 32,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: 3, offset: 0, format: 'float32x4' },
      { shaderLocation: 4, offset: 16, format: 'float32x4' },
    ],
  },
]
const depth: GPUDepthStencilState = {
  format: 'depth24plus',
  depthWriteEnabled: true,
  depthCompare: 'less',
}
const dispose = (m: GMesh) => {
  m.v.destroy()
  m.i.destroy()
}
export class Renderer {
  private shader(code: string, label: string) {
    return this.device.createShaderModule({ label, code: shared + code })
  }
  private mesh(m: Mesh): GMesh {
    const buffer = (array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, usage: number) => {
      const b = this.device.createBuffer({
        size: array.byteLength,
        usage: usage | GPUBufferUsage.COPY_DST,
      })
      this.device.queue.writeBuffer(b, 0, array)
      return b
    }
    return {
      v: buffer(m.vertices, GPUBufferUsage.VERTEX),
      i: buffer(m.indices, GPUBufferUsage.INDEX),
      count: m.indices.length,
    }
  }
  static async create(canvas: HTMLCanvasElement, onError: (message: string) => void) {
    if (!navigator.gpu)
      throw Error(
        'WebGPU is unavailable. Use a current WebGPU-capable browser on HTTPS or localhost.',
      )
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter)
      throw Error(
        'No WebGPU adapter was found. Enable hardware acceleration or use a WebGPU-capable device.',
      )
    const device = await adapter.requestDevice(),
      context = canvas.getContext('webgpu')
    if (!context) throw Error('This browser could not create a WebGPU canvas.')
    device.pushErrorScope('validation')
    const r = new Renderer(canvas, device, context, onError)
    const error = await device.popErrorScope()
    if (error) {
      r.dispose()
      throw Error(error.message)
    }
    r.adapter = adapter.info?.description || adapter.info?.architecture || 'WebGPU adapter'
    return r
  }
  adapter = ''
  stats = { chunks: 0, draws: 0, instances: 0, triangles: 0 }
  private uniforms: GPUBuffer
  private instances: GPUBuffer
  private capacity = 8192
  private solid: GPURenderPipeline
  private shadows: GPURenderPipeline
  private clouds: GPURenderPipeline
  private motes: GPURenderPipeline
  private finish: GPURenderPipeline
  private sceneBind: GPUBindGroup
  private uniformBind: GPUBindGroup
  private postBind!: GPUBindGroup
  private shadow: GPUTexture
  private shadowView: GPUTextureView
  private color?: GPUTexture
  private depth?: GPUTexture
  private colorView!: GPUTextureView
  private depthView!: GPUTextureView
  private sampler: GPUSampler[]
  private width = 0
  private height = 0
  private pixel = false
  private scatter = new Map<string, Spawn[]>()
  private models = new Map<string, GMesh>()
  private terrain = new Map<string, GMesh>()
  private worker: Worker
  private activeWorld?: World
  private pending = ''
  private serial = 0
  private configKey = ''
  private alive = true
  private queuedFrames = 0
  presented = 0
  private captureRequest?: { resolve: (b: Blob) => void; reject: (e: unknown) => void }
  private candidates: { key: string; x: number; z: number; step: number; d: number }[] = []
  private viewKey = ''
  private field = new Float32Array(80)
  private constructor(
    private canvas: HTMLCanvasElement,
    private device: GPUDevice,
    private context: GPUCanvasContext,
    onError: (s: string) => void,
  ) {
    const d = device,
      format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({
      device,
      format,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    })
    this.uniforms = d.createBuffer({
      size: 80 * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    this.instances = d.createBuffer({
      size: this.capacity * 32,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    })
    this.shadow = d.createTexture({
      size: [1024, 1024],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    this.shadowView = this.shadow.createView()
    const module = this.shader(scene, 'World space strata and tissue'),
      skyModule = this.shader(sky, 'Atmosphere and air particles'),
      film = this.shader(post, 'Optical finish')
    const ub: GPUBindGroupLayoutEntry = {
      binding: 0,
      visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      buffer: { type: 'uniform' },
    }
    const simple = d.createBindGroupLayout({ entries: [ub] })
    const lighting = d.createBindGroupLayout({
      entries: [
        ub,
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
      ],
    })
    const simpleLayout = d.createPipelineLayout({ bindGroupLayouts: [simple] })
    this.shadows = d.createRenderPipeline({
      layout: simpleLayout,
      vertex: { module, entryPoint: 'shadowVert', buffers: vertexLayouts },
      depthStencil: { ...depth, depthBias: 1, depthBiasSlopeScale: 1.25 },
    })
    this.solid = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [lighting] }),
      vertex: { module, entryPoint: 'vert', buffers: vertexLayouts },
      fragment: { module, entryPoint: 'shade', targets: [{ format: 'rgba8unorm' }] },
      depthStencil: depth,
    })
    this.clouds = d.createRenderPipeline({
      layout: simpleLayout,
      vertex: { module: skyModule, entryPoint: 'full' },
      fragment: { module: skyModule, entryPoint: 'sky', targets: [{ format: 'rgba8unorm' }] },
      depthStencil: { ...depth, depthWriteEnabled: false, depthCompare: 'always' },
    })
    this.motes = d.createRenderPipeline({
      layout: simpleLayout,
      vertex: { module: skyModule, entryPoint: 'dustVert' },
      fragment: {
        module: skyModule,
        entryPoint: 'dust',
        targets: [
          {
            format: 'rgba8unorm',
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            },
          },
        ],
      },
      depthStencil: { ...depth, depthWriteEnabled: false },
    })
    this.finish = d.createRenderPipeline({
      layout: 'auto',
      vertex: { module: film, entryPoint: 'full' },
      fragment: { module: film, entryPoint: 'finish', targets: [{ format }] },
    })
    const u = { binding: 0, resource: { buffer: this.uniforms } }
    this.uniformBind = d.createBindGroup({ layout: simple, entries: [u] })
    this.sceneBind = d.createBindGroup({
      layout: lighting,
      entries: [
        u,
        { binding: 1, resource: this.shadowView },
        {
          binding: 2,
          resource: d.createSampler({
            compare: 'less-equal',
            magFilter: 'linear',
            minFilter: 'linear',
          }),
        },
      ],
    })
    this.sampler = ['linear', 'nearest'].map((f) =>
      d.createSampler({ magFilter: f as GPUFilterMode, minFilter: f as GPUFilterMode }),
    )
    this.worker = new Worker(new URL('../workers/terrain.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }: { data: Mesh & { key: string } }) => {
      this.pending = ''
      if (!this.alive || !this.candidates.some((c) => c.key === data.key)) return
      const previous = this.terrain.get(data.key)
      if (previous) dispose(previous)
      this.terrain.set(data.key, this.mesh(data))
      this.queueTerrain()
    }
    this.worker.onerror = (e) => onError('Terrain generation stopped. ' + e.message)
    d.lost.then((info) => {
      if (this.alive)
        onError(
          'Graphics device lost. Reload to reconnect to the last saved survey. ' + info.message,
        )
    })
    d.addEventListener('uncapturederror', (e) => onError(e.error.message))
  }
  private resize(s: Settings) {
    const w = Math.round(s.resolution),
      cw = Math.max(2, Math.round(this.canvas.clientWidth)),
      ch = Math.max(2, Math.round(this.canvas.clientHeight)),
      h = Math.max(2, Math.round((w * ch) / cw))
    if (
      this.width === w &&
      this.height === h &&
      this.pixel === s.pixel &&
      this.canvas.width === cw &&
      this.canvas.height === ch
    )
      return
    this.canvas.width = cw
    this.canvas.height = ch
    this.width = w
    this.height = h
    this.pixel = s.pixel
    this.color?.destroy()
    this.depth?.destroy()
    this.color = this.device.createTexture({
      size: [w, h],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    this.colorView = this.color.createView()
    this.depth = this.device.createTexture({
      size: [w, h],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    })
    this.depthView = this.depth.createView()
    this.postBind = this.device.createBindGroup({
      layout: this.finish.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniforms } },
        { binding: 1, resource: this.colorView },
        { binding: 2, resource: this.sampler[+s.pixel] },
      ],
    })
  }
  private queueTerrain() {
    const n = this.candidates.find((c) => !this.terrain.has(c.key))
    if (n && this.activeWorld && !this.pending) {
      this.pending = n.key
      this.worker.postMessage({ ...n, config: this.activeWorld.config })
    }
  }
  private stream(world: World, eye: Vec, quality: number) {
    const key = JSON.stringify(world.config)
    if (key !== this.configKey) {
      this.configKey = key
      this.serial++
      this.scatter.clear()
      for (const m of this.terrain.values()) dispose(m)
      this.terrain.clear()
      this.viewKey = ''
    }
    const cx = Math.floor(eye[0] / CHUNK),
      cz = Math.floor(eye[2] / CHUNK),
      vkey = [cx, cz, quality].join('/')
    if (vkey !== this.viewKey) {
      this.viewKey = vkey
      this.candidates = []
      const R = [4, 5, 7][Math.round(quality)] ?? 5
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          const radius = Math.hypot(i, j),
            x = cx + i,
            z = cz + j
          if (radius > R + 0.5 || x < -32 || z < -32 || x >= 32 || z >= 32) continue
          const step = radius < 1.6 ? 2 : radius < 3.2 ? 4 : 8
          this.candidates.push({ key: [this.serial, x, z, step].join('/'), x, z, step, d: radius })
        }
      this.candidates.sort((a, b) => a.d - b.d)
      const keep = new Set(this.candidates.map((c) => c.key))
      // Keep the previous LOD resident until its replacement arrives.
      const cells = new Set(this.candidates.map((c) => [this.serial, c.x, c.z].join('/') + '/'))
      for (const [k, m] of this.terrain)
        if (!keep.has(k) && !cells.has(k.slice(0, k.lastIndexOf('/') + 1))) {
          dispose(m)
          this.terrain.delete(k)
        }
    }
    this.activeWorld = world
    if (this.terrain.size === 0) {
      for (const n of this.candidates.slice(0, 9)) {
        const key = [this.serial, n.x, n.z, 8].join('/')
        this.terrain.set(key, this.mesh(terrainMesh(n.x, n.z, 8, world.config)))
      }
    }
    this.queueTerrain()
  }
  draw(world: World, state: State, c: Camera, s: Settings, time: number, preview: Preview = null) {
    if (!this.alive || (this.queuedFrames >= 2 && !this.captureRequest)) return
    this.resize(s)
    this.stream(world, c.eye, s.quality)
    const eye = c.eye,
      fw = heading(c.yaw, c.pitch),
      right = heading(c.yaw + Math.PI / 2),
      up = norm(cross(fw, right)),
      tan = Math.tan((s.fov * Math.PI) / 360),
      aspect = this.width / this.height
    const visible = (p: Vec, r: number) => {
      const d = sub(p, eye),
        z = dot(d, fw)
      return (
        z > -r &&
        Math.abs(dot(d, right)) < Math.max(0, z) * tan * aspect + r * 1.9 &&
        Math.abs(dot(d, up)) < Math.max(0, z) * tan + r * 1.6
      )
    }
    const { growth, shadow } = weights(eye[0], eye[2], world.config.seed),
      phase = state.clock * Math.PI * 2
    const day = smooth(-0.23, 0.32, Math.sin(phase)) * (1 - shadow * 0.98),
      sun = norm([Math.cos(phase) * 0.72 + 0.43, Math.max(0.21, Math.sin(phase) * 0.61), 0.65])
    const f = this.field
    f.fill(0)
    const vec = (slot: number, v: number[]) => f.set(v, slot * 4)
    vec(0, [...eye, time])
    vec(1, [...right, tan * aspect])
    vec(2, [...up, tan])
    vec(3, [...fw, 0])
    vec(4, [...sun, day])
    vec(5, [growth, shadow, state.storm, s.haze])
    vec(6, [s.heightFog, s.mist, s.exposure, 0])
    vec(7, [s.grain, s.contrast, s.painter, s.vignette])
    vec(8, [s.debug, s.night, 0, 0])
    vec(9, [+c.flash, s.beam, s.power, 0])
    vec(10, [Math.round(eye[0] / 2) * 2, Math.round(eye[1] / 2) * 2, Math.round(eye[2] / 2) * 2, 0])
    vec(11, [s.grade, s.dither, 0, 0])
    const batches = new Map<
        string,
        { mesh: GMesh; data: number[]; view: boolean; shadow: boolean }
      >(),
      lights: { p: Vec; power: number; d: number }[] = [],
      spores: Spawn[] = []
    const inst = (
      kind: Model,
      pos: Vec,
      size: number,
      yaw: number,
      variant = 0,
      tilt = 0,
      fx = 0,
      r = 8,
    ) => {
      const distance = Math.hypot(...sub(pos, eye)),
        view = visible(pos, r * size),
        casts = distance < 80 + r * size
      if (!view && !casts) return
      const low = distance > (s.quality < 0.5 ? 32 : 48) && kind !== 'arch' && kind !== 'mesa',
        assetKey = [kind, variant, +low].join('/'),
        key = assetKey + '/' + +view + '/' + +casts
      let batch = batches.get(key)
      if (!batch) {
        let mesh = this.models.get(assetKey)
        if (!mesh) {
          mesh = this.mesh(geometry(kind, variant, low))
          this.models.set(assetKey, mesh)
        }
        batch = { mesh, data: [], view, shadow: casts }
        batches.set(key, batch)
      }
      batch.data.push(...pos, size, yaw, tilt, fx, 0)
    }
    const light = (p: Vec, power: number) =>
      lights.push({ p, power, d: Math.hypot(...sub(p, eye)) })
    const drawSpawn = (o: Spawn) => {
      const e = state.edits[o.id],
        p = o.pos,
        age = e?.felled === undefined ? -1 : state.time - e.felled
      if (o.kind === 'spore' && Math.hypot(...sub(p, eye)) < 34) spores.push(o)
      if (o.kind === 'lumen') light(add(p, [0, 0.6 * o.size, 0]), 1.55 * o.size)
      if (age >= 0) {
        inst('stump', p, o.size, o.yaw, o.variant)
        if (age < 1.45)
          inst(
            'tree',
            add(p, [0, 0.15, 0]),
            o.size,
            e.yaw,
            o.variant,
            clamp(age / 1.45) ** 1.8 * 1.47,
          )
        return
      }
      const radius =
        o.kind === 'mesa'
          ? 51
          : o.kind === 'arch'
            ? 57
            : o.kind === 'rib'
              ? 36
              : o.kind === 'cave'
                ? 20
                : 10
      inst(o.kind, p, o.size, o.yaw, o.variant, 0, 0, radius)
    }
    for (const o of world.sites) drawSpawn(o)
    for (const k of this.candidates) {
      if (k.d > 2.65) continue
      for (const o of world.chunk(k.x, k.z)) drawSpawn(o)
    }
    for (const k of this.candidates) {
      if (k.d > 1.45) continue
      const key = k.x + ',' + k.z
      let patch = this.scatter.get(key)
      if (!patch) {
        patch = gravel(k.x, k.z, world.config)
        this.scatter.set(key, patch)
        if (this.scatter.size > 24) this.scatter.delete(this.scatter.keys().next().value!)
      }
      for (const o of patch) {
        const d = Math.hypot(o.pos[0] - eye[0], o.pos[2] - eye[2])
        if (d < 32 && visible(o.pos, 2))
          inst('gravel', o.pos, o.size * (1 - smooth(24, 32, d)), o.yaw, o.variant, 0, 0, 2)
      }
    }
    for (const b of Object.values(state.builds)) {
      inst(b.part, b.pos, 1, b.yaw)
      if (b.part === 'lamp') light(add(b.pos, [0, 1.5, 0]), 2.4)
    }
    for (const d of Object.values(state.drops))
      inst(d.item, d.pos, ['wall', 'roof', 'floor', 'lamp'].includes(d.item) ? 0.18 : 1, d.yaw)
    if (preview)
      inst(preview.obj.part, preview.obj.pos, 1, preview.obj.yaw, 0, 0, preview.valid ? 1 : 2)
    lights
      .sort((a, b) => a.d - b.d)
      .slice(0, 6)
      .forEach((l, i) => vec(12 + i, [...l.p, l.power]))
    spores
      .sort((a, b) => Math.hypot(...sub(a.pos, eye)) - Math.hypot(...sub(b.pos, eye)))
      .slice(0, 2)
      .forEach((o, i) => vec(18 + i, [...o.pos, o.size]))
    this.device.queue.writeBuffer(this.uniforms, 0, f)
    const stream: number[] = [...ONE],
      draws: { m: GMesh; first: number; n: number; shadow: boolean; view: boolean }[] = []
    for (const k of this.candidates) {
      let m = this.terrain.get(k.key)
      const prefix = k.key.slice(0, k.key.lastIndexOf('/') + 1)
      if (!m) {
        for (const step of [2, 4, 8]) {
          m = this.terrain.get(prefix + step)
          if (m) break
        }
      } else
        for (const step of [2, 4, 8])
          if (step !== k.step) {
            const old = this.terrain.get(prefix + step)
            if (old) {
              dispose(old)
              this.terrain.delete(prefix + step)
            }
          }
      if (!m) continue
      const p: Vec = [
        (k.x + 0.5) * 64,
        world.height((k.x + 0.5) * 64, (k.z + 0.5) * 64),
        (k.z + 0.5) * 64,
      ]
      const view = visible(p, 53),
        near = k.d < 2.6
      if (view || near) draws.push({ m, first: 0, n: 1, shadow: near, view })
    }
    for (const batch of batches.values()) {
      draws.push({
        m: batch.mesh,
        first: stream.length / 8,
        n: batch.data.length / 8,
        shadow: batch.shadow,
        view: batch.view,
      })
      stream.push(...batch.data)
    }
    if (stream.length / 8 > this.capacity) {
      this.instances.destroy()
      this.capacity = stream.length / 4
      this.instances = this.device.createBuffer({
        size: this.capacity * 32,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      })
    }
    this.device.queue.writeBuffer(this.instances, 0, new Float32Array(stream))
    const enc = this.device.createCommandEncoder()
    const submit = (pass: GPURenderPassEncoder, shadow: boolean) => {
      pass.setVertexBuffer(1, this.instances)
      for (const d of draws) {
        if (!(shadow ? d.shadow : d.view)) continue
        pass.setVertexBuffer(0, d.m.v)
        pass.setIndexBuffer(d.m.i, 'uint32')
        pass.drawIndexed(d.m.count, d.n, 0, 0, d.first)
      }
    }
    const sp = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.shadowView,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    })
    sp.setPipeline(this.shadows)
    sp.setBindGroup(0, this.uniformBind)
    submit(sp, true)
    sp.end()
    const pass = enc.beginRenderPass({
      colorAttachments: [
        { view: this.colorView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
      ],
      depthStencilAttachment: {
        view: this.depthView,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })
    pass.setPipeline(this.clouds)
    pass.setBindGroup(0, this.uniformBind)
    pass.draw(3)
    pass.setPipeline(this.solid)
    pass.setBindGroup(0, this.sceneBind)
    submit(pass, false)
    pass.setPipeline(this.motes)
    pass.setBindGroup(0, this.uniformBind)
    pass.draw(3, Math.floor(85 + state.storm * 900 + growth * 100))
    if (spores.length) pass.draw(3, Math.min(2, spores.length) * 96, 0, 1024)
    pass.end()
    const swap = this.context.getCurrentTexture()
    const out = enc.beginRenderPass({
      colorAttachments: [
        { view: swap.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
      ],
    })
    out.setPipeline(this.finish)
    out.setBindGroup(0, this.postBind)
    out.draw(3)
    out.end()
    const capture = this.captureRequest
    this.captureRequest = undefined
    const stride = Math.ceil((this.canvas.width * 4) / 256) * 256
    const readback = capture
      ? this.device.createBuffer({
          size: stride * this.canvas.height,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        })
      : null
    if (readback)
      enc.copyTextureToBuffer({ texture: swap }, { buffer: readback, bytesPerRow: stride }, [
        this.canvas.width,
        this.canvas.height,
      ])
    this.device.queue.submit([enc.finish()])
    this.queuedFrames++
    this.device.queue.onSubmittedWorkDone().then(
      () => {
        this.queuedFrames--
        this.presented++
      },
      () => {
        this.queuedFrames--
      },
    )
    if (capture && readback)
      this.encodeFrame(readback, this.canvas.width, this.canvas.height, stride).then(
        capture.resolve,
        capture.reject,
      )
    this.stats = {
      chunks: this.terrain.size,
      draws: draws.reduce((n, d) => n + +d.view + +d.shadow, 3),
      instances: stream.length / 8 - 1,
      triangles: draws.reduce((n, d) => n + (d.view ? (d.m.count * d.n) / 3 : 0), 0),
    }
  }
  completed() {
    return this.device.queue.onSubmittedWorkDone()
  }
  capture() {
    return new Promise<Blob>((resolve, reject) => {
      if (this.captureRequest) {
        reject(Error('Capture already pending'))
        return
      }
      this.captureRequest = { resolve, reject }
    })
  }
  private async encodeFrame(buffer: GPUBuffer, w: number, h: number, stride: number) {
    try {
      await buffer.mapAsync(GPUMapMode.READ)
      const src = new Uint8Array(buffer.getMappedRange()),
        image = new ImageData(w, h)
      const bgra = navigator.gpu.getPreferredCanvasFormat() === 'bgra8unorm'
      for (let y = 0; y < h; y++) {
        const row = src.subarray(y * stride, y * stride + w * 4)
        image.data.set(row, y * w * 4)
      }
      if (bgra)
        for (let i = 0; i < image.data.length; i += 4) {
          const r = image.data[i]
          image.data[i] = image.data[i + 2]
          image.data[i + 2] = r
        }
      // PNG encoding only. All image formation, including the optical pass, is on WebGPU.
      const encoder = new OffscreenCanvas(w, h)
      encoder.getContext('2d')!.putImageData(image, 0, 0)
      return await encoder.convertToBlob({ type: 'image/png' })
    } finally {
      buffer.destroy()
    }
  }
  dispose() {
    this.alive = false
    this.worker.terminate()
    this.color?.destroy()
    this.depth?.destroy()
    this.shadow.destroy()
    this.instances.destroy()
    this.uniforms.destroy()
    for (const m of [...this.models.values(), ...this.terrain.values()]) dispose(m)
    this.context.unconfigure()
    this.device.destroy()
  }
}
