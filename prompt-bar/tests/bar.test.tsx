import { describe, expect, mock, test } from 'claude-code/testing'

import { grew, lost } from '../hooks/fix'
import { REST_MS, STEPS, TICK_MS } from '../hooks/bar'
import { BLEED, CARD, card, chips, efforts, fit, hit, JOBS, layout, LIFT, MODELS, offers, PAD, PALETTES, PANEL, RING, ringRows, ROWS, START, TALL, version, WIDER } from '../hooks/float'
import { cell, CONTEXT, GREEN, left, level, LIMIT, line, RED, ring, share, stretches, YELLOW } from '../hooks/gauge'
import { ask, clean, isCut, parts, same, SYSTEM } from '../hooks/master'
import { calm, CALM_TICKS, fell, RETRY_MS, rose, stand } from '../hooks/stand'
import { register, rewrite } from '../hooks/register'

const BAND = {
  plugin: 'prompt-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
// The terminal's bar stands on one row, which takes more columns for the same words: it is asked at a width with room for every one.
// The arrow beside Master prompt takes up to three columns, two more than BAND has to spare.
const bandOf = <S extends (typeof SURFACES)[number]>(surface: S) => ({ ...BAND, props: { ...BAND.props, bodyColumns: surface === 'terminal' ? 120 : 102 }, surface })
const MINUTE = 60_000

type World = {
  draft: string
  calls: { model: string; prompt: string; system: string }[]
  toasts: string[]
  copied: string[]
  logs: string[]
  usage: Record<string, unknown>
  summary?: Record<string, unknown>
  breakdowns: string[]
  answer: () => unknown
  store: Record<string, unknown>
  release: string
  asked: string[]
}

// Stands for the engine: the session's numbers, the prompt box and the model.
function world(on: Parameters<Parameters<typeof test>[1] & ((...a: any[]) => unknown)>[1], over: Partial<World> = {}): World {
  const w: World = {
    draft: 'make a landing page',
    calls: [],
    toasts: [],
    copied: [],
    logs: [],
    usage: {
      startedAt: 0,
      context: { tokens: 24_000, window: 200_000, percent: 12 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 73.5 },
        { kind: 'seven_day', percentUsed: 95 },
      ],
      promptCache: { isWarm: true, expiresAt: 53 * MINUTE, ttl: '1h' },
    },
    answer: () => ({ isAnswered: true, text: 'Build an outstanding landing page.', usage: {} }),
    store: { 'master.mode': 'standard' }, // picked before: with nothing picked, Master prompt asks first (mode.test.tsx)
    breakdowns: [],
    release: 'v0.4.0',
    asked: [],
    ...over,
  }
  const hook = on as any
  hook('session.usage', (_: unknown, e: any) => {
    if (e.breakdown) w.breakdowns.push(e.breakdown)
    return { value: e.breakdown && w.summary ? w.summary : w.usage }
  })
  hook('session.messages', () => ({ value: [{ role: 'user', text: 'It is for my bakery', toolUses: [] }] }))
  hook('prompt.read', () => ({ value: { text: w.draft, cursor: w.draft.length } }))
  hook('prompt.fill', (_: unknown, e: { text: string }) => {
    w.draft = e.text
    return { isFilled: true }
  })
  hook('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  hook('model.complete', async (_: unknown, e: any) => {
    w.calls.push(e)
    const reply: any = await w.answer()
    // Master prompt answers inside its tag; a test that is not about that writes the text alone.
    return { value: e.system === SYSTEM && reply?.text && !reply.text.includes('<') ? { ...reply, text: `<prompt>${reply.text}</prompt>` } : reply }
  })
  hook('ui.toast', (_: unknown, e: { text: string }) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  hook('ui.copy', (_: unknown, e: { text: string }) => {
    w.copied.push(e.text)
    return { value: { isCopied: true } }
  })
  hook('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  hook('ui.log', (_: unknown, e: { text: string }) => {
    w.logs.push(e.text)
    return { value: undefined }
  })
  mock.store(on, w.store)
  mock.env(on, {})
  // The release on GitHub and this copy's own manifest.
  hook('http.fetch', (_: unknown, e: { url: string }) => {
    w.asked.push(e.url)
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ tag_name: w.release }) } }
  })
  hook('fs.read', () => ({ value: JSON.stringify({ version: '0.4.0' }) }))
  return w
}

const BESIDE = {
  plugin: 'prompt-bar',
  component: 'BesidePrompt',
  props: { maxColumns: 14, floatRows: 14, floatColumns: 100, isWorking: false, view: {} },
} as const
// Which Undo is lit: the white square in the app, the arrow at full strength elsewhere.
const lit = async (ui: any) => {
  const undos = (await ui.findAll({ type: 'Button' })).filter((one: any) => one.key.startsWith('undo-'))
  const pictures = (await ui.findAll({ type: 'Svg' })).filter((one: any) => /ndo/.test(JSON.stringify(one)))
  if (pictures.length === 0) return undos.filter((one: any) => !one.props.dimColor).map((one: any) => one.key)
  return undos.filter((_: unknown, i: number) => JSON.stringify(pictures[i]).includes('#f4f4f4')).map((one: any) => one.key)
}

const words = async (ui: any) => {
  const all = await Promise.all([/context/, /5h/, /7d/, /cache/].map(text => ui.find({ type: 'Text', text })))
  return all.map((one: any) => one?.text)
}

