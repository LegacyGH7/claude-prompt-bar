// Master prompt's two modes, Standard and Advanced: how one is picked on each surface, what a press of Master prompt
// does before and after, what is sent, what it is called, and that nothing else of the bar moves or changes for it.
import { describe, expect, mock, test } from 'claude-code/testing'

import { ADVANCED } from '../hooks/advanced'
import Bar, { STEPS, TICK_MS } from '../hooks/bar'
import { ARROW, BLEED, type FloatProps, hit, layout, LIFT, MODE_ROW, modeRows, MODES, MODES_WIDTH, PALETTES, PANEL, PANEL_WIDTH, rise, ROWS, TALL } from '../hooks/float'
import { UNDO } from '../hooks/gauge'
import { SYSTEM } from '../hooks/master'
import { register, rewrite } from '../hooks/register'

const DAY = 86_400_000
const FLOAT = { frame: false }
const DEFAULTS = { fix: { model: 'claude-opus-5-6', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' }, advanced: { model: 'claude-fable-5-2', effort: 'medium' } }
const good = { isAnswered: true, text: '<prompt>Improve this page.</prompt>', usage: {} }
const NOTED = { isAnswered: true, text: '<notes>\n1. A pro would also test on a phone.\n</notes>\n<prompt>\nImprove this page.\n</prompt>', usage: {} }
const settle = async () => { for (let i = 0; i < 80; i++) await Promise.resolve() }

type Node = { type: unknown; props?: Record<string, any>; children?: unknown[]; onPress?: (e: any) => unknown }
type Timer = { at: number; run: Function; every?: number; isDead?: boolean }
const all = (tree: unknown, out: Node[] = []): Node[] => {
  if (Array.isArray(tree)) tree.forEach(one => all(one, out))
  else if (tree && typeof tree === 'object') {
    out.push(tree as Node)
    all((tree as Node).children, out)
  }

  return out
}

// Stands for the engine, with a clock the test moves. Nothing is stored unless the test says so.
function bar(options: Record<string, unknown> = {}, saved: Record<string, unknown> = {}, surface = 'desktop') {
  const events: Record<string, Function> = {}
  const on = (name: string, ...args: any[]) => { events[args[0]?.component && name === 'ui.render' ? args[0].component : name] = args.at(-1) }
  register(on as any, { updates: false, ...options } as any)
  const w = {
    now: DAY, draft: 'improve page', store: saved, columns: 120, floatRows: 14,
    calls: [] as any[], toasts: [] as string[], logs: [] as string[], timers: [] as Timer[],
    usage: { context: { percent: 100 }, rateLimits: [{ kind: 'five_hour', percentUsed: 100 }, { kind: 'seven_day', percentUsed: 100 }], promptCache: { isWarm: true, expiresAt: DAY + 60 * 60_000, ttl: '1h' } } as any,
    answer: (async (): Promise<any> => good) as (request: any, options: any) => Promise<any>,
  }
  const timer = (every: boolean) => (ms: number, run: Function) => {
    const one: Timer = { at: w.now + ms, run, every: every ? ms : undefined }
    w.timers.push(one)
    return { cancel() { one.isDead = true } }
  }
  const $: any = {
    plugin: { name: 'prompt-bar', root: 'C:\\x\\prompt-bar\\0.9.5' },
    env: { get: async () => undefined },
    clock: {
      now: async () => w.now, after: timer(false), every: timer(true),
      sleep: (ms: number, options?: { signal?: AbortSignal }) => new Promise<void>((resolve, reject) => {
        const one = timer(false)(ms, resolve)
        options?.signal?.addEventListener('abort', () => { one.cancel(); reject(new Error('called off')) })
      }),
    },
    ui: {
      log: (text: string) => w.logs.push(text), toast: (text: string) => w.toasts.push(text), invalidate() {},
      resolve: () => ({ Box: 'Box', Button: 'Button', Text: 'Text', Svg: 'Svg', Client: 'Client' }),
    },
    prompt: { read: async () => ({ text: w.draft }), fill: async ({ text }: { text: string }) => { w.draft = text; return { isFilled: true, text } } },
    model: { complete: async (request: any, options: any) => { w.calls.push(request); return w.answer(request, options) } },
    store: {
      get: async (key: string) => w.store[key], set: async (key: string, value: unknown) => { w.store[key] = value }, delete: async (key: string) => { delete w.store[key] },
    },
    session: { messages: async () => [], usage: async () => w.usage },
    fs: { read: async () => '{"version":"0.9.5"}' },
    http: { fetch: async () => { throw new Error('offline') } },
    command: { run: async () => undefined },
  }
  const fire = (key: string, e: object = {}) => events[key]!($, { surface, ...e }, () => 'passed')
  const above = (columns = w.columns) => fire('AbovePrompt', { props: { bodyColumns: columns, hasSurvey: false } })
  const beside = () => fire('BesidePrompt', { props: { maxColumns: 14, floatRows: w.floatRows, floatColumns: 100 } })
  // The floating bar: what it is given to draw, and a word from it.
  const props = async (): Promise<FloatProps> => {
    await above()
    return all(await beside()).find(one => one.props?.key === 'bar')!.props!.props
  }
  const tap = (name: string) => fire('ui.message', { element: 'bar', data: { press: name } })
  // The next press comes a second after this one is done: `tap` is the same without the pause, for a double click.
  const say = async (name: string) => { await tap(name); w.now += 1000 }
  // The framed bar: its buttons, and a press on one.
  const buttons = async (columns?: number) => all(await above(columns)).filter(one => one.type === 'Button')
  const keys = async (columns?: number) => (await buttons(columns)).map(one => one.props!.key).filter(key => key !== 'fold')
  const press = async (key: string, pause = 0) => {
    const one = (await buttons()).find(each => each.props!.key === key)!
    await (one.onPress ?? one.props!.onPress)({ surface })
    await settle()
    w.now += pause
  }
  const advance = async (ms: number) => {
    const end = w.now + ms
    for (;;) {
      const next = w.timers.filter(one => !one.isDead && one.at <= end).sort((a, b) => a.at - b.at)[0]
      if (!next) break
      w.now = next.at
      if (next.every) next.at += next.every
      else next.isDead = true
      await next.run()
    }
    w.now = end
  }
  // A request that waits until the test lets it go, or until the bar cancels it.
  const held = () => {
    let release!: (reply: any) => void
    let entered!: () => void
    const isIn = new Promise<void>(resolve => { entered = resolve })
    w.answer = (_request, options) => new Promise(resolve => {
      release = resolve
      options?.signal?.addEventListener('abort', () => resolve({ isAnswered: false, reason: 'aborted', usage: {} }))
      entered()
    })
    return { isIn, release: (reply: any = good) => release(reply) }
  }
  fire('session.start')
  return { w, $, fire, above, props, tap, say, buttons, keys, press, advance, held }
}
// Sizes are rounded to a hundredth of a cell.
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.021)

// --- What is sent, and what it is called ---------------------------------------------------------------------------

test('Advanced sends its own system prompt and the same request, with a longer time to answer; Standard is as before', async () => {
  for (const [effort, standard, advanced] of [['low', 180_000, 300_000], ['medium', 180_000, 300_000], ['high', 180_000, 300_000], ['xhigh', 600_000, 600_000], ['max', 600_000, 600_000]] as const) {
    const one = bar(FLOAT, { 'master.mode': 'standard', 'master.model': 'claude-opus-5-6', 'master.effort': effort })
    await one.props()
    await one.say('master')
    const two = bar(FLOAT, { 'master.mode': 'advanced', 'master.model': 'claude-opus-5-6', 'master.effort': effort })
    await two.props()
    await two.say('master')
    const [short, full] = [one.w.calls[0], two.w.calls[0]]
    expect([short.system, short.timeoutMs]).toEqual([SYSTEM, standard])
    expect([full.system, full.timeoutMs, full.maxTokens]).toEqual([ADVANCED, advanced, 32_000])
    // The model, the level and the request text are Master prompt's, whichever mode.
    expect({ ...full, system: '', timeoutMs: 0, maxTokens: 0 }).toEqual({ ...short, system: '', timeoutMs: 0, maxTokens: 0 })
    expect([full.model, full.effort]).toEqual(['claude-opus-5-6', effort])
  }
})

test('a rewrite called without a mode is the Standard one', async () => {
  const { w, $ } = bar(FLOAT, { 'master.mode': 'advanced' })
  await rewrite($, 'desktop', 'master', DEFAULTS, true)
  expect(w.calls[0].system).toBe(SYSTEM)
  expect(w.toasts.at(-1)).toBe('Master prompt is in the box. Read it, then send.')
})

test('the words name the mode that wrote: in the box, Undo, errors, left alone, stopped; only Standard shows notes', async () => {
  const { w, props, say, advance, held } = bar(FLOAT, { 'master.mode': 'advanced' })
  w.answer = async () => NOTED
  await props()
  await say('master')
  expect(w.draft).toBe('Improve this page.')
  expect(w.toasts.at(-1)).toBe('Advanced prompt is in the box. Read it, then send.')
  expect(w.logs.join(' ')).not.toContain('How a pro')
  await say('undo-master')
  expect(w.draft).toBe('improve page')

  w.answer = async () => ({ isAnswered: false, reason: 'timeout', usage: {} })
  await say('master')
  expect(w.toasts.at(-1)).toContain('Advanced prompt')
  w.answer = async () => ({ isAnswered: true, text: '<kept>It says all it needs.</kept>', usage: {} })
  await say('master')
  expect(w.toasts.at(-1)).toContain('Advanced prompt')
  w.answer = async () => good
  w.draft = ''
  await say('master')
  expect(w.toasts.at(-1)).toBe('Type a draft first, then press Advanced prompt.')

  w.draft = 'improve page'
  const slow = held()
  const first = say('master')
  await slow.isIn
  await advance(1000)
  await say('master')
  await first
  expect(w.toasts.at(-1)).toBe('Advanced prompt stopped. Your draft is unchanged.')

  // Standard keeps its notes line.
  const plain = bar(FLOAT, { 'master.mode': 'standard' })
  plain.w.answer = async () => NOTED
  await plain.props()
  await plain.say('master')
  expect(plain.w.logs.join(' ')).toContain('test on a phone')
})

test('Undo goes by the mode of the rewrite it takes back, and the first of two names the other', async () => {
  const { w, props, say } = bar(FLOAT, { 'master.mode': 'standard' })
  await props()
  w.answer = async () => ({ isAnswered: true, text: 'Improve the page.', usage: {} })
  await say('fix')
  w.answer = async () => good
  await say('mode:advanced')
  await say('undo-fix')
  expect(w.toasts.at(-1)).toBe('Undo Advanced prompt first: it came after.')
  // In the framed bar Undo's own label says the same, whatever mode is on by then.
  const framed = bar({}, { 'master.mode': 'advanced' })
  await framed.press('master')
  framed.w.store['master.mode'] = 'standard'
  await framed.advance(61_000) // the store is read again
  const undo = (await framed.buttons()).find(one => one.props!.key === 'undo-master')!
  expect(undo.props!.label).toBe('Undo Advanced prompt')
})

test('a mode switched while a rewrite runs does not rename or change that one', async () => {
  const { w, buttons, press, held } = bar({}, { 'master.mode': 'standard' }, 'terminal')
  const slow = held()
  const first = press('master')
  await slow.isIn
  await press('modes')
  expect(w.store['master.mode']).toBe('advanced')
  expect((await buttons()).find(one => one.props!.key === 'master')!.props!.label).toBe('■ Stop')
  slow.release()
  await first
  await settle()
  expect(w.toasts.at(-1)).toBe('Master prompt is in the box. Read it, then send.')
  expect(w.calls.map(one => one.system)).toEqual([SYSTEM])
  expect((await buttons()).find(one => one.props!.key === 'master')!.props!.label).toBe('Advanced')
})

test('a draft Standard left alone is not forced on Advanced: a second press asks anyway only in the same mode', async () => {
  const { w, props, say } = bar(FLOAT, { 'master.mode': 'standard' })
  w.answer = async () => ({ isAnswered: true, text: '<kept>Nothing to add.</kept>', usage: {} })
  await props()
  await say('master')
  await say('mode:advanced')
  expect(w.calls[1].prompt).not.toContain('pressed again')
  await say('master')
  expect(w.calls[2].prompt).toContain('The person pressed again.')
})

test('each mode remembers the draft it left alone: a look at the other one in between forgets neither', async () => {
  const { w, press } = bar({}, { 'master.mode': 'standard' }, 'terminal')
  const isInsisting = () => w.calls.map(one => one.prompt.includes('The person pressed again.'))
  w.draft = 'yes'
  w.answer = async () => ({ isAnswered: true, text: '<kept>Fine.</kept>', usage: {} })
  await press('master', 1000)
  await press('modes')
  await press('master', 1000)
  await press('modes')
  await press('master', 1000)
  expect(isInsisting()).toEqual([false, false, true])
  // And another draft is a first press in both.
  w.draft = 'no'
  await press('master', 1000)
  await press('modes')
  await press('master', 1000)
  expect(isInsisting()).toEqual([false, false, true, false, false])
})

test('a rewrite kept because the draft changed goes in later under its own name', async () => {
  const { w, props, say, held } = bar(FLOAT, { 'master.mode': 'advanced' })
  await props()
  const slow = held()
  const first = say('master')
  await slow.isIn
  w.draft += ' now'
  slow.release()
  await first
  expect(w.logs.join(' ')).toContain('Advanced prompt: You changed the draft meanwhile')
  expect(w.draft).toBe('improve page now')
})

// --- The choice is remembered ----------------------------------------------------------------------------------------

test('a pick is kept from chat to chat, and an unknown value counts as none', async () => {
  const first = bar(FLOAT)
  expect((await first.props()).modes).toEqual({ isOpen: false, chosen: null })
  await first.say('mode:advanced')
  expect(first.w.store['master.mode']).toBe('advanced')

  const second = bar(FLOAT, first.w.store)
  expect((await second.props()).modes).toEqual({ isOpen: false, chosen: 'advanced' })
  await second.say('master')
  expect(second.w.calls[0].system).toBe(ADVANCED)
  // Another chat of the same process, and one after /clear.
  await second.fire('session.start')
  expect((await second.props()).modes!.chosen).toBe('advanced')

  for (const odd of ['expert', '', 0, true, null, { mode: 'advanced' }, ['advanced']]) {
    const { w, props, say } = bar(FLOAT, { 'master.mode': odd })
    expect((await props()).modes!.chosen).toBe(null)
    await say('master')
    expect((await props()).modes!.isOpen).toBe(true)
    expect(w.calls.length).toBe(0)
  }
})

test('a store that cannot be written still gives the pick for this chat and says so; one that cannot be read blocks nothing', async () => {
  const { w, $, props, say } = bar(FLOAT)
  $.store.set = async () => { throw new Error('secret disk words') }
  await props()
  await say('mode:advanced')
  expect(w.calls[0].system).toBe(ADVANCED)
  expect(w.toasts.join(' ')).toContain('Could not save the choice, so Advanced counts for this chat only.')
  expect(w.toasts.join(' ')).not.toContain('secret')
  expect((await props()).modes!.chosen).toBe('advanced')
  await say('master')
  expect(w.calls[1].system).toBe(ADVANCED)

  const broken = bar(FLOAT)
  broken.$.store.get = async () => { throw new Error('unreachable') }
  expect((await broken.props()).modes).toEqual({ isOpen: false, chosen: null })
  await broken.say('master')
  expect((await broken.props()).modes!.isOpen).toBe(true)
  // The model cannot be read either: a pick then says what the bar has always said, and asks for nothing.
  await broken.say('mode:standard')
  expect(broken.w.calls.length).toBe(0)
  expect(broken.w.toasts.join(' ')).toContain('Your draft is unchanged.')
})

// --- The floating bar ------------------------------------------------------------------------------------------------

test('the first press ever opens the two modes instead of rewriting; after a pick the button runs that mode at once', async () => {
  const { w, props, tap, say, advance } = bar(FLOAT)
  await props()
  await tap('master')
  expect((await props()).modes).toEqual({ isOpen: true, chosen: null })
  expect(w.calls.length).toBe(0)
  // The second click of a double click changes nothing and says nothing; a later one says what is wanted.
  await say('master')
  expect(w.toasts).toEqual([])
  await advance(1000)
  await say('master')
  expect(w.toasts).toEqual(['Pick Standard or Advanced first. The bar remembers it.'])
  expect((await props()).modes!.isOpen).toBe(true)

  await say('mode:standard')
  await say('modes-shut') // what the bar says when its panel has shrunk away
  expect(w.calls.map(one => one.system)).toEqual([SYSTEM])
  expect((await props()).modes).toEqual({ isOpen: false, chosen: 'standard' })
  await say('master')
  expect(w.calls.length).toBe(2)
  expect((await props()).modes!.isOpen).toBe(false)
})

test('without room for the panel the first press runs Standard, and chooses nothing', async () => {
  for (const [columns, rows] of [[38, 14], [120, 4]] as const) {
    const { w, props, say } = bar(FLOAT)
    w.columns = columns
    w.floatRows = rows
    await props()
    await say('master')
    expect(w.calls.map(one => one.system)).toEqual([SYSTEM])
    expect(w.store['master.mode']).toBe(undefined)
    expect((await props()).modes).toEqual({ isOpen: false, chosen: null })
  }
})

test('Model/Effort keeps its widths and heights: the mark from 84 cells, the cards from nine rows', () => {
  expect(PANEL_WIDTH).toBeLessThanOrEqual(84)
  expect(ROWS + LIFT).toBeLessThanOrEqual(9)
})

test('Model/Effort is a row taller than the modes: a window with room for those alone says so', async () => {
  const { w, props, say } = bar(FLOAT, { 'master.mode': 'standard' })
  w.floatRows = Math.floor(ROWS + TALL.rows)
  expect(w.floatRows).toBeGreaterThan(ROWS + PANEL.rows)
  await props()
  await say('modes')
  expect((await props()).modes!.isOpen).toBe(true)
  await say('modes-shut')
  await say('chooser')
  expect((await props()).chooser.isOpen).toBe(false)
  expect(w.toasts.at(-1)).toContain('No room above the message box for Model/Effort')
  // One row more: the panel is whole, without the cards over it.
  w.floatRows++
  await say('chooser')
  expect((await props()).chooser).toMatchObject({ isOpen: true, isLow: true })
})

test('the arrow says so when the window is too low for the panel, and a bar that gets too narrow or folds shuts it', async () => {
  const { w, props, say } = bar(FLOAT, { 'master.mode': 'standard' })
  w.floatRows = 4
  await props()
  await say('modes')
  expect((await props()).modes!.isOpen).toBe(false)
  expect(w.toasts.at(-1)).toContain('No room above the message box for Standard and Advanced')
  w.floatRows = 14
  await say('modes')
  expect((await props()).modes!.isOpen).toBe(true)
  w.columns = 38
  expect((await props()).modes!.isOpen).toBe(false)
  w.columns = 120
  await say('modes')
  await say('fold')
  expect((await props()).modes!.isOpen).toBe(false)
})

test('one panel at a time: opening one shuts the other, and the word that one has shut leaves the other open', async () => {
  const { props, say } = bar(FLOAT, { 'master.mode': 'standard' })
  const open = async () => { const now = await props(); return [now.chooser.isOpen, now.modes!.isOpen] }
  await props()
  await say('modes')
  expect(await open()).toEqual([false, true])
  await say('chooser')
  expect(await open()).toEqual([true, false])
  await say('modes-shut')
  expect(await open()).toEqual([true, false])
  await say('modes')
  expect(await open()).toEqual([false, true])
  await say('chooser-shut')
  expect(await open()).toEqual([false, true])
  await say('modes-shut')
  expect(await open()).toEqual([false, false])
})

test('sending, a new chat and a fault of the bar shut the panel', async () => {
  for (const [name, e] of [['prompt.submit', { origin: { kind: 'composer' } }], ['session.start', {}]] as const) {
    const { props, say, fire } = bar(FLOAT, { 'master.mode': 'standard' })
    await props()
    await say('modes')
    expect((await props()).modes!.isOpen).toBe(true)
    await fire(name, e)
    expect((await props()).modes!.isOpen).toBe(false)
  }
})

test('a pick on an empty box only remembers and says so; on /btw with no question too', async () => {
  const { w, props, say } = bar(FLOAT)
  await props()
  w.draft = '  '
  await say('mode:advanced')
  expect(w.toasts).toEqual(['Advanced is on. Type a draft, then press it.'])
  expect(w.store['master.mode']).toBe('advanced')
  await say('mode:standard')
  expect(w.toasts.at(-1)).toBe('Standard is on. Type a draft, then press it.')
  w.draft = '/btw '
  await say('mode:advanced')
  expect(w.toasts.at(-1)).toBe('Advanced is on. Type your question after /btw, then press it.')
  expect(w.calls.length).toBe(0)
  expect(w.draft).toBe('/btw ')
})

test('a pick while a rewrite runs is refused, and changes nothing; pressing Master prompt then never opens the panel', async () => {
  const { w, props, say, held, advance } = bar(FLOAT)
  await props()
  const slow = held()
  const first = say('fix')
  await slow.isIn
  await say('mode:advanced')
  expect(w.toasts.at(-1)).toContain('Fix Text is still working')
  await say('master')
  expect(w.toasts.at(-1)).toContain('Fix Text is still working')
  expect((await props()).modes).toEqual({ isOpen: false, chosen: null })
  expect(w.store['master.mode']).toBe(undefined)
  slow.release({ isAnswered: true, text: 'Improve page.', usage: {} })
  await first

  // The second click of a double click on a row says nothing, and does not stop what the first one started.
  const next = held()
  const second = say('mode:advanced')
  await next.isIn
  const said = w.toasts.length
  await say('mode:advanced')
  expect(w.toasts.length).toBe(said)
  await advance(1000)
  await say('mode:standard')
  expect(w.toasts.at(-1)).toContain('Advanced prompt is still working')
  expect(w.store['master.mode']).toBe('advanced')
  next.release()
  await second
  expect(w.toasts.at(-1)).toBe('Advanced prompt is in the box. Read it, then send.')
})

test('malformed words from the bar about a mode do nothing', async () => {
  const { w, props, say } = bar(FLOAT)
  await props()
  for (const odd of ['mode:', 'mode:expert', 'mode:standard:x', 'modes-', 'mode']) await say(odd)
  expect(w.calls.length).toBe(0)
  expect(w.store['master.mode']).toBe(undefined)
  expect((await props()).modes!.isOpen).toBe(false)
})

// --- Its layout and its drawing --------------------------------------------------------------------------------------

const long = { fix: { long: 8, short: 4 }, master: { long: 13, short: 6 } }
const drawnAt = (columns: number, over: Partial<FloatProps> = {}): FloatProps => ({
  columns, isShut: false, tone: 'dark', gauges: ['context', '5h', '7d'].map(name => ({ name, shown: '100%', percent: 100, at: { yellow: 50, red: 80 }, color: '#e5484d' })) as any, cache: { label: 'cache 60m', part: 1 },
  fix: { long: 'Fix Text', short: 'Fix' }, master: { long: 'Master prompt', short: 'Master' }, room: long, update: null, lit: null,
  chooser: { isOpen: false, ...DEFAULTS }, modes: { isOpen: false, chosen: 'standard' }, ...over,
})
const kinds = (props: FloatProps) => layout(props).map(one => ('id' in one ? one.id : one.kind))
const master = (props: FloatProps) => layout(props).find(one => 'id' in one && one.id === 'master')!

test('at every width no piece overlaps or is cut, and the arrow is the button\'s own right end', () => {
  for (let columns = 40; columns <= 160; columns += 0.5) for (const lit of [null, 'fix', 'master'] as const) for (const update of [null, { long: '↑ Update to 0.9.9', short: '↑ Update' } as any]) {
    const props = drawnAt(columns, { lit, update })
    const pieces = layout(props)
    let end = 0
    for (const one of pieces) {
      expect(one.x).toBeGreaterThanOrEqual(end - 0.011)
      end = one.x + one.width
    }
    expect(end).toBeLessThanOrEqual(columns + 0.011)
    const arrow = pieces.find(one => one.kind === 'arrow')
    if (arrow === undefined) continue
    expect(arrow.width).toBe(ARROW)
    near(arrow.x, master(props).x + master(props).width)
    near(arrow.x + arrow.width, columns)
  }
})

test('the arrow costs neither the cache line nor a ring at any width, and is there wherever it has room', () => {
  let shown = 0
  for (let columns = 40; columns <= 160; columns += 0.5) {
    const without = kinds({ ...drawnAt(columns), modes: undefined })
    const pieces = kinds(drawnAt(columns))
    for (const kind of ['cache', 'gauge', 'divider', 'fix', 'master']) {
      expect(pieces.filter(one => one === kind).length).toBe(without.filter(one => one === kind).length)
    }
    if (pieces.includes('modes')) shown++
    if (columns >= 78) expect(pieces).toContain('modes')
  }
  expect(shown).toBeGreaterThan(160)
})

test('an update never costs the cache line: its words go first, then the update itself', () => {
  const update = { long: '↑ Update to 0.9.9', short: '↑ Update', isNote: false }
  const note = { long: '✓ 0.9.9 in a new chat', short: '✓ new chat', isNote: true }
  const seen = new Set<string>()
  for (let columns = 40; columns <= 160; columns += 0.25) {
    const has = (props: FloatProps) => kinds(props).includes('cache')
    for (const lit of [null, 'fix', 'master'] as const) for (const one of [update, note]) {
      expect(`${columns} ${has(drawnAt(columns, { lit, update: one }))}`).toBe(`${columns} ${has(drawnAt(columns, { lit }))}`)
    }
    const news = layout(drawnAt(columns, { update })).find(one => 'id' in one && one.id === 'update') as any
    if (has(drawnAt(columns))) seen.add(news?.label ?? 'none')
    // It is fetched in the same place it was pressed in.
    const busy = layout(drawnAt(columns, { update: { ...update, long: 'Updating…', short: 'Updating…' }, room: { ...long, update: { long: 17, short: 9 } } }))
    const idle = layout(drawnAt(columns, { update, room: { ...long, update: { long: 17, short: 9 } } }))
    expect(busy.map(one => `${one.kind} ${one.x} ${one.width}`)).toEqual(idle.map(one => `${one.kind} ${one.x} ${one.width}`))
  }
  expect([...seen].sort()).toEqual(['none', '↑', '↑ Update', '↑ Update to 0.9.9'].sort())
})

test('the note after an update always has a cell to spare: the check mark comes from a wider font than the cells', () => {
  const update = { long: '✓ 0.9.9 in a new chat', short: '✓ new chat', isNote: true }
  for (let columns = 40; columns <= 160; columns += 0.5) {
    const note = layout(drawnAt(columns, { update })).find(one => one.kind === 'note') as any
    if (note !== undefined) expect(note.width).toBeGreaterThanOrEqual(note.label.length + 1)
  }
  // Folded, the bar has room for the long one.
  expect((layout(drawnAt(BLEED + 28, { update, isShut: true })).at(-1) as any).label).toBe(update.long)
})

test('Master prompt keeps its place and width whatever its mode, its label, its panel or a running rewrite', () => {
  const labels = [['Master prompt', 'Master'], ['Advanced', 'Adv.'], ['■ Stop', 'Stop']] as const
  for (let columns = 40; columns <= 160; columns += 1) {
    const places = labels.flatMap(([a, b]) => [false, true].flatMap(isOpen => ([null, 'standard', 'advanced'] as const).map(chosen => {
      const { x, width } = master(drawnAt(columns, { master: { long: a, short: b }, modes: { isOpen, chosen } }))
      return `${x} ${width}`
    })))
    expect(new Set(places).size).toBe(1)
  }
})

test('the register gives each label the same room in either mode', async () => {
  const rooms: unknown[] = []
  for (const [mode, label] of [['standard', 'Master prompt'], ['advanced', 'Advanced']] as const) {
    const now = await bar(FLOAT, { 'master.mode': mode }).props()
    expect(now.master).toEqual(mode === 'standard' ? { long: label, short: 'Master' } : { long: label, short: 'Adv.' })
    rooms.push(now.room)
  }
  expect(rooms[0]).toEqual(rooms[1])
})

test('two rows, each the width of the panel, with a name and a few words, and the one in use marked', () => {
  const { chips, width } = modeRows('advanced')
  expect(width).toBe(MODES_WIDTH)
  expect(chips.map(one => [one.id, one.label, one.says, one.isChosen])).toEqual([
    ['mode:standard', 'Standard', 'Short and clear, quick to read', false],
    ['mode:advanced', 'Advanced', 'A full expert brief, more to read', true],
  ])
  for (const one of chips) {
    expect(one.x).toBe(MODE_ROW.edge)
    near(one.x * 2 + one.width, width)
    // The whole line fits its row.
    expect(MODE_ROW.pad + MODE_ROW.name + one.says!.length).toBeLessThan(one.width)
    expect(one.label.length).toBeLessThan(MODE_ROW.name)
    expect(one.y + PANEL.row).toBeLessThan(PANEL.height)
  }
  expect(modeRows(null).chips.some(one => one.isChosen)).toBe(false)
})

// The bar's own module, driven by hand: what it posts and what it draws.
function client(p: FloatProps) {
  const posts: string[] = []
  const timers: Function[] = []
  let pointer!: Function
  let tree: any
  const surface: any = {
    elements: { Box: 'Box', Text: 'Text' }, rows: ROWS,
    setState(state: unknown) { surface.state = state }, onPointer(fn: Function) { pointer = fn },
    every(_ms: number, fn: Function) { timers.push(fn) }, post(message: any) { posts.push(message.press) },
  }
  const draw = () => { surface.rows = ROWS + rise(p); tree = Bar(p, surface) }
  draw()
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { for (const fn of timers) fn(); draw() } }
  const raw = (type: string, x: number, y: number) => pointer({ type, x: Math.floor(x), y: Math.floor(y), fine: { x, y }, button: 'left' })
  const send = (type: string, x: number, y: number) => { raw(type, x, y); draw() }
  const click = (x: number, y: number) => { send('down', x, y); send('up', x, y) }
  const on = (id: string): [number, number] => {
    const piece = layout(p).find(one => 'id' in one && one.id === id)
    if (piece) return [piece.x + piece.width / 2, rise(p) + ROWS / 2]
    const row = modeRows(p.modes!.chosen).chips.find(one => one.id === id)!
    return [p.columns - MODES_WIDTH + row.x + row.width / 2, rise(p) - PANEL.rows + row.y + PANEL.row / 2]
  }
  const box = (key: string) => all(tree).find(one => one.props?.key === key)?.props

  return { p, posts, draw, tick, raw, send, click, on, box, tree: () => tree }
}

