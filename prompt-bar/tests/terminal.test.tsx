import { describe, expect, mock, test } from 'claude-code/testing'

import { type News, plan, row, type RowProps, type Shown, STEPS, width } from '../hooks/row'

// The terminal's bar in one row. Seen live in Claude Code 2.1.355: with a long draft the band above the message box is
// handed `maxRows` 1, and a bar of two rows shows as "↓ 2 more" with no button in sight.

const MOST = { fix: { long: 8, short: 4 }, master: { long: 13, short: 6 } } as const
const RELEASE: News = { version: '10.10.10', isNote: false, isBusy: false }
const reads = (...values: string[]) => (['context', '5h', '7d'] as const).map((name, i) => ({ name, brief: name === 'context' ? 'ctx' : name, value: values[i]! }))
const WIDEST: Shown = { rings: reads('100%', '100%', '100%'), cache: 'warm 60m', update: RELEASE, most: MOST, hasUndo: true, isHeld: true }
const FULL: Shown = { ...WIDEST, update: undefined, isHeld: false }
const USUAL: Shown = { ...FULL, rings: reads('12%', '74%', '95%'), cache: 'warm 53m' }

// How many columns a drawn row takes: letters as they are, a button in its brackets, a key before a plain one, and the gaps.
function cells(node: any): number {
  if (node === null || node === undefined || node === false) return 0
  if (typeof node === 'string' || typeof node === 'number') return [...String(node)].length
  const inside = (Array.isArray(node) ? node : node.children ?? []).flat(4).filter((one: any) => one !== null && one !== false && one !== undefined)
  const sum = inside.reduce((all: number, one: any) => all + cells(one), 0)
  if (Array.isArray(node) || node.type === 'Text') return sum
  if (node.type === 'Button') return [...node.props.label].length + (node.props.plain ? (node.props.hotkey ? 3 : 0) : 4)
  return sum + (node.props?.gap ?? 0) * Math.max(0, inside.length - 1)
}

const ui = { Box: 'Box', Button: 'Button', Text: 'Text' }
const none = () => undefined
const GIVEN: RowProps = {
  columns: 120, rings: FULL.rings.map(one => ({ ...one, glyph: '●', color: '#e0433a' })), cache: 'warm 60m', part: 1, update: undefined,
  labels: { fix: { long: 'Fix Text', short: 'Fix' }, master: { long: 'Master prompt', short: 'Master' } }, most: MOST,
  undo: { job: 'fix', isLit: false }, held: undefined, isShut: false,
  hotkey: key => key, onFold: none, onUpdate: none, onUse: none, onUndo: none, onPress: none, onSwitch: none,
}

