import { stream } from '../core/math'
const NS = 'http://www.w3.org/2000/svg'
function splash(seed: number, size: number) {
  const rand = stream(seed),
    g = document.createElementNS(NS, 'g'),
    left = rand() > 0.5
  const x = left ? 23 + rand() * 152 : 827 + rand() * 150,
    y = rand() * 560,
    dir = left ? 1 : -1
  for (let i = 0; i < 24; i++) {
    const r = (i ? 1.1 + rand() ** 2 * 8 : 15 + rand() * 19) * size,
      dx = i ? dir * rand() ** 1.5 * 144 : 0,
      dy = i ? (rand() - 0.5) * 140 : 0
    const stretch = 0.72 + rand() * 0.65,
      tail = rand() > 0.7 ? 1.8 : 1
    const pts = Array.from({ length: 22 }, (_, j) => {
      const a = (j / 22) * Math.PI * 2,
        l = r * (0.66 + rand() * 0.59 + (j === 5 ? rand() * tail : 0))
      return [x + dx + Math.cos(a) * l * stretch, y + dy + Math.sin(a) * l * (1.12 + size * 0.22)]
    })
    const path = document.createElementNS(NS, 'path')
    let d = 'M ' + (pts[21][0] + pts[0][0]) / 2 + ' ' + (pts[21][1] + pts[0][1]) / 2
    pts.forEach((v, j) => {
      const n = pts[(j + 1) % 22]
      d += ' Q ' + v.join(' ') + ' ' + (v[0] + n[0]) / 2 + ' ' + (v[1] + n[1]) / 2
    })
    path.setAttribute('d', d + 'Z')
    path.setAttribute('fill', 'url(#blood-pool)')
    path.setAttribute('opacity', String(0.52 + rand() * 0.45))
    g.append(path)
    if (i === 0 && size > 0.62) {
      const run = document.createElementNS(NS, 'path'),
        l = r * (1.4 + rand() * 1.8)
      run.setAttribute(
        'd',
        'M ' +
          (x + 2) +
          ' ' +
          (y + r * 0.6) +
          ' q -2 ' +
          l * 0.4 +
          ' 1 ' +
          l * 0.72 +
          ' t 0 ' +
          l * 0.28,
      )
      run.setAttribute('fill', 'none')
      run.setAttribute('stroke', '#491610')
      run.setAttribute('stroke-width', String(0.8 + rand() * 1.2))
      run.setAttribute('opacity', '.49')
      g.append(run)
    }
  }
  return g
}
export class Injury {
  private stains: SVGGElement[] = []
  private serial = 0
  constructor(private svg: SVGSVGElement) {
    const defs = document.createElementNS(NS, 'defs'),
      gradient = document.createElementNS(NS, 'radialGradient')
    gradient.id = 'blood-pool'
    gradient.setAttribute('cx', '38%')
    gradient.setAttribute('cy', '34%')
    for (const [offset, color, alpha] of [
      ['0%', '#571c17', '.86'],
      ['65%', '#76261a', '.70'],
      ['90%', '#4e1713', '.88'],
      ['100%', '#34110d', '.54'],
    ]) {
      const stop = document.createElementNS(NS, 'stop')
      stop.setAttribute('offset', offset)
      stop.setAttribute('stop-color', color)
      stop.setAttribute('stop-opacity', alpha)
      gradient.append(stop)
    }
    defs.append(gradient)
    svg.append(defs)
  }
  set(hp: number, reduced: boolean) {
    const count = Math.ceil(Math.ceil((100 - hp) / 9) * (reduced ? 0.5 : 1))
    while (this.stains.length < count) {
      const i = this.stains.length,
        g = splash(71 + i * 37, 0.54 + i * 0.045)
      this.svg.append(g)
      this.stains.push(g)
    }
    while (this.stains.length > count) {
      const g = this.stains.pop()!
      const fade = g.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: hp === 100 ? 350 : 1150,
        fill: 'forwards',
      })
      fade.onfinish = () => g.remove()
    }
    this.svg.style.opacity = reduced ? '.48' : '.86'
  }
  hit(reduced: boolean) {
    const g = splash(951 + ++this.serial, reduced ? 0.45 : 0.92)
    this.svg.append(g)
    const a = g.animate([{ opacity: 1 }, { opacity: 0.68, offset: 0.3 }, { opacity: 0 }], {
      duration: 4200 + (this.serial % 3) * 500,
    })
    a.onfinish = () => g.remove()
  }
}