test('the arrow opens the panel as Model/Effort does its own: a step at a time, shut by the arrow or a press beside it', () => {
  const h = client(drawnAt(120))
  h.click(...h.on('modes'))
  h.click(...h.on('master'))
  expect(h.posts).toEqual(['modes', 'master'])
  h.p.modes = { isOpen: true, chosen: 'standard' }
  h.draw()
  h.tick()
  const growing = h.box('panel')!.height
  expect(growing).toBeLessThan(PANEL.height)
  h.tick(STEPS)
  expect(h.box('panel')!.height).toBe(PANEL.height)
  expect(h.box('panel')!.width).toBe(MODES_WIDTH)

  h.posts.length = 0
  h.click(...h.on('modes'))
  h.tick(STEPS + 3)
  expect(h.posts).toEqual(['modes-shut'])

  const other = client(drawnAt(120, { modes: { isOpen: true, chosen: 'standard' } }))
  other.tick(STEPS + 1)
  other.click(5, 0.5) // the lifted room beside the panel
  other.tick(STEPS + 3)
  expect(other.posts).toEqual(['modes-shut'])
})

test('a press on a row says its mode once, and the panel shuts by itself', () => {
  for (const one of MODES) {
    const h = client(drawnAt(120, { modes: { isOpen: true, chosen: null } }))
    h.tick(STEPS + 1)
    h.click(...h.on(`mode:${one.id}`))
    h.tick(STEPS + 3)
    expect(h.posts).toEqual([`mode:${one.id}`, 'modes-shut'])
  }
})

