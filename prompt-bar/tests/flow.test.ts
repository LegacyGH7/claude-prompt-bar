// How the bar's buttons work together and over time: stopping a rewrite, Undo, Side chat, commands, messages from the
// phone, what the bar says, and its look for a new release. Each rule is tried from both sides: the bad case is kept
// out, and the ordinary case beside it still works.
import { expect, mock, test } from 'claude-code/testing'

import { changed } from '../hooks/fix'
import { SYSTEM } from '../hooks/master'
import { pieces, register, rewrite } from '../hooks/register'
import { check } from '../hooks/update'

const DAY = 86_400_000
const ROOT = 'C:\\Users\\someone\\.claude\\plugins\\cache\\market\\prompt-bar\\0.9.5'
const FOLD = '[...Truncated text #1 +0 lines...]'
const good = { isAnswered: true, text: 'Improve this page.', usage: {} }
const DEFAULTS = { fix: { model: 'claude-opus-5-6', effort: 'low' }, master: { model: 'claude-fable-5-2', effort: 'medium' }, advanced: { model: 'same', effort: 'same' } }
const aborted = { isAnswered: false, reason: 'aborted', usage: {} }

type Timer = { at: number; run: Function; every?: number; isDead?: boolean }

// Stands for the engine, with a clock the test moves and a box the test can make behave like the app's.
function bar(options: Record<string, unknown> = {}, saved: Record<string, unknown> = {}) {
  const events: Record<string, Function> = {}
  const on = (name: string, ...args: any[]) => { events[args[0]?.component ?? name] = args.at(-1) }
  register(on as any, { updates: false, ...options } as any)
  const w = {
    now: DAY * 10, draft: 'improve page', store: { 'master.mode': 'standard', ...saved } as Record<string, unknown>,
    calls: [] as any[], signals: [] as (AbortSignal | undefined)[], toasts: [] as string[], logs: [] as string[],
    fills: 0, reads: 0, usageReads: 0, draws: 0, asked: 0,
    usage: {} as any, release: 'v0.9.5', isOffline: false, status: 200, timers: [] as Timer[],
    answer: (async (): Promise<any> => good) as (request: any, options: any) => Promise<any>,
    // What the box does with a text: the app may take marks out, or fold a long one.
    lands: (text: string) => text,
    fill: undefined as undefined | ((text: string) => Promise<any>),
    runs: async (_args: string[]): Promise<any> => { throw new Error('no program') },
  }
  const timer = (every: boolean) => (ms: number, run: Function) => {
    const one: Timer = { at: w.now + ms, run, every: every ? ms : undefined }
    w.timers.push(one)
    return { cancel() { one.isDead = true } }
  }
  const $: any = {
    plugin: { name: 'prompt-bar', root: ROOT },
    env: { get: async () => undefined },
    clock: {
      now: async () => w.now, after: timer(false), every: timer(true),
      // Ends when its time has come, or at once with a refusal when it is called off.
      sleep: (ms: number, options?: { signal?: AbortSignal }) => new Promise<void>((resolve, reject) => {
        const one = timer(false)(ms, resolve)
        options?.signal?.addEventListener('abort', () => { one.cancel(); reject(new Error('called off')) })
      }),
    },
    ui: {
      log: (text: string) => w.logs.push(text), toast: (text: string) => w.toasts.push(text), invalidate: () => w.draws++,
      resolve: () => ({ Box: 'Box', Button: 'Button', Text: 'Text', Svg: 'Svg', Client: 'Client' }),
    },
    prompt: {
      read: async () => ({ text: w.draft }),
      fill: async ({ text }: { text: string }) => {
        if (w.fill) return w.fill(text)
        w.fills++
        w.draft = w.lands(text)
        return { isFilled: true, text: w.draft }
      },
    },
    model: { complete: async (request: any, options: any) => {
      w.calls.push(request)
      w.signals.push(options?.signal)
      const reply = await w.answer(request, options)
      // Master prompt answers inside its tag; a test that is not about that writes the text alone.
      return request.system === SYSTEM && typeof reply?.text === 'string' && reply.text && !reply.text.includes('<') ? { ...reply, text: '<prompt>' + reply.text + '</prompt>' } : reply
    } },
    store: {
      get: async (key: string) => { w.reads++; return w.store[key] },
      set: async (key: string, value: unknown) => { w.store[key] = value },
      delete: async (key: string) => { delete w.store[key] },
    },
    session: { messages: async () => [], usage: async () => { w.usageReads++; return w.usage } },
    fs: { read: async () => JSON.stringify({ name: 'prompt-bar', version: '0.9.5' }) },
    http: { fetch: async () => {
      w.asked++
      if (w.isOffline) throw new Error('offline')
      return { ok: w.status === 200, status: w.status, text: JSON.stringify({ tag_name: w.release }) }
    } },
    process: { run: async (args: string[]) => w.runs(args) },
    command: { run: async () => undefined },
  }
  const fire = (key: string, e: object = {}) => events[key]!($, { surface: 'desktop', ...e }, () => null)
  const tap = (name: string) => fire('ui.message', { element: 'bar', data: { press: name } })
  // The next press comes a second after this one is done: `tap` is the same without the pause, for a double click.
  const press = async (name: string) => { await tap(name); w.now += 1000 }
  const sidePress = () => fire('ui.message', { element: 'side', data: 'press' })
  const send = (kind?: string) => fire('prompt.submit', kind === undefined ? {} : { origin: { kind } })
  const above = (columns = 100, surface = 'desktop') => fire('AbovePrompt', { surface, props: { bodyColumns: columns, hasSurvey: false } })
  const beside = () => fire('BesidePrompt', { props: { maxColumns: 14, floatRows: 14, floatColumns: 100 } })
  const floating = async () => {
    await above()
    const tree = JSON.stringify(await beside())
    const found = /"props":(\{"columns".*?"tone":"(?:dark|light)"\})/.exec(tree)
    return found ? JSON.parse(found[1]!) : undefined
  }
  // Runs the timers that fall due, in order, as the clock moves on.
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
  // A request that waits: until the test lets it go, or until the bar cancels it.
  const held = () => {
    let release!: (reply: any) => void
    let entered!: () => void
    const isIn = new Promise<void>(resolve => { entered = resolve })
    w.answer = (_request, options) => new Promise(resolve => {
      release = resolve
      options?.signal?.addEventListener('abort', () => resolve(aborted))
      entered()
    })
    return { isIn, release: (reply: any = good) => release(reply) }
  }
  fire('session.start')
  return { w, $, fire, tap, press, sidePress, send, above, beside, floating, advance, held }
}

const FLOAT = { frame: false }

// --- A running rewrite never locks the bar -------------------------------------------------------------------------

test('sending the message stops the rewrite at once: the request is cancelled and both buttons work on the next draft', async () => {
  const { w, press, send, held } = bar(FLOAT)
  const slow = held()
  const first = press('master')
  await slow.isIn
  await send('composer')
  expect(w.signals[0]?.aborted).toBe(true)
  expect(w.toasts.at(-1)).toBe('Master prompt stopped: you sent the message.')
  // The next draft, while the old request has not even come back yet.
  w.draft = 'teh next draft'
  w.answer = async () => ({ isAnswered: true, text: 'The next draft.', usage: {} })
  await press('fix')
  expect(w.calls.length).toBe(2)
  expect(w.draft).toBe('The next draft.')
  await first
  expect(w.draft).toBe('The next draft.')
  expect(w.fills).toBe(1)
  expect(w.toasts.join(' ')).not.toContain('still working')
})

test('a request the app cannot cancel is ignored when it answers after the message was sent, and frees nothing it does not own', async () => {
  const { w, press, send } = bar(FLOAT)
  let release!: (reply: any) => void
  let entered!: () => void
  const isIn = new Promise<void>(resolve => { entered = resolve })
  // No ear for the signal: this one answers whatever the bar does.
  w.answer = () => new Promise(resolve => { release = resolve; entered() })
  const first = press('master')
  await isIn
  await send()
  w.draft = 'improve page'
  let second!: (reply: any) => void
  let secondIn!: () => void
  const isSecondIn = new Promise<void>(resolve => { secondIn = resolve })
  w.answer = () => new Promise(resolve => { second = resolve; secondIn() })
  const next = press('fix')
  await isSecondIn
  // The old answer arrives while the new rewrite runs: nothing lands, and the new one stays locked in.
  release(good)
  await first
  expect(w.fills).toBe(0)
  expect(w.draft).toBe('improve page')
  await press('master')
  expect(w.calls.length).toBe(2)
  expect(w.toasts.at(-1)).toContain('Fix Text is still working')
  second({ isAnswered: true, text: 'Improve the page.', usage: {} })
  await next
  expect(w.draft).toBe('Improve the page.')
})

test('the working button stops its own rewrite; a double click does not, and the other button says how', async () => {
  const { w, press, held, floating, above, advance } = bar(FLOAT)
  const slow = held()
  const first = press('master')
  await slow.isIn
  // It reads as the way to stop, on the frameless bar and on the framed one.
  expect((await floating()).master).toEqual({ long: '■ Stop', short: '■ Stop' })
  expect((await floating()).fix).toEqual({ long: 'Fix Text', short: 'Fix' })
  // The second click of a double click is no wish to stop.
  await press('master')
  expect(w.signals[0]?.aborted).toBe(false)
  expect(w.toasts).toEqual([])
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Fix Text is still working. Wait for it, or press ■ Stop on it.'.replace('Fix Text', 'Master prompt'))
  expect(w.calls.length).toBe(1)
  await advance(1_000)
  await press('master')
  expect(w.signals[0]?.aborted).toBe(true)
  expect(w.toasts.at(-1)).toBe('Master prompt stopped. Your draft is unchanged.')
  expect(w.draft).toBe('improve page')
  expect((await floating()).master).toEqual({ long: 'Master prompt', short: 'Master' })
  await first
  // No "timed out" for a stop the person asked for.
  expect([...w.toasts, ...w.logs].join(' ')).not.toContain('timed out')
  // Both buttons work again at once.
  w.answer = async () => good
  await press('fix')
  expect(w.draft).toBe(good.text)
  void above
})

test('the framed bar names the working button as the way to stop it, in every width', async () => {
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile']) {
    const { press, held, above } = bar()
    const slow = held()
    const first = press('fix')
    await slow.isIn
    expect(JSON.stringify(await above(120, surface))).toContain('"label":"■ Stop"')
    expect(JSON.stringify(await above(120, surface))).toContain('"label":"Master prompt"')
    slow.release()
    await first
    expect(JSON.stringify(await above(120, surface))).toContain('"label":"Fix Text"')
  }
})

test('/clear cancels a running request and says nothing about it', async () => {
  const { w, press, fire, held } = bar(FLOAT)
  const slow = held()
  const first = press('master')
  await slow.isIn
  await fire('session.end', { reason: 'clear' })
  expect(w.signals[0]?.aborted).toBe(true)
  await first
  expect(w.toasts).toEqual([])
  expect(w.logs).toEqual([])
  expect(w.fills).toBe(0)
})

