import type { EngineInterface, ModelEffort, Register, RenderSurface } from 'claude-code'

import { askFix, FIX_SYSTEM, grew, isCommand, lost } from './fix'
import { cell, CELLS, chevron, CONTEXT, DIVIDER, FOLD_HEIGHT, FOLD_WIDTH, level, LIMIT, line, LINE_HEIGHT, LINE_WIDTH, type Marks, ring, share, UNDO_SIZE, undoSquare } from './gauge'
import { BLEED, brief, type Chooser, EFFORTS, efforts, fit, type FloatProps, LIFT, offers, PAD, PANEL_WIDTH, ROWS, START, type Tone, WIDER } from './float'
import { ask, clean, isCut, parts, same, SYSTEM } from './master'
import { fell, RETRY_MS, rose, stand } from './stand'
import { apply, check, load } from './update'

const TICK_MS = 15_000
const CHECK_AFTER_MS = 3_000 // looking for a release waits until the session is up
const UPDATE_COLUMNS = { long: 20, short: 13 } // what the Update button takes of the line
// Columns of the bar under which it gives something up: first the words "context" and "cache", then the long
// button labels and a third of the cache line. The desktop app's bar keeps one line and one height all the way:
// it then gives up the dividers and the cache line too, and only under `one` do the buttons take a line of their own.
// Its numbers are measured with the app's own font and styles, with every gauge at 100%.
// On the other surfaces what still does not fit wraps to another line: nothing is cut.
// VS Code and the phones count columns of a proportional font, so their numbers are their own: measured
// with VS Code's styles, one line takes 98 columns with every word, 91 without the two, 74 with short labels.
// Without the two words the first ring says "ctx", which takes BRIEF columns more: the long labels need those too.
const BRIEF = 4
const FIT = {
  terminal: { words: 84, labels: 0, lines: 0, one: 0 },
  desktop: { words: 98, labels: 92 + BRIEF, lines: 76, one: 71 },
  vscode: { words: 99, labels: 91 + BRIEF, lines: 0, one: 0 },
  mobile: { words: 99, labels: 91 + BRIEF, lines: 0, one: 0 },
} as const

// The side chat button, in cells of the app's code font (16 pixels to a row): the bar is 68 pixels tall.
const SIDE = { columns: 9, rows: 4.25, gap: 0.4 }

// A ring where the surface draws pictures; the terminal has a character for each quarter.
const quarter = (percent: number | undefined) =>
  percent === undefined || percent < 12.5 ? '○' : percent < 37.5 ? '◔' : percent < 62.5 ? '◑' : percent < 87.5 ? '◕' : '●'

const shown = (percent: number | undefined) => (percent === undefined ? '–' : `${Math.round(percent)}%`)

type Job = 'fix' | 'master'
const NAME = { fix: 'Fix Text', master: 'Master prompt' } as const
const SHORT = { fix: 'Fix', master: 'Master' } as const
const BUSY = { fix: 'Fixing…', master: 'Rewriting…' } as const
const SHORT_BUSY = { fix: 'Fix…', master: 'Master…' } as const

let working: Job | undefined
let turn = 0
let session = 0
let drawing = 0
let recovery: { cancel(): void } | undefined
let updateCheck: { cancel(): void } | undefined
let contextCheck: { cancel(): void } | undefined
let windowSample: { model: number; effective?: number; measuredAt: number } | undefined
let windowChanged = false
let writing = false
let replaced: { job: Job; draft: string; result: string }[] = [] // newest first to undo
let ticking: { cancel: () => void } | undefined
let latest: string | undefined // the released version that is ahead of this copy
let updating = false
let isInstalled = false // the update is on disk, and this session cannot reload it
let declined: string | undefined // the draft Master prompt last left as it was: pressing again on it asks for a rewrite anyway
let isChoosing = false // the floating bar's chooser of models is open
let bandColumns: number | undefined // the width the app gives the bar's row: the message box's, less the frame's padding

function failure(name: string, status: number | null | undefined, reason: string) {
  const code = typeof status === 'number' && Number.isInteger(status) ? status : 0
  const advice: Record<number, string> = {
    400: 'Check the selected version, reasoning level and spending limit.',
    401: 'Check your Claude sign-in.',
    403: 'Access denied. Check your plan or choose an allowed version.',
    404: 'Model unavailable. Choose a supported version in Model/Effort or plugin settings.',
    408: 'Request timed out. Check your connection before retrying.',
    429: 'Usage or rate limit reached. Wait for the limit to reset.',
    529: 'Claude is overloaded. Try later.',
  }
  const detail = advice[code] ?? (code >= 500 ? 'Claude service unavailable. Try later.'
    : reason === 'aborted' ? 'It took too long. A lower reasoning level is quicker.' : reason === 'empty-reply' ? 'The model sent nothing back. Press it again.' : 'Check the connection and model settings.')
  return `${name}${code ? ' (' + code + ')' : ''}. ${detail} Your draft is unchanged.`
}

const alike = (a: string, b: string) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')