test('the panel left alone goes away by itself, and a drag from one row to the other presses neither', () => {
  const h = client(drawnAt(120, { modes: { isOpen: true, chosen: 'standard' } }))
  h.tick(STEPS + 1)
  h.send('down', ...h.on('mode:standard'))
  h.send('up', ...h.on('mode:advanced'))
  expect(h.posts).toEqual([])
  h.send('leave', 0, 0)
  h.tick(Math.ceil(2000 / TICK_MS) + STEPS + 3)
  expect(h.posts).toEqual(['modes-shut'])
})

test('changing from one panel to the other opens the second from its start, and shuts neither by mistake', () => {
  const h = client(drawnAt(120, { chooser: { isOpen: true, ...DEFAULTS } }))
  h.tick(STEPS + 1)
  expect(rise(h.p)).toBe(LIFT)
  h.p.chooser.isOpen = false
  h.p.modes = { isOpen: true, chosen: 'standard' }
  h.draw()
  expect(rise(h.p)).toBe(PANEL.rows)
  expect(h.box('panel')?.height ?? 0).toBeLessThan(PANEL.height)
  h.tick(STEPS + 1)
  expect(h.box('panel')!.width).toBe(MODES_WIDTH)
  expect(h.posts).toEqual([])
})

test('a mouse that moves on in the same frame as its click does not keep the panel open', () => {
  for (const [target, said] of [['mode:advanced', ['mode:advanced', 'modes-shut']], ['modes', ['modes-shut']], ['beside', ['modes-shut']]] as const) {
    const h = client(drawnAt(120, { modes: { isOpen: true, chosen: 'standard' } }))
    h.tick(STEPS + 1)
    const [x, y] = target === 'beside' ? [5, 0.5] as const : h.on(target)
    h.send('move', x, y)
    h.send('down', x, y)
    // The app draws the bar once a frame: here both arrive before it does.
    h.raw('up', x, y)
    h.raw('move', x + 0.1, y)
    h.draw()
    h.tick(STEPS + 3)
    expect(h.posts).toEqual([...said])
  }
})

