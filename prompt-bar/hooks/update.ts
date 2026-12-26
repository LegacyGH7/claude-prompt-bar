// Release checks are advisory. Only an explicit press may run Claude's plugin commands.
import type { EngineInterface, RenderSurface } from 'claude-code'

const REPO = 'LegacyGH7/claude-prompt-bar'
const LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest'
const DAY = 24 * 60 * 60_000

/** Only accept a single marketplace name and the expected plugin, never options or paths. */
export function installed(root: string, name: string): { market: string; id: string } | undefined {
  if (name !== 'prompt-bar' || !/^(?:[A-Za-z]:[\\/]|\/)/.test(root) || /[\x00-\x1f]|[\\/]\.\.?[\\/]/.test(root)) return undefined
  const found = /[\\/]plugins[\\/]cache[\\/]([a-zA-Z0-9][a-zA-Z0-9._-]*)[\\/]prompt-bar[\\/]([^\\/]+)[\\/]?$/.exec(root)
  if (!found || found[1]!.endsWith('.') || !valid(found[2])) return undefined

  return { market: found[1]!, id: name + '@' + found[1] }
}

function valid(version: unknown): version is string {
  return typeof version === 'string' && /^v?(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(version)
}

export function isNewer(latest: string, own: string): boolean {
  if (!valid(latest) || !valid(own)) return false
  const numbers = (version: string) => version.replace(/^v/, '').split('.').map(Number)
  const [a, b] = [numbers(latest), numbers(own)]
  const i = a.findIndex((n, at) => n !== b[at])

  return i >= 0 && a[i]! > b[i]!
}

/** The newest full release on GitHub, or nothing where the answer is no clean release. */
async function latestTag($: EngineInterface): Promise<string | undefined> {
  const reply = await $.http.fetch(LATEST, { headers: { 'user-agent': 'prompt-bar' }, timeoutMs: 10_000 })
  if (!reply.ok || reply.status !== 200 || typeof reply.text !== 'string' || reply.text.length > 256_000) return undefined
  const release = JSON.parse(reply.text)

  return valid(release?.tag_name) && !release.draft && !release.prerelease ? release.tag_name as string : undefined
}

// Dedupe overlapping checks per plugin root. The host's engine handle cannot be used as a map key.
const checking = new Map<string, Promise<string | undefined>>()
export async function check($: EngineInterface): Promise<string | undefined> {
  const root = $.plugin.root
  const lookup = async () => {
    const manifest = JSON.parse(String(await $.fs.read(root + '/.claude-plugin/plugin.json')))
    if (!valid(manifest?.version) || (manifest.name !== undefined && manifest.name !== 'prompt-bar')) return undefined
    const now = await $.clock.now()
    if (!Number.isSafeInteger(now) || now < 0) return undefined
    const cached = await $.store.get('release') as { at: number; tag: string } | undefined
    let tag = cached?.tag
    if (!cached || !valid(tag) || !Number.isSafeInteger(cached.at) || cached.at < 0 || now < cached.at || now - cached.at >= DAY) {
      // A refresh that fails keeps what was known: a release found yesterday is still out today. Its time is left
      // as it was, so the next look asks again: the bar looks at a start, after a /clear and once an hour.
      const fresh = await latestTag($).catch(() => undefined)
      if (fresh !== undefined) {
        tag = fresh
        // A store that cannot be written must not hide the release just read: it is asked for again next time.
        try {
          await $.store.set('release', { at: now, tag })
        } catch { /* said now, asked again next time */ }
      }
    }

    // Without an answer and without a known release there is nothing to say. A failed answer is never stored.
    return valid(tag) && isNewer(tag, manifest.version) ? tag.replace(/^v/, '') : undefined
  }

  try {
    if (await $.env.get('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC')) return undefined
    const pending = checking.get(root)
    if (pending) return await pending
    const request = lookup().finally(() => checking.delete(root))
    checking.set(root, request)
    return await request
  } catch {
    // A failed background check must leave the bar usable and the next session free to retry.
    return undefined
  }
}

// The program running this session. "claude" is not on PATH everywhere (VS Code ships its own), so a child is asked who
// started it. Where that is not claude's own file (a Mac gives the bare name, an npm install says node), PATH has it.
function probe(windows: boolean, system: string): string[] {
  return windows
    ? [system + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; $p=(Get-Process -Id (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId).Path; if ($p -notmatch "claude(\\.exe)?$|claude\\\\versions\\\\[^\\\\]+$") { $p=(Get-Command claude.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }; $p']
    : ['/bin/sh', '-c', 'p=$(readlink "/proc/$PPID/exe" || ps -o comm= -p "$PPID"); case "$p" in /*/claude|/*/claude/versions/*[0-9]) echo "$p" ;; *) command -v claude ;; esac']
}

function program(windows: boolean, stdout: string): string {
  const path = stdout.trim()
  const own = windows
    ? /^[a-z]:\\(?:[^\\]+\\)*(?:claude\.exe|claude\\versions\\[^\\]+)$/i
    : /^\/(?:[^/]+\/)*(?:claude|claude\/versions\/[^/]+)$/
  // Never a bare name: that could start a file of the same name in the folder.
  if (!own.test(path) || /[\x00-\x1f]|[\\/]\.\.?[\\/]/.test(path)) throw new Error()

  return path
}

/** Only terminals can reload. Keep the session when a rewrite or Undo depends on it. */
export async function load($: EngineInterface, surface: RenderSurface, holdsUndo = false): Promise<boolean> {
  if (surface !== 'terminal' || holdsUndo) return false
  try {
    await $.command.run({ command: 'reload-plugins', args: '' })
    return true
  } catch {
    return false
  }
}

/** The update command had begun when it went wrong: another version may be on disk. */
export class Unsure extends Error {}

type Copy = { id: string; version: string; scope?: string; installPath?: string }

/** Refreshes the marketplace, then the plugin, and answers the version that Claude Code then lists, which may be older than
 *  the one wanted. It runs after a reload. */
export async function apply($: EngineInterface, wanted: string): Promise<string> {
  const copy = installed($.plugin.root, $.plugin.name)
  if (!copy) throw new Error('this copy was loaded from a folder, so update it there')
  if (!valid(wanted)) throw new Error('invalid release version')
  let failure = 'could not find the running Claude program'
  let isUnsure = false
  try {
    const windows = (await $.env.get('OS')) === 'Windows_NT'
    const system = (windows && await $.env.get('SystemRoot')) || 'C:\\Windows'
    const found = await $.process.run(probe(windows, system), { cwd: $.plugin.root, timeoutMs: 20_000 })
    const claude = program(windows, found.stdout)
    const run = async (...args: string[]) => {
      const ran = await $.process.run([claude, 'plugin', ...args], { cwd: $.plugin.root, timeoutMs: 180_000 })
      if (ran.exitCode !== 0) throw new Error()
      return ran.stdout
    }
    // The same plugin can be installed for the person and for a project: the one that runs here is the one to update.
    const plain = (path: unknown) => String(path).replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase()
    const listed = async (scope?: string) => {
      const all = (JSON.parse(await run('list', '--json')) as Copy[]).filter(one => one?.id === copy.id && valid(one.version))
      const own = scope !== undefined ? all.find(one => one.scope === scope)
        : all.find(one => plain(one.installPath) === plain($.plugin.root)) ?? all[0]
      if (!own) throw new Error()
      return { scope: own.scope, version: own.version.replace(/^v/, '') }
    }
    failure = 'could not find the installed copy'
    const { scope, version: current } = await listed()
    if (!isNewer(wanted, current)) return current
    failure = 'could not refresh the marketplace. Check your connection'
    await run('marketplace', 'update', copy.market)
    failure = 'Claude Code could not update Prompt Bar. Try the two commands in the README'
    isUnsure = true
    await run('update', copy.id, ...(/^(?:user|project|local|managed)$/.test(scope ?? '') ? ['--scope', scope!] : []))
    failure = 'could not confirm the installed version'
    const { version } = await listed(scope)
    // The same version still: Claude Code took no newer one. It keeps a copy that a release is too new for, and says nothing.
    if (!isNewer(version, current)) {
      isUnsure = false
      failure = 'Claude Code kept ' + current + '. Either ' + wanted + ' needs a newer Claude Code, or your marketplace does not have ' + wanted + ' yet'
      throw new Error()
    }
    // Newer, if not as new as wanted: it is installed, and the caller says what is missing.
    return version
  } catch {
    // What a program prints can hold paths and names: the step that failed is said, and nothing of that.
    throw isUnsure ? new Unsure(failure) : new Error(failure)
  }
}
