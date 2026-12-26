import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'

import { apply, check, installed, isNewer, load, Unsure } from '../hooks/update'

const CACHE = 'C:\\Users\\a\\.claude\\plugins\\cache\\prompt-bar-share\\prompt-bar\\0.4.0'
const EXE = 'C:\\Users\\René\\native-binary\\claude.exe'
const ID = 'prompt-bar@prompt-bar-share'
const SECRET = 'SYNTHETIC_PRIVATE_DRAFT_AND_TOKEN'
const DAY = 86_400_000
const DONE = { exitCode: 0, stdout: '', stderr: '' }

function engine(root = CACHE, windows = true, parent = EXE, store: Record<string, unknown> = {}) {
  const ran: string[][] = []
  const from: (string | undefined)[] = []
  const requests: unknown[] = []
  const writes: string[] = []
  const reads: string[] = []
  const state = {
    now: DAY * 2, disabled: false, status: 200, body: '{"tag_name":"v0.5.0"}', offline: false,
    wait: undefined as Promise<void> | undefined,
    manifest: '{"name":"prompt-bar","version":"0.4.0"}', fail: 0, interrupt: 0,
    before: JSON.stringify([{ id: ID, version: '0.4.0' }]),
    list: JSON.stringify([{ id: ID, version: '0.5.0' }]),
  }
  const $ = {
    plugin: { name: 'prompt-bar', root },
    env: { get: async (key: string) => {
      if (key === 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC') return state.disabled ? '1' : undefined
      if (windows && key === 'OS') return 'Windows_NT'
      if (windows && key === 'SystemRoot') return 'C:\\Windows'
      return undefined
    } },
    clock: { now: async () => state.now },
    store: {
      get: async (key: string) => store[key],
      set: async (key: string, value: unknown) => { writes.push(key); store[key] = value },
    },
    fs: { read: async (path: string) => { reads.push(path); return state.manifest } },
    http: { fetch: async (url: string, init: unknown) => {
      requests.push([url, init])
      if (state.wait) await state.wait
      if (state.offline) throw new Error(SECRET)
      return { ok: state.status >= 200 && state.status < 300, status: state.status, text: state.body }
    } },
    process: {
      run: async (argv: string[], init?: { cwd?: string }) => {
        ran.push(argv)
        from.push(init?.cwd)
        if (ran.length === state.interrupt) throw new Error(SECRET)
        if (ran.length === state.fail) return { exitCode: 1, stdout: SECRET, stderr: SECRET }
        if (ran.length === 1) return { ...DONE, stdout: parent + '\n' }
        if (argv.includes('list')) {
          const after = ran.some(command => command.includes('update') && command.includes(ID))
          return { ...DONE, stdout: after ? state.list : state.before }
        }
        return DONE
      },
    },
  }

  return { $: $ as unknown as EngineInterface, ran, from, state, requests, writes, reads }
}

test('only a copy installed from a marketplace can be updated', () => {
  expect(installed(CACHE, 'prompt-bar')).toEqual({ market: 'prompt-bar-share', id: ID })
  expect(installed('/home/a/.claude/plugins/cache/mine/prompt-bar/0.4.0/', 'prompt-bar')?.market).toBe('mine')
  expect(installed('C:\\code\\claude-prompt-bar\\prompt-bar', 'prompt-bar')).toBe(undefined)
  expect(installed(CACHE, 'other')).toBe(undefined)
  for (const name of ['--flag', '..', 'mine@elsewhere', 'bad\nname', 'x && something', 'trailing.']) {
    expect(installed(CACHE.replace('prompt-bar-share', name), 'prompt-bar')).toBe(undefined)
  }
})

test('versions compare by number, and anything else is not newer', () => {
  expect(isNewer('v0.10.0', '0.9.9')).toBe(true)
  expect(isNewer('v0.4.0', '0.4.0')).toBe(false)
  expect(isNewer('v0.3.9', '0.4.0')).toBe(false)
  for (const tag of ['', 'nightly', '1.2.3-beta', '01.2.3', '1.2.3\n', '999999999999999999.0.0']) {
    expect(isNewer(tag, '0.4.0')).toBe(false)
    expect(isNewer('1.0.0', tag)).toBe(false)
  }
})

test('disabled traffic prevents even a cached offer or manifest read', async () => {
  const w = engine(CACHE, true, EXE, { release: { at: DAY * 2, tag: 'v9.0.0' } })
  w.state.disabled = true
  expect(await check(w.$)).toBe(undefined)
  expect([w.requests, w.reads, w.writes, w.ran]).toEqual([[], [], [], []])
})

test('overlapping checks share one anonymous request and cache only a valid release for one day', async () => {
  const w = engine(CACHE, true, EXE, { draft: SECRET })
  expect(await Promise.all([check(w.$), check(w.$)])).toEqual(['0.5.0', '0.5.0'])
  w.state.now += DAY - 1
  expect(await check(w.$)).toBe('0.5.0')
  expect(w.requests).toEqual([['https://api.github.com/repos/LegacyGH7/claude-prompt-bar/releases/latest',
    { headers: { 'user-agent': 'prompt-bar' }, timeoutMs: 10_000 }]])
  expect(w.reads).toEqual([CACHE + '/.claude-plugin/plugin.json', CACHE + '/.claude-plugin/plugin.json'])
  w.state.now++
  w.state.body = '{"tag_name":"v0.5.1"}'
  expect(await check(w.$)).toBe('0.5.1')
  expect(w.requests.length).toBe(2)
  expect(w.writes).toEqual(['release', 'release'])
  expect(w.ran).toEqual([])
})

test('HTTP failures, redirects and partial content never advertise a release or block a later retry', async () => {
  for (const status of [206, 302, 400, 401, 403, 404, 408, 429, 500, 502, 503, 504, 529]) {
    const w = engine()
    w.state.status = status
    expect(await check(w.$)).toBe(undefined)
    expect(w.requests.length).toBe(1)
    expect(w.writes).toEqual([])
    w.state.status = 200
    expect(await check(w.$)).toBe('0.5.0')
    expect(w.requests.length).toBe(2)
  }
})

test('connection loss or timeout releases the pending check without automatic retries', async () => {
  const w = engine()
  w.state.offline = true
  expect(await Promise.all([check(w.$), check(w.$)])).toEqual([undefined, undefined])
  expect(w.requests.length).toBe(1)
  expect(w.writes).toEqual([])
  w.state.offline = false
  expect(await check(w.$)).toBe('0.5.0')
})

test('invalid, incomplete, draft and preview responses stay out of persistent storage', async () => {
  const w = engine()
  for (const body of ['null', '{}', '{"tag_name":', '{"tag_name":["9.0.0"]}', '{"tag_name":"v9.0.0","draft":true}',
    '{"tag_name":"9.0.0","prerelease":true}', JSON.stringify({ tag_name: SECRET }), ' '.repeat(256_001) + w.state.body]) {
    w.state.body = body
    expect(await check(w.$)).toBe(undefined)
  }
  expect(w.writes).toEqual([])
})

test('damaged or missing manifests avoid network access and recover after repair', async () => {
  const w = engine()
  for (const manifest of ['', 'null', '{}', '{"version":["0.1.0"]}', '{"name":"other","version":"0.1.0"}']) {
    w.state.manifest = manifest
    expect(await check(w.$)).toBe(undefined)
  }
  expect(w.requests).toEqual([])
  w.state.manifest = '{"version":"0.4.0"}'
  expect(await check(w.$)).toBe('0.5.0')
})

test('clock rollback and corrupted legacy release records trigger a fresh check', async () => {
  for (const release of [null, {}, { at: DAY * 3, tag: 'v9.9.9' }, { at: 'bad', tag: 'v9.9.9' },
    { at: DAY * 2, tag: '' }, { at: DAY * 2, tag: ['9.9.9'] }]) {
    const w = engine(CACHE, true, EXE, { release })
    expect(await check(w.$)).toBe('0.5.0')
    expect(w.requests.length).toBe(1)
  }
})

test('an update refreshes the marketplace, then the plugin, with the running program', async () => {
  const { $, ran, from } = engine()
  expect(await apply($, '0.5.0')).toBe('0.5.0')
  expect(ran.slice(1)).toEqual([
    [EXE, 'plugin', 'list', '--json'],
    [EXE, 'plugin', 'marketplace', 'update', 'prompt-bar-share'],
    [EXE, 'plugin', 'update', ID],
    [EXE, 'plugin', 'list', '--json'],
  ])
  expect(from).toEqual([CACHE, CACHE, CACHE, CACHE, CACHE])
  expect(ran[0]![0]).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  expect(ran[0]!.at(-1)).toContain('OutputEncoding=[Text.Encoding]::UTF8')
})

test('a marketplace that lags the release is not called installed, and a newer version is reported accurately', async () => {
  const w = engine()
  w.state.list = JSON.stringify([{ id: ID, version: '0.4.0' }])
  await expect(apply(w.$, '0.5.0')).rejects.toThrow('0.5.0 yet')
  // Nothing moved, and it is not one of those that leave the person to look for themselves.
  expect(await apply(w.$, '0.5.0').catch((error: unknown) => error instanceof Unsure)).toBe(false)
  // A version on the way there is installed all the same: its number comes back, not a failure.
  const between = engine()
  between.state.list = JSON.stringify([{ id: ID, version: '0.4.9' }])
  expect(await apply(between.$, '0.5.0')).toBe('0.4.9')
  const ahead = engine()
  ahead.state.list = JSON.stringify([{ id: ID, version: '0.5.1' }])
  expect(await apply(ahead.$, '0.5.0')).toBe('0.5.1')
})

test('native Unix installs work and a stranger parent never falls back to a bare program', async () => {
  const parent = '/home/a/.local/share/claude/versions/2.1.356'
  const native = engine('/a/plugins/cache/prompt-bar-share/prompt-bar/0.4.0', false, parent)
  await apply(native.$, '0.5.0')
  expect(native.ran[1]![0]).toBe(parent)
  for (const invalid of ['/usr/bin/node', 'claude', './claude', '', '/a\n/b/claude']) {
    const w = engine(CACHE, false, invalid)
    await expect(apply(w.$, '0.5.0')).rejects.toThrow('running Claude')
    expect(w.ran.length).toBe(1)
  }
})

test('only a terminal can reload, so nothing else is asked to', async () => {
  const asked: string[] = []
  const session = (refused: boolean) =>
    ({ command: { run: async ({ command }: { command: string }) => {
      asked.push(command)
      if (refused) throw new Error('unknown command')
    } } }) as unknown as EngineInterface
  expect(await load(session(false), 'terminal')).toBe(true)
  expect(await load(session(true), 'terminal')).toBe(false)
  expect(await load(session(false), 'vscode')).toBe(false)
  expect(await load(session(false), 'desktop')).toBe(false)
  expect(await load(session(false), 'terminal', true)).toBe(false)
  expect(asked).toEqual(['reload-plugins', 'reload-plugins'])
})

test('folder copies and invalid requested releases never start a process', async () => {
  const folder = engine('/code/prompt-bar')
  await expect(apply(folder.$, '0.5.0')).rejects.toThrow('folder')
  expect(folder.ran.length).toBe(0)
  const w = engine()
  await expect(apply(w.$, SECRET)).rejects.toThrow('invalid release')
  expect(w.ran.length).toBe(0)
})

test('a Mac that gives a bare name and an npm install under node are looked up on PATH', async () => {
  const w = engine('/a/plugins/cache/prompt-bar-share/prompt-bar/0.4.0', false, '/opt/homebrew/bin/claude')
  await apply(w.$, '0.5.0')
  expect(w.ran[0]!.at(-1)).toContain('command -v claude')
  expect(w.ran[1]![0]).toBe('/opt/homebrew/bin/claude')
})

test('installed for the person and for a project: the copy that runs here is updated', async () => {
  const w = engine()
  const user = { id: ID, version: '0.4.0', scope: 'user', installPath: CACHE.replace('0.4.0', '0.3.0') }
  const project = { id: ID, version: '0.4.0', scope: 'project', installPath: CACHE + '\\' }
  w.state.before = JSON.stringify([user, project])
  w.state.list = JSON.stringify([user, { ...project, version: '0.5.0', installPath: CACHE.replace('0.4.0', '0.5.0') }])
  expect(await apply(w.$, '0.5.0')).toBe('0.5.0')
  expect(w.ran.find(argv => argv[2] === 'update')).toEqual([EXE, 'plugin', 'update', ID, '--scope', 'project'])
})

test('each interrupted or failed step stops immediately with safe, specific feedback', async () => {
  const messages = ['running Claude', 'installed copy', 'refresh', 'could not update', 'confirm']
  for (const mode of ['fail', 'interrupt'] as const) {
    for (let step = 1; step <= messages.length; step++) {
      const w = engine()
      w.state[mode] = step
      const error = await apply(w.$, '0.5.0').then(() => new Error('no failure'), (error: Error) => error)
      const message = error.message
      expect(message).toContain(messages[step - 1]!)
      // From the update command on, a new version may be on disk whatever went wrong.
      expect(error instanceof Unsure).toBe(step >= 4)
      expect(message.includes(SECRET)).toBe(false)
      expect(w.ran.length).toBe(step)
      expect(w.writes).toEqual([])
    }
  }
})

test('a zero exit code cannot hide invalid or wrong installed versions', async () => {
  for (const list of [SECRET, '{}', 'null', '[]', JSON.stringify([{ id: ID }]),
    JSON.stringify([{ id: ID, version: 'bad' }]), JSON.stringify([{ id: 'prompt-bar@other', version: '0.5.0' }])]) {
    const w = engine()
    w.state.list = list
    const message = await apply(w.$, '0.5.0').catch((error: Error) => error.message)
    expect(message).toContain('confirm')
    expect(message.includes(SECRET)).toBe(false)
  }
})

test('simulated upgrade, restart and rollback preserve preferences across old and recent manifests', async () => {
  for (const version of ['0.4.0', '0.9.0']) {
    const preferences = { 'fix.model': 'haiku', 'fix.effort': 'low', 'master.model': 'sonnet',
      'master.effort': 'medium', look: 'light', shut: true }
    const store: Record<string, unknown> = { ...preferences }
    const oldRoot = CACHE.replace('0.4.0', version)
    const old = engine(oldRoot, true, EXE, store)
    old.state.manifest = JSON.stringify({ version })
    old.state.body = '{"tag_name":"v0.9.1"}'
    old.state.before = JSON.stringify([{ id: ID, version }])
    old.state.list = JSON.stringify([{ id: ID, version: '0.9.1' }])
    expect(await check(old.$)).toBe('0.9.1')
    expect(await apply(old.$, '0.9.1')).toBe('0.9.1')
    const restarted = engine(CACHE.replace('0.4.0', '0.9.1'), true, EXE, store)
    restarted.state.manifest = '{"version":"0.9.1"}'
    expect(await check(restarted.$)).toBe(undefined)
    expect(restarted.requests).toEqual([])
    const rollback = engine(oldRoot, true, EXE, store)
    rollback.state.manifest = old.state.manifest
    expect(await check(rollback.$)).toBe('0.9.1')
    expect(store).toEqual({ ...preferences, release: { at: DAY * 2, tag: 'v0.9.1' } })
    expect(rollback.ran).toEqual([])
  }
})

test('a missing or broken installed copy stops before a marketplace refresh', async () => {
  const current = { id: ID, version: '0.4.0' }
  for (const entries of [[], [{ ...current, version: 'invalid' }]]) {
    const w = engine()
    w.state.before = JSON.stringify(entries)
    await expect(apply(w.$, '0.5.0')).rejects.toThrow('installed copy')
    expect(w.ran.length).toBe(2)
    expect(w.ran.some(argv => argv.includes('update'))).toBe(false)
  }
})

test('a manual retry after interrupted verification sees the installed copy without repeating the update', async () => {
  const first = engine()
  first.state.interrupt = 5
  await expect(apply(first.$, '0.5.0')).rejects.toThrow('confirm')
  const retry = engine()
  retry.state.before = first.state.list
  expect(await apply(retry.$, '0.5.0')).toBe('0.5.0')
  expect(retry.ran.some(argv => argv.includes('update'))).toBe(false)
})

test('a delayed release survives a reconnect with a new engine handle while respecting opt-out', async () => {
  const first = engine()
  const reconnected = engine()
  const disabled = engine()
  disabled.state.disabled = true
  let resume!: () => void
  first.state.wait = new Promise<void>(resolve => { resume = resolve })
  const checking = check(first.$)
  try {
    for (let i = 0; i < 12 && !first.requests.length; i++) await Promise.resolve()
    expect(first.requests.length).toBe(1)
    // Use a new handle for the same plugin folder while the first response is still pending.
    const again = check(reconnected.$)
    const hidden = check(disabled.$)
    await Promise.resolve()
    resume()
    expect(await Promise.all([checking, again, hidden])).toEqual(['0.5.0', '0.5.0', undefined])
    expect(first.requests.length).toBe(1)
    expect(reconnected.requests.length + disabled.requests.length).toBe(0)
  } finally {
    resume()
  }
})