test('a lit Undo answers the pointer as the other buttons do; one with nothing to undo stays faint', () => {
  for (const tone of ['dark', 'light'] as const) {
    const c = PALETTES[tone]
    const h = client(drawnAt(120, { lit: 'fix', tone }))
    const at = layout(h.p).flatMap((one, i) => (one.kind === 'undo' ? [[one.id, `piece-${i}`] as const] : []))
    const ground = (id: string) => h.box(at.find(([one]) => one === id)![1])!.backgroundColor
    expect([ground('undo-fix'), ground('undo-master')]).toEqual([c.undoLit[0], c.undoAsleep[0]])
    h.send('move', ...h.on('undo-fix'))
    expect(ground('undo-fix')).toBe(c.undoUnder[0])
    h.send('down', ...h.on('undo-fix'))
    expect(ground('undo-fix')).toBe(c.undoUnder[1])
    h.send('up', ...h.on('undo-fix'))
    h.send('move', ...h.on('undo-master'))
    expect([ground('undo-fix'), ground('undo-master')]).toEqual([c.undoLit[0], c.undoAsleep[0]])
    // Asleep, its arrow is near its ground in either look. The framed bar draws the same two.
    const light = (color: string) => [1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0)
    const [a, b] = c.undoAsleep.map(light).sort((x, y) => y - x) as [number, number]
    expect((a + 0.05) / (b + 0.05)).toBeLessThan(2.6)
    expect({ lit: [...c.undoLit], asleep: [...c.undoAsleep] }).toEqual({ lit: [...UNDO[tone].lit], asleep: [...UNDO[tone].asleep] })
  }
})