test('a cleared box ends the rewrite of the draft that was in it; a box that still holds text does not', async () => {
  const { w, press, fire, held } = bar(FLOAT)
  let slow = held()
  let first = press('master')
  await slow.isIn
  // A clear with a key typed since: the box is not empty, the rewrite goes on.
  await fire('prompt.change', { text: 'improve page', cursor: 0, origin: { kind: 'clear' } })
  expect(w.signals[0]?.aborted).toBe(false)
  slow.release()
  await first
  expect(w.draft).toBe(good.text)

  w.draft = 'another draft'
  slow = held()
  first = press('master')
  await slow.isIn
  w.draft = ''
  await fire('prompt.change', { text: '', cursor: 0, origin: { kind: 'clear' } })
  await first
  expect(w.signals[1]?.aborted).toBe(true)
  expect(w.toasts.at(-1)).toBe('Master prompt stopped: the draft it was working on is gone.')
  expect(w.draft).toBe('')
  // The rewrite before it can no longer be undone: its text is gone from the box.
  await press('undo-master')
  expect(w.draft).toBe('')
})

test('a rewrite that finishes after the person edited the draft never goes over the newer text, and is shown in the chat', async () => {
  const { w, press, held } = bar(FLOAT)
  const slow = held()
  const first = press('master')
  await slow.isIn
  w.draft = 'improve page, and the footer too'
  slow.release()
  await first
  expect(w.draft).toBe('improve page, and the footer too')
  expect(w.toasts.at(-1)).toBe('You changed the draft meanwhile, so it was left alone. The new text is in the chat.')
  expect(w.logs.join('\n')).toContain(good.text)
})

// --- What the bar says when something fails ------------------------------------------------------------------------

test('a time-out and an error are whole sentences, with advice that fits the button', async () => {
  const { w, press } = bar()
  w.answer = async () => aborted
  await press('fix')
  // Fix Text runs at the lowest level already: there is nothing lower to choose.
  expect(w.toasts.at(-1)).toBe('Fix Text timed out. Press it again, or choose a quicker model. Your draft is unchanged.')
  await press('master')
  expect(w.toasts.at(-1)).toBe('Master prompt timed out. A lower reasoning level is quicker. Your draft is unchanged.')
  w.answer = async () => ({ isAnswered: false, reason: 'api-error', status: 429 })
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Fix Text failed (429): Usage or rate limit reached. Wait for the limit to reset. Your draft is unchanged.')
  w.answer = async () => ({ isAnswered: false, reason: 'empty-reply' })
  await press('master')
  expect(w.toasts.at(-1)).toBe('Master prompt got nothing back from the model. Press it again. Your draft is unchanged.')
  w.answer = async () => ({ isAnswered: false, reason: 'api-error' })
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Fix Text failed. Check the connection and model settings. Your draft is unchanged.')
  w.answer = async () => { throw new Error('private') }
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Fix Text could not finish. Check the connection, then press it again. Your draft is unchanged.')
  // Every one of them is in the chat too, and the draft never moved.
  expect(w.logs.length).toBe(6)
  expect(w.draft).toBe('improve page')
  expect(w.fills).toBe(0)
})

test('the notice that Fix Text changed something quotes one short line, never a whole code block', async () => {
  const { w, press } = bar()
  const block = '```\n' + Array.from({ length: 40 }, (_, i) => `const value${i} = compute(${i}) // keep`).join('\n') + '\n```'
  w.draft = `pls fix teh bug in this\n${block}`
  w.answer = async () => ({ isAnswered: true, text: `Please fix the bug in this:\n${block.replace('value7 =', 'value7  =')}`, usage: {} })
  await press('fix')
  expect(w.fills).toBe(0)
  expect(w.toasts.at(-1)).toBe('It changed the code block starting "const value0 = compute(0) // keep", so your draft was left as it is. The new text is in the chat.')
  // A long single line is cut, with a mark that it was.
  const link = 'https://example.com/' + 'a'.repeat(200)
  w.draft = `open ${link} and chekc it`
  w.answer = async () => ({ isAnswered: true, text: 'Open the link and check it.', usage: {} })
  await press('fix')
  const said = w.toasts.at(-1)!
  expect(said.startsWith('It changed "https://example.com/aaaa')).toBe(true)
  expect(said).toContain('…", so your draft was left as it is.')
  expect(said.length).toBeLessThan(160)
  // A short one is quoted whole, as before.
  w.draft = 'open src/ui/menu.ts and chekc it'
  w.answer = async () => ({ isAnswered: true, text: 'Open the menu and check it.', usage: {} })
  await press('fix')
  expect(w.toasts.at(-1)).toContain('It changed "src/ui/menu.ts", so your draft was left as it is.')
})

test('"left your draft as it is" ends its reason with one full stop, whatever the model wrote', async () => {
  const { w, press } = bar()
  for (const [reply, reason] of [['<kept>It only says yes</kept>', 'It only says yes'], ['<kept>It only says yes.</kept>', 'It only says yes'], ['<kept></kept>', 'there is nothing in it to deepen'], ['<kept>Nothing to do here!</kept>', 'Nothing to do here']] as const) {
    w.draft += ' yes' // another draft each time: a second press on the same one asks for a rewrite anyway
    const typed = w.draft
    w.answer = async () => ({ isAnswered: true, text: reply, usage: {} })
    await press('master')
    expect(w.toasts.at(-1)).toBe(`Master prompt left your draft as it is: ${reason}. Press it again to rewrite it anyway.`)
    expect(w.logs.at(-1)).toBe(`Master prompt did not rewrite your draft: ${reason}. Press Master prompt again to rewrite it anyway, or add what you want done.`)
    await press('undo-master')
    expect(w.draft).toBe(typed)
  }
})

test('a question back to the person keeps its question mark, and says where the answer goes', async () => {
  const { w, press } = bar(FLOAT, { 'master.mode': 'advanced' })
  for (const [draft, reply, asked] of [
    ['make it better', 'Which page or feature should be made better?', 'Which page or feature should be made better?'],
    ['make it nicer', ' Which one?! ', 'Which one?'],
    ['حسنه من فضلك', 'أي صفحة تريد تحسينها؟', 'أي صفحة تريد تحسينها؟'],
  ] as const) {
    w.draft = draft
    w.answer = async () => ({ isAnswered: true, text: `<kept>${reply}</kept>`, usage: {} })
    await press('master')
    expect(w.toasts.at(-1)).toBe(`Advanced prompt left your draft as it is: ${asked} Add the answer to your draft, or press it again to rewrite it anyway.`)
    expect(w.logs.at(-1)).toBe(`Advanced prompt did not rewrite your draft: ${asked} Add the answer to your draft, or press Advanced prompt again to rewrite it anyway.`)
  }
})

test('a model that Claude Code refuses is named as the reason, with where to choose another; other failures read as before', async () => {
  for (const [options, where] of [[FLOAT, 'Model/Effort'], [{}, 'the plugin settings']] as const) {
    const { w, press } = bar(options)
    w.answer = async () => { throw new Error('model "claude-opus-5-6" is not in this organization\'s allowlist') }
    await press('fix')
    expect(w.toasts.at(-1)).toBe(`Fix Text could not use Opus 5.6: Claude Code refused the request. Your organization may not allow this model. Choose another in ${where}. Your draft is unchanged.`)
    // Without Model/Effort the chat says how to open the settings.
    if (where === 'Model/Effort') expect(w.logs.at(-1)).toBe(w.toasts.at(-1))
    else expect(w.logs.at(-1)).toBe(`${w.toasts.at(-1)} To change the model, type /plugin configure prompt-bar@prompt-bar-share in Claude Code in a terminal, or /plugins in VS Code. Then start a new chat.`)
    await press('master')
    expect(w.toasts.at(-1)).toContain('Master prompt could not use Fable 5.2: ')
    // Its own words can hold anything: they are never shown.
    expect([...w.toasts, ...w.logs].join(' ')).not.toContain('allowlist')
    expect(w.draft).toBe('improve page')
    w.answer = async () => { throw new Error('socket closed') }
    await press('master')
    expect(w.toasts.at(-1)).toBe('Master prompt could not finish. Check the connection, then press it again. Your draft is unchanged.')
    w.answer = async () => good
    await press('master')
    expect(w.draft).toBe(good.text)
  }
})

test('a reason in a script the draft does not use is not shown, and one in the draft\'s own script is', async () => {
  const { w, press } = bar(FLOAT)
  for (const [draft, reason, isShown] of [
    ['yes please', 'المسودة رد قصير', false], ['ok thanks', '下書きは返事です', false], ['نعم من فضلك', 'المسودة رد قصير', true],
    ['はい、お願いします', '返事だけです', true], ['да, спасибо', 'It is a short reply', true],
  ] as const) {
    w.draft = draft
    w.answer = async () => ({ isAnswered: true, text: `<kept>${reason}</kept>`, usage: {} })
    await press('master')
    expect(w.toasts.at(-1)).toBe(`Master prompt left your draft as it is${isShown ? `: ${reason}` : ''}. Press it again to rewrite it anyway.`)
    expect(w.logs.at(-1)!.includes(reason)).toBe(isShown)
  }
})

test('a second press asks for the rewrite anyway, also after an answer that could not be used', async () => {
  for (const first of ['Which page do you mean?', '<kept>It is a reply</kept>', '<prompt></prompt>', '<prompt>improve page</prompt>']) {
    const { w, press } = bar(FLOAT)
    w.answer = async () => ({ isAnswered: true, text: first.includes('<') ? first : `<x>${first}`, usage: {} })
    await press('master')
    expect(w.calls[0].prompt ?? JSON.stringify(w.calls[0])).not.toContain('The person pressed again.')
    w.answer = async () => good
    await press('master')
    expect(w.calls[1].prompt ?? JSON.stringify(w.calls[1])).toContain('The person pressed again.')
    expect(w.draft).toBe(good.text)
  }
  // A changed draft is a first press again, and so is one after an answer that was only too long.
  const { w, press } = bar(FLOAT)
  w.answer = async () => ({ isAnswered: true, text: '<kept>It is a reply</kept>', usage: {} })
  await press('master')
  w.draft = 'improve page two'
  await press('master')
  expect(JSON.stringify(w.calls[1])).not.toContain('The person pressed again.')
})

test('when the press that insists brings nothing either, the bar does not ask for a third', async () => {
  for (const reply of ['<kept>It is a reply</kept>', '<prompt>improve page</prompt>']) {
    const { w, press } = bar(FLOAT)
    w.answer = async () => ({ isAnswered: true, text: reply, usage: {} })
    await press('master')
    expect(w.toasts.at(-1)).toContain('Press it again to rewrite it anyway.')
    await press('master')
    expect(w.toasts.at(-1)).toBe('There is nothing here to rewrite. Add what you want done.')
    expect(w.logs.at(-1)).toBe('Master prompt did not rewrite your draft: there is nothing in it to rewrite. Add what you want done.')
    expect(w.draft).toBe('improve page')
  }
})

