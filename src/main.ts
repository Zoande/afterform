import './style.css'
import { add, clamp, heading, mix, mul, type Vec } from './core/math'
import { SITES, defaultGen } from './generation/world'
import {
  Simulation,
  fresh,
  TICK,
  LocalTransport,
  idle,
  type Action,
  type State,
} from './shared/simulation'
import type { Intent, Part } from './shared/building'
import { give, items, type Item } from './shared/inventory'
import { storage } from './persistence/store'
import { Renderer } from './client/renderer'
import { FieldAudio } from './client/audio'
import { Injury } from './client/injury'
import { defaults, presets, ranges, readSettings, type Settings } from './client/settings'
import { by, el, button, group, section, slider, select, checkbox, slotContent } from './client/ui'
type Panel = '' | 'inventory' | 'developer' | 'death'
const canvas = by<HTMLCanvasElement>('view'),
  body = by('panelbody'),
  audio = new FieldAudio(),
  injury = new Injury(document.querySelector<SVGSVGElement>('#injury')!)
const keys = new Set<string>(),
  bar = by('bar'),
  hud = by('hud')
let sim = new Simulation(),
  net = new LocalTransport(sim),
  p = sim.join('surveyor'),
  seq = p.seq,
  gpu: Renderer
let view: Panel = '',
  started = false,
  halt = false,
  yaw = 0,
  pitch = 0,
  prev: Vec = [...p.pos],
  jump = false,
  angle = 0,
  stack = false,
  free = false,
  freePos: Vec = [0, 0, 0],
  selected = -1,
  split = false,
  packKey = 'Tab',
  reduced = false
let settings: Settings = { ...defaults },
  toastTimer = 0,
  frameCount = 0,
  frameTime = 0,
  fps = 0,
  barKey = '',
  lastHUD = 0,
  lastSave = 0,
  acc = 0,
  last = 0,
  sessionTime = 0
const flySpeed = 12
let saving: Promise<void> = Promise.resolve(),
  changing = false