test('the arrow is lit while its panel is open, words stay put as a row lights up, and the drawing stays small', () => {
  const lighter = JSON.stringify('#37a567')
  const h = client(drawnAt(120))
  expect(JSON.stringify(h.tree())).not.toContain(lighter)
  h.p.modes = { isOpen: true, chosen: 'standard' }
  h.draw()
  h.tick(STEPS + 1)
  expect(JSON.stringify(h.box('modes')) + JSON.stringify(all(h.tree()).find(one => one.props?.key === 'modes'))).toContain(lighter)
  // Lit or not, a row has its one-pixel outline, so its words do not jump.
  for (const one of MODES) expect(h.box(`mode:${one.id}`)!.borderStyle).toBe('round')
  h.send('move', ...h.on('mode:advanced'))
  expect(h.box('mode:advanced')!.borderStyle).toBe('round')
  expect(h.box('mode:advanced')!.backgroundColor).not.toBe(h.box('panel')!.backgroundColor)
  // The app drops a drawing past 100,000 characters.
  expect(JSON.stringify(h.tree()).length).toBeLessThan(80_000)
  expect(hit(layout(h.p), h.p.columns - 1, ROWS / 2)).toBe('modes')
})

// --- The framed bar --------------------------------------------------------------------------------------------------

for (const surface of ['desktop', 'vscode', 'mobile'] as const) describe(surface, () => {
  const usual = ['undo-fix', 'fix', 'undo-master', 'master', 'modes']
  const swapped = ['mode-standard', 'mode-advanced', 'mode-back']

  test('the first press of Master prompt swaps the buttons for the two modes; a pick runs it and swaps back', async () => {
    const { w, keys, press, buttons, advance } = bar({}, {}, surface)
    expect(await keys()).toEqual(usual)
    await press('master')
    expect(await keys()).toEqual(swapped)
    expect(w.calls.length).toBe(0)
    expect(w.toasts.at(-1)).toContain('Advanced is a full expert brief')
    // The second click of the double click that brought them picks nothing.
    await press('mode-advanced')
    expect(await keys()).toEqual(swapped)
    expect(w.store['master.mode']).toBe(undefined)
    await advance(1000)
    await press('mode-advanced', 1000)
    expect(await keys()).toEqual(usual)
    expect(w.calls.map(one => one.system)).toEqual([ADVANCED])
    expect(w.store['master.mode']).toBe('advanced')
    expect((await buttons()).find(one => one.props!.key === 'master')!.props!.label).toBe('Advanced')
    // From now on the button is that mode, at once.
    await press('master')
    expect(w.calls.length).toBe(2)
    expect(await keys()).toEqual(usual)
  })

  test('the arrow brings the two modes, the cross goes back, and nothing is asked for or changed', async () => {
    const { w, keys, press, advance } = bar({}, { 'master.mode': 'standard' }, surface)
    await press('modes')
    expect(await keys()).toEqual(swapped)
    await press('mode-back') // the double click again
    expect(await keys()).toEqual(swapped)
    await advance(1000)
    await press('mode-back')
    expect(await keys()).toEqual(usual)
    await press('modes') // and once more, on the way back
    expect(await keys()).toEqual(usual)
    expect(w.calls.length).toBe(0)
    expect(w.store['master.mode']).toBe('standard')
  })

  test('the very first choice has thirty seconds', async () => {
    const { keys, press, advance } = bar({}, {}, surface)
    await press('master')
    await advance(20_000)
    expect(await keys()).toEqual(swapped)
    await advance(11_000)
    expect(await keys()).toEqual(usual)
  })

  test('left alone the two modes go after ten seconds; a send, a new chat and the fold drop them at once', async () => {
    const { keys, press, advance, fire } = bar({}, { 'master.mode': 'standard' }, surface)
    await press('modes')
    await advance(9_900)
    expect(await keys()).toEqual(swapped)
    await advance(200)
    expect(await keys()).toEqual(usual)
    await press('modes')
    await fire('prompt.submit', { origin: { kind: 'composer' } })
    expect(await keys()).toEqual(usual)
    await advance(1000)
    await press('modes')
    // The first timer is not this one's.
    await advance(9_500)
    expect(await keys()).toEqual(swapped)
    await fire('session.start')
    expect(await keys()).toEqual(usual)
    await advance(20_000)
    await press('modes')
    await press('fold')
    await press('fold')
    expect(await keys()).toEqual(usual)
  })

  test('the buttons keep the room of their longest words: working, or in the other mode, nothing beside them moves', async () => {
    const { w, above, held, press, advance, fire } = bar({}, { 'master.mode': 'standard' }, surface)
    const rooms = async (columns: number) => all(await above(columns)).filter(one => /-room$/.test(one.props?.key ?? '')).map(one => [one.props!.key, one.props!.minWidth])
    const drawn = () => Promise.all([60, 85, 130].map(rooms))
    const waiting = await drawn()
    expect(waiting[0]).toEqual([['fix-room', 6], ['master-room', 8]])
    expect(waiting[2]).toEqual([['fix-room', 10], ['master-room', 15]])
    for (const key of ['fix', 'master']) {
      const slow = held()
      const first = press(key)
      await slow.isIn
      expect(await drawn()).toEqual(waiting)
      slow.release()
      await first
      await advance(1_000)
    }
    w.store['master.mode'] = 'advanced'
    fire('session.start')
    expect(JSON.stringify(await above(130))).toContain('"Advanced"')
    expect(await drawn()).toEqual(waiting)
  })

  test('where the store takes nothing the fold arrow leaves the bar as it is, and says so', async () => {
    const { w, $, keys, press } = bar({}, { 'master.mode': 'standard' }, surface)
    $.store.set = async () => { throw new Error('disk') }
    await press('fold')
    expect(w.toasts).toEqual(['Could not save the Prompt Bar settings, so the bar stays as it is.'])
    expect(await keys()).toEqual(usual)
  })

  test('an empty box only remembers, and a running rewrite keeps its Stop button in the row', async () => {
    const { w, keys, press, advance, held } = bar({}, {}, surface)
    w.draft = ''
    await press('modes')
    await advance(1000)
    await press('mode-advanced')
    expect(w.toasts.at(-1)).toBe('Advanced is on. Type a draft, then press it.')
    expect(await keys()).toEqual(usual)
    w.draft = 'improve page'
    const slow = held()
    const first = press('master')
    await slow.isIn
    await press('modes')
    expect(w.toasts.at(-1)).toContain('Advanced prompt is still working')
    expect(await keys()).toEqual(usual)
    slow.release()
    await first
  })

  test('at every width from 40 to 160 the arrow breaks no line and costs no cache line', async () => {
    const { above, keys } = bar({}, { 'master.mode': 'standard' }, surface)
    for (let columns = 40; columns <= 160; columns++) {
      const drawn = JSON.stringify(await above(columns))
      const has = (await keys(columns)).includes('modes')
      if (surface === 'desktop') {
        expect(drawn.includes('"flexWrap":"wrap"')).toBe(columns < 71)
        expect(drawn.includes('cache heat')).toBe(columns >= 76)
        expect(has).toBe(columns < 71 || columns === 74 || columns === 75 || columns >= 79)
      } else expect(has).toBe(columns < 74 || columns >= 77)
      // With the arrow, what is left is a bar that much narrower: the words and the long labels go that much sooner.
      expect(drawn.includes('"Master prompt"')).toBe(columns - (has ? 3 : 0) >= (surface === 'desktop' ? 96 : 95))
    }
  })
})