/**
 * Puts a text in the box only while the box still holds `expected`. The app reads and writes in two steps, so this
 * keeps them as close together as they go, and never two buttons at once.
 */
async function replaceCurrent($: EngineInterface, started: number, expected: string, text: string): Promise<'done' | 'changed' | 'refused' | 'unsure'> {
  if (writing || started !== turn) return 'refused'
  writing = true
  try {
    const now = (await $.prompt.read()).text
    if (started !== turn || !alike(now, expected)) return 'changed'
    const filled = await $.prompt.fill({ text, mode: 'replace' })
    if (filled.isFilled) return 'done'

    if (filled.refusal !== 'unanswered') return 'refused'
    // The app can put the text in and not say so in time, or put it in later still.
    return alike((await $.prompt.read()).text, text) ? 'done' : 'unsure'
  } finally {
    if (started === turn) writing = false
  }
}

// The terminal draws a line break inside one entry as "�", so there each line is an entry of its own.
function say($: EngineInterface, surface: RenderSurface, text: string) {
  const lines = surface === 'terminal' ? text.split(/\r?\n/).filter(line => line.trim() !== '') : [text]
  for (const line of lines) $.ui.log(line)
}

// A rewrite that cannot go in the box is paid for: it is shown in the chat, never thrown away. The clipboard is the person's own.
function show($: EngineInterface, surface: RenderSurface, name: string, why: string, text: string) {
  $.ui.toast(`${why} The new text is in the chat.`, { timeoutMs: 10_000 })
  say($, surface, `${name}: ${why} The new text:\n${text}`)
}

// The model's own words for the person to read in their chat: no control characters, and not without end.
const shorten = (text: string | undefined, most: number) => (text ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, most)

export async function rewrite($: EngineInterface, surface: RenderSurface, job: Job, defaults: Defaults, isFloating: boolean) {
  if (writing) return
  if (working !== undefined) {
    // A press that does nothing looks broken.
    $.ui.toast(`${NAME[working]} is still working. Wait for it, then press again.`)
    return
  }
  working = job
  const started = turn
  const owner = session
  const name = NAME[job]
  // Some desktop views miss transient notifications. Never log draft text or raw errors.
  const failed = (notice: string, summary = notice) => {
    $.ui.toast(notice, { timeoutMs: 8000 })
    $.ui.log(summary)
  }
  try {
    $.ui.invalidate('ui.render')
    const draft = (await $.prompt.read()).text
    if (started !== turn) return
    if (draft.trim() === '') {
      $.ui.toast(`Type a draft first, then press ${name}.`)
      return
    }
    // "/compact" and "!ls" are commands; "/Game/Maps/L_Vault looks dark" is a draft that starts with a path.
    if (isCommand(draft)) {
      $.ui.toast(`That is a command, so ${name} left it as it is.`)
      return
    }
    // The replacement row and the floating buttons must use the same saved choices.
    const selected = isFloating && surface === 'desktop' ? await choice($, defaults, job) : defaults[job]
    if (started !== turn) return
    if (!offers(selected.model) || !EFFORTS.some(one => one.id === selected.effort)) {
      failed(`${name} paused. Choose a valid model and effort in Model/Effort or plugin settings. No request sent.`)
      return
    }
    const model = selected.model
    // A long draft comes back as long: a character is a token at most.
    const room = Math.min(32_000, Math.max(8000, draft.length))
    const request = job === 'master' ? ask(draft, await recent($), same(draft, declined ?? '')) : askFix(draft)
    if (started !== turn) return
    // Retain the preference for the next model, but omit unsupported request fields.
    const effort = efforts(model).length ? fit(selected.effort, model) as ModelEffort : undefined
    const reply = await (job === 'fix'
      ? $.model.complete({
          model,
          system: FIX_SYSTEM,
          prompt: request,
          // Thinking spends from the same cap.
          maxTokens: !effort || effort === 'low' ? room : 32_000,
          ...(effort ? { effort } : {}),
          timeoutMs: (!effort || effort === 'low') && room === 8000 ? 60_000 : 180_000,
        })
      : $.model.complete({
          model,
          system: SYSTEM,
          prompt: request,
          // Thinking spends from the same cap, and the higher levels take minutes.
          maxTokens: 32_000,
          ...(effort ? { effort } : {}),
          ...(effort && effort !== 'low' ? { thinking: true } : {}),
          timeoutMs: effort === 'xhigh' || effort === 'max' ? 600_000 : 180_000,
        }))
    if (session !== owner) return
    if (started !== turn) {
      $.ui.toast(`${name} finished after you sent the message. Your new draft was left alone.`)
      return
    }
    if (!reply?.isAnswered) {
      failed(failure(name, reply?.reason === 'api-error' ? reply.status : undefined, reply?.reason))
      return
    }
    if (typeof reply.text !== 'string') {
      failed(`${name} returned an invalid reply. Your draft is unchanged.`)
      return
    }
    const cap = job === 'fix' && (!effort || effort === 'low') ? room : 32_000
    if ((reply.usage?.output_tokens ?? 0) >= cap || (job === 'master' && isCut(reply.text))) {
      const got = shorten(reply.text, 8000)
      if (got === '') failed(`${name} came back empty. Your draft is unchanged. Press it again.`)
      else show($, surface, name, 'It came back incomplete, so your draft was left as it is.', got)
      return
    }
    const { notes, prompt, kept } = job === 'master' ? parts(reply.text) : { notes: undefined, prompt: reply.text, kept: undefined }
    if (kept !== undefined) {
      // Said in the chat as well: a toast is gone in seconds, and not every surface shows one.
      declined = draft
      const reason = shorten(kept, 300)
      $.ui.toast(`${name} left your draft as it is${reason ? ': ' + reason : '.'} Press it again to rewrite it anyway.`, { timeoutMs: 10_000 })
      $.ui.log(`${name} did not rewrite your draft${reason ? ': ' + reason : '.'} Press ${name} again to rewrite it anyway, or add what you want done.`)
      return
    }
    const text = clean(prompt, draft, job)
    if (text === '') {
      const got = shorten(prompt, 8000)
      if (got === '') failed(`${name} came back empty. Your draft is unchanged. Press it again.`)
      else show($, surface, name, 'It came back in a form that cannot go in the box, so your draft was left as it is.', got)
      return
    }
    if (job === 'fix') {
      const gone = lost(draft, text)
      if (gone !== undefined || grew(draft, text)) {
        show($, surface, name, `${gone === undefined ? 'It changed what you asked for' : `It changed "${gone}"`}, so your draft was left as it is.`, text)
        return
      }
      if (text === draft.trim()) {
        $.ui.toast('Nothing to fix.')
        return
      }
    }
    if (job === 'master' && same(text, draft)) {
      declined = draft
      $.ui.toast(`${name} came back the same as your draft. Press it again to rewrite it anyway.`, { timeoutMs: 10_000 })
      $.ui.log(`${name} did not change your draft. Press it again to rewrite it anyway, or add what you want done.`)
      return
    }
    if (job === 'master') declined = undefined
    const put = await replaceCurrent($, started, draft, text)
    if (started !== turn) return
    // The text may still land: then Undo has to know the draft.
    if (put === 'unsure') replaced.push({ job, draft, result: text })
    if (put !== 'done') {
      show($, surface, name, put === 'changed' ? 'You changed the draft meanwhile, so it was left alone.' : 'The prompt box did not take it.', text)
      return
    }
    replaced.push({ job, draft, result: text })
    const absent = job === 'master' ? lost(draft, text) : undefined
    $.ui.toast(job === 'fix' ? 'Text fixed. Read it, then send.' : `Master prompt is in the box${absent === undefined ? '' : `, but without "${absent.slice(0, 60)}"`}. Read it, then send.`, absent === undefined ? undefined : { timeoutMs: 10_000 })
    // A line in the chat for the person to read; it is not sent to the model.
    const commentary = shorten(notes, 1600)
    if (commentary) say($, surface, `How a pro would take this:\n${commentary}`)
  } catch {
    if (started === turn) failed(`${name} could not finish. Check the connection, permissions and draft before retrying.`)
  } finally {
    if (owner === session) {
      working = undefined
      $.ui.invalidate('ui.render')
    }
  }
}

