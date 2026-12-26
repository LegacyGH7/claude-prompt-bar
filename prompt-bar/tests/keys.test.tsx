import { expect, test } from 'claude-code/testing'

import { SYSTEM } from '../hooks/master'
import { register } from '../hooks/register'

// The terminal's keys and the rewrite that could not go in the box. After Ctrl+X Tab the bar holds the keyboard:
// one key is the bar's, then the keyboard is the message box's again, and none of the bar's keys is ever typed
// into the draft. The registered handlers are driven directly, as the app drives them.

const PASSED = { passed: true } // what the app's own handling of a key stands for here
const settle = async () => { for (let i = 0; i < 80; i++) await Promise.resolve() }

type Node = { type: unknown; props?: Record<string, any>; children?: unknown[]; onPress?: (e: any) => unknown }

function all(tree: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(tree)) tree.forEach(one => all(one, out))
  else if (tree && typeof tree === 'object') {
    out.push(tree as Node)
    all((tree as Node).children, out)
  }

  return out
}
const text = (tree: unknown): string => (typeof tree === 'string' ? tree : Array.isArray(tree) ? tree.map(text).join('') : tree && typeof tree === 'object' ? text((tree as Node).children) : '')

function terminal(over: { draft?: string; store?: Record<string, unknown> } = {}) {
  const events: Record<string, Function> = {}
  const on = (name: string, ...args: any[]) => { events[`${name}:${args[0]?.component ?? ''}`] = args.at(-1) }
  register(on as any, { updates: false } as any)
  const w = {
    columns: 115, now: 5000, refuses: false,
    draft: over.draft ?? 'pls fix teh login page',
    store: { 'master.mode': 'standard', ...over.store } as Record<string, unknown>,
    calls: [] as any[], toasts: [] as string[], logs: [] as string[], copies: [] as string[],
    answer: async (): Promise<any> => ({ isAnswered: true, text: 'Please fix the login page.', usage: {} }),
    fill: async ({ text }: { text: string }): Promise<any> => { w.draft = text; return { isFilled: true, text } },
  }
  const timer = () => ({ cancel() {} })
  const engine: any = {
    plugin: { name: 'prompt-bar', root: '/plugins/prompt-bar' },
    env: { get: async () => undefined },
    clock: {
      now: async () => w.now, every: timer, after: timer,
      sleep: (_ms: number, options?: { signal?: AbortSignal }) => new Promise<void>((_, reject) => { options?.signal?.addEventListener('abort', () => reject(new Error('called off'))) }),
    },
    ui: {
      log: (line: string) => w.logs.push(line), toast: (line: string) => w.toasts.push(line), invalidate() {},
      resolve: () => ({ Box: 'Box', Button: 'Button', Text: 'Text', Svg: 'Svg', Client: 'Client' }),
      copy: async ({ text }: { text: string }) => { w.copies.push(text); return { isCopied: true } },
    },
    prompt: { read: async () => ({ text: w.draft }), fill: (input: { text: string }) => w.fill(input) },
    model: { complete: async (request: any) => {
      w.calls.push(request)
      const reply = await w.answer()

      return request.system === SYSTEM && typeof reply?.text === 'string' && !reply.text.includes('<') ? { ...reply, text: `<prompt>${reply.text}</prompt>` } : reply
    } },
    store: { get: async (key: string) => w.store[key], set: async (key: string, value: unknown) => { if (w.refuses) throw new Error('disk'); w.store[key] = value }, delete: async (key: string) => { delete w.store[key] } },
    session: { messages: async () => [], usage: async () => ({}) },
  }
  const fire = (name: string, e: object = {}) => events[name]!(engine, { surface: 'terminal', ...e }, () => PASSED)
  const draw = async () => all(await fire('ui.render:AbovePrompt', { props: { bodyColumns: w.columns, hasSurvey: false } }))
  const kinds = async () => (await draw()).filter(one => one.type === 'Button').map(one => one.props!.key)
  const button = async (key: string) => (await draw()).find(one => one.type === 'Button' && one.props?.key === key)
  const press = async (key: string) => { await (await button(key))!.onPress!({ surface: 'terminal' }); await settle(); w.now += 1000 }
  const key = (name: string, more: object = {}) => fire('ui.key:AbovePrompt', { component: 'AbovePrompt', requestId: 'band', plugin: 'prompt-bar', key: name, ...more })
  fire('session.start:')

  return { w, fire, draw, kinds, button, press, key }
}