test('the desktop bar gives the arrow no room beside a release that is out, where that would cost its line or its cache line', async () => {
  const { above, keys, advance } = bar({ updates: true }, { 'master.mode': 'standard', release: { at: DAY, tag: 'v9.9.9' } })
  await advance(4000) // the look for a release waits until the session is up
  for (let columns = 71; columns <= 160; columns++) {
    const drawn = JSON.stringify(await above(columns))
    expect(drawn).not.toContain('"flexWrap":"wrap"')
    // As without the arrow: the notice is there from 77 on, the cache line below that and again from 82.
    expect(drawn.includes('"key":"update"')).toBe(columns >= 77)
    expect(drawn.includes('cache heat')).toBe(columns === 76 || columns >= 82)
    if ((await keys(columns)).includes('modes')) expect(columns).toBeGreaterThanOrEqual(74)
  }
})

// --- The terminal ----------------------------------------------------------------------------------------------------

test('the terminal: one key flips the mode and says so, starts nothing, and the first press of Master runs Standard', async () => {
  const { w, buttons, press, keys } = bar({}, {}, 'terminal')
  const modes = (await buttons()).find(one => one.props!.key === 'modes')!
  expect([modes.props!.label, modes.props!.hotkey, modes.props!.plain]).toEqual(['⇄', 'a', true])
  await press('master')
  expect(w.calls.map(one => one.system)).toEqual([SYSTEM])
  expect(w.store['master.mode']).toBe(undefined)
  await press('modes')
  expect(w.toasts.at(-1)).toBe('Advanced is on: Master now writes a full expert brief. Click ⇄ or press Ctrl+X, Tab, a for Standard.')
  expect(w.store['master.mode']).toBe('advanced')
  expect(w.calls.length).toBe(1)
  expect(await keys()).not.toContain('mode-standard')
  await press('master')
  expect(w.calls[1].system).toBe(ADVANCED)
  await press('modes')
  expect(w.toasts.at(-1)).toBe('Standard is on: Master now writes a short, clear prompt. Click ⇄ or press Ctrl+X, Tab, a for Advanced.')
  expect(w.store['master.mode']).toBe('standard')
})