async function recent($: EngineInterface) {
  // Most rows of a working session are tool calls with no words: asked for twelve, there was often nothing left to read.
  const said = await $.session.messages({ last: 80 }).catch(() => [])

  return Array.isArray(said) ? said : []
}

async function undo($: EngineInterface, job: Job) {
  const started = turn
  const last = replaced[replaced.length - 1]
  if (working !== undefined || last?.job !== job) return
  const current = (await $.prompt.read()).text
  if (working !== undefined || replaced[replaced.length - 1] !== last) return
  if (alike(current, last.draft)) {
    // That text never landed, or is undone already.
    replaced.pop()
    $.ui.invalidate('ui.render')
    return undo($, job)
  }
  if (!alike(current, last.result)) {
    $.ui.toast('You edited the rewrite. Undo left your newer text alone.')
    return
  }
  const filled = (await replaceCurrent($, started, current, last.draft)) === 'done'
  if (started !== turn) return
  // A second quick press read the same draft: only the one that is still on top is taken off.
  if (filled) {
    if (replaced[replaced.length - 1] === last) replaced.pop()
  }
  else $.ui.toast('The prompt box did not take your draft back. Try again.')
  $.ui.invalidate('ui.render')
}

// The app opens a side chat for a prompt that starts with /btw. The draft is kept behind it, and a second press takes it off again.
async function side($: EngineInterface) {
  if (working !== undefined || writing) return
  const started = turn
  const draft = (await $.prompt.read()).text
  if (started !== turn || working !== undefined) return
  const isAside = /^\s*\/btw(\s|$)/i.test(draft)
  if (!isAside && isCommand(draft)) {
    $.ui.toast('That is a command, so Side chat left it as it is.')
    return
  }
  const text = isAside ? draft.replace(/^\s*\/btw\s?/i, '') : `/btw ${draft}`
  const filled = (await replaceCurrent($, started, draft, text)) === 'done'
  if (started !== turn) return
  if (!filled) $.ui.toast('The prompt box did not take it. Ctrl+; opens a side chat too.')
  else if (!isAside) $.ui.toast(draft.trim() === '' ? 'Type your question, then press Enter: it opens in a side chat.' : 'Press Enter: your text opens in a side chat.')
}

