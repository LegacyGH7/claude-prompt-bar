import { expect, test } from 'claude-code/testing'
import Bar, { AWAY_MS, REST_MS, STEPS, TICK_MS } from '../hooks/bar'
import Side, { BUTTON } from '../hooks/side'
import { CARD, card, chips, type FloatProps, hit, layout, LIFT, MODEL_START, PANEL, PANEL_WIDTH, rise, ROWS, TALL } from '../hooks/float'

const props = (columns = 115, isOpen = false): FloatProps => ({
  columns, isShut: false, tone: 'dark', gauges: [], cache: { label: 'cache cold', part: 0 },
  fix: { long: 'Fix Text', short: 'Fix' }, master: { long: 'Master prompt', short: 'Master' },
  update: null, lit: null,
  chooser: { isOpen, fix: { model: 'claude-haiku-4-5', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' }, advanced: { model: 'claude-fable-5-2', effort: 'medium' } },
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

// Long enough on a family of Master prompt's row for its card to open.
const rest = (h: ReturnType<typeof mount>) => { for (let i = 0; i <= REST_MS / TICK_MS; i++) h.tick() }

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
  p.chooser.fix.model = 'opus' // a model that takes every level, so the level chips can be pressed
  const h = mount(p)
  for (let i = 0; i < STEPS; i++) h.tick()
  const panel = chips(p.chooser)
  const left = p.columns - panel.width
  // A chip of Fix Text's row that a card of the row under it covers in part: its tail still shows beside the card.
  const cut = ['Fable', 'Opus', 'Sonnet', 'Haiku'].flatMap(family => {
    const shown = card(p.chooser, { job: 'master', family }, panel)!
    const end = shown.x + shown.width
    return panel.chips.filter(a => a.y === PANEL.pad && a.isOff !== true && a.x < end && a.x + a.width > end + 0.1).map(tail => ({ family, end, tail }))
  })
  expect(cut.length).toBeGreaterThan(0)
  const { family, end, tail } = cut[0]!
  const anchor = panel.chips.find(a => a.id === `pick:master:model:${family.toLowerCase()}`)!
  h.send('move', left + anchor.x + 1, CARD.rows + anchor.y + 0.5)
  rest(h)
  expect(h.surface.state.card.family).toBe(family)
  const x = left + (end + tail.x + tail.width) / 2
  h.click(x, CARD.rows + 0.8)
  expect(h.posts).toEqual([])
  h.click(x, CARD.rows + 0.8)
  expect(h.posts).toEqual([tail.id])
})

test('Advanced\'s card stands on Master prompt\'s row: it takes the presses there, and Fix Text\'s row stays as it is', () => {
  const p = props(115, true)
  const h = opened(p)
  h.send('move', ...h.at('pick:advanced:model:sonnet'))
  expect(h.surface.state.card).toBeUndefined()
  rest(h)
  expect(h.surface.state.card).toEqual({ job: 'advanced', family: 'Sonnet' })
  const shown = card(p.chooser, h.surface.state.card, h.panel)!
  const master = h.panel.names[1]!.y
  expect(shown.y + shown.height).toBeGreaterThan(master + PANEL.row - 0.01)
  expect(shown.y).toBeGreaterThanOrEqual(h.panel.names[0]!.y + PANEL.row - 0.01)
  // The card's own chips answer, not the ones of Master prompt that it covers.
  const last = shown.chips.at(-1)!
  h.click(h.left + last.x + last.width / 2, h.top + last.y + PANEL.row / 2)
  expect(h.posts).toEqual(['pick:advanced:model:claude-sonnet-4-6'])
  // Fix Text's row is not under it: a level there is pressed as ever.
  const fix = opened({ ...p, chooser: { ...p.chooser, fix: { model: 'opus', effort: 'low' } } })
  fix.send('move', ...fix.at('pick:advanced:model:sonnet'))
  rest(fix)
  fix.click(...fix.at('pick:fix:effort:max'))
  expect(fix.posts).toEqual(['pick:fix:effort:max'])
})

test('with a card open on any row, the panel\'s parts add up to the panel: nothing is pushed out at the bottom', () => {
  for (const id of [undefined, 'pick:master:model:opus', 'pick:advanced:model:opus']) {
    const p = props(115, true)
    const h = opened(p)
    if (id !== undefined) {
      h.send('move', ...h.at(id))
      rest(h)
      h.draw()
    }
    const find = (one: any): any => one?.props?.key === 'panel' || one?.key === 'panel' ? one : [one?.props?.children, one?.children].flat(9).map((each: any) => (each && typeof each === 'object' ? find(each) : undefined)).find(Boolean)
    const panel = find(h.draw())
    const parts = [panel.props?.children ?? panel.children].flat(9).filter((each: any) => each && typeof each === 'object')
    const tall = parts.reduce((sum: number, each: any) => sum + each.props.height, 0)
    expect(Math.abs(tall - (PANEL.pad + 3 * PANEL.row + 2 * PANEL.between))).toBeLessThan(0.001)
    expect(tall).toBeLessThan(TALL.height)
  }
})

test('the first Master card and its right edges line up after the name column', () => {
  const p = props(115, true)
  const h = mount(p)
  for (let i = 0; i < STEPS; i++) h.tick()
  const panel = chips(p.chooser)
  const shown = card(p.chooser, { job: 'master', family: 'Fable' }, panel)!
  expect(shown.x).toBe(MODEL_START)
  const left = p.columns - panel.width
  h.send('move', left + shown.anchor.x + 1, CARD.rows + shown.anchor.y + 0.5)
  rest(h)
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


// The panel standing open, and where a chip of it is in the region.
function opened(p: FloatProps) {
  const h = mount(p)
  for (let i = 0; i < STEPS; i++) h.tick()
  const panel = chips(p.chooser)
  const [left, top] = [p.columns - panel.width, rise(p) - TALL.rows]
  const at = (id: string): [number, number] => {
    const chip = panel.chips.find(one => one.id === id)!
    return [left + chip.x + chip.width / 2, top + chip.y + PANEL.row / 2]
  }
  const wait = (ms: number) => { for (let i = 0; i < Math.ceil(ms / TICK_MS); i++) h.tick() }

  return { ...h, panel, left, top, at, wait, isClosing: () => h.surface.state.isClosing === true }
}

test('going up from the bar to a model of Fix Text passes over the two rows below it, and no card opens in the way', () => {
  const h = opened(props(115, true))
  const [x, y] = h.at('pick:fix:model:sonnet')
  // Up from the bar's own rows in small steps, quicker than a rest on any of them.
  for (let at = rise(props(115, true)) + ROWS / 2; at > y; at -= 0.2) {
    h.send('move', x, at)
    h.tick()
    expect(h.surface.state.card?.job ?? 'fix').toBe('fix')
  }
  h.click(x, y)
  expect(h.posts).toEqual(['pick:fix:model:sonnet'])
})

test('a double click on a model picks it, and leaves the panel open', () => {
  const h = opened(props(115, true))
  h.click(...h.at('pick:fix:model:opus'))
  h.click(...h.at('pick:fix:model:opus'))
  h.wait(300)
  expect(new Set(h.posts)).toEqual(new Set(['pick:fix:model:opus']))
  expect(h.isClosing()).toBe(false)
})

test('a press beside the panel or in the clear strip over it shuts it, and one on it does not', () => {
  const beside = (h: ReturnType<typeof opened>): [string, number, number][] => [
    ['left of the panel', h.left / 2, h.top + 1],
    ['over the panel', h.left + h.panel.width - 1, CARD.rows / 2],
  ]
  for (let i = 0; i < 2; i++) {
    const h = opened(props(115, true))
    const [, x, y] = beside(h)[i]!
    h.click(x, y)
    h.wait(TICK_MS * (STEPS + 3))
    expect(h.posts).toEqual(['chooser-shut'])
  }
  // The panel's own ground, between two chips, is no way out of it.
  const h = opened(props(115, true))
  h.click(h.left + 0.2, h.top + 0.1)
  h.wait(TICK_MS * (STEPS + 3))
  expect(h.posts).toEqual([])
})

test('Fix Text\'s card stands in the strip over the panel: a press on it picks, and one beside it shuts the panel', () => {
  const p = props(115, true)
  for (const isOnCard of [true, false]) {
    const h = opened(p)
    h.send('move', ...h.at('pick:fix:model:sonnet'))
    const shown = card(p.chooser, h.surface.state.card, h.panel)!
    expect(shown.job).toBe('fix')
    const chip = shown.chips.at(-1)!
    if (isOnCard) h.click(h.left + chip.x + chip.width / 2, h.top + chip.y + 0.5)
    else h.click(h.left + (shown.x > 2 ? shown.x - 1 : shown.x + shown.width + 1), h.top + chip.y + 0.5)
    h.wait(TICK_MS * (STEPS + 3))
    expect(h.posts).toEqual([isOnCard ? chip.id : 'chooser-shut'])
  }
})

test('the panel shuts two seconds after the pointer has left, also when it left before the panel was there', () => {
  // It leaves the open panel, and comes back in time.
  const back = opened(props(115, true))
  back.send('leave', 0, 0)
  back.wait(AWAY_MS - 200)
  back.send('move', ...back.at('pick:fix:model:opus'))
  back.wait(AWAY_MS + 500)
  expect(back.posts).toEqual([])
  back.send('leave', 0, 0)
  back.wait(AWAY_MS + TICK_MS * (STEPS + 3))
  expect(back.posts).toEqual(['chooser-shut'])
  // It presses Model/Effort and is gone before the bar is drawn again with its panel.
  const p = props()
  const gone = mount(p)
  gone.click(gone.middle('chooser'))
  gone.send('leave', 0, 0)
  p.chooser.isOpen = true
  gone.draw()
  for (let i = 0; i < (AWAY_MS / TICK_MS) + 2 * STEPS + 5; i++) gone.tick()
  expect(gone.posts).toEqual(['chooser', 'chooser-shut'])
  // One that stays where it pressed keeps its panel.
  const q = props()
  const stays = mount(q)
  stays.click(stays.middle('chooser'))
  q.chooser.isOpen = true
  stays.draw()
  for (let i = 0; i < 2 * AWAY_MS / TICK_MS; i++) stays.tick()
  expect(stays.posts).toEqual(['chooser'])
})

test('with too little room over the panel there is no card and no strip, and the panel itself works', () => {
  const p = props(115, true)
  p.chooser.isLow = true
  const h = opened(p)
  expect(rise(p)).toBe(TALL.rows)
  expect(h.top).toBe(0)
  h.send('move', ...h.at('pick:fix:model:sonnet'))
  h.wait(REST_MS * 2)
  expect(h.surface.state.card).toBeUndefined()
  h.click(...h.at('pick:fix:model:sonnet'))
  h.click(...h.at('pick:master:effort:high'))
  expect(h.posts).toEqual(['pick:fix:model:sonnet', 'pick:master:effort:high'])
})

test('every piece of the bar stays in its place while a button works', () => {
  const room = { fix: { long: 8, short: 4 }, master: { long: 13, short: 6 } }
  const places = (p: FloatProps) => layout({ ...p, room }).map(one => `${one.kind} ${one.x} ${one.width}`)
  for (let columns = 20; columns <= 160; columns++) for (const lit of [null, 'fix', 'master'] as const) {
    const waiting = { ...props(columns), lit }
    expect(places({ ...waiting, fix: { long: '■ Stop', short: 'Stop' } })).toEqual(places(waiting))
    expect(places({ ...waiting, master: { long: '■ Stop', short: '■ Stop' } })).toEqual(places(waiting))
  }
})

test('a rewrite that lights its Undo takes no ring and no update from the bar', () => {
  const ring = (name: string) => ({ name, shown: '100%', percent: 100, at: [65, 80, 90] }) as unknown as FloatProps['gauges'][number]
  const room = { fix: { long: 8, short: 4 }, master: { long: 13, short: 6 } }
  for (const update of [null, { long: '↑ Update to 0.9.6', short: '↑ Update', isNote: false }]) for (let columns = 26.75; columns <= 160; columns += 0.25) {
    const p = { ...props(columns), gauges: [ring('context'), ring('5h'), ring('7d')], modes: { isOpen: false, chosen: null }, room, update }
    // All but the Undos and Model/Effort's mark, which give their room to each other.
    const kinds = (lit: FloatProps['lit']) => layout({ ...p, lit }).filter(one => one.kind !== 'undo' && one.kind !== 'chooser').map(one => ('id' in one ? one.id : one.kind)).join(' ')
    expect(`${columns}: ${kinds('fix')}`).toBe(`${columns}: ${kinds(null)}`)
    expect(`${columns}: ${kinds('master')}`).toBe(`${columns}: ${kinds(null)}`)
  }
})

test('the fullest drawing stays well inside what the app takes: three rings at 96%, the panel and a card open', () => {
  const p = props(130, true)
  p.gauges = ['context', '5h', '7d'].map(name => ({ name, shown: '96%', percent: 96, at: [65, 80, 90] })) as unknown as FloatProps['gauges']
  p.cache = { label: 'cache 60m', part: 1 }
  p.lit = 'master'
  p.modes = { isOpen: false, chosen: 'standard' }
  p.update = { long: '↑ Update to 10.10.10', short: '↑ Update', isNote: false }
  const h = opened(p)
  h.send('move', ...h.at('pick:fix:model:opus'))
  expect(h.surface.state.card).toBeDefined()
  // The app drops a drawing past 100,000 characters, and the bar with it.
  expect(JSON.stringify(h.draw()).length).toBeLessThan(70_000)
})