test('Fix Text says why it left the draft alone, and points at a "no" it took for a slip', async () => {
  const { w, press } = bar(FLOAT)
  const fix = async (draft: string, text: string) => {
    w.draft = draft
    w.answer = async () => ({ isAnswered: true, text, usage: {} })
    await press('fix')
    return w.toasts.at(-1)!
  }
  for (const [draft, text, why] of [
    ['whats teh best way to sort a list', 'What\'s the best way to sort a list? Use the built-in sort, which is fast and stable on every list you will meet here.', 'It added words of its own'],
    ['fix teh menu and check the footer on the phone and the tablet', 'Fix the menu.', 'It left part of your draft out'],
    ['اصلح القائمه من فضلك', 'Please fix the menu.', 'It came back in another language'],
    ['dont touch teh login page', 'Touch the login page.', 'It lost a "no" or a "don\'t"'],
  ] as const) {
    const said = await fix(draft, text)
    expect(said).toContain('so your draft was left as it is.')
    expect(said).toContain(why)
    expect(w.draft).toBe(draft)
  }
  // What the newer checks find has words of its own as well.
  for (const [draft, text, kind, why] of [
    ['make sure teh menu runs on phones', 'Make sure the menu doesn\'t run on phones.', 'forbids', 'It added a "no" or a "don\'t" that you did not write'],
    ['make teh text white on black', 'Make the text black on white.', 'swapped', 'It put another word or number in place of one that matters'],
    ['only fix teh footer', 'Fix the footer.', 'weakened', 'It lost or added a word like "only", "must" or "maybe"'],
    ['can you make teh button bigger', 'Make the button bigger.', 'unasked', 'It made an order of a question, or a question of an order'],
  ] as const) {
    expect(changed(draft, text)).toBe(kind)
    expect(await fix(draft, text)).toBe(`${why}, so your draft was left as it is. The new text is in the chat.`)
    expect(w.draft).toBe(draft)
  }
  expect(await fix('the menu is no open on phones, pls fix teh css', 'The menu is now open on phones, please fix the CSS.')).toBe('Text fixed. It took a "no" for a slip of another word: check that. Read it, then send.')
  // A notice is gone in seconds, so the warning is in the chat as well.
  expect(w.logs.some(line => /took a "no" for a slip/.test(line))).toBe(true)
  expect(await fix('there is no menu on teh page', 'There is no menu on the page.')).toBe('Text fixed. Read it, then send.')
  expect(await fix('There is no menu.', 'There is no menu.')).toBe('No changes made.')
})

test('a part of the draft named in a notice never ends in half an emoji', async () => {
  const { w, press } = bar(FLOAT)
  const code = `\`${'a'.repeat(58)}🍕bcdefgh\``
  w.draft = `pls run ${code} once`
  w.answer = async () => ({ isAnswered: true, text: 'Please run it once.', usage: {} })
  await press('fix')
  expect(w.toasts.at(-1)).toContain('…')
  expect(/[\ud800-\udbff](?![\udc00-\udfff])/.test(w.toasts.at(-1)!)).toBe(false)
})

test('a long rewrite shown in the chat goes in as pieces the chat shows whole: nothing of it is cut', async () => {
  const sentence = 'Please make the page load faster on a slow phone. '
  const long = sentence.repeat(450).trim() // about 22,000 characters, one paragraph
  for (const surface of ['desktop', 'terminal'] as const) {
    const { w, $, held } = bar()
    w.draft = 'Please make teh page load faster on a slow phone. '.repeat(450).trim()
    const slow = held()
    // As the framed bar's own button presses it, so the surface is the one the press came from.
    const first = rewrite($, surface, 'fix', DEFAULTS, false)
    await slow.isIn
    w.draft += ' and one more thing'
    slow.release({ isAnswered: true, text: long, usage: {} })
    await first
    const most = surface === 'terminal' ? 2000 : 10_000
    expect(w.logs.length).toBeGreaterThan(2)
    expect(w.logs.every(entry => entry.length <= most)).toBe(true)
    const shown = w.logs.map(entry => entry.replace(/^\(\d+\/\d+\) /, '')).join(' ').replace(/\s+/g, ' ')
    expect(shown).toContain(long)
    if (surface === 'desktop') expect(w.logs[0]!.startsWith(`(1/${w.logs.length}) Fix Text: You changed the draft meanwhile`)).toBe(true)
  }
})