test('the terminal: the key gives the keyboard back, works where the button has no room, and says why when the bar is folded', async () => {
  const { w, buttons, press, keys, fire } = bar({}, {}, 'terminal')
  const key = (name: string) => fire('ui.key', { component: 'AbovePrompt', requestId: 'band', plugin: 'prompt-bar', key: name })
  await keys()
  expect(await key('a')).toBe('passed') // the button's own
  await press('modes')
  expect(await keys()).toEqual([]) // drawn once with nothing to press
  expect(await keys()).toContain('modes')

  w.columns = 70
  expect(await keys()).not.toContain('modes')
  expect(await key('a')).toEqual({})
  await settle()
  expect(w.store['master.mode']).toBe('standard')
  expect(w.toasts.at(-1)).toContain('Standard is on')
  await buttons()

  await press('fold')
  await buttons()
  expect(await key('a')).toEqual({})
  expect(w.toasts.at(-1)).toBe('The bar is folded. Press Ctrl+X, Tab, then c to open it.')
  expect(w.store['master.mode']).toBe('standard')
})

test('the terminal bar stays on one row at every width from 40 to 200, in either mode, with Undo and with a rewrite kept for later', async () => {
  // What a drawn piece takes across: letters, a button's brackets and key, and the gaps between.
  const cells = (node: any): number => {
    if (typeof node === 'string') return [...node].length
    if (!node) return 0
    const inside = (Array.isArray(node) ? node : node.children ?? []).flat(3).filter((one: any) => one !== null && one !== false && one !== undefined)
    if (node.type === 'Button') return node.props.plain ? node.props.label.length + (node.props.hotkey ? 3 : 0) : node.props.label.length + 4
    const sum = inside.reduce((all: number, one: any) => all + cells(one), 0)
    return node.type === 'Text' || Array.isArray(node) ? sum : sum + (node.props?.columnGap ?? node.props?.gap ?? 0) * Math.max(0, inside.length - 1)
  }
  for (const mode of ['standard', 'advanced']) {
    const { w, above, press, keys, held } = bar({}, { 'master.mode': mode }, 'terminal')
    // The button of a kept rewrite takes six cells more, so the switch waits for a wider bar.
    const fits = async (arrow: number) => {
      for (let columns = 40; columns <= 200; columns++) {
        w.columns = columns
        expect(cells(await above())).toBeLessThanOrEqual(columns)
        expect((await keys()).includes('modes')).toBe(columns >= arrow)
      }
    }
    await press('master', 1000) // an Undo that is lit
    await fits(76)
    const slow = held()
    const first = press('master')
    await slow.isIn
    w.draft += ' now'
    slow.release({ isAnswered: true, text: '<prompt>Rework this page.</prompt>', usage: {} })
    await first
    await settle()
    expect(w.logs.join(' ')).toContain('You changed the draft meanwhile')
    await fits(82)
  }
})