async function update($: EngineInterface, surface: RenderSurface) {
  const version = latest // a check can finish while the update runs
  if (updating || version === undefined) return
  updating = true
  $.ui.invalidate('ui.render')
  try {
    const installedVersion = await apply($, version)
    isInstalled = !(await load($, surface, working !== undefined || replaced.length > 0))
    $.ui.toast(isInstalled ? `Prompt Bar ${installedVersion} is installed. A new chat uses it.` : `Prompt Bar ${installedVersion} is installed.`, { timeoutMs: 8000 })
    latest = isInstalled ? installedVersion : undefined
  } catch (error) {
    $.ui.toast(`Update failed: ${error instanceof Error ? error.message : 'unknown'}.`, { timeoutMs: 8000 })
  } finally {
    updating = false
    $.ui.invalidate('ui.render')
  }
}

type Defaults = { fix: { model: string; effort: string }; master: { model: string; effort: string } }

// What the floating bar's chooser has set, over the plugin's options: it is remembered from chat to chat.
async function choice($: EngineInterface, defaults: Defaults, job: Job) {
  const [saved, level] = await Promise.all([$.store.get(`${job}.model`), $.store.get(`${job}.effort`)])
  // Only a missing key means first use. Never turn a stale ID into a paid default.
  const value = saved === undefined ? defaults[job].model : saved
  const requested = level === undefined ? defaults[job].effort : level
  const model = typeof value === 'string' && offers(value) ? value : ''
  const effort = typeof requested === 'string' && EFFORTS.some(one => one.id === requested) ? requested : ''
  return { model, effort: fit(effort, model) }
}

async function choices($: EngineInterface, defaults: Defaults): Promise<Defaults> {
  const [fix, master] = await Promise.all([choice($, defaults, 'fix'), choice($, defaults, 'master')])
  return { fix, master }
}

// Gauges can be unavailable while the session reconnects. Keep both bars usable.
function percent(value: unknown) {
  return typeof value === 'number' && value >= 0 ? Math.min(100, value) : undefined
}

// The free usage figure divides by the full model window. Desktop's gauge
// uses the compaction window. Ask for just that limit off the render path.
// "summary" is local. Never request the token-counting "full" breakdown.
function measureWindow($: EngineInterface, model: number, now: number) {
  const sample = windowSample
  const elapsed = sample ? now - sample.measuredAt : 0
  if (sample?.model === model && elapsed >= 0 &&
      (elapsed < 60_000 || (!windowChanged && sample.effective !== undefined))) return
  contextCheck?.cancel()
  const next = windowSample = { model, measuredAt: now, effective: sample?.model === model ? sample.effective : undefined }
  windowChanged = false
  contextCheck = $.clock.after(100, async () => {
    if (windowSample !== next) return
    const result = await $.session.usage({ breakdown: 'summary', columns: 40 }).catch(() => undefined)
    if (windowSample !== next) return
    const context = result?.context
    const limit = context?.breakdown?.rawMaxTokens
    const cap = context?.window === model && typeof limit === 'number' &&
      Number.isSafeInteger(limit) && limit > 0 && limit <= model ? limit : undefined
    if (next.effective !== cap) {
      next.effective = cap
      $.ui.invalidate('ui.render')
    }
  })
}

async function readings($: EngineInterface) {
  const owner = session
  const [usage, now] = await Promise.all([$.session.usage().catch(() => undefined), $.clock.now()])
  const cache = usage?.promptCache
  const tokens = usage?.context?.tokens
  const model = usage?.context?.window
  let shownPercent = percent(usage?.context?.percent)
  if (owner === session && typeof model === 'number' && Number.isSafeInteger(model) && model > 0 &&
      typeof tokens === 'number' && Number.isSafeInteger(tokens) && tokens >= 0) {
    measureWindow($, model, now)
    const denominator = windowSample?.effective ?? model
    shownPercent = Math.min(100, Math.round(100 * tokens / denominator))
  }
  return {
    now,
    context: { percent: shownPercent },
    rateLimits: Array.isArray(usage?.rateLimits) ? usage.rateLimits.filter(limit =>
      limit && ((limit.resetsAt ?? undefined) === undefined || (typeof limit.resetsAt === 'string' && Date.parse(limit.resetsAt) > now))) : [],
    promptCache: cache && (cache.isWarm === false || Number.isFinite(cache.expiresAt)) ? cache : undefined,
  }
}