for (const surface of SURFACES) {
  describe(surface, () => {
    test('shows the session numbers and calls no model', async ($, on) => {
      const clock = mock.clock(on)
      const w = world(on)
      await $.session.start({ cwd: '/', surface, isInteractive: true })
      const ui = await $.ui.mount(bandOf(surface))
      expect(await words(ui)).toEqual(['12% context', '74% 5h', '95% 7d', 'warm 53m cache'])
      await clock.advance(10 * MINUTE)
      expect((await words(ui))[3]).toBe('warm 43m cache')
      await clock.advance(43 * MINUTE)
      expect((await words(ui))[3]).toBe('cold cache')
      expect(w.calls.length).toBe(0)
      await ui.unmount()
    })

    test('a fresh session has no numbers yet', async ($, on) => {
      mock.clock(on)
      world(on, { usage: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } })
      const ui = await $.ui.mount(bandOf(surface))
      expect(await words(ui)).toEqual(['– context', '– 5h', '– 7d', '– cache'])
      await ui.unmount()
    })

    test('Master prompt rewrites the draft in the box, Undo brings it back', async ($, on) => {
      mock.clock(on)
      const w = world(on)
      const ui = await $.ui.mount(bandOf(surface))
      expect(await lit(ui)).toEqual([])
      await ui.press({ key: 'master' })
      expect(w.calls.length).toBe(1)
      expect(w.calls[0]!.model).toBe('claude-fable-5-2')
      expect(w.calls[0]!.prompt).toContain('make a landing page')
      expect(w.calls[0]!.prompt).toContain('It is for my bakery')
      expect(w.draft).toBe('Build an outstanding landing page.')
      expect(await lit(ui)).toEqual(['undo-master'])
      await ui.press({ key: 'undo-master' })
      expect(w.draft).toBe('make a landing page')
      expect(w.calls.length).toBe(1)
      await ui.unmount()
    })

    test('Fix Text tidies the draft with its own model and sends only the draft', async ($, on) => {
      mock.clock(on)
      const w = world(on, { draft: 'fix teh menu and make the button 20px', answer: () => ({ isAnswered: true, text: '1. Fix the menu.\n2. Make the button 20px.', usage: {} }) })
      const ui = await $.ui.mount(bandOf(surface))
      const buttons = (await ui.findAll({ type: 'Button' })).map((one: any) => one.key).filter((key: string) => !key.startsWith('undo-'))
      expect(buttons.indexOf('fix')).toBe(buttons.indexOf('master') - 1)
      expect((await ui.find({ key: 'fix' }))?.text).toContain('Fix Text')
      await ui.press({ key: 'fix' })
      expect(w.calls.length).toBe(1)
      expect(w.calls[0]!.model).toBe('claude-opus-5-6')
      expect(w.calls[0]!.prompt).not.toContain('bakery')
      expect(w.draft).toBe('1. Fix the menu.\n2. Make the button 20px.')
      await ui.unmount()
    })

    test('Undo goes back one press at a time', async ($, on) => {
      mock.clock(on)
      const w = world(on, { draft: 'teh page' })
      const ui = await $.ui.mount(bandOf(surface))
      w.answer = () => ({ isAnswered: true, text: 'The page.', usage: {} })
      await ui.press({ key: 'fix' })
      w.answer = () => ({ isAnswered: true, text: 'Build an excellent page.', usage: {} })
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('Build an excellent page.')
      expect(await lit(ui)).toEqual(['undo-master'])
      await ui.press({ key: 'undo-master' })
      expect(w.draft).toBe('The page.')
      expect(await lit(ui)).toEqual(['undo-fix'])
      await ui.press({ key: 'undo-fix' })
      expect(w.draft).toBe('teh page')
      expect(await lit(ui)).toEqual([])
      await ui.unmount()
    })

    test('Master prompt says so when it left the draft alone, and a second press rewrites it anyway', async ($, on) => {
      const clock = mock.clock(on)
      const w = world(on, { draft: 'yes' })
      const ui = await $.ui.mount(bandOf(surface))
      w.answer = () => ({ isAnswered: true, text: '<kept>It is a reply, with nothing in it to deepen.</kept>', usage: {} })
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('yes')
      expect(w.toasts.at(-1)).toContain('left your draft as it is: It is a reply')
      expect(w.toasts.at(-1)).toContain('Press it again')
      // A toast is gone in seconds: the chat keeps the same word.
      expect(w.logs.at(-1)).toContain('did not rewrite your draft')
      expect(await lit(ui)).toEqual([])
      expect(w.calls.at(-1)!.prompt).not.toContain('pressed again')
      await clock.advance(1_000) // sooner it would be a double click
      w.answer = () => ({ isAnswered: true, text: '<prompt>\nYes: go ahead and build it, then show me it working.\n</prompt>', usage: {} })
      await ui.press({ key: 'master' })
      expect(w.calls.at(-1)!.prompt).toContain('The person pressed again.')
      expect(w.draft).toBe('Yes: go ahead and build it, then show me it working.')
      expect(await lit(ui)).toEqual(['undo-master'])
      await ui.unmount()
    })

    test('a Master prompt that comes back the same as the draft is not called a rewrite', async ($, on) => {
      mock.clock(on)
      const w = world(on, { draft: 'Concept C' })
      const ui = await $.ui.mount(bandOf(surface))
      w.answer = () => ({ isAnswered: true, text: '<prompt>\nconcept  c\n</prompt>', usage: {} })
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('Concept C')
      expect(w.toasts.at(-1)).toContain('came back the same as your draft')
      expect(w.toasts.join(' ')).not.toContain('is in the box')
      expect(await lit(ui)).toEqual([])
      await ui.unmount()
    })

    test('each button has its own Undo, and outside the terminal nothing moves when it lights up', async ($, on) => {
      mock.clock(on)
      const w = world(on, { draft: 'teh page', answer: () => ({ isAnswered: true, text: 'The page.', usage: {} }) })
      const ui = await $.ui.mount(bandOf(surface))
      const buttons = async () => (await ui.findAll({ type: 'Button' })) as any[]
      const keys = async () => (await buttons()).map(one => one.key).filter(key => key !== 'fold')
      const all = ['undo-fix', 'fix', 'undo-master', 'master', 'modes']
      // The terminal has one Undo, beside the button it would undo, dim until it can act: it is there to take its key.
      const isTerminal = surface === 'terminal'
      expect(await keys()).toEqual(isTerminal ? ['undo-fix', 'fix', 'master', 'modes'] : all)
      expect(await lit(ui)).toEqual([])
      if (!isTerminal) {
        await ui.press({ key: 'undo-fix' })
        await ui.press({ key: 'undo-master' })
        expect(w.draft).toBe('teh page')
      }
      await ui.press({ key: 'fix' })
      expect(w.draft).toBe('The page.')
      expect(await keys()).toEqual(isTerminal ? ['undo-fix', 'fix', 'master', 'modes'] : all)
      expect(await lit(ui)).toEqual(['undo-fix'])
      if (!isTerminal) {
        await ui.press({ key: 'undo-master' })
        expect(w.draft).toBe('The page.')
      }
      const asDrawn = JSON.stringify(await buttons())
      expect((asDrawn.match(/"hotkey":"."/g) ?? []).length).toBe(surface === 'terminal' ? 5 : 0)
      expect(asDrawn.includes('"variant":"primary"')).toBe(surface !== 'desktop')
      await ui.press({ key: 'undo-fix' })
      expect(w.draft).toBe('teh page')
      expect(await lit(ui)).toEqual([])
      await ui.unmount()
    })

    test('Fix Text that changes a number or answers the text leaves the draft alone', async ($, on) => {
      const clock = mock.clock(on)
      const w = world(on, { draft: 'set it too 45 pls' })
      const ui = await $.ui.mount(bandOf(surface))
      w.answer = () => ({ isAnswered: true, text: 'Set it to 54, please.', usage: {} })
      await ui.press({ key: 'fix' })
      expect(w.draft).toBe('set it too 45 pls')
      expect(w.toasts[0]).toContain('45')
      expect(w.logs.join('\n')).toContain('Set it to 54')
      await clock.advance(1_000) // sooner it would be a double click
      w.answer = () => ({ isAnswered: true, text: `Sure, 45 it is. ${'Here is how. '.repeat(20)}`, usage: {} })
      await ui.press({ key: 'fix' })
      expect(w.draft).toBe('set it too 45 pls')
      await clock.advance(1_000)
      w.answer = () => ({ isAnswered: true, text: 'set it too 45 pls', usage: {} })
      await ui.press({ key: 'fix' })
      expect(w.toasts[2]).toBe('No changes made.')
      expect(await lit(ui)).toEqual([])
      await ui.unmount()
    })

    test('an empty box or a command never reaches the model', async ($, on) => {
      mock.clock(on)
      const w = world(on, { draft: '  ' })
      const ui = await $.ui.mount(bandOf(surface))
      await ui.press({ key: 'master' })
      w.draft = '/compact'
      await ui.press({ key: 'master' })
      expect(w.calls.length).toBe(0)
      expect(w.toasts.length).toBe(2)
      expect(w.draft).toBe('/compact')
      await ui.unmount()
    })

    test('a draft edited meanwhile is kept, and the rewrite is in the chat', async ($, on) => {
      mock.clock(on)
      const w = world(on)
      w.answer = () => {
        w.draft = 'make a landing page, in blue'
        return { isAnswered: true, text: 'Better.', usage: {} }
      }
      const ui = await $.ui.mount(bandOf(surface))
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('make a landing page, in blue')
      expect(w.copied).toEqual([])
      expect(w.logs.at(-1)).toContain('Better.')
      await ui.unmount()
    })

    test('a failed call leaves the draft alone and the button ready', async ($, on) => {
      const clock = mock.clock(on)
      const w = world(on, { answer: () => ({ isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: {} }) })
      const ui = await $.ui.mount(bandOf(surface))
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('make a landing page')
      expect(w.toasts[0]).toContain('529')
      expect(w.toasts[0]).toContain('overloaded')
      expect(w.logs[0]).toContain('529')
      expect((await ui.find({ key: 'master' }))?.text).toContain('Master prompt')
      await clock.advance(1_000) // sooner it would be a double click
      w.answer = () => ({ isAnswered: true, text: '<prompt>Build a page.</prompt>', usage: {} })
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('Build a page.')
      await ui.unmount()
    })

    test('a partial Master reply never replaces the draft', async ($, on) => {
      mock.clock(on)
      const w = world(on, { answer: () => ({ isAnswered: true, text: '<kept>Partial', usage: {} }) })
      const ui = await $.ui.mount(bandOf(surface))
      await ui.press({ key: 'master' })
      expect(w.draft).toBe('make a landing page')
      expect(w.logs[0]).toContain('incomplete')
      await ui.unmount()
    })
  })
}

test('the model in the settings is the one asked', { options: { model: 'haiku' } }, async ($, on) => {
  mock.clock(on)
  const w = world(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'master' })
  expect(w.calls[0]!.model).toBe('haiku')
  await ui.unmount()
})

test('attachments the model dropped are put back, fences go', () => {
  expect(clean('```\nDo it well.\n```', 'fix [Image #1] now')).toBe('Do it well.\n\n[Image #1]')
  expect(clean('Look at [Image #1].', 'fix [Image #1]')).toBe('Look at [Image #1].')
  expect(ask('x', [])).not.toContain('recent_conversation')
})

test('links, paths, code, mentions and numbers must survive a fix', () => {
  expect(lost('see https://a.co/x1, ok', 'See https://a.co/x1. OK?')).toBeUndefined()
  expect(lost('see https://a.co/Ab', 'See https://a.co/ab')).toBe('https://a.co/Ab')
  expect(lost('open C:\\Games\\pb.log now', 'Open the log now')).toBe('C:\\Games\\pb.log')
  expect(lost('run `npm tst` for @src/a.ts', 'Run `npm test` for @src/a.ts')).toBe('`npm tst`')
  expect(lost('a 5hour limit', 'A 5-hour limit')).toBeUndefined()
  expect(grew('fix it', '1. Fix it.')).toBe(false)
})

test('in the terminal a mark stands where the cache is now', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on)
  const ui = await $.ui.mount(bandOf('terminal'))
  const drawn = async () => (await ui.find({ type: 'Text', text: /┃/ }))?.text
  expect(await drawn()).toBe('━━━━━━━━━━┃─')
  await clock.advance(43 * MINUTE)
  w.usage = { ...w.usage }
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(MINUTE)
  expect(await drawn()).toBe('━┃──────────')
  await ui.unmount()
})

test('a ring goes green, yellow, red along its length', () => {
  const colors = (percent: number, at: typeof LIMIT) => stretches(percent, at).map(one => one.color)
  expect(stretches(12, LIMIT)).toEqual([{ from: 0, to: 12, color: GREEN }])
  for (const at of [CONTEXT, LIMIT]) {
    expect([50, 51, 79, 80].map(n => colors(n, at))).toEqual([[GREEN], [GREEN, YELLOW], [GREEN, YELLOW], [GREEN, YELLOW, RED]])
    expect([0, 50, 50.4, 50.5, 51, 79.4, 79.5, 80, 100].map(n => level(n, at))).toEqual([GREEN, GREEN, GREEN, YELLOW, YELLOW, YELLOW, RED, RED, RED])
  }
  expect(stretches(100, LIMIT)).toEqual([
    { from: 0, to: 50, color: GREEN },
    { from: 50, to: 79, color: YELLOW },
    { from: 79, to: 100, color: RED },
  ])
  expect(ring(undefined, LIMIT).match(/<circle/g)?.length).toBe(1)
})

test('the cache line loses its green end first; red is what remains', () => {
  const colors = (minutes: number) => left(share(minutes, 60)).map(one => one.color)
  expect(colors(60)).toEqual([RED, YELLOW, GREEN])
  expect(colors(26)).toEqual([RED, YELLOW, GREEN])
  expect(colors(25)).toEqual([RED, YELLOW])
  expect(colors(10)).toEqual([RED])
  expect(colors(0)).toEqual([])
  expect([0, 1, 2, 4, 5, 11].map(cell)).toEqual([RED, RED, YELLOW, YELLOW, GREEN, GREEN])
  expect(line(1).match(/<rect/g)?.length).toBe(4)
  // The arrow's tip: the right end when full, the middle at half, none when cold.
  const tip = (part: number) => /L([\d.]+) 7Z/.exec(line(part))?.[1]
  expect([tip(1), tip(0.5), tip(0)]).toEqual(['109.00', '57.00', undefined])
  expect(share(90, 60)).toBe(1)
  expect(share(-3, 60)).toBe(0)
})