test('a text is cut after a word or a line, never inside a character, and a short one is left whole', () => {
  expect(pieces('short', 10)).toEqual(['short'])
  expect(pieces('', 10)).toEqual([''])
  expect(pieces('one two three four five', 10)).toEqual(['one two', 'three', 'four five'])
  expect(pieces('a'.repeat(25), 10)).toEqual(['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)])
  const faces = '😀'.repeat(8)
  expect(pieces(faces, 5).join('')).toBe(faces)
  expect(pieces(faces, 5).every(piece => !/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(piece))).toBe(true)
  const text = Array.from({ length: 300 }, (_, i) => `line ${i} of the text`).join('\n')
  expect(pieces(text, 500).every(piece => piece.length <= 500)).toBe(true)
  expect(pieces(text, 500).join('\n')).toBe(text)
})

// --- Undo ----------------------------------------------------------------------------------------------------------

test('a double press on Undo gives the draft back once and reports no failure', async () => {
  const { w, press } = bar(FLOAT)
  await press('fix')
  expect(w.draft).toBe(good.text)
  await Promise.all([press('undo-fix'), press('undo-fix')])
  expect(w.draft).toBe('improve page')
  expect(w.toasts.filter(text => text.includes('did not take'))).toEqual([])
  // Two rewrites, two quick presses of the upper Undo: one step back, not two.
  w.toasts.length = 0
  await press('fix')
  w.answer = async () => ({ isAnswered: true, text: 'Make this page better.', usage: {} })
  await press('master')
  await Promise.all([press('undo-master'), press('undo-master')])
  expect(w.draft).toBe(good.text)
  expect(w.toasts.filter(text => text.includes('did not take'))).toEqual([])
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
})

test('a box that really refuses the draft is still said, so the person can try again', async () => {
  const { w, press } = bar(FLOAT)
  await press('fix')
  w.fill = async () => ({ isFilled: false, refusal: 'dialog' })
  await press('undo-fix')
  expect(w.toasts.at(-1)).toBe('The prompt box did not take your draft back. Try again.')
  w.fill = undefined
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
})

test('marks the box draws as nothing do not stop Undo; a real edit still does, and Undo works again once it is taken back', async () => {
  const { w, press, floating, fire } = bar(FLOAT)
  // The box takes a text without its zero-width and direction marks.
  w.lands = text => text.replace(/[\u200b-\u200f\u2060]/g, '')
  w.draft = 'please improve\u200b teh page'
  w.answer = async () => ({ isAnswered: true, text: 'Please improve\u200b the\u200f page.', usage: {} })
  await press('fix')
  expect(w.draft).toBe('Please improve the page.')
  expect((await floating()).lit).toBe('fix')
  await press('undo-fix')
  expect(w.draft).toBe('please improve teh page')

  await press('fix')
  expect(w.calls.length).toBe(1) // the same answer, not asked again
  w.draft = 'Please improve the page. And the footer.'
  await press('undo-fix')
  expect(w.draft).toBe('Please improve the page. And the footer.')
  expect(w.toasts.at(-1)).toBe('You edited the rewrite, so Undo left your newer text alone. Take the edit back and Undo works again.')
  // It could only refuse, so it stops looking as if it could act.
  expect((await floating()).lit).toBe(null)
  // The edit is taken back by hand: the dark Undo still gives the draft back.
  w.draft = 'Please improve the page.'
  await press('undo-fix')
  expect(w.draft).toBe('please improve teh page')
})

test('an edit taken back with the app\'s own undo lights Undo up again', async () => {
  const { w, press, floating, fire } = bar(FLOAT)
  await press('fix')
  w.draft = good.text + ' More.'
  await press('undo-fix')
  expect((await floating()).lit).toBe(null)
  w.draft = good.text
  await fire('prompt.change', { text: w.draft, cursor: 0, origin: { kind: 'undo' } })
  expect((await floating()).lit).toBe('fix')
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
})

test('an Undo that can never act again is not left lit under a newer rewrite', async () => {
  const { w, press, floating } = bar(FLOAT)
  await press('fix') // improve page -> Improve this page.
  w.draft = 'Improve this page. Also the header.'
  w.answer = async () => ({ isAnswered: true, text: 'Rework this page and its header.', usage: {} })
  await press('master')
  expect((await floating()).lit).toBe('master')
  await press('undo-master')
  expect(w.draft).toBe('Improve this page. Also the header.')
  // Fix Text's rewrite was edited before Master prompt ran: its Undo could only refuse.
  expect((await floating()).lit).toBe(null)

  // Without an edit between them, both steps stay: one press each.
  const next = bar(FLOAT)
  await next.press('fix')
  next.w.answer = async () => ({ isAnswered: true, text: 'Rework this page.', usage: {} })
  await next.press('master')
  await next.press('undo-master')
  expect((await next.floating()).lit).toBe('fix')
  await next.press('undo-fix')
  expect(next.w.draft).toBe('improve page')
})

test('Undo works after a rewrite so long that the terminal folds its middle away, and not once that text was edited', async () => {
  const { w, press } = bar(FLOAT)
  const long = Array.from({ length: 900 }, (_, i) => `${i + 1}. Check item ${i + 1}.`).join('\n') // over 10,000 characters
  expect(long.length).toBeGreaterThan(10_000)
  // The app takes the whole text and then shows its two ends around a mark.
  w.fill = async text => {
    w.fills++
    w.draft = text.length > 10_000 ? text.slice(0, 500) + FOLD + text.slice(-500) : text
    return { isFilled: true, text }
  }
  w.draft = 'check all 900 items'
  w.answer = async () => ({ isAnswered: true, text: long, usage: {} })
  await press('master')
  expect(w.draft).toContain(FOLD)
  await press('undo-master')
  expect(w.draft).toBe('check all 900 items')
  expect(w.toasts.join(' ')).not.toContain('You edited')

  await press('master')
  w.draft = w.draft.replace('1. Check item 1.', '1. Skip item 1.')
  await press('undo-master')
  expect(w.draft).toContain('Skip item 1.')
  expect(w.toasts.at(-1)).toContain('You edited the rewrite')
})

test('where the app says how it left the bar\'s text, Undo goes by that', async () => {
  const { w, press, fire } = bar(FLOAT)
  // Another plugin's hand on the way in: the box holds something the bar did not write, and fill does not say what.
  w.fill = async text => {
    w.fills++
    w.draft = text === 'improve page' ? text : `${text} [checked]`
    await fire('prompt.change', { text: w.draft, cursor: 0, origin: { kind: 'plugin', name: 'prompt-bar' } })
    return { isFilled: true, text: '' }
  }
  await press('fix')
  expect(w.draft).toBe('Improve this page. [checked]')
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
  // Another plugin's own writing is not the bar's: it counts as an edit.
  await press('fix')
  w.draft = 'something else entirely'
  await fire('prompt.change', { text: w.draft, cursor: 0, origin: { kind: 'plugin', name: 'other' } })
  await press('undo-fix')
  expect(w.draft).toBe('something else entirely')
})

test('a box that fails after the answer came loses neither the rewrite nor the draft', async () => {
  const { w, press } = bar(FLOAT)
  // The text goes in, and then the app throws.
  w.fill = async text => { w.draft = text; throw new Error('app went away') }
  await press('master')
  expect(w.draft).toBe(good.text)
  expect(w.logs.join('\n')).toContain(good.text)
  w.fill = undefined
  await press('undo-master')
  expect(w.draft).toBe('improve page')

  // It throws before anything went in: the rewrite is in the chat, the draft is as it was.
  const next = bar(FLOAT)
  next.w.fill = async () => { throw new Error('app went away') }
  await next.press('master')
  expect(next.w.draft).toBe('improve page')
  expect(next.w.logs.join('\n')).toContain(good.text)
  expect(next.w.toasts.at(-1)).toBe('The prompt box did not take it. The new text is in the chat.')
})

test('Undo and Side chat pressed while a rewrite runs say why nothing happened', async () => {
  const { w, press, sidePress, held } = bar(FLOAT)
  await press('fix')
  const slow = held()
  const running = press('master')
  await slow.isIn
  await press('undo-fix')
  expect(w.toasts.at(-1)).toBe('Master prompt is still working. Undo works once it is done.')
  await sidePress()
  expect(w.toasts.at(-1)).toBe('Master prompt is still working. Ctrl+; (Cmd+; on a Mac) opens a side chat meanwhile.')
  expect(w.draft).toBe(good.text)
  // An Undo with nothing to undo stays silent: it is drawn dark.
  const before = w.toasts.length
  await press('undo-master')
  expect(w.toasts.length).toBe(before)
  slow.release({ isAnswered: true, text: 'Rework this page.', usage: {} })
  await running
  expect(w.draft).toBe('Rework this page.')
})

// --- A press too many ----------------------------------------------------------------------------------------------

test('a double click on Stop, or a Stop that comes just after the answer, starts nothing; a later press does', async () => {
  for (const job of ['fix', 'master'] as const) {
    const { w, tap, advance, held } = bar(FLOAT)
    const slow = held()
    const first = tap(job)
    await slow.isIn
    await advance(1_000)
    await tap(job)
    expect(w.toasts.at(-1)).toContain('stopped. Your draft is unchanged.')
    w.answer = async () => good
    await advance(200)
    await tap(job)
    await first
    expect(w.calls.length).toBe(1)
    expect(w.draft).toBe('improve page')
    // Later it is a wish again. Its answer lands, and the Stop that was on its way finds the button waiting.
    await advance(1_000)
    await tap(job)
    expect(w.draft).toBe(good.text)
    await advance(150)
    await tap(job)
    expect(w.calls.length).toBe(2)
    expect(w.draft).toBe(good.text)
    await advance(1_000)
    await tap(job)
    expect(w.calls.length).toBe(3)
  }
})

test('a Stop that comes just after the bar left the draft alone or failed is no order to rewrite it anyway', async () => {
  for (const reply of [{ isAnswered: true, text: '<kept>It is a reply</kept>', usage: {} }, aborted]) {
    const { w, tap, advance } = bar(FLOAT)
    w.answer = async () => reply
    await tap('master')
    await advance(150)
    await tap('master')
    expect(w.calls.length).toBe(1)
    await advance(1_000)
    await tap('master')
    expect(w.calls.length).toBe(2)
  }
})

test('a double click on Fix Text that puts the kept answer back asks the model nothing', async () => {
  const { w, press, tap, advance } = bar(FLOAT)
  await press('fix')
  await press('undo-fix')
  await tap('fix')
  await advance(200)
  await tap('fix')
  expect(w.calls.length).toBe(1)
  expect(w.draft).toBe(good.text)
  expect(w.toasts.at(-1)).toContain('Text fixed again')
})

test('the other button, and the same one on the next message, answer at once', async () => {
  const { w, tap, send } = bar(FLOAT)
  await tap('fix')
  await tap('master')
  expect(w.calls.length).toBe(2)
  await send('composer')
  w.draft = 'improve page two'
  await tap('master')
  expect(w.calls.length).toBe(3)
  // A clock set back meanwhile holds nothing up.
  w.now -= DAY
  await tap('master')
  expect(w.calls.length).toBe(4)
})

test('a double click on Undo takes back one rewrite; a later press takes back the next', async () => {
  const { w, press, tap, advance } = bar(FLOAT)
  await press('master')
  w.answer = async () => ({ isAnswered: true, text: 'Improve this page on phones too.', usage: {} })
  await press('master')
  expect(w.draft).toBe('Improve this page on phones too.')
  await tap('undo-master')
  await advance(150)
  await tap('undo-master')
  expect(w.draft).toBe(good.text)
  await advance(1_000)
  await tap('undo-master')
  expect(w.draft).toBe('improve page')
})

// --- Long drafts ---------------------------------------------------------------------------------------------------

test('a draft the terminal hands over with its middle folded away is refused in plain words, and no request is sent', async () => {
  const { w, press } = bar()
  const folded = 'pls make teh page faster. '.repeat(20) + FOLD + 'pls make teh page faster. '.repeat(20)
  w.draft = folded
  await press('fix')
  expect(w.toasts.at(-1)).toBe('This draft is too long for Fix Text to read whole, so it was left as it is. No request sent.')
  await press('master')
  expect(w.toasts.at(-1)).toBe('This draft is too long for Master prompt to read whole, so it was left as it is. No request sent.')
  expect(w.calls.length).toBe(0)
  expect(w.draft).toBe(folded)
  // A long draft the box hands over whole is worked on whole, and a pasted-text chip is no fold.
  w.draft = 'pls make teh page faster. '.repeat(350).trim()
  w.answer = async request => ({ isAnswered: true, text: 'Please make the page faster. '.repeat(350).trim(), usage: {}, request })
  await press('fix')
  expect(w.calls.length).toBe(1)
  expect(w.calls[0].prompt).toContain(w.calls[0].prompt.match(/pls make teh page faster\./g)!.length === 350 ? 'pls' : 'never')
  expect(w.draft.startsWith('Please make the page faster.')).toBe(true)
  w.draft = 'sumarise [Pasted text #1 +29 lines] pls'
  w.answer = async () => ({ isAnswered: true, text: 'Summarise [Pasted text #1 +29 lines], please.', usage: {} })
  await press('fix')
  expect(w.draft).toBe('Summarise [Pasted text #1 +29 lines], please.')
})

// --- Commands and Side chat ----------------------------------------------------------------------------------------

test('in the terminal\'s shell mode the box holds a command: every button leaves it alone', async () => {
  const { w, press, sidePress, fire } = bar()
  w.draft = 'git stattus'
  await fire('PromptHint', { surface: 'terminal', props: { isShellMode: true, isDraft: true, isWorking: false } })
  await press('fix')
  expect(w.toasts.at(-1)).toBe('That is a command, so Fix Text left it as it is.')
  await press('master')
  expect(w.toasts.at(-1)).toBe('That is a command, so Master prompt left it as it is.')
  await sidePress()
  expect(w.toasts.at(-1)).toBe('That is a command, so Side chat left it as it is.')
  expect(w.calls.length).toBe(0)
  expect(w.draft).toBe('git stattus')
  // Out of shell mode the same words are a draft again. Another surface's hint line says nothing about the terminal.
  await fire('PromptHint', { surface: 'desktop', props: { isShellMode: true, isDraft: true, isWorking: false } })
  await fire('PromptHint', { surface: 'terminal', props: { isDraft: true, isWorking: false } })
  w.answer = async () => ({ isAnswered: true, text: 'Git status.', usage: {} })
  await press('fix')
  expect(w.draft).toBe('Git status.')
})

test('every slash command is a command, whatever its name; a path or a file at the start of a draft is not', async () => {
  const { w, press, sidePress } = bar()
  for (const text of ['/plugins', '/plugins install x', '/plugin', '/script', '/engine', '/my-plugin:do-it now', '/x', '!ls', '! git status']) {
    w.draft = text
    await press('fix')
    await press('master')
    await sidePress()
    expect(w.draft).toBe(text)
  }
  expect(w.calls.length).toBe(0)
  for (const text of ['/Game/Maps/Cafe looks dark', '/Plugins/Water/Content is missing', '/readme.md is out of date', '/usr/local/bin is not on the path']) {
    w.draft = text
    w.answer = async () => ({ isAnswered: true, text: text + ' Fix it.', usage: {} })
    await press('master')
    expect(w.draft).toBe(text + ' Fix it.')
  }
  expect(w.calls.length).toBe(4)
})

test('after Side chat the other buttons work on the draft behind /btw and leave /btw in front', async () => {
  const { w, press, sidePress } = bar(FLOAT)
  w.draft = 'why is teh sky blue'
  await sidePress()
  expect(w.draft).toBe('/btw why is teh sky blue')
  w.answer = async () => ({ isAnswered: true, text: 'Why is the sky blue?', usage: {} })
  await press('fix')
  expect(w.calls[0].prompt).toContain('<draft>\nwhy is teh sky blue\n</draft>')
  expect(w.calls[0].prompt).not.toContain('/btw')
  expect(w.draft).toBe('/btw Why is the sky blue?')
  await press('undo-fix')
  expect(w.draft).toBe('/btw why is teh sky blue')
  w.answer = async () => ({ isAnswered: true, text: 'Explain why the sky is blue.', usage: {} })
  await press('master')
  expect(w.draft).toBe('/btw Explain why the sky is blue.')
  // /btw with nothing behind it, and /btw with a command behind it.
  w.draft = '/btw '
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Type your question after /btw first, then press Fix Text.')
  w.draft = '/btw /compact'
  await press('master')
  expect(w.toasts.at(-1)).toBe('That is a command, so Master prompt left it as it is.')
  expect(w.calls.length).toBe(2)
})

test('the bar\'s own /btw is no edit: Undo gives the draft back with Side chat still on, or still off', async () => {
  const { w, press, sidePress, advance } = bar(FLOAT)
  w.draft = 'teh page is broken'
  w.answer = async () => ({ isAnswered: true, text: 'The page is broken.', usage: {} })
  await press('fix')
  await sidePress()
  expect(w.draft).toBe('/btw The page is broken.')
  await press('undo-fix')
  expect(w.draft).toBe('/btw teh page is broken')
  expect(w.toasts.join(' ')).not.toContain('You edited')
  // The other way round: fixed behind /btw, Side chat taken off, then Undo.
  await press('fix')
  expect(w.draft).toBe('/btw The page is broken.')
  await advance(1_000)
  await sidePress()
  expect(w.draft).toBe('The page is broken.')
  await press('undo-fix')
  expect(w.draft).toBe('teh page is broken')
  // A real edit behind /btw is still an edit.
  await press('fix')
  await sidePress()
  w.draft = '/btw The page is broken. And slow.'
  await press('undo-fix')
  expect(w.draft).toBe('/btw The page is broken. And slow.')
  expect(w.toasts.at(-1)).toContain('You edited the rewrite')
})

test('two quick presses on Side chat keep /btw, in whichever order the app handles them; a later press takes it off and says so', async () => {
  // Both at once.
  const both = bar()
  await Promise.all([both.sidePress(), both.sidePress()])
  expect(both.w.draft).toBe('/btw improve page')
  expect(both.w.toasts).toEqual(['Press Enter: your text opens in a side chat.'])
  // One after the other, as a double click.
  const { w, sidePress, advance } = bar()
  await sidePress()
  await advance(150)
  await sidePress()
  expect(w.draft).toBe('/btw improve page')
  expect(w.toasts).toEqual(['Press Enter: your text opens in a side chat.'])
  // A press of its own takes /btw off, and the last word on screen says where Enter now goes.
  await advance(1_000)
  await sidePress()
  expect(w.draft).toBe('improve page')
  expect(w.toasts.at(-1)).toBe('Side chat is off: Enter sends this to the main chat.')
  await sidePress()
  expect(w.draft).toBe('/btw improve page')
})

// --- A message from the phone --------------------------------------------------------------------------------------

test('a message from the phone leaves the draft in this box, its running rewrite and its Undo alone', async () => {
  const { w, press, send, held, advance, floating } = bar(FLOAT)
  await press('fix')
  expect(w.draft).toBe(good.text)
  w.draft = 'second draft here'
  const slow = held()
  const running = press('master')
  await slow.isIn
  await send('bridge')
  await advance(5_000)
  expect(w.signals[1]?.aborted).toBe(false)
  slow.release({ isAnswered: true, text: 'A better second draft.', usage: {} })
  await running
  expect(w.draft).toBe('A better second draft.')
  expect(w.toasts.join(' ')).not.toContain('stopped')
  await send('bridge')
  await advance(5_000)
  expect((await floating()).lit).toBe('master')
  await press('undo-master')
  expect(w.draft).toBe('second draft here')
})

test('where a message that came that way did take the draft out of the box, its rewrite and its Undo end', async () => {
  const { w, press, send, held, advance, floating } = bar(FLOAT)
  await press('fix')
  const slow = held()
  const running = press('master')
  await slow.isIn
  // The app sent the draft itself and stamped it as coming over the bridge: the box is empty a moment later.
  await send('bridge')
  w.draft = ''
  await advance(1_000)
  await running
  expect(w.signals[1]?.aborted).toBe(true)
  expect(w.toasts.at(-1)).toBe('Master prompt stopped: the draft it was working on is gone.')
  expect((await floating()).lit).toBe(null)
  w.draft = good.text
  await press('undo-fix')
  expect(w.draft).toBe(good.text)
})

test('the person\'s own Enter ends Undo; a background task\'s message does not', async () => {
  const { w, press, send, floating } = bar(FLOAT)
  await press('fix')
  await send('task-notification')
  expect((await floating()).lit).toBe('fix')
  await send('composer')
  expect((await floating()).lit).toBe(null)
  await press('undo-fix')
  expect(w.draft).toBe(good.text)
})

// --- Paying once ---------------------------------------------------------------------------------------------------

test('Fix Text, Undo, Fix Text on the same draft asks the model once; a changed draft or model is asked afresh', async () => {
  const { w, press, send } = bar(FLOAT)
  await press('fix')
  await press('undo-fix')
  await press('fix')
  expect(w.calls.length).toBe(1)
  expect(w.draft).toBe(good.text)
  expect(w.toasts.at(-1)).toBe('Text fixed again, the same as before. Read it, then send.')
  // And it can be undone like any other.
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
  // The draft changed since: that is a new question.
  w.draft = 'improve page and footer'
  w.answer = async () => ({ isAnswered: true, text: 'Improve the page and the footer.', usage: {} })
  await press('fix')
  expect(w.calls.length).toBe(2)
  // Another model: a new question too.
  await press('undo-fix')
  await press('pick:fix:model:haiku')
  await press('fix')
  expect(w.calls.length).toBe(3)
  // After the message was sent nothing is kept.
  await press('undo-fix')
  await send('composer')
  w.draft = 'improve page and footer'
  await press('fix')
  expect(w.calls.length).toBe(4)
})

test('Master prompt pressed again after Undo is a new attempt: its answers differ from press to press', async () => {
  const { w, press } = bar(FLOAT)
  await press('master')
  await press('undo-master')
  await press('master')
  expect(w.calls.length).toBe(2)
})

// --- Settings ------------------------------------------------------------------------------------------------------

test('a model changed in the plugin options takes effect over an older choice in Model/Effort; an unchanged option does not', async () => {
  const store = { 'master.model': 'claude-fable-5-2', 'master.effort': 'high' } // chosen in the panel, before this version kept what it was chosen over
  const first = bar({ frame: false, model: 'claude-opus-5-6', effort: 'medium' }, store)
  await first.press('master')
  expect([first.w.calls[0].model, first.w.calls[0].effort]).toEqual(['claude-fable-5-2', 'high'])
  expect(first.w.store['master.over']).toBe('claude-opus-5-6|medium')

  // The next chat, options as they were: the panel's choice still goes first.
  const same = bar({ frame: false, model: 'claude-opus-5-6', effort: 'medium' }, first.w.store)
  await same.press('master')
  expect([same.w.calls[0].model, same.w.calls[0].effort]).toEqual(['claude-fable-5-2', 'high'])

  // The person sets another model and level in the plugin options: that is their newer word.
  const changed = bar({ frame: false, model: 'haiku', effort: 'low' }, first.w.store)
  await changed.press('master')
  expect(changed.w.calls[0].model).toBe('haiku')
  expect(changed.w.store['master.model']).toBe(undefined)
  expect(changed.w.store['master.effort']).toBe(undefined)
  // A choice made in the panel after that goes first again.
  await changed.press('pick:master:model:sonnet')
  changed.w.draft = 'improve page'
  await changed.press('master')
  expect(changed.w.calls[1].model).toBe('sonnet')
  expect(changed.w.store['master.over']).toBe('haiku|low')

  // Only the level option changed: the chosen model stays, the level follows the option.
  const level = bar({ frame: false, model: 'claude-opus-5-6', effort: 'low' }, { 'master.model': 'claude-fable-5-2', 'master.effort': 'high', 'master.over': 'claude-opus-5-6|medium' })
  await level.press('master')
  expect([level.w.calls[0].model, level.w.calls[0].effort]).toEqual(['claude-fable-5-2', 'low'])
})

const used = (one: ReturnType<typeof bar>, at: number) => [one.w.calls[at].model, one.w.calls[at].effort]

test('Advanced goes with Master prompt until it has a choice of its own, and then keeps to it', async () => {
  const one = bar(FLOAT, { 'master.mode': 'advanced', 'master.model': 'sonnet', 'master.effort': 'high' })
  await one.press('master')
  expect(used(one, 0)).toEqual(['sonnet', 'high'])
  // Master prompt changes: Advanced, untouched, goes along.
  await one.press('pick:master:model:opus')
  one.w.draft = 'improve page'
  await one.press('master')
  expect(used(one, 1)).toEqual(['opus', 'high'])
  expect(one.w.store['advanced.model']).toBe(undefined)
  // A level of its own makes the row its own, with the model it stood on.
  await one.press('pick:advanced:effort:max')
  await one.press('pick:master:model:haiku')
  await one.press('pick:master:effort:low')
  one.w.draft = 'improve page'
  await one.press('master')
  expect(used(one, 2)).toEqual(['opus', 'max'])
  expect(one.w.store['advanced.over']).toBe('same|same')
  // Standard still uses Master prompt's row.
  one.w.draft = 'improve page'
  await one.press('mode:standard')
  expect(used(one, 3)).toEqual(['haiku', 'low'])
  // A model of its own, and the next chat remembers it.
  await one.press('pick:advanced:model:claude-fable-5-2')
  const next = bar(FLOAT, one.w.store)
  await next.press('mode:advanced')
  expect(used(next, 0)).toEqual(['claude-fable-5-2', 'max'])
  // Fix Text is nobody's follower.
  next.w.draft = 'improve page'
  next.w.answer = async () => good
  await next.press('fix')
  expect(used(next, 1)).toEqual(['claude-opus-5-6', 'low'])
})

test('Advanced has options of its own: "same" is Master prompt\'s, a changed one wins over the panel', async () => {
  const own = bar({ frame: false, model: 'haiku', effort: 'low', advancedModel: 'opus' }, { 'master.mode': 'advanced' })
  await own.press('master')
  expect(used(own, 0)).toEqual(['opus', 'low'])
  await own.press('pick:advanced:model:sonnet')
  const changed = bar({ frame: false, model: 'haiku', effort: 'low', advancedModel: 'fable', advancedEffort: 'high' }, own.w.store)
  await changed.press('master')
  expect(used(changed, 0)).toEqual(['fable', 'high'])
  expect(changed.w.store['advanced.model']).toBe(undefined)
  // One that is not offered sends nothing.
  const wrong = bar({ frame: false, advancedModel: 'claude-retired-0' }, { 'master.mode': 'advanced' })
  await wrong.press('master')
  expect(wrong.w.calls.length).toBe(0)
  expect(wrong.w.toasts.at(-1)).toStartWith('Advanced prompt paused')
})

test('the framed bar and the terminal take Advanced\'s model from its options, and Master prompt\'s where they say "same"', async () => {
  const cases = [
    [{ model: 'haiku', effort: 'low' }, ['haiku', 'low']],
    [{ model: 'haiku', effort: 'low', advancedModel: 'opus', advancedEffort: 'high' }, ['opus', 'high']],
    [{ model: 'haiku', effort: 'low', advancedEffort: 'max' }, ['haiku', 'max']],
  ] as const
  for (const [set, want] of cases) {
    for (const surface of ['desktop', 'terminal'] as const) for (const mode of ['advanced', 'standard'] as const) {
      const { w, $ } = bar(set)
      const defaults = { ...DEFAULTS, master: { model: set.model, effort: set.effort }, advanced: { model: (set as any).advancedModel ?? 'same', effort: (set as any).advancedEffort ?? 'same' } }
      await rewrite($, surface, 'master', defaults, false, mode)
      expect(w.calls.map(one => [one.model, one.effort])).toEqual([mode === 'advanced' ? want : ['haiku', 'low']] as any)
    }
  }
})

test('a first level for Advanced that cannot be saved leaves the row with Master prompt', async () => {
  const one = bar(FLOAT, { 'master.mode': 'advanced', 'master.model': 'sonnet' })
  await one.press('master')
  const set = one.$.store.set
  one.$.store.set = async (key: string, value: unknown) => { if (key === 'advanced.effort') throw new Error('full'); return set(key, value) }
  await one.press('pick:advanced:effort:max')
  one.$.store.set = set
  expect(one.w.store['advanced.model']).toBe(undefined)
  await one.press('pick:master:model:opus')
  one.w.draft = 'improve page'
  await one.press('master')
  expect(used(one, 1)[0]).toBe('opus')
})

test('a first pick for Advanced never keeps an empty model or level that Master prompt was left with', async () => {
  // Master prompt's saved model is gone. A level for Advanced alone keeps nothing, and says what to do.
  const gone = bar(FLOAT, { 'master.mode': 'advanced', 'master.model': 'claude-retired-0', 'master.over': 'claude-fable-5-2|medium' })
  await gone.press('pick:advanced:effort:low')
  expect(Object.keys(gone.w.store).filter(key => key.startsWith('advanced'))).toEqual([])
  expect(gone.w.toasts.at(-1)).toBe('Choose a model in this row first, then its level.')
  await gone.press('pick:master:model:opus')
  await gone.press('master')
  expect(used(gone, 0)[0]).toBe('opus')
  // The level option is no level: a model for Advanced comes with one that is.
  const odd = bar({ ...FLOAT, effort: 'Medium' }, { 'master.mode': 'advanced' })
  await odd.press('pick:advanced:model:opus')
  await odd.press('master')
  expect(used(odd, 0)).toEqual(['opus', 'medium'])
})

test('"same" is the level Master prompt really uses, with the frame and without', async () => {
  const set = { model: 'claude-opus-4-6', effort: 'xhigh', advancedModel: 'opus' }
  const free = bar({ ...FLOAT, ...set }, { 'master.mode': 'advanced' })
  await free.press('master')
  const framed = bar(set)
  await rewrite(framed.$, 'desktop', 'master', { ...DEFAULTS, master: { model: set.model, effort: set.effort }, advanced: { model: 'opus', effort: 'same' } }, false, 'advanced')
  expect([used(free, 0), used(framed, 0)]).toEqual([['opus', 'high'], ['opus', 'high']])
})

test('a pick for Advanced that is only half saved is put back whole, whichever part the store refused', async () => {
  for (const before of [{}, { 'advanced.model': 'sonnet', 'advanced.effort': 'low', 'advanced.over': 'same|same' }] as Record<string, string>[]) {
    for (const pick of ['effort:max', 'model:haiku']) for (const part of ['model', 'effort', 'over']) {
      const one = bar(FLOAT, { 'master.mode': 'advanced', 'master.model': 'opus', ...before })
      const set = one.$.store.set
      let isRefused = false
      one.$.store.set = async (key: string, value: unknown) => {
        if (key === 'advanced.' + part && !isRefused) { isRefused = true; throw new Error('full') }
        return set(key, value)
      }
      await one.press('pick:advanced:' + pick)
      if (!isRefused) continue // a level for a row that has its model leaves the model alone
      const left = Object.fromEntries(Object.entries(one.w.store).filter(([key]) => key.startsWith('advanced')))
      expect([pick, part, left]).toEqual([pick, part, before])
      expect(one.w.toasts.at(-1)).toStartWith('Could not save all')
    }
  }
})

test('after a changed option both rows show the same model at the first drawing, on a slow store too', async () => {
  for (const [read, write] of [[1, 1], [3, 1], [8, 2], [2, 5]] as const) {
    const one = bar({ ...FLOAT, model: 'claude-fable-5-2', effort: 'max' }, { 'master.mode': 'advanced', 'master.model': 'claude-haiku-5-5', 'master.effort': 'low', 'master.over': 'haiku|low' })
    // Reads are free, writes stand in line, and each takes some turns.
    const { get, set, delete: drop } = one.$.store
    const turns = async (n: number) => { for (let i = 0; i < n * 4; i++) await Promise.resolve() }
    let line: Promise<unknown> = Promise.resolve()
    const queue = (run: () => Promise<unknown>) => (line = line.then(() => turns(write)).then(run))
    one.$.store.get = async (key: string) => { await turns(read); return get(key) }
    one.$.store.set = (key: string, value: unknown) => queue(() => set(key, value))
    one.$.store.delete = (key: string) => queue(() => drop(key))
    const find = (node: any): any => {
      if (node === null || typeof node !== 'object') return undefined
      if (node.chooser?.advanced !== undefined) return node.chooser
      for (const each of Object.values(node)) { const got = find(each); if (got !== undefined) return got }
    }
    await one.above()
    const picks = find(await one.beside())
    expect([read, write, picks.master, picks.advanced]).toEqual([read, write, { model: 'claude-fable-5-2', effort: 'max' }, { model: 'claude-fable-5-2', effort: 'max' }])
  }
})

test('a model and a level pressed at once are both kept, in either order and on a slow store', async () => {
  for (const row of ['fix', 'master', 'advanced']) for (const order of [['model:sonnet', 'effort:max'], ['effort:max', 'model:sonnet']]) for (const gap of [0, 1, 3, 9]) {
    const one = bar({ ...FLOAT, fixModel: 'opus', model: 'opus', effort: 'high' }, { 'master.mode': 'advanced' })
    await one.above()
    const { get, set } = one.$.store
    const turns = async (n: number) => { for (let i = 0; i < n; i++) await Promise.resolve() }
    one.$.store.get = async (key: string) => { await turns(5); return get(key) }
    one.$.store.set = async (key: string, value: unknown) => { await turns(5); return set(key, value) }
    const first = one.tap(`pick:${row}:${order[0]}`)
    await turns(gap)
    await Promise.all([first, one.tap(`pick:${row}:${order[1]}`)])
    expect([row, order, gap, one.w.store[row + '.model'], one.w.store[row + '.effort'], one.w.toasts]).toEqual([row, order, gap, 'sonnet', 'max', []])
  }
  // One that stores nothing lets the next one through.
  const odd = bar(FLOAT)
  await odd.tap('pick:fix:model:nothing')
  await odd.tap('pick:fix:model:sonnet')
  expect(odd.w.store['fix.model']).toBe('sonnet')
})

test('a chat still open with the old option does not wipe a model picked in a newer chat', async () => {
  const old = bar({ frame: false, model: 'claude-fable-5-2', effort: 'medium' }, {})
  await old.press('master')
  // Meanwhile the option was changed, and a newer chat picked a model over the new one.
  Object.assign(old.w.store, { 'master.model': 'sonnet', 'master.effort': 'medium', 'master.over': 'claude-opus-5-6|medium' })
  await old.advance(61_000)
  old.w.draft = 'improve page'
  await old.press('master')
  expect(old.w.calls.length).toBe(2)
  expect(old.w.store['master.model']).toBe('sonnet')
  expect(old.w.store['master.over']).toBe('claude-opus-5-6|medium')
})

test('a level pressed in a chat with the old option keeps the model that chat shows', async () => {
  const old = bar({ frame: false, model: 'claude-fable-5-2', effort: 'medium' }, {})
  await old.press('master')
  Object.assign(old.w.store, { 'master.model': 'sonnet', 'master.effort': 'medium', 'master.over': 'claude-opus-5-6|medium' })
  await old.advance(61_000)
  await old.press('pick:master:effort:high')
  old.w.draft = 'improve page'
  await old.press('master')
  expect([old.w.calls[1].model, old.w.calls[1].effort]).toEqual(['claude-fable-5-2', 'high'])
})

test('a level pressed before the bar has seen another chat\'s new model is not stored for that model', async () => {
  const one = bar({ frame: false }, { 'master.model': 'claude-fable-5-2', 'master.effort': 'medium' })
  await one.press('master')
  const before = one.w.store['master.over']
  Object.assign(one.w.store, { 'master.model': 'sonnet', 'master.effort': 'medium', 'master.over': before })
  await one.press('pick:master:effort:high')
  expect([one.w.store['master.model'], one.w.store['master.effort']]).toEqual(['sonnet', 'medium'])
  // The bar has read the store again: now the same press counts.
  await one.press('pick:master:effort:high')
  expect([one.w.store['master.model'], one.w.store['master.effort']]).toEqual(['sonnet', 'high'])
})

test('a saved model the bar no longer offers sends nothing, and says where to choose one', async () => {
  const { w, press } = bar({ frame: false }, { 'fix.model': 'claude-retired-0', 'fix.over': 'claude-opus-5-6|low' })
  await press('fix')
  expect(w.calls.length).toBe(0)
  expect(w.toasts.at(-1)).toBe('Fix Text paused: the saved model or level is not one it offers. Choose one in Model/Effort, or change it in the plugin settings. No request sent.')
  expect(w.logs.at(-1)).toBe(w.toasts.at(-1))
})

// --- Redraws -------------------------------------------------------------------------------------------------------

test('a redraw asks the store nothing after the first; a press that saves, and a minute gone by, read it again', async () => {
  for (const options of [FLOAT, {}]) {
    const { w, above, beside, press, advance, fire } = bar(options)
    const draw = async () => { await above(); await beside() }
    await draw()
    expect(w.reads).toBeGreaterThan(0)
    const first = w.reads
    for (let i = 0; i < 20; i++) await draw()
    expect(w.reads).toBe(first)
    expect(w.usageReads).toBeGreaterThan(5)
    // A change made in another chat shows within the minute.
    w.store.shut = true
    await advance(61_000)
    const usage = w.usageReads
    await draw()
    expect(w.reads).toBeGreaterThan(first)
    // Folded to its arrow the bar shows no reading and asks for none.
    await draw()
    await draw()
    expect(w.usageReads).toBeLessThanOrEqual(usage + 1)
    // The bar's own press is seen at once.
    if (options !== FLOAT) continue
    const folded = w.reads
    await press('fold')
    expect(w.store.shut).toBe(false)
    await draw()
    expect(w.reads).toBeGreaterThan(folded)
    expect(w.usageReads).toBeGreaterThan(usage + 1)
    void fire
  }
})

// --- Rings ---------------------------------------------------------------------------------------------------------

const names = async (app: ReturnType<typeof bar>) => ((await app.floating()).gauges as { name: string; shown: string }[]).map(one => `${one.name} ${one.shown}`)

test('an account with no limits loses the two empty rings once an answer has come; a subscription keeps its rings', async () => {
  const key = bar(FLOAT)
  key.w.usage = { context: { tokens: 0, window: 200_000, percent: 0 }, rateLimits: [] }
  // Before the first answer nobody knows yet: nothing jumps at the start.
  expect(await names(key)).toEqual(['context 0%', '5h –', '7d –'])
  key.w.usage = { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [] }
  expect(await names(key)).toEqual(['context 12%'])
  expect(JSON.stringify(await bar().above(120, 'terminal'))).toContain('5h')

  const plan = bar(FLOAT)
  plan.w.usage = { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [{ kind: 'five_hour', percentUsed: 40 }, { kind: 'seven_day', percentUsed: 10 }] }
  expect(await names(plan)).toEqual(['context 12%', '5h 40%', '7d 10%'])
  // It is remembered: the next chat of this account shows the rings before their first reading, and after one without any.
  expect(plan.w.store.limits).toBe('yes')
  const later = bar(FLOAT, plan.w.store)
  later.w.usage = { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [] }
  expect(await names(later)).toEqual(['context 12%', '5h –', '7d –'])
})

test('a gateway\'s spending limit has a ring of its own, and the bar never shows more than three rings', async () => {
  const gateway = bar(FLOAT)
  gateway.w.usage = { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [{ kind: 'spend_limit', percentUsed: 140 }] }
  expect(await names(gateway)).toEqual(['context 12%', '$ 100%'])
  const framed = bar()
  framed.w.usage = gateway.w.usage
  const drawn = JSON.stringify(await framed.above(120, 'terminal'))
  expect(drawn).toContain('spend')
  expect(drawn).not.toContain('7d')

  const all = bar(FLOAT)
  all.w.usage = { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [{ kind: 'five_hour', percentUsed: 40 }, { kind: 'seven_day', percentUsed: 10 }, { kind: 'spend_limit', percentUsed: 90 }] }
  expect(await names(all)).toEqual(['context 12%', '5h 40%', '$ 90%'])
})

// --- A surface this copy has never heard of ------------------------------------------------------------------------

test('an unknown surface gets a bar with every button instead of none', async () => {
  const { w, $, above } = bar()
  const drawn = JSON.stringify(await above(100, 'jetbrains'))
  expect(drawn).toContain('"label":"Fix Text"')
  expect(drawn).toContain('"label":"Master prompt"')
  expect(drawn).toContain('"key":"undo-fix"')
  expect(drawn).toContain('"key":"fold"')
  await rewrite($, 'jetbrains' as any, 'fix', DEFAULTS, false)
  expect(w.draft).toBe(good.text)
  expect(JSON.stringify(await above(30, 'jetbrains'))).toContain('"label":"Fix"')
  // The four it knows are drawn as before.
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile']) expect(JSON.stringify(await above(120, surface))).toContain('"label":"Fix Text"')
})

// --- The chooser ---------------------------------------------------------------------------------------------------

test('the Model/Effort panel shuts when the message is sent, and stays open for a message that is not the person\'s', async () => {
  const { press, send, floating } = bar(FLOAT)
  await press('chooser')
  expect((await floating()).chooser.isOpen).toBe(true)
  await send('task-notification')
  expect((await floating()).chooser.isOpen).toBe(true)
  await send('composer')
  expect((await floating()).chooser.isOpen).toBe(false)
})

// --- Releases ------------------------------------------------------------------------------------------------------

test('a window left open for days looks for a release again, and GitHub is still asked once a day at most', async () => {
  const { w, floating, advance } = bar({ frame: false, updates: true })
  await advance(5_000)
  expect(w.asked).toBe(1)
  expect((await floating()).update).toBe(null)
  w.release = 'v0.9.6'
  await advance(3 * DAY)
  expect((await floating()).update?.long).toBe('↑ Update to 0.9.6')
  expect(w.asked).toBeGreaterThan(1)
  expect(w.asked).toBeLessThanOrEqual(4)
})

test('a /clear or a resume in the first seconds does not cancel the look for a release; leaving the session does', async () => {
  for (const reason of ['clear', 'resume']) {
    const { w, fire, floating, advance } = bar({ frame: false, updates: true })
    w.release = 'v0.9.6'
    await advance(1_000)
    await fire('session.end', { reason })
    await advance(10_000)
    expect(w.asked).toBe(1)
    expect((await floating()).update?.long).toBe('↑ Update to 0.9.6')
  }
  const gone = bar({ frame: false, updates: true })
  await gone.advance(1_000)
  await gone.fire('session.end', { reason: 'exit' })
  await gone.advance(DAY)
  expect(gone.w.asked).toBe(0)
  // Switched off, it never looks, whatever happens.
  const off = bar({ frame: false, updates: false })
  await off.fire('session.end', { reason: 'clear' })
  await off.advance(3 * DAY)
  expect(off.w.asked).toBe(0)
})

test('a daily refresh that fails does not forget a release the bar already knew; a failed answer is never kept', async () => {
  const known = bar({}, { release: { at: DAY * 8, tag: 'v0.9.6' } })
  known.w.status = 403 // what GitHub answers an address that asked too often
  expect(await check(known.$)).toBe('0.9.6')
  expect(known.w.store.release).toEqual({ at: DAY * 8, tag: 'v0.9.6' })
  known.w.isOffline = true
  expect(await check(known.$)).toBe('0.9.6')
  // Asked again the next time, and a newer answer replaces what was known.
  known.w.isOffline = false
  known.w.status = 200
  known.w.release = 'v0.9.7'
  expect(await check(known.$)).toBe('0.9.7')
  // With nothing known a failure still shows nothing, and what was known but is not newer shows nothing either.
  const empty = bar()
  empty.w.status = 500
  expect(await check(empty.$)).toBe(undefined)
  expect(empty.w.store.release).toBe(undefined)
  const old = bar({}, { release: { at: DAY * 8, tag: 'v0.9.5' } })
  old.w.isOffline = true
  expect(await check(old.$)).toBe(undefined)
})

test('a store that cannot be written does not hide a release that was just read', async () => {
  const { w, $ } = bar()
  w.release = 'v0.9.6'
  $.store.set = async () => { throw new Error('disk full') }
  expect(await check($)).toBe('0.9.6')
})

// What `claude plugin list --json` and the update answer, for a copy installed from a marketplace.
function installing(app: ReturnType<typeof bar>, to: string) {
  let version = '0.9.5'
  app.w.runs = async args => {
    if (args[0]!.toLowerCase().includes('powershell') || args[0] === '/bin/sh') return { exitCode: 0, stdout: 'C:\\Users\\someone\\.local\\bin\\claude.exe\n' }
    if (args[2] === 'list') return { exitCode: 0, stdout: JSON.stringify([{ id: 'prompt-bar@market', version, scope: 'user', installPath: ROOT }]) }
    if (args[2] === 'update') version = to
    return { exitCode: 0, stdout: '' }
  }
  app.$.env.get = async (name: string) => (name === 'OS' ? 'Windows_NT' : name === 'SystemRoot' ? 'C:\\Windows' : undefined)
}

test('the "installed" note names the version that is on disk, and a release after it brings the Update button back', async () => {
  const app = bar({ frame: false, updates: true })
  const { w, press, floating, advance, fire } = app
  w.release = 'v0.9.6'
  await advance(5_000)
  installing(app, '0.9.6')
  await press('update')
  expect(w.toasts.at(-1)).toBe('Prompt Bar 0.9.6 is installed. A new chat uses it.')
  expect((await floating()).update).toEqual({ long: '✓ 0.9.6 in a new chat', short: '✓ new chat', isNote: true })
  // The same window, days later, and a newer release is out.
  w.release = 'v0.9.7'
  await advance(2 * DAY)
  expect((await floating()).update).toEqual({ long: '↑ Update to 0.9.7', short: '↑ Update', isNote: false })
  // With no newer release the note stays what it was, through a /clear too.
  const same = bar({ frame: false, updates: true })
  same.w.release = 'v0.9.6'
  await same.advance(5_000)
  installing(same, '0.9.6')
  await same.press('update')
  await same.fire('session.end', { reason: 'clear' })
  await same.advance(2 * DAY)
  expect((await same.floating()).update?.long).toBe('✓ 0.9.6 in a new chat')
  void fire
})

test('an update that fails is said in the chat as well as in a toast, and the button is there to try again', async () => {
  const { w, press, floating, advance } = bar({ frame: false, updates: true })
  w.release = 'v0.9.6'
  await advance(5_000)
  await press('update')
  expect(w.toasts.at(-1)).toBe('Prompt Bar could not update: could not find the running Claude program. Nothing was changed.')
  expect(w.logs.at(-1)).toBe(w.toasts.at(-1))
  expect((await floating()).update?.long).toBe('↑ Update to 0.9.6')
})

test('an update that stops half way says what is on disk, and never that nothing was changed', async () => {
  // The marketplace is a release behind the one that is out: what it had is installed, and a new chat runs it.
  const behind = bar({ frame: false, updates: true })
  behind.w.release = 'v1.1.0'
  await behind.advance(5_000)
  installing(behind, '1.0.0')
  await behind.press('update')
  expect(behind.w.toasts.at(-1)).toBe('Prompt Bar 1.0.0 is installed. A new chat uses it. 1.1.0 is not in your marketplace yet, or needs a newer Claude Code.')
  expect(behind.w.logs.at(-1)).toContain('Prompt Bar 1.0.0 is installed.')
  expect((await behind.floating()).update).toEqual({ long: '✓ 1.0.0 in a new chat', short: '✓ new chat', isNote: true })
  // The next look finds the release again, and offers it again.
  await behind.advance(2 * DAY)
  expect((await behind.floating()).update?.long).toBe('↑ Update to 1.1.0')

  // Claude Code took no newer copy: the reason can be the marketplace, or that Claude Code itself is too old for it.
  const kept = bar({ frame: false, updates: true })
  kept.w.release = 'v1.1.0'
  await kept.advance(5_000)
  installing(kept, '0.9.5')
  await kept.press('update')
  expect(kept.w.toasts.at(-1)).toBe('Prompt Bar could not update: Claude Code kept 0.9.5. Either 1.1.0 needs a newer Claude Code, or your marketplace does not have 1.1.0 yet. Nothing was changed.')

  // The last question of all goes unanswered.
  const blind = bar({ frame: false, updates: true })
  blind.w.release = 'v1.1.0'
  await blind.advance(5_000)
  installing(blind, '1.1.0')
  const run = blind.w.runs
  let isUpdated = false
  blind.w.runs = async args => {
    if (isUpdated) throw new Error('timed out')
    if (args[2] === 'update') isUpdated = true
    return run(args)
  }
  await blind.press('update')
  expect(blind.w.toasts.at(-1)).toBe('Prompt Bar could not update: could not confirm the installed version. Open a new chat to see which version you have.')
  expect(blind.w.logs.at(-1)).toBe(blind.w.toasts.at(-1))
})

test('the desktop app\'s framed bar keeps its one line when a release is out: the notice gives way, not the bar', async () => {
  const { w, above, advance } = bar({ updates: true })
  w.usage = { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [{ kind: 'five_hour', percentUsed: 40 }, { kind: 'seven_day', percentUsed: 10 }], promptCache: { isWarm: true, expiresAt: w.now + 30 * 60_000, ttl: '1h' } }
  const lines = async (columns: number) => {
    const drawn = JSON.stringify(await above(columns))
    return { isOne: !drawn.includes('"flexWrap":"wrap"'), hasHeat: drawn.includes('cache heat'), notice: /"key":"update","label":"([^"]*)"/.exec(drawn)?.[1] }
  }
  const widths = [71, 75, 77, 80, 83, 84, 88, 89, 96, 115, 116, 140]
  const before = await Promise.all(widths.map(lines))
  expect(before.every(one => one.isOne && one.notice === undefined)).toBe(true)
  w.release = 'v0.9.6'
  await advance(5_000)
  for (const [i, columns] of widths.entries()) {
    const after = await lines(columns)
    // One line at every width it had one line, and the cache line wherever the short notice leaves it room.
    expect(after.isOne).toBe(true)
    if (columns >= 89) expect(after.hasHeat).toBe(before[i]!.hasHeat)
    expect(after.notice).toBe(columns >= 116 ? '↑ Update to 0.9.6' : columns >= 89 ? '↑ Update' : columns >= 77 ? '↑' : undefined)
  }
  // The other surfaces wrap as before and keep their words.
  expect(JSON.stringify(await above(60, 'vscode'))).toContain('"label":"↑ Update"')
  expect(JSON.stringify(await above(130, 'terminal'))).toContain('"label":"↑ Update to 0.9.6"')
  // Folded, the whole notice stands beside the arrow.
  w.store.shut = true
  await advance(61_000)
  expect((await lines(75)).notice).toBe('↑ Update to 0.9.6')
})

// --- The terminal ---------------------------------------------------------------------------------------------------

const FULL = (now: number) => ({
  context: { tokens: 200_000, window: 200_000, percent: 100 },
  rateLimits: [{ kind: 'five_hour', percentUsed: 100 }, { kind: 'seven_day', percentUsed: 100 }],
  promptCache: { isWarm: true, expiresAt: now + 60 * 60_000, ttl: '1h' },
})

// How many columns a drawn terminal row takes: letters as they are, a button in its brackets, a key before a plain one.
function columns(node: any): number {
  if (node === null || node === undefined || node === false) return 0
  if (typeof node === 'string') return [...node].length
  const inside = (node.children ?? []).filter((one: any) => one !== null && one !== false && one !== undefined)
  if (node.type === 'Text') return inside.reduce((sum: number, one: any) => sum + columns(one), 0)
  if (node.type === 'Button') return node.props.plain ? node.props.label.length + (node.props.hotkey ? 3 : 0) : node.props.label.length + 4
  const gap = node.props?.columnGap ?? node.props?.gap ?? 0
  return inside.reduce((sum: number, one: any) => sum + columns(one), 0) + gap * Math.max(0, inside.length - 1)
}

test('the terminal bar is one row, so a tall draft does not push the buttons and Undo out of sight', async () => {
  const app = bar()
  app.w.usage = FULL(app.w.now)
  await app.press('fix') // an Undo that is lit, as after every rewrite
  for (let width = 40; width <= 200; width++) {
    const tree: any = await app.above(width, 'terminal')
    const drawn = JSON.stringify(tree).replace('"width":"100%"', '') // the bar's own width is no gauge
    // Nothing in it is two rows tall, and all of it fits side by side in the width it is given.
    expect(tree.props.height).toBe(1)
    expect(drawn).not.toContain('\\n')
    expect(drawn).not.toContain('"flexDirection":"column"')
    expect(drawn).not.toContain('"wrap"')
    expect(columns(tree)).toBeLessThanOrEqual(width)
    // It gives up the cache line first, then the two words, the long labels, the dividers, the switch between Standard
    // and Advanced, the cache's state, and the ring characters. The numbers and the buttons are the last.
    expect(drawn.includes('┃') || drawn.includes('━')).toBe(width >= 117)
    expect(drawn.includes('"context"]')).toBe(width >= 104)
    expect(drawn.includes('"label":"Master prompt"')).toBe(width >= 94)
    expect(drawn.includes('│')).toBe(width >= 82)
    expect(drawn.includes('"key":"modes"')).toBe(width >= 76)
    expect(drawn.includes('warm 60m')).toBe(width >= 71)
    expect(drawn.includes('●')).toBe(width >= 62)
    for (const part of ['100%', '5h', '7d']) expect(drawn.includes(part)).toBe(width >= 56)
    for (const part of ['"key":"undo-fix"', '"key":"fix"', '"key":"master"', '"key":"fold"']) expect(drawn).toContain(part)
  }
  // The app's own bar keeps its cache line above the minutes.
  expect(JSON.stringify(await app.above(120, 'vscode'))).toContain('"flexDirection":"column"')
})

test('the terminal always has an Undo to take its key: dim it says there is nothing to undo, lit it stands by the newest rewrite', async () => {
  const { w, press, above } = bar()
  const undos = async () => [...JSON.stringify(await above(120, 'terminal')).matchAll(/"type":"Button","props":(\{[^}]*\})/g)].map(found => JSON.parse(found[1]!))
    .filter(props => props.key.startsWith('undo-') && props.hotkey === 'u').map(props => props.key + (props.dimColor ? ' dim' : ' lit'))
  expect(await undos()).toEqual(['undo-fix dim'])
  await press('undo-fix')
  expect(w.toasts.at(-1)).toBe('Nothing to undo.')
  expect(w.draft).toBe('improve page')
  await press('fix')
  expect(await undos()).toEqual(['undo-fix lit'])
  w.answer = async () => ({ isAnswered: true, text: 'Rework this page.', usage: {} })
  await press('master')
  // One key, one button: the one that can act.
  expect(await undos()).toEqual(['undo-master lit'])
  await press('undo-fix')
  expect(w.toasts.at(-1)).toBe('Undo Master prompt first: it came after.')
  expect(w.draft).toBe('Rework this page.')
  await press('undo-master')
  expect(await undos()).toEqual(['undo-fix lit'])
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
  expect(await undos()).toEqual(['undo-fix dim'])
})