function cacheInfo(cache: Awaited<ReturnType<typeof readings>>['promptCache'], now: number) {
  const minutes = cache?.ttl === '5m' ? 5 : cache?.ttl === '1h' ? 60 : 0
  const left = cache?.isWarm === false ? 0 : (cache?.expiresAt ?? NaN) - now
  const known = Number.isFinite(left) && (left <= 0 || (minutes > 0 && left <= minutes * 60_000))
  return { known, minutes, left: known ? Math.max(0, left) : 0 }
}

async function folded($: EngineInterface) {
  return (await $.store.get('shut').catch(() => false)) === true
}

// The bar with no frame: what it shows and how wide it is. It stands on the message box's top edge, as wide as
// the box, with Side chat at its right.
async function floating($: EngineInterface, room: { maxColumns: number; floatColumns: number }, defaults: Defaults, tone: Tone) {
  if (bandColumns === undefined) return undefined
  // Read independent values together so a busy desktop need not wait eight times.
  const [shut, look, prefs, { context, rateLimits, promptCache, now }] = await Promise.all([
    folded($), $.store.get('look').catch(() => undefined), choices($, defaults).catch(() => defaults), readings($),
  ])
  const isShut = shut === true
  const wide = bandColumns * WIDER + PAD + BLEED
  if (isShut || wide < PANEL_WIDTH) isChoosing = false
  // The chooser's own dark or light goes before the option.
  if (look === 'dark' || look === 'light') tone = look
  const chooser: Chooser = { isOpen: isChoosing, ...prefs }
  const used = (kind: string) => percent(rateLimits.find(limit => limit.kind === kind)?.percentUsed)
  const gauge = (name: string, percent: number | undefined, at: Marks) => ({
    name,
    shown: shown(percent),
    percent: percent ?? null,
    at,
    color: percent === undefined ? null : level(percent, at),
  })
  const { known, left, minutes } = cacheInfo(promptCache, now)
  const said = (job: Job) => ({ long: (working === job ? BUSY : NAME)[job], short: (working === job ? SHORT_BUSY : SHORT)[job] })
  const hasSide = !isShut && room.maxColumns >= SIDE.columns + 1
  const beside = hasSide ? SIDE.gap + SIDE.columns : 0
  const last = replaced[replaced.length - 1]?.job
  const props: FloatProps = {
    columns: isShut ? BLEED + (latest === undefined ? 2.5 : 28) : wide,
    isShut,
    gauges: [gauge('context', context.percent, CONTEXT), gauge('5h', used('five_hour'), LIMIT), gauge('7d', used('seven_day'), LIMIT)],
    cache: { label: !known ? 'cache –' : left > 0 ? `cache ${Math.ceil(left / 60_000)}m` : 'cache cold', part: minutes ? share(left / 60_000, minutes) : 0 },
    fix: said('fix'),
    master: said('master'),
    lit: working === undefined && last !== undefined ? last : null,
    update: latest === undefined
      ? null
      : isInstalled
        ? { long: `✓ ${latest} in a new chat`, short: '✓ new chat', isNote: true }
        : { long: updating ? 'Updating…' : `↑ Update to ${latest}`, short: updating ? 'Updating…' : '↑ Update', isNote: false },
    chooser,
    tone,
  }

  return { props, wide, beside, hasSide, rows: ROWS + (chooser.isOpen ? LIFT : 0) }
}

function resetSession() {
  session++
  turn++
  drawing++
  working = undefined
  declined = undefined
  writing = false
  replaced = []
  isChoosing = false
  windowSample = undefined
  windowChanged = false
  recovery?.cancel()
  updateCheck?.cancel()
  contextCheck?.cancel()
  ticking?.cancel()
  recovery = updateCheck = contextCheck = ticking = undefined
  stand.faults = 0
  rose()
}