test('only green, yellow and red are ever drawn', () => {
  const drawn = [0, 30, 65, 85, 100].flatMap(n => [ring(n, CONTEXT), ring(n, LIMIT), line(n / 100)]).join('')
  const used = new Set(drawn.match(/#[0-9a-f]{6}/g))
  expect([...used].sort()).toEqual([GREEN, YELLOW, RED, '#8a8a8a', '#a6a6a6'].sort()) // and two greys
})

test('Side chat puts /btw before the draft, takes it off again and leaves commands alone', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, { draft: 'why is the sky blue' })
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  const click = async () => {
    await ui.pointer({ type: 'down', x: 2, y: 1, button: 'left' })
    await ui.pointer({ type: 'up', x: 2, y: 1, button: 'left' })
    await ui.advance(50)
  }
  await click()
  expect(w.draft).toBe('/btw why is the sky blue')
  expect(w.calls.length).toBe(0)
  // The second click of a double click leaves /btw where it is: only a press of its own takes it off.
  await click()
  expect(w.draft).toBe('/btw why is the sky blue')
  await clock.advance(1_000)
  await click()
  expect(w.draft).toBe('why is the sky blue')
  w.draft = ''
  await click()
  expect(w.draft).toBe('/btw ')
  w.draft = '/model opus'
  await click()
  expect(w.draft).toBe('/model opus')
  await ui.pointer({ type: 'down', x: 2, y: 1, button: 'left' })
  await ui.pointer({ type: 'up', x: 30, y: 1, button: 'left' })
  await ui.advance(50)
  expect(w.draft).toBe('/model opus')
  await ui.unmount()
})

test('Side chat hangs level with the bar, and stays away where there is no room', async ($, on) => {
  mock.clock(on)
  world(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  const drawn = JSON.stringify(await ui.findAll({ type: 'Box' }))
  expect(drawn).toContain('"anchor":"above"')
  expect(drawn).toContain('"bottom":-4.25')
  expect(drawn).toContain('"height":4.25')
  await ui.unmount()
  const tight = await $.ui.mount({ ...BESIDE, props: { ...BESIDE.props, maxColumns: 5 }, surface: 'desktop' }).catch(() => undefined)
  expect(await tight?.find({ type: 'Client' })).toBeUndefined()
})

test('Side chat has no box of its own, shows a patch under the pointer, and no outlined box in it is left with the padding the app adds', async ($, on) => {
  mock.clock(on)
  world(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  const boxes = async () => (await ui.findAll({ type: 'Box', in: 'side' })) as any[]
  const outlined = async () => (await boxes()).filter(one => one.props?.borderStyle !== undefined)
  // At rest the button has no box of its own: only the bubble and its three dots are outlined.
  expect((await outlined()).length).toBe(4)
  expect((await boxes())[0].props.backgroundColor).toBeUndefined()
  expect((await outlined()).filter(one => one.props.padding !== 0)).toEqual([])
  const region = (await ui.find({ type: 'Client' })) as any
  expect((await boxes())[0].props.width).toBeLessThan(region.props.width)
  // Under the pointer a soft patch shows, in the theme's color, and the button keeps its size.
  await ui.pointer({ type: 'enter', x: 2, y: 1 })
  expect((await outlined()).length).toBe(5)
  expect((await boxes())[0].props.backgroundColor).toBe('promptBorder')
  expect((await outlined()).filter(one => one.props.padding !== 0)).toEqual([])
  expect((await boxes())[0].props.width).toBeLessThan(region.props.width)
  await ui.pointer({ type: 'leave', x: 30, y: 1 })
  expect((await boxes())[0].props.backgroundColor).toBeUndefined()
  await ui.unmount()
})

// The bar at a width: its texts, its button labels, and everything as drawn.
const at = async ($: any, surface: string, bodyColumns: number) => {
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface })
  const texts = (await ui.findAll({ type: 'Text' })).map((one: any) => one.text)
  const labels = (await ui.findAll({ type: 'Button' })).map((one: any) => one.props.label)
  const drawn = JSON.stringify(await ui.drawn())
  await ui.unmount()

  return { texts, labels, drawn }
}

for (const [surface, wide, middle, narrow] of [
  ['desktop', 101, 99, 60],
  ['vscode', 110, 98, 45],
  ['mobile', 110, 98, 45],
] as const) {
  test(`${surface} gives up words, then long labels, and never cuts a text`, async ($, on) => {
    mock.clock(on)
    world(on)
    const big = await at($, surface, wide)
    expect(big.texts).toContain('12% context')
    expect(big.labels).toContain('Master prompt')
    expect(big.drawn).toContain('"width":114')
    const some = await at($, surface, middle)
    // Without the word, the first ring still has a name.
    expect(some.texts).toContain('12% ctx')
    expect(some.texts).not.toContain('12% context')
    expect(some.texts).toContain('74% 5h')
    expect(some.texts).toContain('warm 53m')
    expect(some.labels).toContain('Master prompt')
    const small = await at($, surface, narrow)
    expect(small.labels).toContain('Fix')
    expect(small.labels).toContain('Master')
    if (surface !== 'desktop') expect(small.drawn).toContain('"width":76')
    if (surface !== 'desktop') for (const one of [big, some, small]) expect(one.drawn).not.toContain('truncate')
  })
}

// The app's bar must not grow a second line: in 0.5.0 it did at most widths, and jumped as the numbers changed.
test('desktop keeps one line and one height from 71 columns up, whatever it is doing', async ($, on) => {
  mock.clock(on)
  world(on)
  // The arrow beside Master prompt takes three columns from 74 up, but not at 76 to 78, where it would cost the cache line.
  for (const columns of [71, 73, 74, 75, 76, 78, 79, 80, 82, 83, 91, 95, 98, 99, 100, 101, 120]) {
    const { drawn, labels, texts } = await at($, 'desktop', columns)
    expect(drawn).not.toContain('"flexWrap":"wrap"')
    expect(drawn).toContain('"height":2,')
    expect(labels).toContain(columns < 99 ? 'Master' : 'Master prompt')
    expect(labels.includes('Standard or Advanced')).toBe(columns === 74 || columns === 75 || columns >= 79)
    // The first ring is "context" with room for it, "ctx" under that, and a bare number only at the narrowest.
    expect(texts.includes('12% context')).toBe(columns >= 101)
    expect(texts.includes('12% ctx')).toBe(columns >= 83 && columns < 101)
    expect(texts.includes('12%')).toBe(columns < 83)
    expect(drawn.includes('cache heat')).toBe(columns >= 76)
  }
  expect((await at($, 'desktop', 70)).drawn).toContain('"flexWrap":"wrap"')
})

for (const surface of ['vscode', 'mobile'] as const) {
  // These draw a picture button as its name in letters, which is what crowded the bar.
  test(`${surface} has no picture buttons, and Undo is the arrow beside each button`, async ($, on) => {
    mock.clock(on)
    world(on)
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 120 }, surface })
    const buttons = async () => (await ui.findAll({ type: 'Button' })) as any[]
    const labels = ['▾', '↶', 'Fix Text', '↶', 'Master prompt', '▾']
    expect((await buttons()).map(one => one.props.label)).toEqual(labels)
    await ui.press({ key: 'master' })
    expect((await buttons()).map(one => one.props.label)).toEqual(labels)
    expect((await buttons()).filter(one => (one.children ?? []).some((child: any) => child?.type === 'Svg'))).toEqual([])
    await ui.unmount()
  })
}

const NOTED = '<notes>\n1. A pro would also: test on a phone.\n2. Start from: the source.\n</notes>\n<prompt>\nBuild the page.\n</prompt>'

test('the notes go to the chat and only the prompt goes in the box', async ($, on) => {
  mock.clock(on)
  const w = world(on, { answer: () => ({ isAnswered: true, text: NOTED, usage: {} }) })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await ui.press({ key: 'master' })
  expect(w.draft).toBe('Build the page.')
  expect(w.logs.length).toBe(1)
  expect(w.logs[0]).toContain('test on a phone')
  await ui.unmount()
})

test('a reply without the tags is no prompt, and tags inside a prompt stay', () => {
  expect(isCut('Just do it.')).toBe(true)
  expect(parts(NOTED).prompt.trim()).toBe('Build the page.')
  expect(parts('<prompt>\nKeep the <notes> tag in a.xml\n</prompt>').prompt.trim()).toBe('Keep the <notes> tag in a.xml')
  expect(parts('<prompt>\nKeep <notes>mine</notes>\n</prompt>').prompt.trim()).toBe('Keep <notes>mine</notes>')
  // A fence, a greeting or a sign-off around the two blocks stays out of the box.
  for (const wrapped of ['```\n' + NOTED + '\n```', 'Here it is:\n' + NOTED, NOTED + '\nHope this helps.']) {
    expect(parts(wrapped).prompt.trim()).toBe('Build the page.')
    expect(parts(wrapped).notes).toContain('test on a phone')
  }
})

test('one exact model and a reasoning level can be chosen', { options: { model: 'claude-opus-4-8', effort: 'max' } }, async ($, on) => {
  mock.clock(on)
  const w = world(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await ui.press({ key: 'master' })
  expect(w.calls[0]).toMatchObject({ model: 'claude-opus-4-8', effort: 'max', thinking: true })
  await ui.unmount()
})

for (const surface of SURFACES) {
  test(`${surface}: the arrow folds the bar away and brings it back`, async ($, on) => {
    mock.clock(on)
    world(on)
    const ui = await $.ui.mount(bandOf(surface))
    const keys = async () => ((await ui.findAll({ type: 'Button' })) as any[]).map(one => one.key)
    const open = await keys()
    expect(open[0]).toBe('fold')
    const arrow = async () => JSON.stringify(await ui.find({ key: 'fold' }))
    expect(await arrow()).toContain(surface === 'desktop' ? 'Fold the bar' : '▾')
    await ui.press({ key: 'fold' })
    expect(await keys()).toEqual(['fold'])
    expect(await arrow()).toContain(surface === 'desktop' ? 'Show the bar' : '▸')
    expect(await ui.find({ type: 'Text', text: /context/ })).toBe(undefined)
    await ui.press({ key: 'fold' })
    expect(await keys()).toEqual(open)
    await ui.unmount()
  })
}

test('the bar stays folded next time, and Side chat goes with it', async ($, on) => {
  mock.clock(on)
  world(on, { store: { shut: true } })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(((await band.findAll({ type: 'Button' })) as any[]).map(one => one.key)).toEqual(['fold'])
  const side = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  expect(await side.find({ type: 'Client' })).toBe(undefined)
  await band.unmount()
  await side.unmount()
})

const started = async ($: any, on: any, over: Partial<World> = {}, surface: (typeof SURFACES)[number] = 'vscode') => {
  const clock = mock.clock(on)
  const w = world(on, over)
  await $.session.start({ cwd: '/', surface, isInteractive: true })
  await clock.advance(5_000)
  // The terminal's one row needs more columns before the notice has room for its whole words.
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: surface === 'terminal' ? 130 : 120 }, surface })
  return { w, ui }
}