test('a press is answered within eight seconds while its rewrite goes on, so the app never reports it as not answering', async () => {
  const { w, press, held, advance, floating } = bar(FLOAT)
  const slow = held()
  let isAnswered = false
  const pressed = press('master').then(() => { isAnswered = true })
  await slow.isIn
  await advance(7_000)
  expect(isAnswered).toBe(false)
  await advance(1_500)
  await pressed
  expect(isAnswered).toBe(true)
  // The rewrite itself is still running, and lands when it comes.
  expect((await floating()).master.long).toBe('■ Stop')
  expect(w.draft).toBe('improve page')
  slow.release()
  for (let i = 0; i < 100 && w.draft !== good.text; i++) await Promise.resolve()
  expect(w.draft).toBe(good.text)
  expect((await floating()).master.long).toBe('Master prompt')
  // A quick one is answered when it is done, not after eight seconds.
  w.answer = async () => ({ isAnswered: true, text: 'Improve this page, please.', usage: {} })
  w.draft = 'improve page'
  await press('fix')
  expect(w.draft).toBe('Improve this page, please.')
})

test('a draft that is only a pasted block or a picture is not sent to the model; words around one are worked on, and the bar says the block was not read', async () => {
  const { w, press } = bar()
  for (const draft of ['[Pasted text #1 +26 lines]', ' [Pasted text #1 +26 lines] [Pasted text #2 +3 lines]. ']) {
    w.draft = draft
    await press('fix')
    expect(w.toasts.at(-1)).toBe('Fix Text cannot read a pasted block, and there is nothing else in the draft. Paste it again to expand it, or type what you want. No request sent.')
    await press('master')
    expect(w.toasts.at(-1)).toBe('Master prompt cannot read a pasted block, and there is nothing else in the draft. Paste it again to expand it, or type what you want. No request sent.')
    expect(w.draft).toBe(draft)
  }
  w.draft = '[Image #1]'
  await press('master')
  expect(w.toasts.at(-1)).toBe('There are no words in the draft for Master prompt to work on. Type what you want first. No request sent.')
  expect(w.calls.length).toBe(0)
  // Words and a pasted block: the words are fixed, the block is kept, and the notice is honest about it.
  w.draft = 'sumarise [Pasted text #1 +29 lines] pls'
  w.answer = async () => ({ isAnswered: true, text: 'Summarise [Pasted text #1 +29 lines], please.', usage: {} })
  await press('fix')
  expect(w.draft).toBe('Summarise [Pasted text #1 +29 lines], please.')
  expect(w.toasts.at(-1)).toBe('Text fixed. The pasted block was not read: it stays as it is. Read it, then send.')
  // A picture with words is an ordinary draft.
  w.draft = 'what is rong in [Image #1]'
  w.answer = async () => ({ isAnswered: true, text: 'What is wrong in [Image #1]?', usage: {} })
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Text fixed. Read it, then send.')
  expect(w.calls.length).toBe(2)
})