const cached = (key: string) => {
  try {
    return JSON.parse(localStorage.getItem('afterform.' + key) ?? 'null')
  } catch {
    return null
  }
}
const keep = (k: string, v: unknown) => localStorage.setItem('afterform.' + k, JSON.stringify(v))
settings = readSettings(cached('optics'))
reduced = cached('reduced') === true
packKey = cached('packKey') === 'KeyI' ? 'KeyI' : 'Tab'
function notice(text: string) {
  by('toast').textContent = text
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (by('toast').textContent = ''), 2900)
}
function fatal(text: string) {
  halt = true
  by('fatal').hidden = false
  by('fatal').textContent = text
  release()
  if (started) void save()
}
function cmd(action: Action) {
  return net.send({ player: p.id, seq: ++seq, action })
}
function save() {
  if (!started) return saving
  const snapshot = net.snapshot()
  saving = saving
    .catch(() => {})
    .then(() => storage.save(snapshot))
    .catch((e) => {
      notice('Save failed · ' + e.message)
      throw e
    })
  return saving
}
function saveSoon() {
  if (started) void save().catch(() => {})
}
function setWorld(s: State) {
  sim = new Simulation(s)
  net = new LocalTransport(sim)
  p = sim.join('surveyor')
  seq = p.seq
  yaw = p.yaw
  pitch = p.pitch
  prev = [...p.pos]
  barKey = ''
}
function clearInput() {
  keys.clear()
  jump = false
  if (started && !p.dead) cmd({ type: 'input', input: { ...idle(), yaw, pitch } })
}
function release() {
  clearInput()
  if (document.pointerLockElement === canvas) document.exitPointerLock()
}
function lock() {
  if (!started || view || p.dead || halt) return
  const req = canvas.requestPointerLock?.()
  if (req) req.catch(() => {})
}
function close() {
  if (view === 'death') return
  view = ''
  by('panel').hidden = true
  hud.hidden = !started
  selected = -1
  if (started) lock()
}
function openPanel(v: Panel) {
  view = v
  release()
  by('panel').hidden = false
  hud.hidden = true
  by('panel').classList.toggle('wide', v === 'inventory')
  by('close').hidden = v === 'death'
  by('paneltitle').textContent = {
    inventory: 'Field pack',
    developer: 'Field instruments',
    death: 'Signal lost',
    '': '',
  }[v]
  body.replaceChildren()
  if (v === 'inventory') pack()
  if (v === 'developer') dev()
  if (v === 'death') {
    body.append(
      el('p', 'Surface contact has been interrupted. Your equipment remains where you fell.'),
    )
    button(
      'Wake at the cave',
      () => {
        if (cmd({ type: 'respawn' })) {
          yaw = p.yaw
          pitch = p.pitch
          prev = [...p.pos]
          document.body.classList.remove('dead')
          view = ''
          saveSoon()
          close()
        }
      },
      body,
      'primary',
    )
  }
}
function setting(parent: HTMLElement, key: keyof Settings, name: string) {
  const range = ranges[key]
  if (!range) return
  slider(parent, name, Number(settings[key]), range, (n) => {
    Object.assign(settings, { [key]: n })
    keep('optics', settings)
  })
}
function options(body: HTMLElement) {
  for (const [k, n] of [
    ['fov', 'Field of view'],
    ['sensitivity', 'Look sensitivity'],
    ['volume', 'Environmental audio'],
    ['resolution', 'Internal width'],
  ] as const)
    setting(body, k, n)
  checkbox(body, 'Reduced injury effects', reduced, (v) => {
    reduced = v
    keep('reduced', v)
  })
  select(body, 'Backpack key', ['Tab', 'I'], packKey === 'Tab' ? 'Tab' : 'I', (v) => {
    packKey = v === 'Tab' ? 'Tab' : 'KeyI'
    keep('packKey', packKey)
  })
  select(body, 'Sampling', ['Soft', 'Pixel'], settings.pixel ? 'Pixel' : 'Soft', (v) => {
    settings.pixel = v === 'Pixel'
    keep('optics', settings)
  })
}
function pack() {
  body.replaceChildren()
  let source = selected >= 0 ? p.slots[selected] : null
  body.append(
    el(
      'p',
      source ? items[source.item].description : 'Choose a stack, then choose its destination.',
    ),
  )
  for (const [label, start, end] of [
    ['Hotbar', 0, 9],
    ['Backpack', 9, 27],
  ] as const) {
    body.append(el('h3', label))
    const g = el('div', '', 'invgrid')
    body.append(g)
    for (let i = start; i < end; i++) {
      const st = p.slots[i],
        b = button(
          '',
          () => {
            if (selected < 0 || !p.slots[selected]) {
              selected = st ? i : -1
              split = false
            } else if (selected === i) {
              selected = -1
              split = false
            } else {
              const n = p.slots[selected]!.qty
              if (cmd({ type: 'move', from: selected, to: i, qty: split ? Math.ceil(n / 2) : n })) {
                selected = -1
                split = false
                saveSoon()
              } else notice('That stack cannot move there')
            }
            pack()
          },
          g,
          selected === i ? 'selected' : '',
        )
      slotContent(b, st, i)
      b.setAttribute(
        'aria-label',
        label +
          ' ' +
          (i - start + 1) +
          (st ? ' · ' + items[st.item].name + ' × ' + st.qty : ' · empty'),
      )
      b.title = b.getAttribute('aria-label')!
    }
  }
  if (source) {
    body.append(el('h3', items[source.item].name))
    const g = group(body)
    if (source.qty > 1)
      button(
        split ? 'Move whole stack' : 'Split stack',
        () => {
          split = !split
          pack()
        },
        g,
      )
    button(
      'Drop one',
      () => {
        cmd({ type: 'drop', slot: selected, qty: 1 })
        saveSoon()
        pack()
      },
      g,
    )
    button(
      'Drop stack',
      () => {
        cmd({ type: 'drop', slot: selected, qty: source!.qty })
        selected = -1
        saveSoon()
        pack()
      },
      g,
    )
  }
}
function goto(x: number, z: number, y = 0, a = 0, b = 0.015) {
  p.pos = [x, sim.world.height(x, z) + y, z]
  p.vY = 0
  p.grounded = y === 0
  yaw = a
  pitch = b
  p.yaw = a
  p.pitch = b
  prev = [...p.pos]
  freePos = add(p.pos, [0, 1.72, 0])
  clearInput()
}
function preset(name: keyof typeof presets) {
  settings = { ...presets[name] }
  keep('optics', settings)
  sim.state.weather = name === 'Oxide storm' ? 'storm' : 'calm'
  sim.state.clock = name === 'Cold night' ? 0.78 : 0.3
  if (name === 'Sickly daylight') goto(...SITES.plains)
  else goto(...SITES.basin)
  openPanel('developer')
}
function grant() {
  for (const item of ['cutter', 'log', 'wall', 'floor', 'roof', 'lamp'] as Item[]) {
    if (item === 'cutter' && p.slots.some((s) => s?.item === 'cutter')) continue
    give(p.slots, item, item === 'cutter' ? 1 : 6)
  }
  saveSoon()
  notice('Expedition supplies added')
}
function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob),
    a = el('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
async function changeSeed(seed: number) {
  if (changing || !Number.isSafeInteger(seed) || seed < 1 || seed > 2147483647) return
  changing = true
  try {
    await save()
    const state = await storage.load(seed)
    setWorld(state ?? fresh({ ...defaultGen, seed }))
    keep('seed', seed)
    free = false
    openPanel('developer')
    notice(state ? 'Saved survey loaded' : 'New survey generated')
  } catch (e) {
    notice(String(e))
  } finally {
    changing = false
  }
}
function dev() {
  const metrics = el('div', '', 'meta')
  metrics.id = 'metrics'
  body.append(metrics)
  const locations = section(body, 'Survey sites', true),
    g = group(locations)
  for (const [name, x, z] of [
    ['Cave exit', 0, -7],
    ['Oxide Basin', 2, 12],
    ['Failed Growth Plains', 163, 46],
    ['Shadow Trench', -179, 38],
    ['Vascular anatomy', 164, 51],
  ] as const)
    button(
      name,
      () => {
        goto(x, z)
        notice(name)
      },
      g,
    )
  const pg = group(locations)
  for (const name of Object.keys(presets) as (keyof typeof presets)[])
    button(name, () => preset(name), pg)
  const way = section(body, 'World and simulation', true)
  select(
    way,
    'Regional weather',
    ['auto', 'calm', 'storm'],
    sim.state.weather,
    (v) => (sim.state.weather = v as State['weather']),
  )
  slider(way, 'Time of day', sim.state.clock, [0, 0.999, 0.001], (v) => (sim.state.clock = v))
  slider(
    way,
    'Day length (seconds)',
    sim.state.dayLength,
    [120, 3600, 30],
    (v) => (sim.state.dayLength = v),
  )
  checkbox(way, 'Free camera', free, (v) => {
    free = v
    freePos = add(p.pos, [0, 1.72, 0])
  })
  const lab = el('label', 'World seed'),
    seed = el('input')
  seed.type = 'number'
  seed.value = String(sim.state.config.seed)
  seed.setAttribute('aria-label', 'World seed')
  lab.append(seed)
  way.append(lab)
  button('Open seeded survey', () => changeSeed(+seed.value), way)
  const simBtns = group(way)
  button(
    'Damage −20',
    () => {
      sim.damage(p, 20)
      if (p.dead) openPanel('death')
    },
    simBtns,
  )
  button('Heal +25', () => sim.damage(p, -25), simBtns)
  button('Issue test supplies', grant, simBtns)
  const gen = section(body, 'Generation study')
  gen.append(
    el(
      'p',
      'Apply a variation to a new survey seed. Existing terrain and saved structures keep their original generation settings.',
    ),
  )
  const config = { ...sim.state.config }
  for (const [k, n] of [
    ['density', 'Biological density'],
    ['scale', 'Organism scale'],
    ['relief', 'Terrain relief'],
  ] as const)
    slider(gen, n, config[k], [0.35, 1.8, 0.05], (v) => (config[k] = v))
  button(
    'Create variation',
    async () => {
      const newSeed = (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646) + 1
      await save()
      setWorld(fresh({ ...config, seed: newSeed }))
      keep('seed', newSeed)
      openPanel('developer')
      saveSoon()
    },
    gen,
  )
  options(section(body, 'Input and accessibility'))
  const optics = section(body, 'Optics and atmosphere')
  for (const [k, n] of [
    ['resolution', 'Internal width'],
    ['haze', 'Haze'],
    ['heightFog', 'Height fog'],
    ['mist', 'Ground mist'],
    ['grade', 'Colour saturation'],
    ['exposure', 'Exposure'],
    ['contrast', 'Contrast'],
    ['grain', 'Film grain'],
    ['dither', 'Dithering'],
    ['painter', 'Painterly shading'],
    ['vignette', 'Vignette'],
    ['night', 'Night illumination'],
    ['beam', 'Flashlight reach'],
    ['power', 'Flashlight intensity'],
  ] as const)
    setting(optics, k, n)
  checkbox(optics, 'Nearest sampling', settings.pixel, (v) => {
    settings.pixel = v
    keep('optics', settings)
  })
  select(
    optics,
    'Terrain distance',
    ['Near', 'Standard', 'Far'],
    ['Near', 'Standard', 'Far'][Math.round(settings.quality)],
    (v) => (settings.quality = ['Near', 'Standard', 'Far'].indexOf(v)),
  )
  const diagnostics = section(body, 'Diagnostics and capture')
  select(
    diagnostics,
    'View',
    ['Final', 'Normals', 'Depth', 'Atmosphere', 'Chunks', 'Lighting'],
    ['Final', 'Normals', 'Depth', 'Atmosphere', 'Chunks', 'Lighting'][Math.round(settings.debug)],
    (v) =>
      (settings.debug = ['Final', 'Normals', 'Depth', 'Atmosphere', 'Chunks', 'Lighting'].indexOf(
        v,
      )),
  )
  const actions = group(diagnostics)
  button(
    'Capture image',
    async () => {
      const capture = gpu.capture()
      render(1)
      download('afterform-' + sim.state.config.seed + '.png', await capture)
    },
    actions,
  )
  button(
    'Export optics',
    () =>
      download(
        'afterform-optics.json',
        new Blob([JSON.stringify({ version: 1, settings }, null, 2)], { type: 'application/json' }),
      ),
    actions,
  )
  button(
    'Import optics',
    () => {
      const f = el('input')
      f.type = 'file'
      f.accept = '.json'
      f.onchange = async () => {
        try {
          const data = JSON.parse(await f.files![0].text())
          if (data.version !== 1 || !data.settings) throw Error('Unknown optics format')
          settings = readSettings(data.settings)
          keep('optics', settings)
          openPanel('developer')
        } catch (e) {
          notice(String(e))
        }
      }
      f.click()
    },
    actions,
  )
}
function buildIntent(): Intent | null {
  const item = p.slots[p.slot]?.item
  if (!item || !['wall', 'floor', 'roof', 'lamp'].includes(item)) return null
  const dir = heading(yaw, pitch),
    eye = add(p.pos, [0, 1.7, 0])
  let d = 4.2
  for (let t = 0.65; t <= 5.4; t += 0.15) {
    const at = add(eye, mul(dir, t))
    if (at[1] <= sim.world.height(at[0], at[2]) + 0.05) {
      d = t
      break
    }
  }
  return { part: item as Part, x: eye[0] + dir[0] * d, z: eye[2] + dir[2] * d, yaw: angle, stack }
}
function action() {
  if (!started || view || free || p.dead) return
  const b = buildIntent()
  if (b) {
    const r = sim.placement(p, b)
    if (!r.valid) {
      notice(r.reason)
      return
    }
    if (cmd({ type: 'place', intent: b })) {
      saveSoon()
    }
    return
  }
  const t = sim.target(p)
  if (!t) return
  if (!cmd({ type: 'use', id: t.id })) {
    if (t.kind === 'tree' && p.slots[p.slot]?.item !== 'cutter') return
    else if (t.kind === 'drop') notice('Field pack full')
  } else saveSoon()
}
by('close').onclick = close
canvas.addEventListener('click', () => {
  if (view || !started) return
  void audio.activate().catch(() => {})
  if (document.pointerLockElement !== canvas) {
    lock()
    return
  }
  action()
})
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas || view || !started || p.dead) return
  yaw += e.movementX * 0.00085 * settings.sensitivity
  pitch = clamp(pitch - e.movementY * 0.00085 * settings.sensitivity, -1.45, 1.45)
})
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) clearInput()
})
window.addEventListener('blur', () => {
  clearInput()
  saveSoon()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInput()
    saveSoon()
  }
})
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
    if (e.code === 'Escape') {
      e.preventDefault()
      close()
    }
    return
  }
  if (!started || halt) return
  if (!view && !e.repeat) void audio.activate().catch(() => {})
  if (e.code === 'F2' || e.code === packKey || e.code === 'Escape') {
    e.preventDefault()
    if (e.repeat || p.dead) return
    if (e.code === 'F2') {
      if (view === 'developer') close()
      else openPanel('developer')
    } else if (e.code === packKey) {
      if (view === 'inventory') close()
      else openPanel('inventory')
    } else if (view) close()
    else release()
    return
  }
  if (view || p.dead) return
  e.preventDefault()
  keys.add(e.code)
  if (e.repeat) return
  if (e.code === 'Space') jump = true
  if (e.code === 'KeyF') cmd({ type: 'flash' })
  if (e.code === 'KeyE') action()
  if (e.code === 'KeyQ' && cmd({ type: 'drop', slot: p.slot, qty: 1 })) saveSoon()
  if (/^Digit[1-9]$/.test(e.code)) cmd({ type: 'select', slot: +e.code.slice(-1) - 1 })
  if (e.code === 'KeyR') angle += ((e.shiftKey ? -1 : 1) * Math.PI) / 12
  if (e.code === 'KeyT') stack = !stack
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!started || view) return
    e.preventDefault()
    cmd({ type: 'select', slot: (p.slot + Math.sign(e.deltaY) + 9) % 9 })
  },
  { passive: false },
)
function updateHUD(now: number) {
  const a = JSON.stringify([p.slot, p.slots.slice(0, 9)])
  if (a !== barKey) {
    barKey = a
    bar.replaceChildren()
    for (let i = 0; i < 9; i++) {
      const slot = el('div', '', 'slot' + (i === p.slot ? ' selected' : ''))
      slotContent(slot, p.slots[i], i)
      bar.append(slot)
    }
  }
  injury.set(p.hp, reduced)
  if (view === 'developer' && by('metrics'))
    by('metrics').textContent =
      fps.toFixed(0) +
      ' FPS · ' +
      gpu.stats.draws +
      ' draws · ' +
      gpu.stats.chunks +
      ' terrain buffers · ' +
      gpu.stats.triangles.toLocaleString() +
      ' visible triangles'
  lastHUD = now
}
function render(alpha: number) {
  const eye: Vec = free
    ? freePos
    : [
        mix(prev[0], p.pos[0], alpha),
        mix(prev[1], p.pos[1], alpha) + 1.72,
        mix(prev[2], p.pos[2], alpha),
      ]
  const intent = started && !view && !free ? buildIntent() : null
  gpu.draw(
    sim.world,
    sim.state,
    { eye, yaw, pitch, flash: started && p.flash },
    settings,
    sessionTime,
    intent ? sim.placement(p, intent) : null,
  )
}
function frame(now: number) {
  if (halt) return
  const realDt = (now - (last || now)) / 1000,
    dt = Math.min(0.18, realDt)
  last = now
  sessionTime += dt
  frameTime += realDt
  if (frameTime >= 1) {
    fps = (gpu.presented - frameCount) / frameTime
    frameCount = gpu.presented
    frameTime = 0
  }
  if (started && !changing) {
    const active = !view && !p.dead,
      f = +keys.has('KeyW') - +keys.has('KeyS'),
      s = +keys.has('KeyD') - +keys.has('KeyA'),
      run = keys.has('ShiftLeft') || keys.has('ShiftRight')
    if (active) {
      yaw += (+keys.has('ArrowRight') - +keys.has('ArrowLeft')) * dt * 1.35
      pitch = clamp(pitch + (+keys.has('ArrowUp') - +keys.has('ArrowDown')) * dt * 1.1, -1.45, 1.45)
    }
    if (free && active) {
      freePos = add(
        freePos,
        add(
          mul(heading(yaw, pitch), f * dt * flySpeed * (run ? 3 : 1)),
          mul(heading(yaw + Math.PI / 2), s * dt * flySpeed),
        ),
      )
      freePos[1] += (+keys.has('Space') - +keys.has('ControlLeft')) * dt * flySpeed
    }
    if (view !== 'death' && !document.hidden) acc += dt
    while (acc >= TICK) {
      prev = [...p.pos]
      if (!p.dead)
        cmd({
          type: 'input',
          input: {
            f: active && !free ? f : 0,
            s: active && !free ? s : 0,
            yaw: free ? p.yaw : yaw,
            pitch: free ? p.pitch : pitch,
            run,
            jump: active && !free && jump,
          },
        })
      jump = false
      sim.step()
      acc -= TICK
    }
    for (const ev of net.drain()) {
      audio.event(ev)
      if (ev.type === 'damage' && ev.player === p.id) {
        injury.set(p.hp, reduced)
        injury.hit(reduced)
      }
      if (ev.type === 'death' && ev.player === p.id) {
        document.body.classList.add('dead')
        openPanel('death')
        saveSoon()
      }
    }
    if (now - lastHUD > 115) updateHUD(now)
    audio.frame(
      p.pos,
      yaw,
      sim.state.storm,
      document.hidden ? 0 : settings.volume,
      active && !free && !!(f || s) && p.grounded,
      run,
      p.exposure,
    )
    if (now - lastSave > 9000) {
      saveSoon()
      lastSave = now
    }
  }
  render(clamp(acc / TICK))
  requestAnimationFrame(frame)
}
async function boot() {
  try {
    const seed = cached('seed') || defaultGen.seed,
      state = await storage.load(seed)
    setWorld(state ?? fresh({ ...defaultGen, seed }))
    gpu = await Renderer.create(canvas, fatal)
    started = true
    hud.hidden = false
    if (p.dead) {
      document.body.classList.add('dead')
      openPanel('death')
    }
    updateHUD(performance.now())
    requestAnimationFrame(frame)
  } catch (e) {
    fatal(e instanceof Error ? e.message : String(e))
  }
}
void boot()