for (const surface of SURFACES) {
  test(`${surface}: a newer release shows an Update button, and pressing it answers`, async ($, on) => {
    const { w, ui } = await started($, on, { release: 'v0.5.0' }, surface)
    expect((await ui.find({ key: 'update' }))?.text).toContain('Update to 0.5.0')
    await ui.press({ key: 'update' })
    // The test's copy sits in a folder, not in the plugin cache.
    expect(w.toasts.at(-1)).toContain('folder')
    await ui.unmount()
  })
}

test('no Update button when this copy is current, and GitHub is asked once a day', async ($, on) => {
  const { w, ui } = await started($, on)
  expect(await ui.find({ key: 'update' })).toBe(undefined)
  expect(w.asked.length).toBe(1)
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect(w.asked.length).toBe(1)
  await ui.unmount()
})

test('update checks can be turned off', { options: { updates: false } }, async ($, on) => {
  const { w, ui } = await started($, on, { release: 'v0.5.0' })
  expect(await ui.find({ key: 'update' })).toBe(undefined)
  expect(w.asked.length).toBe(0)
  await ui.unmount()
})

// The frame switched off: the desktop app's bar leaves the framed row and floats above the message box.
const FLOAT = { options: { frame: false } } as const
const floated = async ($: any, surface = 'desktop') => {
  // The row is asked first: it tells the bar how wide the message box is.
  const band = await $.ui.mount(bandOf(surface as (typeof SURFACES)[number])).catch(() => undefined)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  const bar = (await ui.find({ key: 'bar' })) as any

  return { band, ui, bar, pieces: bar === undefined ? [] : layout(bar.props.props) }
}
const middle = (pieces: any[], id: string) => {
  const piece = pieces.find(one => one.id === id)

  return { x: piece.x + piece.width / 2, y: ROWS / 2 }
}

test('with the frame off the desktop bar draws no row and floats as wide as the message box, Side chat at its right', FLOAT, async ($, on) => {
  mock.clock(on)
  world(on)
  const { band, ui, bar } = await floated($)
  expect(await band?.find({ type: 'Text' })).toBeUndefined()
  const drawn = JSON.stringify(await ui.findAll({ type: 'Box' }))
  expect(drawn).toContain('"anchor":"above"')
  // Its left end stands on the message box's own: the box's width, and the gap the spot beside it starts with.
  const wide = bandOf('desktop').props.bodyColumns * WIDER + PAD + BLEED
  expect(drawn).toContain(`"left":${-Math.round((wide + START) * 100) / 100},`)
  expect(drawn).toContain('"bottom":0')
  expect(bar.props.width).toBe(wide)
  expect(bar.props.props.gauges.map((one: any) => `${one.shown} ${one.name}`)).toEqual(['12% context', '74% 5h', '95% 7d'])
  expect(bar.props.props.gauges.map((one: any) => one.color)).toEqual([GREEN, YELLOW, RED])
  expect(bar.props.props.cache.label).toBe('cache 53m')
  expect(await ui.find({ key: 'side' })).not.toBeUndefined()
  // This spot takes boxes and letters only.
  expect(await ui.findAll({ type: 'Svg' })).toEqual([])
  expect(await ui.findAll({ type: 'Button' })).toEqual([])
  await ui.unmount()
})

test('Undo cannot replace a later edit, and still works when that edit is reverted', async ($, on) => {
  mock.clock(on)
  const w = world(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'master' })
  const rewritten = w.draft
  w.draft = 'I wrote something new.'
  await ui.press({ key: 'undo-master' })
  expect(w.draft).toBe('I wrote something new.')
  w.draft = rewritten
  await ui.press({ key: 'undo-master' })
  expect(w.draft).toBe('make a landing page')
  await ui.unmount()
})

test('a model with no reasoning levels gets no effort argument from either button',
  { options: { model: 'claude-haiku-4-5', fixModel: 'claude-haiku-4-5', effort: 'high' } }, async ($, on) => {
    mock.clock(on)
    const w = world(on)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'master' })
    await ui.press({ key: 'fix' })
    expect(w.calls.length).toBe(2)
    for (const call of w.calls) expect((call as any).effort).toBeUndefined()
    await ui.unmount()
  })

test('dragging from Fix to Master or releasing without a press cannot spend a request', FLOAT, async ($, on) => {
  mock.clock(on)
  const w = world(on)
  const { ui, band, pieces } = await floated($)
  const master = middle(pieces, 'master')
  const fix = middle(pieces, 'fix')
  await ui.pointer({ type: 'down', ...fix, button: 'left', in: 'bar' })
  await ui.pointer({ type: 'up', ...master, button: 'left', in: 'bar' })
  await ui.pointer({ type: 'up', ...fix, button: 'left', in: 'bar' })
  await ui.pointer({ type: 'down', ...master, button: 'left', in: 'bar' })
  await ui.pointer({ type: 'leave', ...master, in: 'bar' })
  await ui.pointer({ type: 'up', ...master, button: 'left', in: 'bar' })
  await ui.advance(50)
  expect(w.calls.length).toBe(0)
  expect(w.draft).toBe('make a landing page')
  await ui.unmount()
  await band?.unmount()
})

test('Side chat ignores a mouse release that began outside the button', async ($, on) => {
  mock.clock(on)
  const w = world(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  await ui.pointer({ type: 'up', x: 2, y: 1, button: 'left' })
  await ui.advance(50)
  expect(w.draft).toBe('make a landing page')
  await ui.unmount()
})

test('a pending Master rewrite cannot replace an identical draft in a subsequent turn', async () => {
  const h = desktopHarness()
  let draft = 'same draft'
  let calls = 0
  let release!: () => void
  let started!: () => void
  const waiting = new Promise<void>(r => { release = r })
  const entered = new Promise<void>(r => { started = r })
  Object.assign(h.engine.ui, { log() {}, toast() {} })
  Object.assign(h.engine.session, { messages: async () => [] })
  Object.assign(h.engine, {
    prompt: { read: async () => ({ text: draft }), fill: async ({ text }: { text: string }) => {
      draft = text
      return { isFilled: true }
    } },
    model: { complete: async () => {
      calls++
      started()
      await waiting
      return { isAnswered: true, text: '<prompt>Old answer</prompt>' }
    } },
  })
  const click = (press: string) => h.fire('ui.message', { element: 'bar', data: { press } })
  const task = click('master')
  await entered
  try {
    await h.fire('ui.fault', { module: 'hooks/bar.tsx' })
    await click('fix')
    await click('master')
    await h.fire('prompt.submit', { origin: { kind: 'composer' } })
  } finally {
    release()
    await task
    rose()
    stand.faults = 0
  }
  expect(calls).toBe(1)
  expect(draft).toBe('same draft')
})

test('desktop context uses the live compact window, not a hard-coded fraction of the model', FLOAT, async ($, on) => {
  const clock = mock.clock(on)
  const context = { tokens: 252400, window: 1000000, percent: 25 }
  const w = world(on, {
    usage: { ...{ startedAt: 0 }, context, rateLimits: [{kind:'five_hour', percentUsed:99, resetsAt:'1970-01-01T00:00:14Z'}] },
    summary: { context: { ...context, breakdown: { rawMaxTokens:400000, totalTokens:275000 } } },
  })
  await $.session.start({ cwd:'/', surface:'desktop', isInteractive:true })
  const {ui,band} = await floated($)
  const labels = async () => ((await ui.find({key:'bar'})) as any).props.props.gauges.map((g:any)=>g.shown)
  await clock.advance(1000)
  expect(await labels()).toEqual(['63%','99%','–'])
  await clock.advance(15000)
  expect(await labels()).toEqual(['63%','–','–'])
  expect(w.breakdowns).toEqual(['summary'])
  w.summary = { context: { ...context, breakdown: {rawMaxTokens:500000} } }
  await $.session.start({ cwd:'/', surface:'desktop', isInteractive:true })
  await clock.advance(1000)
  expect((await labels())[0]).toBe('50%')
  expect(w.breakdowns).toEqual(['summary','summary'])
  await ui.unmount()
  await band?.unmount()
})

test('a blank usage feed will not block a later successful measurement', FLOAT, async ($, on) => {
  mock.clock(on)
  const w = world(on, { usage: {} })
  const { ui, bar, band } = await floated($)
  expect(bar.props.props.gauges[0].shown).toBe('–')
  w.usage = { context: { percent: 23 }, rateLimits: [] }
  await ui.unmount()
  await band?.unmount()
  const next = await floated($)
  expect(next.bar.props.props.gauges[0].shown).toBe('23%')
  await next.ui.unmount()
  await next.band?.unmount()
})

test('a feedback survey at first render does not hide the floating bar', FLOAT, async ($, on) => {
  mock.clock(on)
  world(on)
  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true }, surface: 'desktop' })
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  expect(await ui.find({ key: 'bar' })).not.toBeUndefined()
  await ui.unmount()
  await band.unmount()
})

