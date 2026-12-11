import type { Stack, Item } from '../shared/inventory'
export const by = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const e = document.createElement(tag)
  e.textContent = text
  e.className = cls
  return e
}
export function button(text: string, fn: () => unknown, parent: HTMLElement, cls = '') {
  const b = el('button', text, cls)
  b.onclick = () => void fn()
  parent.append(b)
  return b
}
export function group(parent: HTMLElement) {
  const g = el('div', '', 'btns')
  parent.append(g)
  return g
}
export function section(parent: HTMLElement, title: string, open = false) {
  const d = el('details')
  d.open = open
  d.append(el('summary', title))
  parent.append(d)
  return d
}
export function slider(
  parent: HTMLElement,
  name: string,
  val: number,
  range: readonly number[],
  set: (v: number) => void,
) {
  const l = el('label'),
    o = el('output', String(+val.toFixed(2))),
    i = el('input')
  i.type = 'range'
  i.min = String(range[0])
  i.max = String(range[1])
  i.step = String(range[2])
  i.value = String(val)
  i.setAttribute('aria-label', name)
  i.oninput = () => {
    set(+i.value)
    o.value = String(+(+i.value).toFixed(2))
  }
  l.append(el('span', name), o, i)
  parent.append(l)
}
export function select(
  parent: HTMLElement,
  name: string,
  values: string[],
  value: string,
  change: (v: string) => void,
) {
  const l = el('label', name),
    s = el('select')
  s.setAttribute('aria-label', name)
  for (const v of values) {
    const o = el('option', v)
    o.value = v
    s.append(o)
  }
  s.value = value
  s.onchange = () => change(s.value)
  l.append(s)
  parent.append(l)
}
export function checkbox(
  parent: HTMLElement,
  name: string,
  value: boolean,
  fn: (v: boolean) => void,
) {
  const l = el('label', name),
    i = el('input')
  i.type = 'checkbox'
  i.checked = value
  i.onchange = () => fn(i.checked)
  l.append(i)
  parent.append(l)
}
const paths: Record<Item, string> = {
  cutter: 'M5 24 17 12l4 4L9 28Zm11-13 9-6 2 2-3 9-3-3Z',
  log: 'm4 20 14-13 7 1 4 6-15 13-7-1Zm3 1 7 6m6-17 5 5',
  wall: 'm4 8 24-2v20l-24 2Zm4 1v15m5-15v15m6-16v15m5-16v15',
  floor: 'm3 20 15-12 12 5-15 13Zm4 0 12-9m-7 12 12-10',
  roof: 'm3 19 13-13 13 9-3 3-10-7L5 22Z',
  lamp: 'M10 28h13l-2-3h-3V13h3l1-8H11l1 8h3v12h-3Zm3-23 2-2h4l2 2',
}
export function slotContent(node: HTMLElement, s: Stack | null, index: number) {
  node.replaceChildren(el('b', index < 9 ? String(index + 1) : ''))
  if (!s) return
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    p = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 32 32')
  svg.setAttribute('class', 'ico')
  svg.setAttribute('aria-hidden', 'true')
  p.setAttribute('d', paths[s.item])
  p.setAttribute('fill', 'none')
  p.setAttribute('stroke', 'currentColor')
  p.setAttribute('stroke-width', '1.45')
  p.setAttribute('stroke-linejoin', 'round')
  svg.append(p)
  node.append(svg)
  if (s.qty > 1) node.append(el('em', String(s.qty)))
}