test('after one key the keyboard goes back to the message box: the bar is drawn once with nothing to press', async () => {
  const { w, key, draw, kinds, press } = terminal({ draft: '' })
  const open = ['fold', 'undo-fix', 'fix', 'master', 'modes']
  expect(await kinds()).toEqual(open)
  // Ctrl+X Tab, then f: the key is the button's, and its press lets the keyboard go.
  expect(await key('f')).toBe(PASSED)
  await press('fix')
  expect(w.toasts.at(-1)).toBe('Type a draft first, then press Fix Text.')
  const still = await draw()
  expect(still.some(one => one.type === 'Button')).toBe(false)
  // The same cells, as words: nothing moves.
  for (const said of ['c: ▾', '[ ↶ ]', '[ Fix Text ]', '[ Master prompt ]', 'a: ⇄']) expect(text(still)).toContain(said)
  expect(await kinds()).toEqual(open)
  // Enter on the button under the ring is a press by key as well.
  expect(await key('return')).toBe(PASSED)
  await press('master')
  expect(await kinds()).toEqual([])
  expect(await kinds()).toEqual(open)
  // A click never took the keyboard: nothing is given up for it.
  await press('fix')
  expect(await kinds()).toEqual(open)
  // A letter that is not the bar's is the app's to type.
  expect(await key('x')).toBe(PASSED)
  expect(await key('u', { ctrl: true })).toBe(PASSED)
  expect(await kinds()).toEqual(open)
  expect(w.calls.length).toBe(0)
})

test('the fold key lets the keyboard go too, and with the bar folded its other keys say so instead of being typed', async () => {
  const { w, key, kinds, press } = terminal()
  // Before the first drawing the bar knows none of its buttons, and takes no key.
  expect(await key('u')).toBe(PASSED)
  expect(await kinds()).toEqual(['fold', 'undo-fix', 'fix', 'master', 'modes'])
  expect(await key('c')).toBe(PASSED)
  await press('fold')
  expect(w.store.shut).toBe(true)
  expect(await kinds()).toEqual([])
  expect(await kinds()).toEqual(['fold'])
  for (const one of ['f', 'm', 'u', 'r', 'a', 'F']) {
    expect(await key(one)).toEqual({})
    expect(w.toasts.at(-1)).toBe('The bar is folded. Press Ctrl+X, Tab, then c to open it.')
    expect(await kinds()).toEqual([])
    expect(await kinds()).toEqual(['fold'])
  }
  expect(await key('c')).toBe(PASSED)
  expect(w.calls.length).toBe(0)
  expect(w.draft).toBe('pls fix teh login page')
})

test('the key of the kept rewrite is taken when nothing is kept', async () => {
  const { w, key, kinds } = terminal()
  await kinds()
  expect(await key('r')).toEqual({})
  expect(w.toasts.at(-1)).toBe('No rewrite is waiting to go in the box.')
  // Undo's button is always there on the terminal and answers its own key.
  expect(await kinds()).toEqual([])
  await kinds()
  expect(await key('u')).toBe(PASSED)
})

test('a rewrite that could not go in the box is kept, and one press puts it there whole', async () => {
  const { w, key, button, press } = terminal({ draft: 'add a dark mode toggle' })
  const rewrite = 'Add a dark mode toggle to the settings page.\n\nFirst read how the settings are stored.\n- Keep the choice.'
  w.answer = async () => {
    w.draft = 'add a dark mode toggle and remember my choice' // typed while it worked
    return { isAnswered: true, text: rewrite, usage: {} }
  }
  await press('master')
  expect(w.draft).toBe('add a dark mode toggle and remember my choice')
  expect(w.toasts.at(-1)).toBe('You changed the draft meanwhile, so it was left alone. The new text is in the chat. ↷ puts it in the box.')
  expect(w.logs[0]).toContain('Ctrl+X, Tab, then r')
  expect(w.copies).toEqual([]) // the clipboard is the person's own
  expect((await button('use-master'))!.props).toMatchObject({ label: '↷', hotkey: 'r' })
  expect(await button('use-fix')).toBeUndefined()
  expect(await key('r')).toBe(PASSED)
  await press('use-master')
  expect(w.draft).toBe(rewrite)
  expect(w.calls.length).toBe(1) // no second request
  expect(w.toasts.at(-1)).toBe('The Master prompt rewrite is in the box. Undo brings your own text back.')
  await button('fix') // the drawing that let the keyboard go
  expect(await button('use-master')).toBeUndefined()
  await press('undo-master')
  expect(w.draft).toBe('add a dark mode toggle and remember my choice')
})