describe('one row', () => {
  const updates: [string, RowProps['update']][] = [
    ['no release out', undefined], ['a release', RELEASE], ['a short release', { ...RELEASE, version: '0.9.6' }],
    ['one that is fetched', { ...RELEASE, isBusy: true }], ['one that waits for a new chat', { ...RELEASE, isNote: true }],
  ]
  for (const [name, update] of updates) test(`at every width from 40 to 200 it fits, with every number at 100%, whatever it says and whatever waits: ${name}`, () => {
    const labels: RowProps['labels'][] = [
      GIVEN.labels,
      { ...GIVEN.labels, master: { long: 'Advanced', short: 'Adv.' } },
      { ...GIVEN.labels, fix: { long: '■ Stop', short: 'Stop' } },
      { ...GIVEN.labels, master: { long: '■ Stop', short: '■ Stop' } },
    ]
    const undos: RowProps['undo'][] = [undefined, { job: 'fix', isLit: false }, { job: 'master', isLit: true }]
    for (const label of labels) for (const undo of undos) for (const held of [undefined, 'fix', 'master'] as const) {
      for (let columns = 40; columns <= 200; columns++) {
        const drawn: any = row(ui, { ...GIVEN, columns, labels: label, update, undo, held })
        const takes = cells(drawn)
        if (takes > columns) throw new Error(`${takes} cells in ${columns}: ${JSON.stringify({ label, update, undo, held })}`)
        const said = JSON.stringify(drawn)
        if (drawn.props.height !== 1 || /\\n|"wrap"|"column"/.test(said)) throw new Error(`more than a row at ${columns}`)
        // What has to be there at any width: both buttons, the Undo, and a rewrite that waits.
        for (const key of ['fix', 'master', undo && `undo-${undo.job}`, held && `use-${held}`]) if (key && !said.includes(`"key":"${key}"`)) throw new Error(`no ${key} at ${columns}`)
      }
    }
  })

  test('folded it is the arrow and the update, one row, down to the narrowest', () => {
    for (const update of [RELEASE, { ...RELEASE, isNote: true }]) for (let columns = 10; columns <= 60; columns++) {
      const drawn: any = row(ui, { ...GIVEN, columns, update, isShut: true })
      expect(drawn.props.height).toBe(1)
      expect(cells(drawn)).toBeLessThanOrEqual(columns)
      expect(JSON.stringify(drawn).includes('10.10.10')).toBe(columns >= (update.isNote ? 33 : 29))
    }
  })

  test('the count behind the plan is the row as drawn, with nothing left out of it', () => {
    for (let columns = 25; columns <= 200; columns++) {
      const counted = width(plan(columns, { ...WIDEST, isHeld: false }), { ...WIDEST, isHeld: false })
      const drawn = cells(row(ui, { ...GIVEN, columns, update: RELEASE, labels: { fix: GIVEN.labels.fix, master: GIVEN.labels.master } }))
      // A label is counted at its widest, and "Stop" is a letter more than "Fix"; so is "Updating…" beside "↑ Update".
      expect(counted - drawn).toBeGreaterThanOrEqual(0)
      expect(counted - drawn).toBeLessThanOrEqual(2)
    }
  })

  test('each step gives up one thing more, and none takes more room than the one before', () => {
    for (const shown of [WIDEST, FULL, USUAL]) {
      for (let i = 1; i < STEPS.length; i++) expect(width(STEPS[i]!, shown)).toBeLessThanOrEqual(width(STEPS[i - 1]!, shown))
    }
    expect(width(STEPS[STEPS.length - 1]!, FULL)).toBe(25) // "[ ↶ ] [ Stop ] [ Master ]"
    expect(width(STEPS[STEPS.length - 1]!, WIDEST)).toBe(31) // and "[ ↷ ] "
  })

  // The columns the band hands over are the terminal's less five: 55 at 60, 75 at 80, 115 at 120, 195 at 200.
  test('what a terminal of 60, 80, 120 and 200 columns shows', () => {
    expect(plan(195, WIDEST)).toEqual(STEPS[0]!)
    expect(plan(115, USUAL)).toEqual(STEPS[0]!)
    expect(plan(75, USUAL)).toMatchObject({ hasRings: true, hasGlyphs: true, hasCache: true, hasSwitch: true, hasDividers: false, hasWords: false, hasLongLabels: false })
    expect(plan(55, USUAL)).toMatchObject({ hasRings: true, hasGlyphs: false, hasFold: true, hasCache: false })
    // A release that is out costs a narrow bar none of its gauges: it waits for more room, or for the folded bar.
    expect(plan(75, { ...USUAL, update: RELEASE })).toMatchObject({ hasRings: true, hasGlyphs: true, hasCache: true, hasSwitch: false, update: 'mark' })
    expect(plan(55, { ...USUAL, update: RELEASE })).toMatchObject({ hasRings: true, hasFold: true, update: 'none' })
    expect(plan(115, { ...USUAL, update: RELEASE })).toMatchObject({ hasRings: true, hasCache: true, hasLongLabels: true, update: 'short' })
  })

  test('a number that grows to 99%, a button that starts to work and an update that is fetched do not change the shape of the row', () => {
    const low: Shown = { ...FULL, rings: reads('–', '–', '–'), cache: '–', update: RELEASE }
    const high: Shown = { ...FULL, rings: reads('99%', '99%', '99%'), update: RELEASE }
    for (let columns = 24; columns <= 200; columns++) {
      expect(plan(columns, low)).toEqual(plan(columns, high))
      expect(STEPS.indexOf(plan(columns, { ...high, update: { ...RELEASE, isBusy: true } }))).toBeLessThanOrEqual(STEPS.indexOf(plan(columns, high)))
    }
  })

  test('each button keeps the room of its longest words, so Undo never slides under the pointer that pressed Stop', () => {
    const labels: RowProps['labels'][] = [
      GIVEN.labels,
      { ...GIVEN.labels, master: { long: 'Advanced', short: 'Adv.' } },
      { ...GIVEN.labels, master: { long: '■ Stop', short: '■ Stop' } },
      { ...GIVEN.labels, fix: { long: '■ Stop', short: 'Stop' } },
    ]
    const rooms = (node: any, out: string[] = []): string[] => {
      if (Array.isArray(node)) node.forEach(one => rooms(one, out))
      else if (node && typeof node === 'object') {
        if (/-room$/.test(node.props?.key ?? '')) out.push(`${node.props.key} ${node.props.width}`)
        rooms(node.children, out)
      }
      return out
    }
    for (const columns of [40, 75, 100, 120, 200]) {
      const [idle, ...others] = labels.map(one => rooms(row(ui, { ...GIVEN, columns, labels: one })))
      expect(idle!.length).toBe(2)
      for (const one of others) expect(one).toEqual(idle!)
    }
    expect(rooms(row(ui, { ...GIVEN, columns: 200 }))).toEqual(['fix-room 12', 'master-room 17'])
  })

  test('an account with no limits, or with a spending limit, has its own rings, and no line stands alone', () => {
    const cost = { name: 'spend', brief: '$', value: '40%', glyph: '◑', color: '#3fa66b' }
    const wide = JSON.stringify(row(ui, { ...GIVEN, columns: 200, rings: [GIVEN.rings[0]!, cost] }))
    expect(wide).toContain('spend')
    expect(JSON.stringify(row(ui, { ...GIVEN, columns: 75, rings: [GIVEN.rings[0]!, cost] }))).toContain('"$"')
    expect(JSON.stringify(row(ui, { ...GIVEN, columns: 200, rings: [] }))).not.toContain('│')
  })
})