test('floating controls survive 60 busy desktop redraws and a long draft with attachments', FLOAT, async ($, on) => {
  const clock = mock.clock(on)
  const draft = 'Keep the attached reference. '.repeat(400) + '[Image #1] [Pasted text #2]'
  const w = world(on, { draft, answer: () => ({ isAnswered: true, text: '<prompt>Use both references.</prompt>', usage: {} }) })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true }, surface: 'desktop' })
  const ui = await $.ui.mount({ ...BESIDE, props: { ...BESIDE.props, isWorking: true }, surface: 'desktop' })
  for (let i = 1; i <= 60; i++) {
    w.usage = { context: { percent: i }, rateLimits: [{ kind: 'five_hour', percentUsed: i + 5 }] }
    await clock.advance(15_000)
    const bar = await ui.find({ key: 'bar' }) as any
    expect(bar.props.props.gauges[0].shown).toBe(i + '%')
    expect(layout(bar.props.props).some(p => 'id' in p && p.id === 'master')).toBe(true)
  }
  expect(w.calls.length).toBe(0)
  for (const key of ['master', 'undo-master']) {
    const bar = await ui.find({ key: 'bar' }) as any
    const at = middle(layout(bar.props.props), key)
    await ui.pointer({ type: 'down', ...at, button: 'left', in: 'bar' })
    await ui.pointer({ type: 'up', ...at, button: 'left', in: 'bar' })
    await ui.advance(50)
    if (key === 'master') expect(w.draft).toContain('[Image #1] [Pasted text #2]')
  }
  expect(w.calls.length).toBe(1)
  expect(w.draft).toBe(draft)
  await ui.unmount()
  await band.unmount()
})

test('the floating Master button can rewrite and undo after an overload', FLOAT, async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, { answer: () => ({ isAnswered: false, reason: 'api-error', status: 529, error: 'busy', usage: {} }) })
  const { ui, band } = await floated($)
  const click = async (key: string) => {
    const at = middle(layout((await ui.find({ key: 'bar' }) as any).props.props), key)
    await ui.pointer({ type: 'down', ...at, button: 'left', in: 'bar' })
    await ui.pointer({ type: 'up', ...at, button: 'left', in: 'bar' })
    await ui.advance(50)
  }
  await click('master')
  expect(w.calls.length).toBe(1)
  expect(w.logs[0]).toContain('529')
  expect(w.draft).toBe('make a landing page')
  w.answer = () => ({ isAnswered: true, text: '<prompt>Build my bakery website.</prompt>', usage: {} })
  await clock.advance(1_000) // sooner it would be a double click
  await click('master')
  expect(w.draft).toBe('Build my bakery website.')
  await click('undo-master')
  expect(w.draft).toBe('make a landing page')
  await ui.unmount()
  await band?.unmount()
})

// Drive the actual registered handlers with simulated desktop events. The test host
// does not expose its own frame timeout or a way to reproduce the host scheduler.
function desktopHarness() {
  const handlers: Record<string, (...args: any[]) => any> = {}
  const timers: Array<{ delay: number; run: () => void }> = []
  const logs: string[] = []
  const on = (name: string, ...args: any[]) => { handlers[args[0]?.component ?? name] = args[args.length - 1] }
  register(on as any, { frame: false, updates: false } as any)
  let now = 0
  const engine = {
    ui: { invalidate() {}, log(text: string) { logs.push(text) }, resolve: () => ({ Box: 'Box', Client: 'Client', Svg: 'Svg', Text: 'Text', Button: 'Button' }) },
    store: { get: async () => undefined },
    session: { usage: async (): Promise<any> => ({ context: { percent: now % 101 }, rateLimits: [] }) },
    clock: { now: async () => now, after: (delay: number, run: () => void) => timers.push({ delay, run }) },
  }
  const fire = (key: string, data: object = {}) => handlers[key]!(engine, { surface: 'desktop', ...data }, () => null)
  const render = async (width: number) => {
    const above = await fire('AbovePrompt', { props: { ...BAND.props, bodyColumns: width } })
    const beside = await fire('BesidePrompt', { props: BESIDE.props })
    return [Boolean(above), Boolean(beside)]
  }
  return { engine, timers, logs, fire, render, tick(ms: number) { now += ms } }
}

test('90 simulated minutes of changing widths and usage, paired faults and recovery, never the framed bar', async () => {
  const h = desktopHarness()
  try {
    for (let i = 0; i < 1080; i++) {
      h.tick(5000)
      await h.fire('session.measure')
      if (i % 270 === 10) {
        await h.fire('ui.fault', { module: 'hooks/bar.tsx' })
        await h.fire('ui.fault', { module: 'hooks/side.tsx' })
        expect(h.timers.length).toBe(1)
      }
      if (i % 270 === 34) {
        const timer = h.timers.shift()!
        expect(timer.delay).toBe(RETRY_MS[Math.floor(i / 270)]!)
        timer.run()
      }
      const down = i % 270 >= 10 && i % 270 < 34
      // The harness has no calm ticks, so these are faults in a row: nothing each time, never the framed bar.
      expect(await h.render(42 + i % 100)).toEqual([false, !down])
    }
  } finally {
    rose()
    stand.faults = 0
  }
})

test('no missing bar when measurements fail or are not yet available', async () => {
  const h = desktopHarness()
  h.engine.session.usage = async () => { throw new Error('metrics unavailable') }
  try {
    expect(await h.render(90)).toEqual([false, true])
    stand.faults = 2
    await h.fire('ui.fault', { module: 'hooks/bar.tsx' })
    expect(await h.render(90)).toEqual([false, false])
    h.engine.session.usage = async () => ({})
    expect(await h.render(90)).toEqual([false, false])
    h.timers.shift()!.run()
    expect(await h.render(90)).toEqual([false, true])
  } finally {
    rose()
    stand.faults = 0
  }
})

test('a ring is worked out once for its number: the app redraws the bar whenever the chat moves', () => {
  const first = ringRows(41, CONTEXT)
  expect(ringRows(41, CONTEXT)).toBe(first)
  expect(ringRows(42, CONTEXT)).not.toBe(first)
  expect(ringRows(41, CONTEXT, 'light')).not.toBe(first)
})

test('a reply cut off half way is told from a whole one', () => {
  expect(isCut('<notes>\n1. x\n</notes>\n<prompt>\nBuild the')).toBe(true)
  expect(isCut('<notes>\n1. A pro would')).toBe(true)
  expect(isCut('<notes>\n1. x\n</notes>\n<prompt>\nBuild it.\n</prompt>')).toBe(false)
  expect(isCut('Build it.')).toBe(true)
})

test('the model sees the end of a long answer, where its options stand', () => {
  const asked = ask('Concept C', [{ role: 'assistant', text: `${'talk '.repeat(900)}Which one: A, B or C?` }])
  expect(asked).toContain('Which one: A, B or C?')
  expect(asked.length).toBeLessThan(2600)
})

test('a computer that stays busy never shows the framed bar: the frameless one is tried again each time', async () => {
  const h = desktopHarness()
  try {
    for (let i = 0; i < 12; i++) {
      await h.fire('ui.fault', { module: 'hooks/bar.tsx' })
      await h.fire('ui.fault', { module: 'hooks/side.tsx' })
      expect(await h.render(90)).toEqual([false, false])
      expect(h.timers.length).toBe(1)
      const timer = h.timers.shift()!
      expect(timer.delay).toBeLessThanOrEqual(30_000)
      timer.run()
      expect(await h.render(90)).toEqual([false, true])
    }
    // Said once, not at every fault.
    expect(h.logs.filter(line => line.startsWith('The app keeps dropping the bar')).length).toBe(1)
  } finally {
    rose()
    stand.faults = 0
  }
})

test('one slow moment never shows the framed bar: the frameless one is back in three seconds', async () => {
  const h = desktopHarness()
  try {
    expect(await h.render(90)).toEqual([false, true])
    await h.fire('ui.fault', { module: 'hooks/bar.tsx' })
    await h.fire('ui.fault', { module: 'hooks/side.tsx' })
    expect(await h.render(90)).toEqual([false, false])
    const timer = h.timers.shift()!
    expect(timer.delay).toBe(3000)
    timer.run()
    expect(await h.render(90)).toEqual([false, true])
  } finally {
    rose()
    stand.faults = 0
  }
})

test('faults far apart each count as the first; faults in a row wait longer, half a minute at most', () => {
  try {
    for (let day = 0; day < 10; day++) {
      expect(fell('hooks/bar.tsx')).toBe(RETRY_MS[0])
      rose()
      for (let i = 0; i < CALM_TICKS; i++) calm()
    }
    for (const pause of [...RETRY_MS, 30_000, 30_000]) {
      expect(fell('hooks/bar.tsx')).toBe(pause)
      rose()
      for (let i = 1; i < CALM_TICKS; i++) calm()
    }
  } finally {
    rose()
    stand.faults = 0
  }
})

test('only the bar\'s own drawings count as its fault, and it is always tried again', () => {
  try {
    expect(fell('hooks/other.tsx')).toBeUndefined()
    expect(stand.isDown).toBe(false)
    for (const pause of [...RETRY_MS, 30_000, 30_000]) {
      expect(fell('hooks/bar.tsx')).toBe(pause)
      expect(stand.isDown).toBe(true)
      rose()
    }
  } finally {
    rose()
    stand.faults = 0
  }
})

test('one bar timeout reported for both clients spends only one retry', () => {
  try {
    expect(fell('hooks/bar.tsx')).toBe(RETRY_MS[0])
    expect(fell('hooks/side.tsx')).toBeUndefined()
    expect(stand.faults).toBe(1)
    expect(stand.isDown).toBe(true)
  } finally {
    rose()
    stand.faults = 0
  }
})

test('the shared desktop rewrite path respects both saved choices', async () => {
  let draft = 'teh page'
  const calls: unknown[] = []
  const store: Record<string, string> = {
    'master.model': 'claude-opus-5-6', 'master.effort': 'high',
    'fix.model': 'claude-sonnet-5-6', 'fix.effort': 'medium',
  }
  const engine = {
    store: { get: async (key: string) => store[key] },
    prompt: { read: async () => ({ text: draft }), fill: async ({ text }: { text: string }) => {
      draft = text
      return { isFilled: true }
    } },
    model: { complete: async (request: unknown) => {
      calls.push(request)
      return { isAnswered: true, text: calls.length === 1 ? 'The page.' : '<prompt>Improve the page.</prompt>', usage: {} }
    } },
    ui: { invalidate() {}, toast() {}, log() {} },
    session: { messages: async () => [] },
  } as unknown as Parameters<typeof rewrite>[0]
  const defaults = { fix: { model: 'haiku', effort: 'low' }, master: { model: 'haiku', effort: 'low' }, advanced: { model: 'same', effort: 'same' } }
  await rewrite(engine, 'desktop', 'fix', defaults, true)
  expect(calls[0]).toMatchObject({ model: 'claude-sonnet-5-6', effort: 'medium' })
  expect(draft).toBe('The page.')
  await rewrite(engine, 'desktop', 'master', defaults, true)
  expect(calls[1]).toMatchObject({ model: 'claude-opus-5-6', effort: 'high' })
  expect(draft).toBe('Improve the page.')
})

