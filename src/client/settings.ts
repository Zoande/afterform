export const defaults = {
  resolution: 480,
  pixel: false,
  haze: 0.72,
  heightFog: 0.65,
  mist: 0.48,
  grade: 0.85,
  exposure: 1.04,
  contrast: 1.08,
  grain: 0.4,
  dither: 0.2,
  painter: 0.55,
  vignette: 0.64,
  night: 1.28,
  beam: 38,
  power: 1.15,
  fov: 63,
  sensitivity: 2.4,
  debug: 0,
  volume: 0.45,
  quality: 1,
}
export type Settings = typeof defaults
export const presets = {
  'Original direction': { ...defaults },
  'Oxide storm': {
    ...defaults,
    haze: 0.97,
    heightFog: 0.9,
    mist: 0.78,
    grade: 1.05,
    contrast: 1.02,
  },
  'Sickly daylight': {
    ...defaults,
    haze: 0.77,
    heightFog: 0.87,
    mist: 0.88,
    grade: 0.91,
    exposure: 1.08,
  },
  'Cold night': {
    ...defaults,
    haze: 0.8,
    exposure: 1.16,
    night: 1.65,
    contrast: 1.02,
    grain: 0.31,
  },
}
export const ranges: Partial<Record<keyof Settings, [number, number, number]>> = {
  resolution: [320, 960, 80],
  haze: [0.2, 1.3, 0.01],
  heightFog: [0, 1.5, 0.01],
  mist: [0, 1.5, 0.01],
  grade: [0, 1.6, 0.01],
  exposure: [0.5, 1.8, 0.01],
  contrast: [0.65, 1.5, 0.01],
  grain: [0, 1, 0.01],
  dither: [0, 1, 0.01],
  painter: [0, 1, 0.01],
  vignette: [0, 1.5, 0.01],
  night: [0.7, 2.4, 0.01],
  beam: [12, 65, 1],
  power: [0.3, 2, 0.01],
  fov: [45, 90, 1],
  sensitivity: [0.5, 6, 0.1],
  volume: [0, 1, 0.01],
  quality: [0, 2, 1],
  debug: [0, 5, 1],
}
export function readSettings(value: unknown): Settings {
  const result = { ...defaults }
  if (!value || typeof value !== 'object') return result
  for (const [k, r] of Object.entries(ranges)) {
    const n = (value as Record<string, unknown>)[k]
    if (typeof n === 'number' && Number.isFinite(n))
      Object.assign(result, { [k]: Math.min(r[1], Math.max(r[0], n)) })
  }
  result.pixel = (value as Settings).pixel === true
  return result
}