export const register: Register = (on, options) => {
  const setting = (value: unknown, or: string) => value === undefined ? or : typeof value === 'string' ? value : ''
  const model = setting(options.model, 'claude-fable-5-2')
  const fixModel = setting(options.fixModel, 'claude-opus-5-6')
  const effort = setting(options.effort, 'medium') as ModelEffort
  // With the frame off, the desktop app's bar leaves the row the app frames and floats above the message box.
  const isFloating = options.frame === false
  // The app does not say whether it is in its light or its dark look, so the frameless bar is told.
  const tone: Tone = options.look === 'light' ? 'light' : 'dark'
  const defaults: Defaults = { fix: { model: fixModel, effort: 'low' }, master: { model, effort } }
  on('session.start', ($, e, next) => {
    resetSession()
    // A reconnect can keep the composer mounted without another width event.
    if (bandColumns !== undefined) $.ui.invalidate('ui.render')
    const owner = session
    // Only the minutes move by themselves; this redraws the bar and asks no model.
    ticking = $.clock.every(TICK_MS, () => $.ui.invalidate('ui.render'))
    if (options.updates !== false) {
      updateCheck = $.clock.after(CHECK_AFTER_MS, async () => {
        // Offline or refused: no notice is the right answer, and the next session asks again.
        const found = await check($).catch(() => undefined)
        if (owner !== session) return
        latest = found
        $.ui.invalidate('ui.render')
      })
    }

    return next(e)
  })

  on('session.end', ($, e, next) => {
    resetSession()
    // After these the same window goes on, and no session.start may follow: the bar and its minutes go on too.
    if (e.reason === 'clear' || e.reason === 'resume') {
      ticking = $.clock.every(TICK_MS, () => $.ui.invalidate('ui.render'))
      $.ui.invalidate('ui.render')
    } else bandColumns = undefined
    return next(e)
  })

  // The app threw one of the bar's own drawings out: the framed bar stands in (stand.ts says why).
  on('ui.fault', ($, e, next) => {
    const again = isFloating && e.surface === 'desktop' ? fell(e.module) : undefined
    if (again !== undefined) {
      drawing++
      isChoosing = false
      if (again) {
        const owner = session
        recovery = $.clock.after(RETRY_MS, () => {
          if (owner !== session) return
          drawing++
          rose()
          $.ui.invalidate('ui.render')
        })
      }
      $.ui.invalidate('ui.render')
    }

    return next(e)
  })

  on('session.measure', ($, e, next) => {
    if (e.changed?.includes('context')) windowChanged = true
    if (e.changed?.length === 1 && e.changed[0] === 'cost') return next(e)
    $.ui.invalidate('ui.render')

    return next(e)
  })

  on('prompt.submit', ($, e, next) => {
    // Only the person's own sending ends the drafts they could go back to: a finished background task sends one too.
    const from = e.origin?.kind
    if (from === undefined || from === 'composer' || from === 'bridge') {
      turn++
      replaced = []
      writing = false
      declined = undefined
    }
    $.ui.invalidate('ui.render')

    return next(e)
  })

  // Hung from the top edge of the bar, so it stays level with it when the prompt box grows.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface === 'desktop' && isFloating && !stand.isDown) {
      const original = drawing
      const bar = await floating($, e.props, defaults, tone)
      if (bar === undefined || original !== drawing || stand.isDown) return next(e)
      const { Box, Client } = $.ui.resolve(e)
      const { props, wide, beside, hasSide, rows } = bar

      // What floats from the cell counts from where the cell starts, a little right of the message box: the bar
      // starts its own width to the left of the box's right edge, so its ends stand on the box's own.
      const cells = (n: number) => Math.round(n * 100) / 100

      return (
        <Box width={0} height={0}>
          <Box position="absolute" anchor="above" left={cells(-wide - START)} bottom={0} width={cells(wide + START + beside)} height={rows} flexDirection="row" alignItems="flex-end">
            <Client key="bar" module="./bar.tsx" props={props} width={props.columns} height={rows} />
            {hasSide && <Box width={cells(START + SIDE.gap)} />}
            {hasSide && <Client key="side" module="./side.tsx" width={SIDE.columns} height={ROWS} />}
          </Box>
        </Box>
      )
    }
    if (e.surface !== 'desktop' || stand.isDown || e.props.maxColumns < SIDE.columns + 1) return next(e)
    if (await folded($)) return next(e) // Side chat folds away with the bar
    const { Box, Client } = $.ui.resolve(e)

    return (
      <Box width={0} height={0}>
        <Box position="absolute" anchor="above" left={SIDE.gap} bottom={-SIDE.rows} width={SIDE.columns} height={SIDE.rows}>
          <Client key="side" module="./side.tsx" width={SIDE.columns} height={SIDE.rows} />
        </Box>
      </Box>
    )
  })

  on('ui.message', async ($, e, next) => {
    if (e.element === 'bar') {
      // The floating bar presses its own buttons and says here which one.
      const press = (e.data as { press?: unknown } | null)?.press
      if (typeof press !== 'string') return {}
      if (press === 'chooser' || press === 'chooser-shut') {
        isChoosing = press === 'chooser'
        $.ui.invalidate('ui.render')
      } else if (press === 'fold' || press.startsWith('pick:')) {
        try {
          const [, job, kind, id, extra] = press.split(':')
          if (extra !== undefined) return {}
          if (press === 'fold') {
            await $.store.set('shut', (await $.store.get('shut')) !== true)
          } else if (job === 'look' && kind === 'tone' && (id === 'dark' || id === 'light')) {
            await $.store.set('look', id)
          } else if ((job === 'fix' || job === 'master') && id !== undefined) {
            const now = await choice($, defaults, job)
            if (kind === 'model' && offers(id)) {
              await $.store.set(`${job}.model`, id)
              await $.store.set(`${job}.effort`, fit(now.effort, id))
            } else if (kind === 'effort' && efforts(now.model).some(one => one === id)) {
              await $.store.set(`${job}.effort`, id)
            } else return {}
          } else return {}
        } catch {
          $.ui.toast('Could not save all Prompt Bar settings. Check the selection before rewriting.')
        }
        $.ui.invalidate('ui.render')
      } else if (press === 'fix' || press === 'master') {
        await rewrite($, 'desktop', press, defaults, isFloating)
      }
      else if (press === 'undo-fix') await undo($, 'fix')
      else if (press === 'undo-master') await undo($, 'master')
      else if (press === 'update') await update($, 'desktop')

      return {}
    }
    if (e.element !== 'side') return next(e)
    if (e.data !== 'press') return {}
    await side($)

    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface === 'desktop' && isFloating && !stand.isDown) {
      // No row here, so the app draws no frame: the bar floats instead, as wide as this row would have been.
      if (bandColumns !== e.props.bodyColumns) {
        bandColumns = e.props.bodyColumns
        $.ui.invalidate('ui.render')
      }

      return next(e)
    }
    // A survey owns the framed row, but the separate floating bar still needs its width.
    if (e.props.hasSurvey && !(e.surface === 'desktop' && isFloating && stand.isDown)) return next(e)
    const original = drawing
    const [isShut, { context, rateLimits, promptCache, now }] = await Promise.all([folded($), readings($)])
    if (original !== drawing && e.surface === 'desktop' && isFloating) return next(e)
    const used = (kind: string) => percent(rateLimits.find(limit => limit.kind === kind)?.percentUsed)
    const rings = [
      { name: 'context', percent: context.percent, at: CONTEXT },
      { name: '5h', percent: used('five_hour'), at: LIMIT },
      { name: '7d', percent: used('seven_day'), at: LIMIT },
    ]
    const { known, left, minutes } = cacheInfo(promptCache, now)
    const isWarm = left > 0
    const part = minutes ? share(left / 60_000, minutes) : 0
    const isTerminal = e.surface === 'terminal'
    const isDesktop = e.surface === 'desktop'
    const { labels } = FIT[e.surface]
    const roomy = e.props.bodyColumns - (latest === undefined ? 0 : UPDATE_COLUMNS.long)
    const room = latest === undefined || roomy >= labels ? roomy : Math.min(labels - 1, e.props.bodyColumns - UPDATE_COLUMNS.short)
    const isRoomy = room >= FIT[e.surface].words
    const isTight = room < labels
    const isBare = room < FIT[e.surface].lines
    const isOneLine = isDesktop && room >= FIT.desktop.one
    const isTiny = isBare || e.props.bodyColumns < 40 // the gauges themselves wrap here, and a divider would be left hanging
    const { Box, Button, Text } = $.ui.resolve(e)
    const picture = (percent: number | undefined, name: string, at: Marks) => {
      if (e.surface === 'terminal') {
        return <Text color={percent === undefined ? 'inactive' : level(percent, at)}>{quarter(percent)}</Text>
      }
      const { Svg } = $.ui.resolve(e)

      return <Svg source={ring(percent, at)} alt={`${name} ring`} width={18} height={18} />
    }
    const divider = (rows: 1 | 2) => {
      if (e.surface === 'terminal') return <Text dimColor>{rows === 1 ? '│' : '│\n│'}</Text>
      const { Svg } = $.ui.resolve(e)

      return <Svg source={DIVIDER} alt="" width={2} height={26} />
    }
    // As long as the cache still has: full after a request, gone when it is cold. A mark shows where it is now.
    const heatLine = () => {
      if (e.surface === 'terminal') {
        const lit = Math.ceil(part * CELLS)

        return (
          <Text>
            {Array.from({ length: CELLS }, (_, i) => (
              i === lit - 1 ? <Text>┃</Text> : i < lit ? <Text color={cell(i)}>━</Text> : <Text dimColor>─</Text>
            ))}
          </Text>
        )
      }
      const { Svg } = $.ui.resolve(e)
      const [width, height] = isTight ? [LINE_WIDTH * 2 / 3, LINE_HEIGHT] : [LINE_WIDTH, LINE_HEIGHT]

      return <Svg source={line(part)} alt={`cache heat: ${Math.ceil(part * minutes)} of ${minutes} minutes left`} width={Math.round(width)} height={Math.round(height)} />
    }
    // The app draws every hotkey as a small box of its own, which pushed the buttons onto a second line: keys are the terminal's alone.
    const hotkey = (key: string) => (isTerminal ? key : undefined)
    // One Undo for each button, the arrow beside it. It is always there, so nothing moves when it lights up.
    // The desktop app draws it as a picture. VS Code and the phones drop pictures, so theirs is the arrow itself.
    // The terminal shows it only when it can act.
    const undoOf = (job: Job) => {
      const isLit = working === undefined && replaced[replaced.length - 1]?.job === job
      if (isTerminal) return isLit && <Button key={`undo-${job}`} label="↶" hotkey="u" onPress={() => undo($, job)} />
      if (e.surface !== 'desktop') return <Button key={`undo-${job}`} label="↶" dimColor={!isLit} onPress={() => undo($, job)} />
      const { Svg } = $.ui.resolve(e)

      return (
        <Button key={`undo-${job}`} plain label={`Undo ${NAME[job]}`} onPress={() => undo($, job)}>
          <Svg source={undoSquare(isLit)} alt={isLit ? `Undo ${NAME[job]}` : 'Nothing to undo'} width={UNDO_SIZE} height={UNDO_SIZE} />
        </Button>
      )
    }
    // Every ring keeps a name: "context" is "ctx" where the word has no room, and "5h" and "7d" stay at any width.
    // The desktop app's one line has no room for "ctx" at its narrowest, where the dividers go too.
    const hasBrief = !isDesktop || room >= FIT.desktop.lines + BRIEF
    const word = (name: string) => {
      const said = isRoomy ? name : hasBrief || name.length < 3 ? brief(name) : ''

      return said === '' ? '' : <Text dimColor> {said}</Text>
    }
    const labelOf = (job: Job) => (working === job ? (isTight ? SHORT_BUSY : BUSY)[job] : (isTight ? SHORT : NAME)[job])
    // VS Code and the phones fill every button: there the lesser ones are outlined, so one stands out.
    const isFilled = e.surface === 'vscode' || e.surface === 'mobile'
    const between = isTerminal ? 1 : 1.1
    const bottom = isTerminal ? 'flex-end' : 'center'

    // The arrow at the side folds the bar down to itself, and back. It is remembered.
    const turn = async () => {
      await $.store.set('shut', !isShut)
      $.ui.invalidate('ui.render')
    }
    const foldOf = () => {
      if (!isDesktop) return <Button key="fold" plain dimColor label={isShut ? '▸' : '▾'} hotkey={hotkey('c')} onPress={turn} />
      const { Svg } = $.ui.resolve(e)
      const name = isShut ? 'Show the bar' : 'Fold the bar'

      return (
        <Button key="fold" plain label={name} onPress={turn}>
          <Svg source={chevron(isShut)} alt={name} width={FOLD_WIDTH} height={FOLD_HEIGHT} />
        </Button>
      )
    }
    const fold = foldOf()
    // Once installed it stays as a note: a toast is gone in seconds, and not every surface shows one.
    const updater = latest !== undefined && (
      isInstalled
        ? <Text key="update" dimColor>{isTight ? '✓ new chat' : `✓ ${latest} in a new chat`}</Text>
        : <Button key="update" label={updating ? 'Updating…' : isTight ? '↑ Update' : `↑ Update to ${latest}`} onPress={press => update($, press.surface)} />
    )
    if (isShut) {
      return (
        <Box flexDirection="row" alignItems="center" gap={isTerminal ? 1 : 'sm'}>
          {fold}
          {updater}
        </Box>
      )
    }

    // Each group wraps as whole pieces, so a narrow bar grows a line instead of cutting words. The desktop app's
    // bar does not grow: should its font come out wider than measured, the gauges' words shorten by themselves.
    const wrap = isOneLine ? 'nowrap' : 'wrap'
    const cut = isOneLine ? 'truncate-end' : undefined

    return (
      <Box width="100%" flexDirection="row" flexWrap={wrap} alignItems={bottom} gap={isTerminal ? 2 : 'sm'} rowGap={isTerminal ? 0 : 0.25}>
        <Box flexDirection="row" flexWrap={wrap} flexShrink={1} minWidth={0} height={isOneLine ? 2 : undefined} width={isDesktop && !isOneLine ? '100%' : undefined} alignItems={bottom} columnGap={between}>
          {fold}
          {rings.map(({ name, percent, at }, i) => [
            i > 0 && !isTiny && divider(1),
            <Box key={name} flexDirection="row" flexWrap="nowrap" flexShrink={isOneLine ? 1 : 0} minWidth={isOneLine ? 0 : undefined} alignItems="center" gap={isTerminal ? 1 : 'xs'}>
              {picture(percent, name, at)}
              <Text tabular wrap={cut}>
                {shown(percent)}{word(name)}
              </Text>
            </Box>,
          ])}
          {!isTiny && divider(2)}
          <Box flexDirection="column" flexShrink={0} alignItems="center" gap={isTerminal ? 0 : 'xs'}>
            {!isBare && heatLine()}
            <Text tabular wrap={cut}>
              {!known ? '–' : isWarm ? `warm ${Math.ceil(left / 60_000)}m` : 'cold'}{word('cache')}
            </Text>
          </Box>
        </Box>
        <Box flexGrow={1} flexShrink={isOneLine ? 0 : 1} minWidth={0} flexDirection="row" flexWrap={wrap} justifyContent="flex-end" alignItems="center" gap={isTerminal ? 2 : 'sm'}>
          {updater}
          <Box flexDirection="row" flexWrap="nowrap" alignItems="center" gap={isTerminal ? 1 : 0.75}>
            {undoOf('fix')}
            <Button
              key="fix"
              label={labelOf('fix')}
              dimColor={isFilled}
              hotkey={hotkey('f')}
              onPress={press => rewrite($, press.surface, 'fix', defaults, isFloating)}
            />
          </Box>
          <Box flexDirection="row" flexWrap="nowrap" alignItems="center" gap={isTerminal ? 1 : 0.75}>
            {undoOf('master')}
            <Button
              key="master"
              label={labelOf('master')}
              hotkey={hotkey('m')}
              variant={e.surface === 'desktop' ? undefined : 'primary'}
              onPress={press => rewrite($, press.surface, 'master', defaults, isFloating)}
            />
          </Box>
        </Box>
      </Box>
    )
  })
}