test('Master prompt ignores conversation entries without text', () => {
  expect(ask('draft', [{ role: 'assistant' } as never])).toBe(ask('draft', []))
})

test('Master prompt recognises a truncated keep response without misreading an example', () => {
  expect(isCut('<kept>Too little con')).toBe(true)
  expect(isCut('<prompt>Show the literal tag <kept> in the UI.</prompt>')).toBe(false)
})

test('the floating bar presses its own buttons: Fix Text, its Undo, and the fold arrow', FLOAT, async ($, on) => {
  mock.clock(on)
  const w = world(on, { draft: 'teh sky is blue', answer: () => ({ isAnswered: true, text: 'the sky is blue', usage: {} }) })
  const { ui, pieces } = await floated($)
  const press = async (id: string, from: any[] = pieces) => {
    const at = middle(from, id)
    await ui.pointer({ type: 'down', ...at, button: 'left', in: 'bar' })
    await ui.pointer({ type: 'up', ...at, button: 'left', in: 'bar' })
    await ui.advance(50)
  }
  await press('fix')
  expect(w.calls.length).toBe(1)
  expect(w.draft).toBe('the sky is blue')
  const lit = ((await ui.find({ key: 'bar' })) as any).props.props.lit
  expect(lit).toBe('fix')
  await press('undo-fix')
  expect(w.draft).toBe('teh sky is blue')
  await press('fold')
  const shut = (await ui.find({ key: 'bar' })) as any
  expect(shut.props.props.isShut).toBe(true)
  expect(await ui.find({ key: 'side' })).toBeUndefined()
  await press('fold', layout(shut.props.props))
  expect(((await ui.find({ key: 'bar' })) as any).props.props.isShut).toBe(false)
  expect(await ui.find({ key: 'side' })).not.toBeUndefined()
  await ui.unmount()
})

for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
  test(`${surface}: the frame setting is the desktop app's alone`, FLOAT, async ($, on) => {
    mock.clock(on)
    world(on)
    const ui = await $.ui.mount(bandOf(surface))
    expect(await ui.find({ type: 'Text', text: /5h/ })).not.toBeUndefined()
    await ui.unmount()
  })
}

