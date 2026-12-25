import { expect, test } from 'claude-code/testing'
import Bar, { STEPS } from '../hooks/bar'
import Side, { BUTTON } from '../hooks/side'
import { CARD, card, chips, type FloatProps, hit, layout, LIFT, PANEL, PANEL_WIDTH, ROWS } from '../hooks/float'

const props = (columns = 115, isOpen = false): FloatProps => ({
  columns, isShut: false, tone: 'dark', gauges: [], cache: { label: 'cache cold', part: 0 },
  fix: { long: 'Fix Text', short: 'Fix' }, master: { long: 'Master prompt', short: 'Master' },
  update: null, lit: null,
  chooser: { isOpen, fix: { model: 'claude-haiku-4-5', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' } },
})

// Exercise the clients directly. Posts end here, before any rewrite or store operation.
function mount(p: FloatProps, side = false, redraw = true) {
  const posts: string[] = []
  const timers: Function[] = []
  let pointer: Function
  const surface: any = {
    elements: { Box: 'Box', Text: 'Text' }, rows: ROWS,
    setState(state: unknown) { surface.state = state },
    onPointer(fn: Function) { pointer = fn },
    every(_ms: number, fn: Function) { timers.push(fn) },
    post(message: any) { posts.push(message.press ?? message) },
  }
  const draw = () => side ? Side(null, surface) : Bar(p, surface)
  draw()
  const tick = () => {
    for (const fn of timers) fn()
    draw()
  }
  const send = (type: string, x: number, y = ROWS / 2, fine = true, button = 'left') => {
    pointer({ type, x: Math.floor(x), y: Math.floor(y), fine: fine ? { x, y } : undefined, button })
    if (redraw) draw()
  }
  const click = (x: number, y = ROWS / 2, fine = true) => {
    send('down', x, y, fine)
    send('up', x, y, fine)
  }
  const middle = (id: string) => {
    const part = layout(p).find(a => 'id' in a && a.id === id)!
    return part.x + part.width / 2
  }

  return { posts, timers, surface, click, send, tick, draw, middle }
}

for (const redraw of [true, false]) {
  const mode = redraw ? 'redraw after each event' : 'events before redraw'
  test('cancel a drag even when it returns, then allow quick presses, ' + mode, () => {
    const h = mount(props(), false, redraw)
    const fix = h.middle('fix')
    const master = h.middle('master')
    h.send('down', fix)
    h.send('move', master)
    h.send('move', fix)
    h.send('up', fix)
    h.send('down', master)
    h.send('leave', master)
    h.send('enter', master)
    h.send('up', master)
    h.send('down', fix, 1, true, 'right')
    h.send('up', fix, 1, true, 'right')
    expect(h.posts).toEqual([])
    h.click(fix)
    h.click(master)
    h.click(fix)
    h.send('up', fix)
    expect(h.posts).toEqual(['fix', 'master', 'fix'])
  })

  test('Side chat rejects the padded strip and a drag back from it, ' + mode, () => {
    const h = mount(props(), true, redraw)
    h.click(BUTTON)
    h.click(BUTTON + 0.25)
    h.click(1, ROWS)
    h.send('down', 1)
    h.send('move', BUTTON + 0.1)
    h.send('move', 1)
    h.send('up', 1)
    expect(h.posts).toEqual([])
    h.click(BUTTON - 0.01)
    h.click(2, 1, false)
    expect(h.posts).toEqual(['press', 'press'])
  })
}

test('independent clients cannot complete or cancel each other’s press', () => {
  for (const side of [false, true]) {
    const a = mount(props(), side)
    const b = mount(props(), side)
    const x = side ? 2 : a.middle('fix')
    a.send('down', x)
    b.send('up', x)
    a.send('up', x)
    expect(b.posts).toEqual([])
    expect(a.posts).toEqual([side ? 'press' : 'fix'])
  }
})

test('fold respects both vertical edges even without a leave event', () => {
  const pieces = layout(props())
  expect(hit(pieces, 2, -0.01)).toBeUndefined()
  expect(hit(pieces, 2, ROWS)).toBeUndefined()
  expect(hit(pieces, Number.NaN, 1)).toBeUndefined()
  expect(hit(pieces, 2, 0)).toBe('fold')
  const h = mount(props())
  h.send('down', 2)
  h.send('up', 2, ROWS + 0.01)
  expect(h.posts).toEqual([])
})

test('a press without fractions of a cell still counts on a button', () => {
  const h = mount(props())
  h.click(h.middle('fix'), 1, false)
  h.click(2, 1, false)
  expect(h.posts).toEqual(['fix', 'fold'])
})

test('chooser animation state stays with its client and closes once', () => {
  const p = props()
  const a = mount(p)
  const b = mount(props())
  p.chooser.isOpen = true
  a.draw()
  for (let i = 0; i < STEPS; i++) {
    b.draw()
    a.tick()
    b.tick()
  }
  expect(a.surface.state.shown).toBe(STEPS)
  expect(b.surface.state.shown ?? 0).toBe(0)
  a.click(a.middle('chooser'), LIFT + ROWS / 2)
  for (let i = 0; i < STEPS + 3; i++) a.tick()
  expect(a.posts).toEqual(['chooser-shut'])
  expect(a.timers.length).toBe(1)
})

test('partially covered Fix chips have no clickable tails under the Master card', () => {
  const p = props(115, true)
  const h = mount(p)
  for (let i = 0; i < STEPS; i++) h.tick()
  const panel = chips(p.chooser)
  const left = p.columns - panel.width
  const anchor = panel.chips.find(a => a.id === 'pick:master:model:opus')!
  h.send('move', left + anchor.x + 1, CARD.rows + anchor.y + 0.5)
  expect(h.surface.state.card.family).toBe('Opus')
  h.click(left + 16.05, CARD.rows + 0.8)
  expect(h.posts).toEqual([])
  h.click(left + 16.05, CARD.rows + 0.8)
  expect(h.posts).toEqual(['pick:fix:model:opus'])
})

test('the first Master card and its right edges line up after the name column', () => {
  const p = props(115, true)
  const h = mount(p)
  for (let i = 0; i < STEPS; i++) h.tick()
  const panel = chips(p.chooser)
  const shown = card(p.chooser, { job: 'master', family: 'Fable' }, panel)!
  expect(shown.x).toBe(0.8 + PANEL.name)
  const left = p.columns - panel.width
  h.send('move', left + shown.anchor.x + 1, CARD.rows + shown.anchor.y + 0.5)
  for (const chip of shown.chips) h.click(left + chip.x + chip.width - 0.05, CARD.rows + chip.y + 0.5)
  expect(h.posts).toEqual(shown.chips.map(a => a.id))
})

test('the chooser returns only when it fits and a stale narrow frame ignores panel clicks', () => {
  const p = props(PANEL_WIDTH, true)
  const h = mount(p)
  for (let i = 0; i < STEPS; i++) h.tick()
  expect(PANEL_WIDTH).toBe(chips(p.chooser).width)
  p.columns = 67
  h.draw()
  h.click(10, CARD.rows + 0.8)
  expect(h.posts).toEqual([])
  h.tick()
  h.tick()
  expect(h.posts).toEqual(['chooser-shut'])
  p.chooser.isOpen = false
  const hasChooser = () => layout(p).some(piece => piece.kind === 'chooser')
  expect(hasChooser()).toBe(false)
  p.columns = PANEL_WIDTH
  expect(hasChooser()).toBe(true)
})

test('extreme widths and long folded notices never leave a partial target', () => {
  for (const w of [5.97, 8, 12, 14, 15, 16, 18, 22, 24]) {
    const p = props(w)
    p.lit = 'master'
    const pieces = layout(p)
    expect(pieces.every(a => a.x >= 0 && a.x + a.width <= w + 0.00001)).toBe(true)
    if (w >= 8) expect(pieces.some(a => a.kind === 'undo' && a.isLit)).toBe(true)
    if (w >= 18) expect(pieces.some(a => a.kind === 'button' && a.id === 'master')).toBe(true)
  }
  const p = props(29.5)
  p.isShut = true
  p.update = { long: '↑ Update to 100.100.100', short: '↑ Update', isNote: false }
  expect(layout(p).some(a => a.kind === 'button' && a.label === '↑ Update')).toBe(true)
})