// --- In the app's own test kit, with its real clock, box and model call --------------------------------------------

test('in the terminal the working button reads Stop, a second press on it cancels the request, and both buttons work again', async ($, on) => {
  const clock = mock.clock(on)
  const hook = on as any
  const w = { draft: 'improve teh page', toasts: [] as string[], calls: 0, release: [] as ((reply: unknown) => void)[] }
  hook('session.usage', () => ({ value: { context: { tokens: 24_000, window: 200_000, percent: 12 }, rateLimits: [] } }))
  hook('session.messages', () => ({ value: [] }))
  hook('prompt.read', () => ({ value: { text: w.draft, cursor: w.draft.length } }))
  hook('prompt.fill', (_: unknown, e: { text: string }) => { w.draft = e.text; return { isFilled: true } })
  hook('model.complete', (_: unknown, e: any) => {
    w.calls++
    return new Promise(resolve => { w.release.push(reply => resolve({ value: reply })) })
  })
  hook('ui.toast', (_: unknown, e: { text: string }) => { w.toasts.push(e.text); return { value: undefined } })
  hook('ui.log', () => ({ value: undefined }))
  hook('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  mock.store(on, {})
  mock.env(on, {})
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ plugin: 'prompt-bar', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 9 }, view: {} } })
  expect((await ui.find({ key: 'fix' }))?.text).toContain('Fix Text')
  const first = ui.press({ key: 'fix' })
  await clock.advance(2_000)
  expect(w.calls).toBe(1)
  expect((await ui.find({ key: 'fix' }))?.text).toContain('■ Stop')
  await ui.press({ key: 'master' })
  expect(w.toasts.at(-1)).toBe('Fix Text is still working. Wait for it, or press ■ Stop on it.')
  await ui.press({ key: 'fix' })
  expect(w.toasts.at(-1)).toBe('Fix Text stopped. Your draft is unchanged.')
  expect((await ui.find({ key: 'fix' }))?.text).toContain('Fix Text')
  // The next press is a new request, while the old one has still not come back.
  await clock.advance(1_000)
  const second = ui.press({ key: 'fix' })
  await clock.advance(2_000)
  expect(w.calls).toBe(2)
  w.release[1]!({ isAnswered: true, text: 'Improve the page.', usage: {} })
  await second
  expect(w.draft).toBe('Improve the page.')
  // Should the stopped request answer after all, its text goes nowhere.
  w.release[0]!({ isAnswered: true, text: 'A late answer nobody asked for any more.', usage: {} })
  await first
  expect(w.draft).toBe('Improve the page.')
  await ui.unmount()
})

test('the fold arrow goes by what this chat shows, also when another chat has just folded its own bar', async () => {
  for (const isShut of [false, true]) {
    const one = bar(FLOAT, { shut: isShut })
    await one.floating()
    one.w.store.shut = !isShut // the other chat
    await one.tap('fold')
    expect([isShut, one.w.store.shut]).toEqual([isShut, !isShut])
  }
})