describe('the floating bar lays itself out in cells', () => {
  const props = (columns: number, over: Record<string, unknown> = {}) => ({
    columns,
    isShut: false,
    gauges: [
      { name: 'context', shown: '100%', percent: 100, at: CONTEXT, color: RED },
      { name: '5h', shown: '100%', percent: 100, at: LIMIT, color: RED },
      { name: '7d', shown: '100%', percent: 100, at: LIMIT, color: RED },
    ],
    cache: { label: 'warm 60m', part: 1 },
    fix: { long: 'Fix Text', short: 'Fix' },
    master: { long: 'Master prompt', short: 'Master' },
    lit: null,
    update: null,
    chooser: { isOpen: false, fix: { model: 'claude-opus-5-6', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' }, advanced: { model: 'claude-fable-5-2', effort: 'medium' } },
    tone: 'dark',
    ...over,
  }) as any
  const text = (pieces: any[]) => pieces.map(one => one.label ?? `${one.gauge?.shown ?? ''}${one.word ?? ''}`).join('|')
  const end = (pieces: any[]) => Math.max(...pieces.map(one => one.x + one.width))

  test('no piece stands on another, and none passes the right edge while there is room', () => {
    for (const columns of [110, 102, 95, 83, 68]) {
      const pieces = layout(props(columns))
      pieces.forEach((one, i) => i > 0 && expect(one.x).toBeGreaterThanOrEqual(pieces[i - 1]!.x + pieces[i - 1]!.width))
      expect(end(pieces)).toBeLessThanOrEqual(columns)
    }
  })

  test('it gives up the long labels first, then the cache line, and keeps the three dividers', () => {
    // A number to each ring, "ctx", "5h" and "7d" beside theirs, and the time left under the cache line: no more words.
    const plain = text(layout(props(110)))
    expect(plain).toContain('|100% ctx|')
    expect(plain).not.toContain('context')
    expect(plain).not.toContain('cache')
    expect(plain).toContain('100% 5h')
    expect(plain).toContain('warm 60m')
    expect(plain).toContain('Master prompt')
    expect(text(layout(props(83)))).toContain('|Master')
    expect(text(layout(props(83)))).not.toContain('Master prompt')
    for (const columns of [110, 95, 83]) expect(layout(props(columns)).filter(one => one.kind === 'divider').length).toBe(3)
    // "ctx" stays as the chooser's words and the long labels go, and is given up just before the cache line.
    for (const columns of [110, 100, 95, 86]) expect(text(layout(props(columns)))).toContain('|100% ctx|')
    // Under the panel's own width the chooser's mark goes, and for two columns "ctx" has its room once more.
    for (const columns of [85, 84, 81, 68]) expect(text(layout(props(columns)))).toContain('|100%|')
    expect(layout(props(83)).map(one => one.kind)).toContain('cache')
    expect(text(layout(props(68)))).toContain('100% 5h')
    // Narrower still, the cache line goes, and its divider with it.
    expect(layout(props(68)).map(one => one.kind)).not.toContain('cache')
    expect(layout(props(68)).filter(one => one.kind === 'divider').length).toBe(2)
    // The cache piece has room for its whole label: "cache" was once cut to "cac…".
    const cache = layout(props(110)).find(one => one.kind === 'cache') as any
    expect(cache.width).toBeGreaterThan(`${cache.label}${cache.word}`.length)
  })

  test('in a narrow window whole pieces go, Master prompt last of all, and nothing is cut', () => {
    const busy = { long: 'Mastering…', short: 'Working…' }
    const update = { long: '↑ Update to 0.9.2', short: '↑ Update', isNote: false }
    for (const over of [{}, { update }, { lit: 'master' }, { lit: 'fix', update }, { master: busy }]) {
      for (let columns = 130; columns >= 24; columns -= 1) {
        const pieces = layout(props(columns, over))
        expect(pieces.some((one: any) => one.id === 'master')).toBe(true)
        expect(end(pieces)).toBeLessThanOrEqual(columns)
        pieces.forEach((one, i) => i > 0 && expect(one.x).toBeGreaterThanOrEqual(pieces[i - 1]!.x + pieces[i - 1]!.width))
      }
    }
    const ids = (columns: number, over = {}) => layout(props(columns, over)).map((one: any) => one.id ?? one.kind)
    // An Undo that can act stays when the idle one goes, and an open chooser keeps the mark that shuts it.
    expect(ids(45, { lit: 'master' })).toContain('undo-master')
    expect(ids(45, { lit: 'master' })).not.toContain('undo-fix')
    expect(ids(45)).not.toContain('chooser')
    expect(ids(45, { chooser: { ...props(45).chooser, isOpen: true } })).toContain('chooser')
  })

  test('a press lands on a button only in its own rows, and on nothing between the pieces', () => {
    const pieces = layout(props(110))
    const fix = pieces.find((one: any) => one.id === 'fix')!
    expect(hit(pieces, fix.x + 1, ROWS / 2)).toBe('fix')
    expect(hit(pieces, fix.x + 1, 0.2)).toBeUndefined()
    expect(hit(pieces, fix.x - 0.2, ROWS / 2)).toBeUndefined()
    expect(hit(pieces, BLEED + 0.8, 0.2)).toBe('fold')
    // The arrow is a thin target: the bar's left end beside it answers for it.
    expect(hit(pieces, BLEED - 0.5, 0.2)).toBe('fold')
    expect(hit(pieces, -0.1, 0.2)).toBeUndefined()
    // The readings start at the far left, right after the arrow.
    expect(pieces[1]!.kind).toBe('gauge')
    expect(pieces[1]!.x).toBeLessThan(BLEED + 2.5)
    expect(hit(pieces, 20, ROWS / 2)).toBeUndefined()
  })

  test('a ring is a gray track with the filled part going round from the top: green, then yellow, then red', () => {
    const at = (rows: any[][], x: number, y: number) => {
      let left = 0
      for (const run of rows[y]!) {
        if (x < left + run.pixels) return run.color
        left += run.pixels
      }
    }
    for (const percent of [null, 0, 12, 74, 100]) {
      const rows = ringRows(percent, LIMIT)
      expect(rows.length).toBe(RING)
      for (const runs of rows) expect(runs.reduce((sum: number, run: any) => sum + run.pixels, 0)).toBe(RING)
      // The middle and the corners are left clear, so the page shows there.
      expect(at(rows, 8, 8)).toBe(null)
      expect(at(rows, 0, 0)).toBe(null)
    }
    const empty = ringRows(0, LIMIT)
    const track = at(empty, 13, 8)
    expect(track).not.toBe(null)
    expect(at(ringRows(null, LIMIT), 13, 8)).toBe(track)
    // A quarter past the top is 25%, the bottom 50%, a quarter to 75%.
    const some = ringRows(40, LIMIT)
    expect(at(some, 13, 8)).toBe(GREEN)
    expect(at(some, 8, 13)).toBe(track)
    const most = ringRows(80, LIMIT)
    expect(at(most, 13, 8)).toBe(GREEN)
    expect(at(most, 2, 8)).toBe(YELLOW)
    const full = ringRows(100, LIMIT)
    expect(at(full, 5, 3)).toBe(RED)
    expect(at(full, 2, 8)).toBe(YELLOW)
  })

  test('the chooser says Model/Effort while there is room, and is a small mark otherwise', () => {
    const named = layout(props(125)).find(one => one.kind === 'chooser') as any
    expect(named.label).toBe('Model/Effort')
    const small = layout(props(100)).find(one => one.kind === 'chooser') as any
    expect(small.label).toBe('≡')
    // It stands just left of Fix Text's Undo.
    const kinds = layout(props(125)).map((one: any) => one.id ?? one.kind)
    expect(kinds.indexOf('chooser')).toBe(kinds.indexOf('undo-fix') - 1)
  })

  test('the panel is three thin rows: models, efforts, and Dark over Light at the right, the chosen ones marked', () => {
    const panel = chips({ isOpen: true, fix: { model: 'claude-opus-5-6', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' }, advanced: { model: 'claude-fable-5-2', effort: 'medium' } })
    expect(panel.names.map(one => one.label)).toEqual(['Fix', 'Master', 'Advanced'])
    expect(panel.chips.filter(one => one.isChosen).map(one => one.id)).toEqual(['pick:fix:model:opus', 'pick:fix:effort:low', 'pick:look:tone:dark', 'pick:master:model:fable', 'pick:master:effort:medium', 'pick:advanced:model:fable', 'pick:advanced:effort:medium'])
    const [first, second] = panel.dividers as [number, number]
    panel.names.forEach((name, i) => {
      const row = panel.chips.filter(one => one.y === name.y)
      // The bar has two looks, so the third row ends with its efforts.
      expect(row.length).toBe(i < 2 ? 10 : 9)
      row.forEach((one, at) => at > 0 && expect(one.x).toBeGreaterThanOrEqual(row[at - 1]!.x + row[at - 1]!.width))
      expect(row.at(-1)!.x + row.at(-1)!.width).toBeLessThanOrEqual(panel.width)
      expect(name.y + PANEL.row).toBeLessThanOrEqual(TALL.height)
      // One line stands between the models and the efforts, one between the efforts and the colors, clear of the chips.
      expect(first).toBeGreaterThan(row[3]!.x + row[3]!.width)
      expect(first + PANEL.line).toBeLessThan(row[4]!.x)
      expect(second).toBeGreaterThan(row[8]!.x + row[8]!.width)
      if (i === 2) return
      expect(second + PANEL.line).toBeLessThan(row[9]!.x)
      // The bar's colors end each row: Dark over Light, one under the other.
      expect(row[9]!.label).toBe(i === 0 ? 'Dark' : 'Light')
    })
    const [dark, light] = panel.chips.filter(one => one.id.startsWith('pick:look'))
    expect(dark!.x).toBe(light!.x)
    expect(dark!.width).toBe(light!.width)
    expect(chips({ isOpen: true, fix: { model: 'opus', effort: 'low' }, master: { model: 'opus', effort: 'low' }, advanced: { model: 'opus', effort: 'low' } }, 'light').chips.filter(one => one.isChosen).map(one => one.label)).toContain('Light')
    // Thin rows: three of them stay under what two used to take.
    expect(TALL.height).toBeLessThan(4.1)
    expect(TALL.height).toBeLessThanOrEqual(TALL.rows)
  })

  test('folded, only the arrow is left, with the update beside it', () => {
    expect(layout(props(BLEED + 2.5, { isShut: true })).map(one => one.kind)).toEqual(['fold'])
    const kinds = layout(props(30, { isShut: true, update: { long: '↑ Update to 0.6.0', short: '↑ Update', isNote: false } })).map(one => one.kind)
    expect(kinds).toEqual(['fold', 'button'])
  })
})

test('Fix Text uses the model its own setting names', { options: { fixModel: 'claude-opus-5-6', model: 'claude-fable-5-2' } }, async ($, on) => {
  mock.clock(on)
  const w = world(on, { draft: 'teh sky is blue', answer: () => ({ isAnswered: true, text: 'the sky is blue', usage: {} }) })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await ui.press({ key: 'fix' })
  expect(w.calls.map(one => one.model)).toEqual(['claude-opus-5-6'])
  await ui.press({ key: 'master' })
  expect(w.calls.map(one => one.model)).toEqual(['claude-opus-5-6', 'claude-fable-5-2'])
  await ui.unmount()
})

test('the chooser opens a panel above the bar, its chips set each button\'s model and effort, and it shuts again', { options: { frame: false, fixModel: 'claude-opus-5-6', model: 'claude-fable-5-2' } }, async ($, on) => {
  mock.clock(on)
  const w = world(on, { draft: 'teh sky is blue', answer: () => ({ isAnswered: true, text: 'the sky is blue', usage: {} }) })
  const { ui, pieces } = await floated($)
  const bar = async () => (await ui.find({ key: 'bar' })) as any
  const click = async (x: number, y: number) => {
    await ui.pointer({ type: 'down', x, y, button: 'left', in: 'bar' })
    await ui.pointer({ type: 'up', x, y, button: 'left', in: 'bar' })
    await ui.advance(TICK_MS * (STEPS + 3))
  }
  const at = (id: string) => middle(pieces, id)
  expect((await bar()).props.props.chooser).toEqual({ isOpen: false, fix: { model: 'claude-opus-5-6', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' }, advanced: { model: 'claude-fable-5-2', effort: 'medium' } })
  expect((await bar()).props.height).toBe(ROWS)

  // Open: the bar's region grows upward by the panel's rows, and the bar itself stays at the bottom.
  await click(at('chooser').x, at('chooser').y)
  expect((await bar()).props.props.chooser.isOpen).toBe(true)
  expect((await bar()).props.height).toBe(ROWS + LIFT)
  const grown = ((await ui.findAll({ type: 'Box', in: 'bar' })) as any[]).find(one => one.key === 'panel')
  expect(grown.props.height).toBe(TALL.height)

  // A chip is pressed where the panel shows it: over the bar's right end.
  const panel = chips((await bar()).props.props.chooser)
  const chip = async (id: string) => {
    const one = panel.chips.find(each => each.id === id)!
    await click((await bar()).props.props.columns - panel.width + one.x + one.width / 2, CARD.rows + one.y + PANEL.row / 2)
  }
  await chip('pick:fix:model:haiku')
  await chip('pick:fix:effort:high')
  await chip('pick:master:model:sonnet')
  expect((await bar()).props.props.chooser).toEqual({ isOpen: true, fix: { model: 'haiku', effort: 'high' }, master: { model: 'sonnet', effort: 'medium' }, advanced: { model: 'sonnet', effort: 'medium' } })

  // The bar's colors are chosen in the same panel, since the app does not say which look it is in.
  expect((await bar()).props.props.tone).toBe('dark')
  await chip('pick:look:tone:light')
  expect((await bar()).props.props.tone).toBe('light')
  await chip('pick:look:tone:dark')
  expect((await bar()).props.props.tone).toBe('dark')

  // The buttons are below the panel now, and use what was chosen.
  await click(at('fix').x, at('fix').y + LIFT)
  expect(w.calls.map(one => [one.model, (one as any).effort])).toEqual([['haiku', 'high']])

  // Shut: the panel shrinks step by step, then the room is given back.
  await ui.pointer({ type: 'down', ...{ x: at('chooser').x, y: at('chooser').y + LIFT }, button: 'left', in: 'bar' })
  await ui.pointer({ type: 'up', ...{ x: at('chooser').x, y: at('chooser').y + LIFT }, button: 'left', in: 'bar' })
  await ui.advance(TICK_MS * 2)
  const shrinking = ((await ui.findAll({ type: 'Box', in: 'bar' })) as any[]).find(one => one.key === 'panel')
  expect(shrinking.props.height).toBeLessThan(TALL.height)
  expect(shrinking.props.height).toBeGreaterThan(0)
  await ui.advance(TICK_MS * (STEPS + 3))
  expect((await bar()).props.props.chooser.isOpen).toBe(false)
  expect((await bar()).props.height).toBe(ROWS)
  await ui.unmount()
})

describe('each family has its versions, and each model its own reasoning levels', () => {
  const chooser = (fix: string, master = 'claude-fable-5-2') => ({ isOpen: true, fix: { model: fix, effort: 'low' }, master: { model: master, effort: 'medium' }, advanced: { model: master, effort: 'medium' } })

  test('the chooser offers a family by its name and by each version, and nothing else', () => {
    for (const one of MODELS) {
      expect(offers(one.id)).toBe(true)
      for (const each of one.versions) expect(offers(each.id)).toBe(true)
      // Newest first.
      const numbers = one.versions.map(each => Number(each.label))
      expect([...numbers].sort((a, b) => b - a)).toEqual(numbers)
    }
    expect(offers('gpt-9')).toBe(false)
    expect(offers('claude-opus-3')).toBe(false)
    expect(version('claude-opus-5-5')).toBe('5.5')
    expect(version('opus')).toBeUndefined()
  })

  test('xhigh came with the 4.7 models, and Haiku 4.5 has no levels', () => {
    expect(efforts('claude-opus-5-6')).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(efforts('opus')).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(efforts('claude-opus-4-7')).toContain('xhigh')
    expect(efforts('claude-opus-4-6')).toEqual(['low', 'medium', 'high', 'max'])
    expect(efforts('claude-sonnet-4-6')).toEqual(['low', 'medium', 'high', 'max'])
    expect(efforts('claude-haiku-4-5')).toEqual([])
    expect(efforts('haiku')).toContain('max')
  })

  test('a level the model does not take gives way to the nearest it does, and never to a higher one of two', () => {
    expect(fit('xhigh', 'claude-opus-5-6')).toBe('xhigh')
    expect(fit('xhigh', 'claude-opus-4-6')).toBe('high')
    expect(fit('max', 'claude-sonnet-4-6')).toBe('max')
    // A model with no levels is sent none, so what was chosen is kept for the next model.
    expect(fit('high', 'claude-haiku-4-5')).toBe('high')
  })

  test('the chosen family says its version, the efforts keep their place, and levels not taken are off', () => {
    const newest = chips(chooser('opus'))
    const kept = chips(chooser('claude-opus-4-6'))
    const label = (panel: typeof newest, id: string) => panel.chips.find(one => one.id === id)!.label
    expect(label(newest, 'pick:fix:model:opus')).toBe('Opus')
    expect(label(kept, 'pick:fix:model:opus')).toBe('Opus 4.6')
    expect(label(kept, 'pick:master:model:fable')).toBe('Fable 5.2')
    expect(kept.width).toBe(newest.width)
    expect(kept.dividers).toEqual(newest.dividers)
    const levels = (panel: typeof newest) => panel.chips.filter(one => one.id.startsWith('pick:fix:effort'))
    expect(levels(kept).map(one => one.x)).toEqual(levels(newest).map(one => one.x))
    expect(levels(newest).filter(one => one.isOff)).toEqual([])
    expect(levels(kept).filter(one => one.isOff).map(one => one.label)).toEqual(['xhigh'])
    const none = levels(chips(chooser('claude-haiku-4-5')))
    expect(none.every(one => one.isOff && !one.isChosen)).toBe(true)
    // No chip of a row stands on another, whichever version is named.
    for (const panel of [newest, kept, chips(chooser('claude-sonnet-5-6', 'claude-sonnet-5-6'))]) {
      for (const name of panel.names) {
        const row = panel.chips.filter(one => one.y === name.y)
        row.forEach((one, i) => i > 0 && expect(one.x).toBeGreaterThanOrEqual(row[i - 1]!.x + row[i - 1]!.width))
        expect(panel.dividers[0]).toBeGreaterThan(row[3]!.x + row[3]!.width)
      }
    }
  })

  test('a card holds Newest and each version, reaches across its chip, and stays inside the panel', () => {
    const state = chooser('claude-opus-5-6')
    const panel = chips(state)
    for (const job of JOBS) {
      for (const one of MODELS) {
        const shown = card(state, { job, family: one.name }, panel)!
        const labels = shown.chips.map(each => each.label)
        expect(labels).toEqual(['Newest', ...one.versions.map(each => each.label)])
        expect(shown.x).toBeGreaterThanOrEqual(0)
        expect(shown.x + shown.width).toBeLessThanOrEqual(panel.width)
        expect(shown.x).toBeLessThanOrEqual(shown.anchor.x)
        expect(shown.x + shown.width).toBeGreaterThanOrEqual(shown.anchor.x + shown.anchor.width)
        shown.chips.forEach((each, i) => {
          if (i > 0) expect(each.x).toBeGreaterThanOrEqual(shown.chips[i - 1]!.x + shown.chips[i - 1]!.width)
          expect(each.x).toBeGreaterThanOrEqual(shown.x)
          expect(each.x + each.width).toBeLessThanOrEqual(shown.x + shown.width)
          expect(each.y).toBeGreaterThanOrEqual(shown.y)
          expect(each.y + PANEL.row).toBeLessThanOrEqual(shown.y + shown.height)
        })
        // It stands in the row over its chip: on the panel's top edge, or on the row above its own.
        expect(shown.y + shown.height).toBeLessThanOrEqual(shown.anchor.y + 1e-9)
        expect(shown.y).toBe(job === 'fix' ? -CARD.height : Math.round((shown.anchor.y - CARD.height) * 100) / 100)
        expect(-shown.y).toBeLessThanOrEqual(CARD.rows)
      }
    }
    expect(card(state, { job: 'fix', family: 'Opus' }, panel)!.chips.filter(each => each.isChosen).map(each => each.label)).toEqual(['5.6'])
    expect(card(chooser('opus'), { job: 'fix', family: 'Opus' }, panel)!.chips.filter(each => each.isChosen).map(each => each.label)).toEqual(['Newest'])
    expect(card(state, undefined, panel)).toBeUndefined()
  })
})

test('resting on a family shows its versions, one of them is picked from the card, and the effort follows the model', { options: { frame: false, fixModel: 'claude-opus-5-6', model: 'claude-fable-5-2', effort: 'xhigh' } }, async ($, on) => {
  mock.clock(on)
  const w = world(on, { draft: 'teh sky is blue', answer: () => ({ isAnswered: true, text: 'the sky is blue', usage: {} }) })
  const { ui, pieces } = await floated($)
  const bar = async () => (await ui.find({ key: 'bar' })) as any
  const state = async () => (await bar()).props.props.chooser
  const boxes = async () => (await ui.findAll({ type: 'Box', in: 'bar' })) as any[]
  const shown = async () => (await boxes()).find(one => one.key === 'card')
  const left = async () => (await bar()).props.props.columns - chips(await state()).width
  const point = (x: number, y: number) => ({ x: Math.floor(x), y: Math.floor(y), fine: { x, y } })
  const move = async (x: number, y: number) => {
    await ui.pointer({ type: 'move', ...point(x, y), in: 'bar' })
    await ui.advance(TICK_MS)
  }
  const click = async (x: number, y: number) => {
    await ui.pointer({ type: 'down', ...point(x, y), button: 'left', in: 'bar' })
    await ui.pointer({ type: 'up', ...point(x, y), button: 'left', in: 'bar' })
    await ui.advance(TICK_MS * (STEPS + 3))
  }
  // Where a chip of the panel or of a card is, in the bar's own cells.
  const spot = async (one: { x: number; y: number; width: number }) => ({ x: (await left()) + one.x + one.width / 2, y: CARD.rows + one.y + PANEL.row / 2 })
  const chipOf = async (id: string) => chips(await state()).chips.find(one => one.id === id)!
  const over = async (id: string) => { const at = await spot(await chipOf(id)); await move(at.x, at.y) }
  const inCard = async (job: 'fix' | 'master', family: string, label: string) => {
    const now = await state()
    return spot(card(now, { job, family }, chips(now))!.chips.find(one => one.label === label)!)
  }

  await click(middle(pieces, 'chooser').x, middle(pieces, 'chooser').y)
  expect((await bar()).props.height).toBe(ROWS + LIFT)
  expect(await shown()).toBeUndefined()

  // Fix Text's row: the card stands over the panel.
  await over('pick:fix:model:opus')
  expect(await shown()).not.toBeUndefined()
  expect((await boxes()).some(one => one.key === 'lift')).toBe(true)
  const texts = async () => ((await ui.findAll({ type: 'Text', in: 'bar' })) as any[]).map(one => JSON.stringify(one))
  expect((await texts()).some(one => one.includes('Newest'))).toBe(true)
  expect((await texts()).some(one => one.includes('4.7'))).toBe(true)

  // Up from the chip onto the card, through the strip between them: the card stays, and a version is picked.
  const chip = await chipOf('pick:fix:model:opus')
  await move((await left()) + chip.x + chip.width / 2, CARD.rows + chip.y - 0.1)
  expect(await shown()).not.toBeUndefined()
  const older = await inCard('fix', 'Opus', '4.6')
  await move(older.x, older.y)
  expect(await shown()).not.toBeUndefined()
  await click(older.x, older.y)
  expect((await state()).fix).toEqual({ model: 'claude-opus-4-6', effort: 'low' })
  expect((await chipOf('pick:fix:model:opus')).label).toBe('Opus 4.6')

  // Another family's chip brings its own card; a place that is no family takes the card away.
  await over('pick:fix:model:haiku')
  expect((await texts()).some(one => one.includes('4.5'))).toBe(true)
  await over('pick:fix:effort:high')
  expect(await shown()).toBeUndefined()

  // Master prompt's row: its card stands on Fix Text's row, which is drawn again once the card goes. It covers
  // chips there, so it opens only once the pointer has rested on the family.
  await over('pick:master:model:sonnet')
  expect(await shown()).toBeUndefined()
  await ui.advance(REST_MS + TICK_MS * 2)
  expect(await shown()).not.toBeUndefined()
  expect((await boxes()).some(one => one.key === 'lift')).toBe(false)
  // Master prompt was at xhigh, which Sonnet 4.6 does not take: it comes down to high.
  const sonnet = await inCard('master', 'Sonnet', '4.6')
  await click(sonnet.x, sonnet.y)
  expect((await state()).master).toEqual({ model: 'claude-sonnet-4-6', effort: 'high' })
  // A level the model does not take is off: a press on it changes nothing.
  await over('pick:fix:effort:high')
  const off = await spot(await chipOf('pick:master:effort:xhigh'))
  expect((await chipOf('pick:master:effort:xhigh')).isOff).toBe(true)
  await click(off.x, off.y)
  expect((await state()).master.effort).toBe('high')
  const max = await spot(await chipOf('pick:master:effort:max'))
  await click(max.x, max.y)
  expect((await state()).master.effort).toBe('max')

  // The family's own chip goes back to the newest, and the levels are all there again.
  const family = await spot(await chipOf('pick:master:model:sonnet'))
  await click(family.x, family.y)
  expect((await state()).master).toEqual({ model: 'sonnet', effort: 'max' })
  expect(chips(await state()).chips.filter(one => one.isOff).map(one => one.id)).toEqual(['pick:fix:effort:xhigh'])

  // The buttons use what was picked.
  await click(middle(pieces, 'fix').x, middle(pieces, 'fix').y + LIFT)
  expect(w.calls.map(one => [one.model, (one as any).effort])).toEqual([['claude-opus-4-6', 'low']])

  // Leaving the bar takes the card away.
  await over('pick:fix:model:opus')
  expect(await shown()).not.toBeUndefined()
  await ui.pointer({ type: 'leave', x: 0, y: 0, in: 'bar' })
  await ui.advance(TICK_MS)
  expect(await shown()).toBeUndefined()
  await ui.unmount()
})

test('the frameless bar stands on the dark page unless the look is set to light', { options: { frame: false, look: 'light' } }, async ($, on) => {
  mock.clock(on)
  world(on)
  const { ui, bar } = await floated($)
  expect(bar.props.props.tone).toBe('light')
  const grounds = ((await ui.findAll({ type: 'Box', in: 'bar' })) as any[]).map(one => one.props?.backgroundColor)
  expect(grounds).toContain(PALETTES.light.page)
  expect(grounds).not.toContain(PALETTES.dark.page)
  // A ring's edge is smoothed toward the page it stands on, so a light ring holds no dark pixel.
  const pixels = ringRows(40, LIMIT, 'light').flat().map(run => run.color).filter(color => color !== null) as string[]
  const dark = pixels.filter(color => Number.parseInt(color.slice(1, 3), 16) < 0x30 && Number.parseInt(color.slice(3, 5), 16) < 0x30)
  expect(dark).toEqual([])
  await ui.unmount()
})

test('with no look set the frameless bar is dark', FLOAT, async ($, on) => {
  mock.clock(on)
  world(on)
  const { ui, bar } = await floated($)
  expect(bar.props.props.tone).toBe('dark')
  await ui.unmount()
})