test('in shell mode the kept rewrite stays behind ↷: there Enter would run it as a command', async () => {
  const { w, fire, button, press } = terminal({ draft: 'clean the temp folder' })
  const hint = (isShellMode: boolean) => fire('ui.render:PromptHint', { props: { isShellMode, isDraft: true, isWorking: false } })
  w.answer = async () => {
    w.draft = 'clean the temp folder now'
    return { isAnswered: true, text: 'Clean the temp folder.\nRun `git status` first.', usage: {} }
  }
  await press('master')
  await hint(true)
  w.draft = 'ls -la'
  await press('use-master')
  expect(w.draft).toBe('ls -la')
  expect(w.toasts.at(-1)).toBe('The box is in shell mode, so the rewrite stays here. Leave shell mode, then press ↷ again.')
  await hint(false)
  await button('fix')
  await press('use-master')
  expect(w.draft).toBe('Clean the temp folder.\nRun `git status` first.')
})

test('the fold key and the fold arrow say so when the store takes nothing', async () => {
  const { w, press, key, kinds } = terminal()
  w.refuses = true
  await press('fold')
  expect(w.toasts).toEqual(['Could not save the Prompt Bar settings, so the bar stays as it is.'])
  w.columns = 24 // no arrow here, and the key is the bar's all the same
  await kinds()
  await kinds()
  expect(await key('c')).toEqual({})
  await settle()
  expect(w.toasts.length).toBe(2)
})

test('the kept rewrite goes in behind Side chat\'s /btw, and Undo takes it out again', async () => {
  const { w, press } = terminal({ draft: 'what does this flag do' })
  w.answer = async () => {
    w.draft = '/btw what does this flag do exactly'
    return { isAnswered: true, text: 'What does this flag do?', usage: {} }
  }
  await press('fix')
  await press('use-fix')
  expect(w.draft).toBe('/btw What does this flag do?')
  await press('undo-fix')
  expect(w.draft).toBe('/btw what does this flag do exactly')
})

test('where the box will not take the kept rewrite, the press puts it on the clipboard', async () => {
  const { w, press } = terminal({ draft: 'add a dark mode toggle' })
  w.fill = async () => ({ isFilled: false, refusal: 'busy' })
  w.answer = async () => ({ isAnswered: true, text: 'Add a dark mode toggle to the settings page.', usage: {} })
  await press('master')
  expect(w.toasts.at(-1)).toContain('The prompt box did not take it.')
  await press('use-master')
  expect(w.copies).toEqual(['Add a dark mode toggle to the settings page.'])
  expect(w.toasts.at(-1)).toBe('The prompt box did not take it, so the rewrite is on your clipboard: paste it.')
  expect(w.draft).toBe('add a dark mode toggle')
})

test('a kept rewrite goes when the message is sent or a new rewrite is asked for', async () => {
  for (const end of ['submit', 'again'] as const) {
    const { w, press, button, fire } = terminal({ draft: 'add a dark mode toggle' })
    w.answer = async () => {
      w.draft += ' now'
      return { isAnswered: true, text: 'Add a dark mode toggle to the settings page.', usage: {} }
    }
    await press('master')
    expect(await button('use-master')).toBeDefined()
    if (end === 'submit') await fire('prompt.submit:', { origin: { kind: 'composer' }, text: w.draft })
    else {
      w.answer = async () => ({ isAnswered: true, text: 'Add a dark mode toggle, now.', usage: {} })
      await press('master')
      expect(w.draft).toBe('Add a dark mode toggle, now.')
    }
    expect(await button('use-master')).toBeUndefined()
  }
})

test('while a rewrite waits behind ↷ a dim Undo gives it its room, and its key is still the bar\'s', async () => {
  const { w, key, kinds, press } = terminal({ draft: 'add a dark mode toggle' })
  w.answer = async () => {
    w.draft += ' now'
    return { isAnswered: true, text: 'Add a dark mode toggle to the settings page.', usage: {} }
  }
  await press('master')
  expect(await kinds()).toEqual(['fold', 'fix', 'use-master', 'master', 'modes'])
  const before = w.toasts.length
  expect(await key('u')).toEqual({}) // no button for it, and no "u" in the draft
  await settle()
  expect(w.toasts.length).toBe(before + 1)
  expect(w.toasts.at(-1)).toMatch(/undo/i)
  expect(w.draft).toBe('add a dark mode toggle now')
  await kinds()
  expect(await kinds()).toEqual(['fold', 'fix', 'use-master', 'master', 'modes'])
})

test('in a terminal with room for the buttons alone, the keys of what is not drawn work all the same', async () => {
  const { w, key, kinds } = terminal()
  w.columns = 28
  expect(await kinds()).toEqual(['undo-fix', 'fix', 'master'])
  expect(await key('a')).toEqual({})
  await settle()
  expect(w.store['master.mode']).toBe('advanced')
  await kinds()
  expect(await kinds()).toEqual(['undo-fix', 'fix', 'master'])
  expect(await key('c')).toEqual({})
  await settle()
  expect(w.store.shut).toBe(true)
  await kinds()
  expect(await kinds()).toEqual(['fold'])
})