// --- In the kit's own host, by the pointer ------------------------------------------------------------------------------

test('by the pointer: the first press on Master prompt opens the panel, a row is pressed, and Advanced runs on the draft', { options: { frame: false } }, async ($, on) => {
  mock.clock(on)
  const w = { draft: 'improve page', calls: [] as any[], toasts: [] as string[] }
  const hook = on as any
  hook('session.usage', () => ({ value: { context: { percent: 12 }, rateLimits: [] } }))
  hook('session.messages', () => ({ value: [] }))
  hook('prompt.read', () => ({ value: { text: w.draft, cursor: 0 } }))
  hook('prompt.fill', (_: unknown, e: { text: string }) => { w.draft = e.text; return { isFilled: true } })
  hook('model.complete', async (_: unknown, e: any) => { w.calls.push(e); return { value: good } })
  hook('ui.toast', (_: unknown, e: { text: string }) => { w.toasts.push(e.text); return { value: undefined } })
  hook('ui.log', () => ({ value: undefined }))
  hook('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  mock.store(on, {})
  mock.env(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ plugin: 'prompt-bar', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 110, scroll: { offset: 0, bodyRows: 9 }, view: {} } }).catch(() => undefined)
  const ui = await $.ui.mount({ plugin: 'prompt-bar', component: 'BesidePrompt', surface: 'desktop', props: { maxColumns: 14, floatRows: 14, floatColumns: 100, isWorking: false, view: {} } })
  const region = async () => ((await ui.find({ key: 'bar' })) as any).props
  const click = async (x: number, y: number) => {
    await ui.pointer({ type: 'down', x, y, button: 'left', in: 'bar' })
    await ui.pointer({ type: 'up', x, y, button: 'left', in: 'bar' })
    await ui.advance(TICK_MS * (STEPS + 3))
  }
  const props: FloatProps = (await region()).props
  const at = master(props)
  await click(at.x + at.width / 2, ROWS / 2)
  expect((await region()).props.modes).toEqual({ isOpen: true, chosen: null })
  expect((await region()).height).toBe(ROWS + PANEL.rows)
  expect(w.calls.length).toBe(0)

  const row = modeRows(null).chips[1]!
  await click(props.columns - MODES_WIDTH + row.x + row.width / 2, row.y + PANEL.row / 2)
  expect(w.calls.map(one => [one.system, one.timeoutMs])).toEqual([[ADVANCED, 300_000]])
  expect(w.draft).toBe('Improve this page.')
  expect(w.toasts.at(-1)).toBe('Advanced prompt is in the box. Read it, then send.')
  expect((await region()).props.modes).toEqual({ isOpen: false, chosen: 'advanced' })
  expect((await region()).props.master).toEqual({ long: 'Advanced', short: 'Adv.' })
  expect((await region()).height).toBe(ROWS)
  await ui.unmount()
  await band?.unmount()
})