describe('in the app\'s own test kit', () => {
  const BAND = {
    plugin: 'prompt-bar', component: 'AbovePrompt', surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 1, bodyColumns: 115, scroll: { offset: 0, bodyRows: 0 }, view: {} },
  } as const
  const MINUTE = 60_000

  // Stands for the engine: the session's numbers, the prompt box and the model.
  function world(on: unknown, release = 'v0.4.0') {
    const w = { draft: 'fix teh menu', toasts: [] as string[] }
    const hook = on as any
    hook('session.usage', () => ({ value: {
      startedAt: 0, context: { tokens: 200_000, window: 200_000, percent: 100 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 100 }, { kind: 'seven_day', percentUsed: 100 }],
      promptCache: { isWarm: true, expiresAt: 60 * MINUTE, ttl: '1h' },
    } }))
    hook('session.messages', () => ({ value: [] }))
    hook('prompt.read', () => ({ value: { text: w.draft, cursor: w.draft.length } }))
    hook('prompt.fill', (_: unknown, e: { text: string }) => { w.draft = e.text; return { isFilled: true } })
    hook('model.complete', () => ({ value: { isAnswered: true, text: 'Fix the menu.', usage: {} } }))
    hook('ui.toast', (_: unknown, e: { text: string }) => { w.toasts.push(e.text); return { value: undefined } })
    hook('ui.log', () => ({ value: undefined }))
    hook('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
    mock.store(on as any, { 'master.mode': 'standard' })
    mock.env(on as any, {})
    hook('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ tag_name: release }) } }))
    hook('fs.read', () => ({ value: JSON.stringify({ version: '0.4.0' }) }))
    return w
  }

  for (const bodyColumns of [25, 35, 55, 75, 95, 115, 195]) {
    test(`at ${bodyColumns} columns the bar is one row with both buttons and its Undo, and nothing in it wraps`, async ($, on) => {
      mock.clock(on)
      world(on)
      const drawing = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns } })
      const drawn: any = await drawing.drawn()
      expect(drawn.type).toBe('Box')
      expect(drawn.props.height).toBe(1)
      for (const box of [drawn, ...(await drawing.findAll({ type: 'Box' }))]) expect((box.props ?? {}).flexWrap ?? 'nowrap').toBe('nowrap')
      for (const text of await drawing.findAll({ type: 'Text' })) expect(text.text).not.toContain('\n')
      const keys = (await drawing.findAll({ type: 'Button' })).map((one: any) => one.key)
      for (const key of ['undo-fix', 'fix', 'master']) expect(keys).toContain(key)
      await drawing.unmount()
    })
  }

  test('with a release out and an Undo lit the row holds, and folding brings the notice in whole', async ($, on) => {
    const clock = mock.clock(on)
    const w = world(on, 'v10.10.10')
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    await clock.advance(MINUTE)
    for (const bodyColumns of [35, 55, 75, 115]) {
      const drawing = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns } })
      if (bodyColumns === 35) await drawing.press({ key: 'fix' })
      expect(w.draft).toBe('Fix the menu.')
      const undo: any = await drawing.find({ key: 'undo-fix' })
      expect(undo.props.dimColor).toBe(false)
      expect(((await drawing.drawn()) as any).props.height).toBe(1)
      expect((await drawing.find({ key: 'update' })) !== undefined).toBe(bodyColumns >= 75)
      if (bodyColumns === 55) {
        await drawing.press({ key: 'fold' })
        expect(((await drawing.drawn()) as any).props.height).toBe(1)
        expect((await drawing.find({ key: 'update' }))?.text).toContain('Update to 10.10.10')
        expect((await drawing.findAll({ type: 'Button' })).map((one: any) => one.key)).toEqual(['fold', 'update'])
        await drawing.press({ key: 'fold' })
      }
      await drawing.unmount()
    }
  })
})
