import type { EngineInterface, ModelEffort, Register, RenderSurface } from 'claude-code'

import { ADVANCED } from './advanced'
import { askFix, type Change, changed, FIX_SYSTEM, isCommand, lost, slips, uncoded, uncountedDraft } from './fix'
import { chevron, CONTEXT, DIVIDER, FOLD_HEIGHT, FOLD_WIDTH, level, LIMIT, line, LINE_HEIGHT, LINE_WIDTH, type Marks, ring, share, UNDO_SIZE, undoSquare } from './gauge'
import { BLEED, brief, type Choice, type Chooser, EFFORTS, efforts, family, fit, type FloatProps, JOBS, LIFT, type Mode, MODES, MODES_WIDTH, offers, PAD, PANEL, PANEL_WIDTH, rise, type Row, ROWS, SAME, START, TALL, type Tone, version, WIDER } from './float'
import { ask, clean, isCut, parts, same, SYSTEM } from './master'
import { quarter, row } from './row'
import { calm, fell, rose, stand } from './stand'
import { apply, check, isNewer, load, Unsure } from './update'

const TICK_MS = 15_000
const CHECK_AFTER_MS = 3_000 // looking for a release waits until the session is up
const UPDATE_COLUMNS = { long: 20, short: 13, mark: 6 } // what the Update button takes of the line: its words, "Update", its arrow alone
// Columns of the bar under which it gives something up: first the words "context" and "cache", then the long
// button labels and a third of the cache line. The desktop app's bar keeps one line and one height all the way:
// it then gives up the dividers and the cache line too, and only under `one` do the buttons take a line of their own.
// Its numbers are measured with the app's own font and styles, with every gauge at 100%.
// On VS Code and the phones what still does not fit wraps to another line: nothing is cut. The terminal's bar is one
// row at every width and counts its own columns: see row.tsx.
// They count columns of a proportional font, so their numbers are their own: measured
// with VS Code's styles, one line takes 98 columns with every word, 91 without the two, 74 with short labels.
// Without the two words the first ring says "ctx", which takes BRIEF columns more: the long labels need those too.
const BRIEF = 4
const FIT = {
  desktop: { words: 98, labels: 92 + BRIEF, lines: 76, one: 71 },
  vscode: { words: 99, labels: 91 + BRIEF, lines: 0, one: 0 },
  mobile: { words: 99, labels: 91 + BRIEF, lines: 0, one: 0 },
} as const

// What the arrow beside Master prompt takes of the line. It is left out where it would cost
// the bar its one line, and in the desktop app its cache line: `row` is the least one line takes. Where the buttons have
// a line of their own already, there is room for it. The desktop app's is a picture 10 pixels wide in a button without an
// edge, and the gap before it.
const ARROW = {
  desktop: { columns: 3, row: 71 },
  vscode: { columns: 3, row: 74 },
  mobile: { columns: 3, row: 74 },
} as const

// What the app draws around a button's words, in columns: a little less than it is, for a button kept wider than its
// longest label would push the bar's one line apart. What that leaves of a move is under a column.
const CHROME = 2

// The side chat button, in cells of the app's code font (16 pixels to a row): the bar is 68 pixels tall.
const SIDE = { columns: 9, rows: 4.25, gap: 0.4 }

// The way back from the two modes in the desktop app's row: a cross as large as the fold arrow.
const CROSS = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20" viewBox="0 0 10 20"><path d="M1.5 6.500 8.500 13.500M8.500 6.500 1.500 13.500" fill="none" stroke="#a6a6a6" stroke-width="1.8" stroke-linecap="round"/></svg>`

const shown = (percent: number | undefined) => (percent === undefined ? '–' : `${Math.round(percent)}%`)

type Job = 'fix' | 'master'
const NAME = { fix: 'Fix Text', master: 'Master prompt' } as const
const SHORT = { fix: 'Fix', master: 'Master' } as const
// Master prompt writes in one of two modes. Which one shows on its button, and what it wrote goes by that name.
type Made = { job: Job; mode: Mode }
const isAdvanced = (one: Made) => one.job === 'master' && one.mode === 'advanced'
const nameOf = (one: Made) => (isAdvanced(one) ? 'Advanced prompt' : NAME[one.job])
const labelFor = (one: Made, isShort: boolean) => (isAdvanced(one) ? (isShort ? 'Adv.' : 'Advanced') : (isShort ? SHORT : NAME)[one.job])
const TITLE = { standard: 'Standard', advanced: 'Advanced' } as const
const isMode = (value: unknown): value is Mode => MODES.some(one => one.id === value)
// While a button works it is the way to stop it, and says so. No longer than the label it stands for: each bar keeps the
// room of the longest (mostOf), so nothing moves.
const UPDATING = 'Updating…'
const STOP = '■ Stop'
const BUSY = { fix: STOP, master: STOP } as const
const SHORT_BUSY = { fix: 'Stop', master: STOP } as const
// What a button says now, in full and in short.
const saidBy = (job: Job, mode: Mode) => run?.job === job
  ? { long: BUSY[job], short: SHORT_BUSY[job] }
  : { long: labelFor({ job, mode }, false), short: labelFor({ job, mode }, true) }
// The room for each button's longest words, so it is as wide working as waiting, and as wide in either mode.
const mostOf = (job: Job) => ({ long: Math.max(NAME[job].length, BUSY[job].length), short: Math.max(SHORT[job].length, SHORT_BUSY[job].length) })
// Two presses closer together than this are one double click, not two wishes.
const DOUBLE_MS = 600
// The desktop app's own Side chat key. A plugin is not told which system it is on, so both are said.
const SIDE_KEY = 'Ctrl+; (Cmd+; on a Mac)'
// Where nothing can float, Standard and Advanced stand in the row in place of the buttons, and no longer than this.
const SWAP_MS = 10_000
// After a message from the phone the box is looked at once it has settled: only an emptied box means the draft was sent.
const SETTLE_MS = 400
const HOUR_TICKS = 3_600_000 / TICK_MS
const MINUTE_TICKS = 60_000 / TICK_MS

// One press of Fix Text or Master prompt, from the press to its answer. It is the lock too: while it stands, it works.
// Its mode is the one it was pressed in: a switch made meanwhile does not rename it.
// `at` is when it began, once that is known: a second press sooner than a double click after it is not a wish to stop.
type Run = Made & { stop: AbortController; at?: number }
// A rewrite that went in the box. `result` is the text as the box holds it, `sent` as the bar wrote it; both without a leading /btw.
// The model and level are kept with it: the same press on the same draft would bring the same answer.
type Entry = Made & { draft: string; result: string; sent: string; model: string; effort: string; isAsleep?: boolean }

let run: Run | undefined
let turn = 0
let session = 0
let drawing = 0
let recovery: { cancel(): void } | undefined
let updateCheck: { cancel(): void } | undefined
let contextCheck: { cancel(): void } | undefined
let settling: { cancel(): void } | undefined
let windowSample: { model: number; effective?: number; measuredAt: number } | undefined
let windowChanged = false
let writing = false
let undoing = false
// The button that last ended its work, and when: a rewrite that is over or stopped, an Undo that is done. One more press
// on it at once is the second half of a double click, or a Stop that came a moment late, and no wish to start again.
let settled: { by: Job | `undo-${Job}`; at: Promise<number> } | undefined
let siding = false
let replaced: Entry[] = [] // newest last: the top one is the one to undo
// The Fix Text answer that Undo last took out again: pressing Fix Text on the same draft puts it back without asking again.
let undone: { draft: string; result: string; model: string; effort: string } | undefined
let written: string | undefined // the text the bar last wrote in the box
let finished: { sent: string; box: string } | undefined // how the app left the bar's last text, where that is not as written
let asideAt: number | undefined // when Side chat last put /btw in
let isShell = false // the terminal is in shell mode: the box holds a command without its "!"
let ticking: { cancel: () => void } | undefined
let ticks = 0
let wantsUpdates = true
let latest: string | undefined // the released version that is ahead of this copy
let updating = false
let installedVersion: string | undefined // an update that is on disk, and that this session cannot reload
let declined: Partial<Record<Mode, string>> = {} // the draft each mode last left as it was: pressing again on it asks for a rewrite anyway
// What is open: a panel of the floating bar, Model/Effort or the two modes, or the two modes in the framed bar's row.
let opened: 'models' | 'modes' | 'row' | undefined
let openedAt: number | undefined // when the modes last came or went
let swapping: { cancel(): void } | undefined
let unsaved: Mode | undefined // a mode just picked, until the store has it: where the store takes nothing, it counts for this chat
let spot: { wide: number; reach: number } | undefined // the floating bar's width and the rows it can reach up, as last drawn
// A rewrite that could not go in the box, kept so that one press can still put it there, with what Undo needs to know of it.
type Held = Made & { text: string; model: string; effort: string }
let held: Held | undefined
// The terminal's keys. After Ctrl+X Tab the bar holds the keyboard: `drawn` are the keys its buttons answer as last drawn,
// `isKeyed` says a key of the bar's was just pressed, and `isLetGo` has the next drawing hand the keyboard back.
const KEYS = 'fmucra'
let drawn = ''
let isKeyed = false
let isLetGo = false
let bandColumns: number | undefined // the width the app gives the bar's row: the message box's, less the frame's padding
// What the store holds, read once and kept: a redraw asks the app only for what can have changed.
let kept: Kept | undefined
let saving: Promise<void> = Promise.resolve() // a press that saves waits for the one before it
const heldUp = new Set<Row>() // the rows whose stored choice was held against the options this chat started with
let isKeptOld = false // another chat may have changed the store: it is read again at the next redraw
let writes = 0 // a reading of the store begun before the bar last wrote to it is not kept

type Kept = { isShut: boolean; look: unknown; mode: Mode | undefined; picks: Defaults; hasLimits: boolean }

// Said in the chat only: a notice has no room for it. An open chat keeps the options it started with.
const HOW = ' To change the model, type /plugin configure prompt-bar@prompt-bar-share in Claude Code in a terminal, or /plugins in VS Code. Then start a new chat.'

// What to do about a time-out depends on what can still be turned down, and where a model is chosen on the bar that
// was pressed: only the frameless bar has Model/Effort.
function failure(name: string, status: number | null | undefined, reason: string | undefined, effort: string | undefined, hasChooser: boolean) {
  const code = typeof status === 'number' && Number.isInteger(status) ? status : 0
  const advice: Record<number, string> = {
    400: 'Check the selected version, reasoning level and spending limit.',
    401: 'Check your Claude sign-in.',
    403: `Access denied. Check your plan, or choose another model in ${hasChooser ? 'Model/Effort' : 'the plugin settings'}.`,
    404: `Model unavailable. Choose a supported version in ${hasChooser ? 'Model/Effort' : 'the plugin settings'}.`,
    408: 'Request timed out. Check your connection before retrying.',
    429: 'Usage or rate limit reached. Wait for the limit to reset.',
    529: 'Claude is overloaded. Try later.',
  }
  if (code) return `${name} failed (${code}): ${advice[code] ?? (code >= 500 ? 'Claude service unavailable. Try later.' : 'Check the connection and model settings.')} Your draft is unchanged.`
  if (reason === 'aborted') {
    const quicker = effort !== undefined && effort !== 'low' ? 'A lower reasoning level is quicker.' : 'Press it again, or choose a quicker model.'
    return `${name} timed out. ${quicker} Your draft is unchanged.`
  }
  if (reason === 'empty-reply') return `${name} got nothing back from the model. Press it again. Your draft is unchanged.`
  return `${name} failed. Check the connection and model settings. Your draft is unchanged.`
}

// The box takes a text without the marks a terminal draws as nothing, and a line break is a line break.
const plain = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '')
const alike = (a: string, b: string) => plain(a) === plain(b)

// The terminal shows a text over about 10,000 characters with its middle folded away behind this mark.
const FOLD = /\[(?:\.\.\.|…)Truncated text #\d+[^\]\r\n]*\]/
const isFolded = (text: string) => FOLD.test(text)

/** Whether the box shows this text with its middle folded away: the pieces left standing are the text's own, in order. */
function folds(box: string, text: string): boolean {
  const pieces = plain(box).split(new RegExp(FOLD.source, 'g'))
  const full = plain(text)
  if (pieces.length < 2 || pieces.join('').length >= full.length) return false
  const [first, last] = [pieces[0]!, pieces[pieces.length - 1]!]
  if (!full.startsWith(first) || !full.endsWith(last) || first.length + last.length > full.length) return false
  let at = first.length
  for (const piece of pieces.slice(1, -1)) {
    const found = full.indexOf(piece, at)
    if (found < 0) return false
    at = found + piece.length
  }

  return at <= full.length - last.length
}

/** Whether the box holds this text, as written or as the app shows a long one. */
const holds = (box: string, text: string) => alike(box, text) || folds(box, text)

// What stands in the box for something the bar is not given: a pasted block, a picture, a file.
const CHIPS = /\[(?:Image|Pasted text|Attachment|File|PDF|Document|Audio|Video) #\d+[^\]\r\n]*\]/gi
const PASTED = /\[Pasted text #\d+[^\]\r\n]*\]/i

// Side chat's own mark in front of a draft. The text behind it is the draft the other buttons work on.
const ASIDE = /^\s*\/btw(?:\s|$)/i
function apart(text: string): [lead: string, body: string] {
  const lead = ASIDE.test(text) ? /^\s*\/btw\s?/i.exec(text)![0] : ''

  return [lead, text.slice(lead.length)]
}

// "/compact" and "!ls" are commands; "/Game/Maps/L_Level looks dark" is a draft that starts with a path. A slash and
// one small word is a command whatever the word is: the app adds commands of its own and of other plugins.
const isOrder = (text: string) => isShell || isCommand(text) || /^[\s\u200b-\u200f\u2060]*\/[a-z][a-z0-9:_-]*(?:\s|$)/.test(text)

type Put = { how: 'done'; landed: string } | { how: 'changed' | 'refused' | 'unsure' | 'busy' }

/**
 * Puts a text in the box only while the box still holds `expected`. The app reads and writes in two steps, so this
 * keeps them as close together as they go, and never two buttons at once. `landed` is the text as the box then holds it.
 */
async function replaceCurrent($: EngineInterface, started: number, expected: string, text: string): Promise<Put> {
  if (writing) return { how: 'busy' }
  if (started !== turn) return { how: 'refused' }
  writing = true
  try {
    const now = (await $.prompt.read()).text
    if (started !== turn || !holds(now, expected)) return { how: 'changed' }
    written = text
    const filled = await $.prompt.fill({ text, mode: 'replace' })
    if (filled.isFilled) return { how: 'done', landed: typeof filled.text === 'string' && filled.text !== '' ? filled.text : text }

    if (filled.refusal !== 'unanswered') return { how: 'refused' }
    // The app can put the text in and not say so in time, or put it in later still.
    const after = (await $.prompt.read()).text
    return holds(after, text) ? { how: 'done', landed: after } : { how: 'unsure' }
  } catch {
    // The app failed part way: the text may be in the box, so it is treated as one that may still land.
    return { how: 'unsure' }
  } finally {
    if (started === turn) writing = false
  }
}

// One entry of the chat shows so much of a line and no more: the terminal less than the apps.
const ENTRY = { terminal: 1800, app: 9000 }

/** A text in pieces of at most `most` characters, cut after a line where one ends in the second half, else after a word. */
export function pieces(text: string, most: number): string[] {
  const out: string[] = []
  let rest = text
  while (rest.length > most) {
    const head = rest.slice(0, most)
    const line = head.lastIndexOf('\n')
    const end = line >= most / 2 ? line : head.lastIndexOf(' ')
    let cut = end >= most / 2 ? end + 1 : most
    // Never between the two halves of one character.
    if (cut === most && /[\ud800-\udbff]/.test(rest[cut - 1]!)) cut -= 1
    out.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut)
  }
  if (rest !== '' || out.length === 0) out.push(rest)

  return out
}

// The terminal draws a line break inside one entry as "�", so there each line is an entry of its own. A text longer
// than an entry shows goes in as several, numbered where a line does not say so by itself: nothing is cut.
function say($: EngineInterface, surface: RenderSurface, text: string) {
  const isTerminal = surface === 'terminal'
  const lines = isTerminal ? text.split(/\r?\n/).filter(line => line.trim() !== '') : [text]
  const entries = lines.flatMap(line => pieces(line, isTerminal ? ENTRY.terminal : ENTRY.app))
  entries.forEach((entry, i) => $.ui.log(!isTerminal && entries.length > 1 ? `(${i + 1}/${entries.length}) ${entry}` : entry))
}

// A rewrite that cannot go in the box is paid for: it is shown in the chat, never thrown away. The clipboard is the person's own.
// The terminal's chat puts the bar's name before every line and takes no line break, so there a whole rewrite is also kept:
// the arrow beside its button puts it in the box, line breaks and all, and Undo brings the person's own text back.
function show($: EngineInterface, surface: RenderSurface, name: string, why: string, text: string, keep?: Omit<Held, 'text'>) {
  held = keep !== undefined && surface === 'terminal' ? { ...keep, text } : undefined
  // A toast shows three short lines: the way to the box is said in few words there, and in full in the chat.
  $.ui.toast(`${why} The new text is in the chat.${held ? ' ↷ puts it in the box.' : ''}`, { timeoutMs: 10_000 })
  say($, surface, `${name}: ${why}${held ? ` Click ↷ beside ${name}, or press Ctrl+X, Tab, then r, to put it in the box.` : ` Copy it from here if you want it, or press ${name} again.`} The new text:\n${text}`)
  if (held) $.ui.invalidate('ui.render')
}

/**
 * On the terminal a press by key hands the keyboard back to the message box: one Ctrl+X Tab, one key. Without this the
 * bar keeps the keys after a press, so the next "m" of a sentence presses Master prompt and Enter folds the bar.
 */
function handBack($: EngineInterface) {
  if (!isKeyed) return
  isKeyed = false
  isLetGo = true
  $.ui.invalidate('ui.render')
}

// The start of a text. Half of an emoji is no character: cut through one, the text ends before it.
const head = (text: string, most: number) => text.slice(0, most).replace(text.length > most ? /[\ud800-\udbff]$/ : /$^/, '')

// The model's own words for the person to read in their chat: no control characters, and not without end.
const shorten = (text: string | undefined, most: number) => head((text ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim(), most)

// Why a draft was left alone, in the model's words, once came in Arabic to a person who had written English. In a script
// that the draft does not use, nobody may be able to read it. Latin letters stay: the bar itself speaks English.
const SCRIPTS = [/\p{Script=Arabic}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u, /\p{Script=Hebrew}/u, /\p{Script=Hangul}/u, /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, /\p{Script=Devanagari}/u, /\p{Script=Thai}/u]
const isForeign = (reason: string, draft: string) => SCRIPTS.some(script => script.test(reason) && !script.test(draft))

// What went wrong with a Fix Text answer, in words.
const WRONG: Readonly<Record<Change, string>> = {
  longer: 'It added words of its own', talks: 'It added words of its own', added: 'It added words of its own',
  shorter: 'It left part of your draft out', dropped: 'It left part of your draft out',
  translated: 'It came back in another language',
  allows: 'It lost a "no" or a "don\'t"',
  forbids: 'It added a "no" or a "don\'t" that you did not write',
  swapped: 'It put another word or number in place of one that matters',
  weakened: 'It lost or added a word like "only", "must" or "maybe"',
  unasked: 'It made an order of a question, or a question of an order',
  respelled: 'It changed a spelling that was right',
  shuffled: 'It changed the order of things',
}

// A part of the draft named in a notice: its first line of words, and no more than fits a notice.
const QUOTE = 60
function quoted(part: string) {
  const line = part.split(/\r?\n/).map(one => one.trim()).find(one => one !== '' && !/^(?:```|~~~)/.test(one)) ?? part.trim()
  const said = line.replace(/^(?:```|~~~)+|(?:```|~~~)+$/g, '').trim()
  const short = said.length > QUOTE ? head(said, QUOTE).trimEnd() + '…' : said

  return /^(?:```|~~~)/.test(part.trim()) && /\n/.test(part) ? `the code block starting "${short}"` : `"${short}"`
}

/** Ends the running rewrite at once: its request is cancelled, its answer is never used, and both buttons work again. */
function abandon($: EngineInterface): Run | undefined {
  const one = run
  if (one === undefined) return undefined
  run = undefined
  // A cancelled request costs nothing. Where the app cannot cancel, the answer is ignored when it comes.
  try { one.stop.abort() } catch { /* the answer is ignored either way */ }
  $.ui.invalidate('ui.render')

  return one
}

/** The draft the bar knew is gone, sent or cleared: nothing of it can be undone, and no rewrite of it is wanted. */
function gone($: EngineInterface, how: string) {
  const ended = abandon($)
  if (ended !== undefined) $.ui.toast(`${nameOf(ended)} stopped: ${how}.`)
  turn++
  replaced = []
  held = undefined
  undone = undefined
  writing = false
  declined = {}
  settled = undefined
  opened = undefined
  asideAt = undefined
  $.ui.invalidate('ui.render')
}

// The app waits ten seconds for a press to be answered, and then writes "did not answer within 10000ms" in the chat.
// A rewrite takes longer than that as often as not. So a press is answered when its work is done or after eight
// seconds, whichever comes first, and the work goes on to its end either way.
const PRESS_MS = 8_000
async function soon($: EngineInterface, work: Promise<unknown>) {
  handBack($)
  const done = new AbortController()
  const ended = work.finally(() => done.abort())
  let wait: Promise<unknown>
  try {
    wait = Promise.resolve($.clock.sleep(PRESS_MS, { signal: done.signal })).catch(() => undefined)
  } catch {
    // No clock to wait by: the press is answered when the work is done.
    return ended
  }

  return Promise.race([ended, wait])
}

// The time, where there is a clock to ask: without one nothing is taken for a double click.
async function clock($: EngineInterface): Promise<number> {
  try {
    return await $.clock.now()
  } catch {
    return NaN
  }
}

const settle = ($: EngineInterface, by: NonNullable<typeof settled>['by']) => { settled = { by, at: clock($) } }

/** Whether a press on this button is an echo of the one before it, and not a wish of its own. */
async function isEcho($: EngineInterface, by: NonNullable<typeof settled>['by']): Promise<boolean> {
  if (settled?.by !== by) return false
  const [then, now] = await Promise.all([settled.at, clock($)])

  return now - then >= 0 && now - then < DOUBLE_MS
}

// This plugin's name, by which the app marks the bar's own writing in the box.
function own($: EngineInterface): string | undefined {
  try {
    return $.plugin.name
  } catch {
    return undefined
  }
}

/** Looks at the box when something else may have taken the draft: an emptied box ends what hung on it. */
async function emptied($: EngineInterface) {
  if (run === undefined && replaced.length === 0) return
  const [owner, started] = [session, turn]
  const now = await $.prompt.read().then(box => box.text, () => undefined)
  if (owner !== session || started !== turn || now === undefined || now.trim() !== '') return
  gone($, 'the draft it was working on is gone')
}

// What stands under a new rewrite must be what the box held. An older one that the person has since changed can never
// be undone again, so it goes: an Undo that could only refuse is not left lit.
function remember(entry: Entry) {
  const top = replaced[replaced.length - 1]
  if (top !== undefined && !holds(entry.draft, top.result) && !holds(entry.draft, top.sent) && !alike(entry.draft, top.draft)) replaced = []
  replaced.push(entry)
}

/** The Undo that can act now: the newest rewrite, unless a press found the box edited since. */
const lit = (): Job | undefined => {
  const last = replaced[replaced.length - 1]

  return run === undefined && last !== undefined && !last.isAsleep ? last.job : undefined
}

const stillWorking = (busy: Run) => `${nameOf(busy)} is still working. Wait for it, or press ${STOP} on it.`

/** `isPick`: the press chose the mode as well, which is worth a word where there is no draft to start on. */
export async function rewrite($: EngineInterface, surface: RenderSurface, job: Job, defaults: Defaults, isFloating: boolean, mode: Mode = 'standard', isPick = false) {
  if (writing) return
  if (run === undefined && !isPick && settled?.by === job) {
    const before = turn
    if (await isEcho($, job) || before !== turn || writing) return
  }
  const busy = run
  if (busy !== undefined) {
    if (busy.job !== job) {
      // A press that does nothing looks broken.
      $.ui.toast(stillWorking(busy))
      return
    }
    // The working button stops its own rewrite. The second click of a double click is no wish to stop.
    const now = await clock($)
    if (run !== busy || writing || busy.at === undefined || now - busy.at < DOUBLE_MS) return
    abandon($)
    settle($, job)
    $.ui.toast(`${nameOf(busy)} stopped. Your draft is unchanged.`)
    return
  }
  const mine: Run = run = { job, mode, stop: new AbortController() }
  const started = turn
  const isLive = () => run === mine && started === turn
  const name = nameOf(mine)
  const isExpert = isAdvanced(mine)
  let isIn = false
  let isWorked = false // it got as far as an answer, asked for or kept: from then on its end is one to settle
  // A second press on the same draft asks for the rewrite anyway. When that brings nothing either, a third would not.
  let isForced = false
  const nothing = () => {
    $.ui.toast('There is nothing here to rewrite. Add what you want done.', { timeoutMs: 10_000 })
    $.ui.log(`${name} did not rewrite your draft: there is nothing in it to rewrite. Add what you want done.`)
  }
  // Some desktop views miss transient notifications. Never log draft text or raw errors.
  const failed = (notice: string, summary = notice) => {
    $.ui.toast(notice, { timeoutMs: 8000 })
    $.ui.log(summary)
  }
  try {
    $.ui.invalidate('ui.render')
    const [box, at] = await Promise.all([$.prompt.read(), clock($)])
    mine.at = at
    if (!isLive()) return
    // Behind Side chat's /btw stands the draft itself: it is rewritten, and /btw stays in front.
    const [lead, draft] = apart(box.text)
    if (draft.trim() === '') {
      $.ui.toast(isPick ? `${TITLE[mode]} is on. Type ${lead === '' ? 'a draft' : 'your question after /btw'}, then press it.`
        : lead === '' ? `Type a draft first, then press ${name}.` : `Type your question after /btw first, then press ${name}.`)
      return
    }
    if (isOrder(draft)) {
      $.ui.toast(`That is a command, so ${name} left it as it is.`)
      return
    }
    // A pasted block stands in the box as a mark, and the mark is all the bar is given: with nothing typed beside
    // it there are no words to work on, and a request would be paid for nothing.
    if (draft.replace(CHIPS, '').replace(/[\s\p{P}]/gu, '') === '') {
      $.ui.toast(PASTED.test(draft)
        ? `${name} cannot read a pasted block, and there is nothing else in the draft. Paste it again to expand it, or type what you want. No request sent.`
        : `There are no words in the draft for ${name} to work on. Type what you want first. No request sent.`, { timeoutMs: 8000 })
      return
    }
    const isPartlyRead = PASTED.test(draft)
    // The terminal hands over a very long draft with its middle folded away: a rewrite of the two ends would be sent
    // with the untouched middle between them.
    if (isFolded(draft)) {
      failed(`This draft is too long for ${name} to read whole, so it was left as it is. No request sent.`)
      return
    }
    // The replacement row and the floating buttons must use the same saved choices.
    const row: Row = isExpert ? 'advanced' : job
    const selected = isFloating && surface === 'desktop' ? await choice($, defaults, row) : inUse(defaults)[row]
    if (!isLive()) return
    if (!offers(selected.model) || !EFFORTS.some(one => one.id === selected.effort)) {
      const word = isFloating && surface === 'desktop'
        ? `${name} paused: the saved model or level is not one it offers. Choose one in Model/Effort, or change it in the plugin settings. No request sent.`
        : `${name} paused. Choose a valid model and effort in the plugin settings. No request sent.`
      failed(word, isFloating && surface === 'desktop' ? word : word + HOW)
      return
    }
    const model = selected.model
    // Retain the preference for the next model, but omit unsupported request fields.
    const effort = efforts(model).length ? fit(selected.effort, model) as ModelEffort : undefined
    const full = (text: string) => lead + text
    // Fix Text, Undo, Fix Text on the same draft: the answer is the one it had, so it is not asked and paid for again.
    const again = job === 'fix' && undone !== undefined && alike(undone.draft, draft) && undone.model === model && undone.effort === (effort ?? '') ? undone.result : undefined
    let text = again ?? ''
    isWorked = true
    let notes: string | undefined
    if (again === undefined) {
      // A long draft comes back as long: a character is a token at most.
      const room = Math.min(32_000, Math.max(8000, draft.length))
      const left = declined[mode]
      isForced = job === 'master' && left !== undefined && same(draft, left)
      const request = job === 'master' ? ask(draft, await recent($), isForced) : askFix(draft)
      if (!isLive()) return
      // A new request is for the draft as it is now: an older rewrite that was kept is not offered any more.
      if (held) {
        held = undefined
        $.ui.invalidate('ui.render')
      }
      const asked = job === 'fix'
        ? $.model.complete({
            model,
            system: FIX_SYSTEM,
            prompt: request,
            // Thinking spends from the same cap.
            maxTokens: !effort || effort === 'low' ? room : 32_000,
            ...(effort ? { effort } : {}),
            timeoutMs: (!effort || effort === 'low') && room === 8000 ? 60_000 : 180_000,
          }, { signal: mine.stop.signal })
        : $.model.complete({
            model,
            system: isExpert ? ADVANCED : SYSTEM,
            prompt: request,
            // Thinking spends from the same cap, and the higher levels take minutes.
            maxTokens: 32_000,
            ...(effort ? { effort } : {}),
            ...(effort && effort !== 'low' ? { thinking: true } : {}),
            // A full brief can take a minute or more to write on a long draft.
            timeoutMs: effort === 'xhigh' || effort === 'max' ? 600_000 : isExpert ? 300_000 : 180_000,
          }, { signal: mine.stop.signal })
      let isRefused = false
      const reply = await asked.catch((error: unknown) => {
        // Claude Code would not send it at all: a model that an organization has not allowed fails like this every
        // time, whatever the connection. Its own words are not shown.
        isRefused = /\bmodel\b|allow/i.test(error instanceof Error ? error.message : String(error))
        if (!isRefused) throw error
        return undefined
      })
      // Stopped, sent or cleared meanwhile: that was said when it happened, and this answer is nobody's.
      if (!isLive()) return
      if (isRefused) {
        const [kind, exact] = [family(model), version(model)]
        const hasChooser = isFloating && surface === 'desktop'
        const word = `${name} could not use ${exact === undefined ? kind : `${kind} ${exact}`}: Claude Code refused the request. Your organization may not allow this model. Choose another in ${hasChooser ? 'Model/Effort' : 'the plugin settings'}. Your draft is unchanged.`
        failed(word, hasChooser ? word : word + HOW)
        return
      }
      if (!reply?.isAnswered) {
        const hasChooser = isFloating && surface === 'desktop', status = reply?.reason === 'api-error' ? reply.status : undefined
        const word = failure(name, status, reply?.reason, effort, hasChooser)
        failed(word, !hasChooser && (status === 403 || status === 404) ? word + HOW : word)
        return
      }
      if (typeof reply.text !== 'string') {
        failed(`${name} returned an invalid reply. Your draft is unchanged.`)
        return
      }
      const cap = job === 'fix' && (!effort || effort === 'low') ? room : 32_000
      const isCapped = (reply.usage?.output_tokens ?? 0) >= cap
      if (isCapped || (job === 'master' && isCut(reply.text))) {
        // Not cut by length but unusable, often a question back: the next press asks for the rewrite anyway.
        if (job === 'master' && !isCapped) declined[mode] = draft
        const got = shorten(reply.text, 8000)
        if (got === '') failed(`${name} came back empty. Your draft is unchanged. Press it again.`)
        else show($, surface, name, 'It came back incomplete, so your draft was left as it is.', got)
        return
      }
      const { notes: said, prompt, kept: keptAs } = job === 'master' ? parts(reply.text) : { notes: undefined, prompt: reply.text, kept: undefined }
      if (keptAs !== undefined) {
        if (isForced) return nothing()
        // Said in the chat as well: a toast is gone in seconds, and not every surface shows one.
        declined[mode] = draft
        // The model's line may or may not end in a full stop: it gets exactly one. Advanced may ask something back
        // here: then the line keeps its question mark, and the answer belongs in the draft.
        const reason = isForeign(keptAs, draft) ? '' : shorten(keptAs, 300).replace(/[\s.!…]+$/, '')
        if (/[?؟？]$/.test(reason)) {
          $.ui.toast(`${name} left your draft as it is: ${reason} Add the answer to your draft, or press it again to rewrite it anyway.`, { timeoutMs: 10_000 })
          $.ui.log(`${name} did not rewrite your draft: ${reason} Add the answer to your draft, or press ${name} again to rewrite it anyway.`)
          return
        }
        $.ui.toast(`${name} left your draft as it is${reason ? ': ' + reason : ''}. Press it again to rewrite it anyway.`, { timeoutMs: 10_000 })
        $.ui.log(`${name} did not rewrite your draft${reason ? ': ' + reason : ''}. Press ${name} again to rewrite it anyway, or add what you want done.`)
        return
      }
      // The Advanced brief stands by itself: it is asked for no notes, and shows none.
      notes = isExpert ? undefined : said
      text = clean(prompt, draft, job)
      if (text === '') {
        if (job === 'master') declined[mode] = draft
        const got = shorten(prompt, 8000)
        if (got === '') failed(`${name} came back empty. Your draft is unchanged. Press it again.`)
        else show($, surface, name, 'It came back in a form that cannot go in the box, so your draft was left as it is.', got)
        return
      }
      if (job === 'fix') {
        const lostPart = lost(draft, text)
        const wrong = lostPart === undefined ? changed(draft, text) : undefined
        if (lostPart !== undefined || wrong !== undefined) {
          show($, surface, name, `${wrong === undefined ? `It changed ${quoted(lostPart!)}` : WRONG[wrong] ?? 'It changed what you asked for'}, so your draft was left as it is.`, text, { job, mode, model, effort: effort ?? '' })
          return
        }
        if (text === draft.trim()) {
          $.ui.toast('No changes made.')
          return
        }
      }
      if (job === 'master' && same(text, draft)) {
        if (isForced) return nothing()
        declined[mode] = draft
        $.ui.toast(`${name} came back the same as your draft. Press it again to rewrite it anyway.`, { timeoutMs: 10_000 })
        $.ui.log(`${name} did not change your draft. Press it again to rewrite it anyway, or add what you want done.`)
        return
      }
      if (job === 'master') declined = {}
    }
    const made = { job, mode, draft, sent: text, model, effort: effort ?? '' }
    const put = await replaceCurrent($, started, box.text, full(text))
    if (!isLive()) return
    // The text may still land: then Undo has to know the draft.
    if (put.how === 'unsure') remember({ ...made, result: text })
    if (put.how !== 'done') {
      show($, surface, name, put.how === 'changed' ? 'You changed the draft meanwhile, so it was left alone.' : 'The prompt box did not take it.', text, { job, mode, model, effort: effort ?? '' })
      return
    }
    isIn = true
    held = undefined
    undone = undefined
    remember({ ...made, result: apart(put.landed)[1] })
    const absent = job === 'master' ? lost(uncountedDraft(uncoded(draft, text), text), text, true) : undefined
    // The words around a pasted block are all that was read: said, so the person does not take the block for checked.
    const unread = isPartlyRead ? ' The pasted block was not read: it stays as it is.' : ''
    // A "no" typed for "now" is mended like any slip, and where it was no slip the text now says the opposite: said.
    const isSlip = job === 'fix' && slips(draft, text) > 0
    const doubt = isSlip ? ' It took a "no" for a slip of another word: check that.' : ''
    const word = job === 'fix' ? `${again === undefined ? 'Text fixed.' : 'Text fixed again, the same as before.'}${doubt}${unread} Read it, then send.` : `${name} is in the box${absent === undefined ? '' : `, but without ${quoted(absent)}`}.${unread} Read it, then send.`
    $.ui.toast(word, absent === undefined && !isPartlyRead && !isSlip ? undefined : { timeoutMs: 10_000 })
    // Here the text in the box may be wrong, and a notice is gone in ten seconds: it stays in the chat too.
    if (absent !== undefined || isSlip) $.ui.log(word)
    // A line in the chat for the person to read; it is not sent to the model.
    const commentary = shorten(notes, 1600)
    if (commentary) say($, surface, `How a pro would take this (for you only, not sent):\n${commentary}`)
  } catch {
    // Once the text is in the box, a notice that failed is no reason to say the draft is unchanged.
    if (isLive() && !isIn) failed(`${name} could not finish. Check the connection, then press it again. Your draft is unchanged.`)
  } finally {
    // Only its own lock: a rewrite that was stopped must not open the door of the one started after it.
    if (run === mine) {
      run = undefined
      if (isWorked) settle($, job)
      $.ui.invalidate('ui.render')
    }
  }
}

async function recent($: EngineInterface) {
  // Most rows of a working session are tool calls with no words: asked for twelve, there was often nothing left to read.
  const said = await $.session.messages({ last: 80 }).catch(() => [])

  return Array.isArray(said) ? said : []
}

/** Puts the kept rewrite in the box in place of what is there, which Undo brings back. Where the box will not take it, the clipboard does. */
async function use($: EngineInterface, surface: RenderSurface, job: Job) {
  const one = held
  if (one?.job !== job || run !== undefined || writing) return
  const started = turn
  const current = (await $.prompt.read()).text
  if (started !== turn || held !== one || run !== undefined) return
  // In shell mode the box runs what it holds: a rewrite there would be run as a command, line by line.
  if (isShell) {
    $.ui.toast('The box is in shell mode, so the rewrite stays here. Leave shell mode, then press ↷ again.')
    return
  }
  // Side chat's /btw stays in front, as it does for a rewrite that goes in by itself.
  const [lead, body] = apart(current)
  if (alike(body, one.text)) {
    held = undefined
    $.ui.invalidate('ui.render')
    return
  }
  const put = await replaceCurrent($, started, current, lead + one.text)
  if (started !== turn || held !== one) return
  if (put.how === 'done' || put.how === 'unsure') {
    remember({ job, mode: one.mode, draft: body, result: put.how === 'done' ? apart(put.landed)[1] : one.text, sent: one.text, model: one.model, effort: one.effort })
    if (put.how === 'done') {
      held = undefined
      undone = undefined
      $.ui.toast(body.trim() === '' ? `The ${nameOf(one)} rewrite is in the box.` : `The ${nameOf(one)} rewrite is in the box. Undo brings your own text back.`)
    }
  } else if (put.how === 'changed' || put.how === 'busy') {
    $.ui.toast('You were typing, so the box was left alone. Press ↷ again.')
  } else {
    // The box refused: the press asked for the text, so it goes where a paste finds it.
    const copied = await $.ui.copy({ text: one.text, surface }).catch(() => undefined)
    if (started !== turn || held !== one) return
    $.ui.toast(copied?.isCopied ? 'The prompt box did not take it, so the rewrite is on your clipboard: paste it.' : 'The prompt box did not take it. The rewrite is still in the chat.', { timeoutMs: 8000 })
  }
  $.ui.invalidate('ui.render')
}

// --- Standard and Advanced -----------------------------------------------------------------------------------------

const modeIn = (saved: Kept) => unsaved ?? saved.mode

/** Remembers the mode from chat to chat. It counts at once, whatever the store does with it. */
async function setMode($: EngineInterface, mode: Mode) {
  unsaved = mode
  // Another wish came in between: the next press of Master prompt is no echo of the last.
  settled = undefined
  $.ui.invalidate('ui.render')
  try {
    await $.store.set('master.mode', mode)
    forget()
    if (unsaved === mode) unsaved = undefined
    $.ui.invalidate('ui.render')
  } catch {
    if (unsaved === mode) $.ui.toast(`Could not save the choice, so ${TITLE[mode]} counts for this chat only.`)
  }
}

/** Whether the modes' panel has its place over the floating bar as it was last drawn: across, and up. */
const hasPlace = () => spot !== undefined && spot.wide >= MODES_WIDTH && spot.reach >= ROWS + PANEL.rows

/** Opens the two modes to choose from, over the floating bar or in the framed bar's row. */
async function offer($: EngineInterface, where: 'modes' | 'row') {
  const now = await clock($)
  // In the row the modes would take the place of the button that stops the rewrite.
  if (where === 'row' && run !== undefined) {
    $.ui.toast(stillWorking(run))
    return
  }
  if (opened === where) {
    // The second click of a double click asks for nothing.
    if (openedAt === undefined || !(now - openedAt < DOUBLE_MS)) $.ui.toast('Pick Standard or Advanced first. The bar remembers it.')
    return
  }
  // So does a double click on the mark that shut the row: the arrow stands where the mark was.
  if (where === 'row' && openedAt !== undefined && now - openedAt < DOUBLE_MS) return
  opened = where
  openedAt = now
  if (where === 'row') {
    swapping?.cancel()
    // The very first choice takes some reading.
    const isFirst = unsaved === undefined && kept?.mode === undefined
    swapping = $.clock.after(isFirst ? 3 * SWAP_MS : SWAP_MS, () => {
      if (opened !== 'row') return
      opened = undefined
      $.ui.invalidate('ui.render')
    })
  }
  $.ui.invalidate('ui.render')
}

/** Master prompt itself: the mode in use, at once. The first time ever it asks which one, where there is a place to ask. */
async function master($: EngineInterface, surface: RenderSurface, defaults: Defaults, isFloating: boolean, where?: 'modes' | 'row') {
  // While something works, the press is about that.
  if (run !== undefined || writing) return rewrite($, surface, 'master', defaults, isFloating)
  const started = turn
  const mode = modeIn(await keptOf($, defaults))
  if (started !== turn) return
  if (run === undefined && mode === undefined && (where === 'row' || (where === 'modes' && hasPlace()))) {
    await offer($, where)
    // The row has no room for the few words that the panel says.
    if (where === 'row' && opened === 'row') $.ui.toast('Standard is short and clear. Advanced is a full expert brief, with more to read. Pick one: the bar remembers it.', { timeoutMs: 8000 })
    return
  }
  if (opened === 'modes' && run === undefined) opened = undefined

  return rewrite($, surface, 'master', defaults, isFloating, mode)
}

/** A mode picked in the panel or in the row: it is remembered, and its rewrite starts at once. */
async function pick($: EngineInterface, surface: RenderSurface, mode: Mode, defaults: Defaults, isFloating: boolean) {
  const started = turn
  const now = await clock($)
  if (started !== turn) return
  const busy = run
  if (busy !== undefined) {
    // The second click of a double click on the same mode is no second wish.
    if (busy.job !== 'master' || busy.mode !== mode || (busy.at !== undefined && !(now - busy.at < DOUBLE_MS))) $.ui.toast(stillWorking(busy))
    return
  }
  if (opened === 'row') {
    // The row's buttons come up under the pointer: the second click that brought them chooses nothing.
    if (openedAt !== undefined && now - openedAt < DOUBLE_MS) return
    opened = undefined
    openedAt = now
  }
  await Promise.all([setMode($, mode), rewrite($, surface, 'master', defaults, isFloating, mode, true)])
}

/** The row's way back to the buttons, with nothing chosen. */
async function goBack($: EngineInterface) {
  const now = await clock($)
  if (opened !== 'row' || (openedAt !== undefined && now - openedAt < DOUBLE_MS)) return
  opened = undefined
  openedAt = now
  $.ui.invalidate('ui.render')
}

/** The terminal's switch: one key, for a bar that hands the keyboard back after each. It starts nothing. */
async function flip($: EngineInterface, defaults: Defaults) {
  const mode = modeIn(await keptOf($, defaults)) === 'advanced' ? 'standard' : 'advanced'
  $.ui.toast(mode === 'advanced'
    ? 'Advanced is on: Master now writes a full expert brief. Click ⇄ or press Ctrl+X, Tab, a for Standard.'
    : 'Standard is on: Master now writes a short, clear prompt. Click ⇄ or press Ctrl+X, Tab, a for Advanced.')
  await setMode($, mode)
}

async function undo($: EngineInterface, job: Job) {
  const busy = run
  if (busy !== undefined) {
    if (replaced[replaced.length - 1]?.job === job) $.ui.toast(`${nameOf(busy)} is still working. Undo works once it is done.`)
    return
  }
  // A second quick press read the same draft while the first was still putting it back: one press, one step.
  if (undoing) return
  undoing = true
  const owner = session
  try {
    // Nor does the second click of a double click take back the rewrite under it: nothing brings that one forward again.
    if (await isEcho($, `undo-${job}`)) return
    await back($, job)
  } finally {
    if (owner === session) undoing = false
  }
}

async function back($: EngineInterface, job: Job, isAgain = false): Promise<void> {
  const started = turn
  const last = replaced[replaced.length - 1]
  if (run !== undefined) return
  if (last?.job !== job) {
    // A press that does nothing looks broken. After a step back by this same press there is nothing to add.
    if (!isAgain) $.ui.toast(last !== undefined && replaced.some(one => one.job === job) ? `Undo ${nameOf(last)} first: it came after.` : 'Nothing to undo.')
    return
  }
  const current = (await $.prompt.read()).text
  if (run !== undefined || started !== turn || replaced[replaced.length - 1] !== last) return
  // Side chat's /btw may have come or gone since: it is no edit, and it stays where it is.
  const [lead, body] = apart(current)
  if (alike(body, last.draft) || alike(current, last.draft)) {
    // That text never landed, or is undone already.
    replaced.pop()
    $.ui.invalidate('ui.render')
    return back($, job, true)
  }
  const isThere = [body, current].some(box => holds(box, last.result) || holds(box, last.sent) ||
    (finished !== undefined && alike(finished.sent, last.sent) && alike(box, finished.box)))
  if (!isThere) {
    // It can do nothing as the box stands, so it stops looking as if it could. With the edit taken back, it works again.
    last.isAsleep = true
    $.ui.toast('You edited the rewrite, so Undo left your newer text alone. Take the edit back and Undo works again.')
    $.ui.invalidate('ui.render')
    return
  }
  last.isAsleep = false
  const put = await replaceCurrent($, started, current, lead + last.draft)
  if (started !== turn) return
  if (put.how === 'done') {
    if (replaced[replaced.length - 1] === last) replaced.pop()
    settle($, `undo-${job}`)
    if (last.job === 'fix') undone = { draft: last.draft, result: last.sent, model: last.model, effort: last.effort }
  } else if (put.how === 'changed') $.ui.toast('The text changed meanwhile, so Undo left it alone.')
  else if (put.how !== 'busy') $.ui.toast('The prompt box did not take your draft back. Try again.')
  $.ui.invalidate('ui.render')
}

// The app opens a side chat for a prompt that starts with /btw. The draft is kept behind it, and a second press takes it off again.
async function side($: EngineInterface) {
  const busy = run
  if (busy !== undefined) {
    // Changing the box now would keep the rewrite out of it.
    $.ui.toast(`${nameOf(busy)} is still working. ${SIDE_KEY} opens a side chat meanwhile.`)
    return
  }
  // A press that arrives while another is still writing is the same double click.
  if (writing || siding) return
  siding = true
  const owner = session
  try {
    const started = turn
    const [box, now] = await Promise.all([$.prompt.read(), clock($)])
    const draft = box.text
    if (started !== turn || run !== undefined) return
    const isAside = ASIDE.test(draft)
    // The second click of a double click would take /btw off again, and Enter would then go to the main chat.
    if (isAside && asideAt !== undefined && now - asideAt >= 0 && now - asideAt < DOUBLE_MS) return
    if (!isAside && isOrder(draft)) {
      $.ui.toast('That is a command, so Side chat left it as it is.')
      return
    }
    const text = isAside ? draft.replace(/^\s*\/btw\s?/i, '') : `/btw ${draft}`
    const put = await replaceCurrent($, started, draft, text)
    if (started !== turn || put.how === 'busy') return
    if (put.how !== 'done') $.ui.toast(`The prompt box did not take it. ${SIDE_KEY} opens a side chat too.`)
    else if (isAside) {
      asideAt = undefined
      // Said, so that the last word on screen is never "Enter opens a side chat" when it no longer does.
      $.ui.toast(text.trim() === '' ? 'Side chat is off.' : 'Side chat is off: Enter sends this to the main chat.')
    } else {
      asideAt = Number.isFinite(now) ? now : undefined
      $.ui.toast(draft.trim() === '' ? 'Type your question, then press Enter: it opens in a side chat.' : 'Press Enter: your text opens in a side chat.')
    }
  } finally {
    if (owner === session) siding = false
  }
}

/** What the bar says about releases: a button for one that is out, a note for one that is on disk and waits for a new chat. */
function notice(): { version: string; isNote: boolean } | undefined {
  if (latest !== undefined && (installedVersion === undefined || isNewer(latest, installedVersion))) return { version: latest, isNote: false }

  return installedVersion === undefined ? undefined : { version: installedVersion, isNote: true }
}

async function update($: EngineInterface, surface: RenderSurface) {
  const version = notice()?.isNote === false ? latest : undefined // a check can finish while the update runs
  if (updating || version === undefined) return
  updating = true
  $.ui.invalidate('ui.render')
  try {
    const got = await apply($, version)
    const isWaiting = !(await load($, surface, run !== undefined || replaced.length > 0))
    // The note names what is on disk, whatever is released later.
    installedVersion = isWaiting ? got : undefined
    // A version on the way to the one that was asked for is news too: its note stands until the next look for a release.
    if (latest !== undefined && (latest === version || !isNewer(latest, got))) latest = undefined
    const short = isNewer(version, got) ? ` ${version} is not in your marketplace yet, or needs a newer Claude Code.` : ''
    $.ui.toast(`Prompt Bar ${got} is installed.${isWaiting ? ' A new chat uses it.' : ''}${short}`, { timeoutMs: 8000 })
    // The note stays on the bar where the update waits; where it does not, the chat keeps the word.
    if (!isWaiting || short !== '') $.ui.log(`Prompt Bar ${got} is installed.${short}`)
  } catch (error) {
    // In the chat as well: not every view shows a toast, and the button going back by itself says nothing.
    const said = `Prompt Bar could not update: ${error instanceof Error && error.message ? error.message : 'unknown reason'}. ${error instanceof Unsure ? 'Open a new chat to see which version you have.' : 'Nothing was changed.'}`
    $.ui.toast(said, { timeoutMs: 8000 })
    $.ui.log(said)
  } finally {
    updating = false
    $.ui.invalidate('ui.render')
  }
}

// Asked a few seconds after the start, after a /clear or a resume, and once an hour in a window that stays open:
// check() itself goes to GitHub once a day at most.
function look($: EngineInterface) {
  if (!wantsUpdates) return
  const owner = session
  updateCheck?.cancel()
  updateCheck = $.clock.after(CHECK_AFTER_MS, async () => {
    // Offline or refused: what was known stays, and the next look asks again.
    const found = await check($).catch(() => undefined)
    if (owner !== session) return
    latest = found
    $.ui.invalidate('ui.render')
  })
}

// Only the minutes move by themselves; this redraws the bar and asks no model.
function tick($: EngineInterface) {
  ticking?.cancel()
  ticks = 0
  ticking = $.clock.every(TICK_MS, () => {
    calm()
    ticks += 1
    if (ticks % MINUTE_TICKS === 0) isKeptOld = true
    if (ticks % HOUR_TICKS === 0) look($)
    $.ui.invalidate('ui.render')
  })
}

type Defaults = Record<Row, Choice>

/** Advanced as it is used: what it leaves to Master prompt, filled in from there. */
const filled = (own: Choice, master: Choice): Choice => ({ model: own.model === SAME ? master.model : own.model, effort: own.effort === SAME ? fit(master.effort, master.model) : own.effort })
/** The options as they are used, with nothing left at "same". */
const inUse = (defaults: Defaults): Defaults => ({ ...defaults, advanced: filled(defaults.advanced, defaults.master) })

// Kept for next time. A store that cannot be written changes nothing now: the same is worked out again.
async function note($: EngineInterface, key: string, value: string | undefined) {
  try {
    if (value === undefined) await $.store.delete(key)
    else await $.store.set(key, value)
  } catch { /* asked again next time */ }
}

/**
 * What the floating bar's chooser has set, over the plugin's options: it is remembered from chat to chat. Beside a
 * choice stands the option it was made over. An option changed since then is the person's newer word, and wins.
 * `leader` is Master prompt's choice where it is known already: read twice, the two rows could show two answers.
 */
async function choice($: EngineInterface, defaults: Defaults, job: Row, leader?: Choice): Promise<Choice> {
  const [saved, level, over] = await Promise.all([$.store.get(`${job}.model`), $.store.get(`${job}.effort`), $.store.get(`${job}.over`)])
  const set = defaults[job]
  const was = typeof over === 'string' ? over.split('|') : undefined
  const isNewModel = was !== undefined && was[0] !== set.model
  const isNewEffort = was !== undefined && was[1] !== set.effort
  // Only a missing key means first use. Never turn a stale ID into a paid default.
  let value = saved === undefined || isNewModel ? set.model : saved
  let requested = level === undefined || isNewEffort || isNewModel ? set.effort : level
  // Once in a chat: one that is still open with the old option must not wipe what was picked in a newer chat.
  const isFirst = !heldUp.has(job)
  heldUp.add(job)
  if (isFirst && (saved !== undefined || level !== undefined) && (was === undefined || isNewModel || isNewEffort)) {
    await Promise.all([
      note($, `${job}.over`, `${set.model}|${set.effort}`),
      isNewModel ? note($, `${job}.model`, undefined) : undefined,
      isNewModel || isNewEffort ? note($, `${job}.effort`, undefined) : undefined,
    ])
  }
  // Until it has a choice of its own, Advanced goes with Master prompt, whatever that is set to by now.
  if (job === 'advanced' && (value === SAME || requested === SAME)) {
    const master = leader ?? await choice($, defaults, 'master')
    if (value === SAME) value = master.model
    if (requested === SAME) requested = master.effort
  }
  const model = typeof value === 'string' && offers(value) ? value : ''
  const effort = typeof requested === 'string' && EFFORTS.some(one => one.id === requested) ? requested : ''
  return { model, effort: fit(effort, model) }
}

async function choices($: EngineInterface, defaults: Defaults): Promise<Defaults> {
  const [fix, master] = await Promise.all([choice($, defaults, 'fix'), choice($, defaults, 'master')])
  return { fix, master, advanced: await choice($, defaults, 'advanced', master) }
}

/** What the bar wrote to the store is read back at the next redraw. */
function forget() {
  kept = undefined
  writes++
}

/** The fold, the look, the mode and the choices, from the store the first time and from memory after that. */
async function keptOf($: EngineInterface, defaults: Defaults): Promise<Kept> {
  if (kept !== undefined && !isKeptOld) return kept
  const [owner, written] = [session, writes]
  try {
    const [shut, look, limits, mode, picks] = await Promise.all([$.store.get('shut'), $.store.get('look'), $.store.get('limits'), $.store.get('master.mode'), choices($, defaults)])
    // A mode this copy does not know is no choice.
    const read: Kept = { isShut: shut === true, look, mode: isMode(mode) ? mode : undefined, picks, hasLimits: limits === 'yes' }
    if (owner === session && written === writes) {
      kept = read
      isKeptOld = false
    }

    return read
  } catch {
    // A store that cannot be read hides nothing: the bar stands open with the options, and it is asked again next time.
    return kept ?? { isShut: false, look: undefined, mode: undefined, picks: inUse(defaults), hasLimits: true }
  }
}

/** Folds the bar to its arrow, or opens it, and remembers it. Where the store takes nothing the bar stays, and says so. */
async function setShut($: EngineInterface, isShut: boolean) {
  try {
    await $.store.set('shut', isShut)
  } catch {
    $.ui.toast('Could not save the Prompt Bar settings, so the bar stays as it is.')
    return
  }
  forget()
  if (opened === 'row') opened = undefined
  $.ui.invalidate('ui.render')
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
  const [usage, now] = await Promise.all([(async () => $.session.usage())().catch(() => undefined), $.clock.now()])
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
    // With tokens in the window an answer has come, and with it whatever limits this account has.
    hasAnswered: typeof tokens === 'number' && tokens > 0,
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

const BLANK = { context: { percent: undefined }, rateLimits: [], promptCache: undefined, now: 0, hasAnswered: false }

/**
 * What a bar is drawn from: what it saved itself, and the session's readings. The first comes from memory after the
 * first time, so a redraw waits on the readings alone. Folded to its arrow the bar shows no reading, and asks for none.
 */
async function seen($: EngineInterface, defaults: Defaults) {
  const known = kept !== undefined && !isKeptOld ? kept : undefined
  const [saved, read] = known !== undefined
    ? [known, known.isShut ? BLANK : await readings($)]
    : await Promise.all([keptOf($, defaults), readings($)])
  if (!saved.isShut) noteLimits($, read.rateLimits)

  return { saved, read: saved.isShut ? BLANK : read }
}

type Ring = { name: string; brief: string; percent: number | undefined; at: Marks }

/**
 * The rings beside the context ring. A subscription has a 5-hour and a 7-day limit; a gateway has a spending limit;
 * an API key has none, and two rings that stay empty all session look broken. So they stand until the first answer
 * shows there is nothing to put in them, and from then on for an account that ever had a reading.
 */
function limitRings(rateLimits: readonly { kind?: string; percentUsed?: unknown }[], hasLimits: boolean, hasAnswered: boolean): Ring[] {
  const used = (kind: string) => percent(rateLimits.find(limit => limit.kind === kind)?.percentUsed)
  const all: Ring[] = [
    { name: '5h', brief: '5h', percent: used('five_hour'), at: LIMIT },
    { name: '7d', brief: '7d', percent: used('seven_day'), at: LIMIT },
    { name: 'spend', brief: '$', percent: used('spend_limit'), at: LIMIT },
  ]
  const read = all.filter(one => one.percent !== undefined)
  const hasPlan = hasLimits || read.some(one => one.name !== 'spend')
  if (read.length === 0) return hasPlan || !hasAnswered ? all.slice(0, 2) : []
  // The bar is measured for two of them: of three readings the lowest gives way.
  const least = read.length > 2 ? read.reduce((low, one) => (one.percent! < low.percent! ? one : low)) : undefined
  const spend = all[2]!

  return (hasPlan ? all.slice(0, 2).concat(spend.percent === undefined ? [] : [spend]) : read).filter(one => one !== least).slice(0, 2)
}

/** An account that showed a limit once keeps its rings from then on, empty or not: it is noted the first time. */
function noteLimits($: EngineInterface, rateLimits: readonly { kind?: string; percentUsed?: unknown }[]) {
  if (kept === undefined || kept.hasLimits) return
  if (!rateLimits.some(limit => (limit.kind === 'five_hour' || limit.kind === 'seven_day') && percent(limit.percentUsed) !== undefined)) return
  kept.hasLimits = true
  note($, 'limits', 'yes')
}

// The bar with no frame: what it shows and how wide it is. It stands on the message box's top edge, as wide as
// the box, with Side chat at its right.
async function floating($: EngineInterface, room: { maxColumns: number; floatRows?: number; floatColumns: number }, defaults: Defaults, tone: Tone) {
  if (bandColumns === undefined) return undefined
  const { saved, read: { context, rateLimits, promptCache, now, hasAnswered } } = await seen($, defaults)
  const { isShut, look, picks: prefs, hasLimits } = saved
  if (bandColumns === undefined) return undefined
  const wide = bandColumns * WIDER + PAD + BLEED
  if (isShut || (opened === 'models' && wide < PANEL_WIDTH) || (opened === 'modes' && wide < MODES_WIDTH)) opened = undefined
  // The rows the app lets the bar reach up, where it says: past them it cuts, and a panel cut off at the top would
  // still take presses on chips nobody can see. With room for the panel but not for a card over it, the panel opens
  // without that card; with less, it stays shut and says why.
  const reach = typeof room.floatRows === 'number' && room.floatRows > 0 ? room.floatRows : Infinity
  spot = { wide, reach }
  if ((opened === 'models' && reach < ROWS + TALL.rows) || (opened === 'modes' && reach < ROWS + PANEL.rows)) {
    $.ui.toast(`No room above the message box for ${opened === 'models' ? 'Model/Effort' : 'Standard and Advanced'} right now. Make the window taller, then press it again.`)
    opened = undefined
  }
  // The chooser's own dark or light goes before the option.
  if (look === 'dark' || look === 'light') tone = look
  const chooser: Chooser = { isOpen: opened === 'models', ...prefs, ...(opened === 'models' && reach < ROWS + LIFT ? { isLow: true } : {}) }
  const gauge = (name: string, percent: number | undefined, at: Marks) => ({
    name,
    shown: shown(percent),
    percent: percent ?? null,
    at,
    color: percent === undefined ? null : level(percent, at),
  })
  const { known, left, minutes } = cacheInfo(promptCache, now)
  const mode = modeIn(saved)
  const news = notice()
  const hasSide = !isShut && room.maxColumns >= SIDE.columns + 1
  const beside = hasSide ? SIDE.gap + SIDE.columns : 0
  const props: FloatProps = {
    columns: isShut ? BLEED + (news === undefined ? 2.5 : 28) : wide,
    isShut,
    gauges: [gauge('context', context.percent, CONTEXT), ...limitRings(rateLimits, hasLimits, hasAnswered).map(one => gauge(one.brief, one.percent, one.at))],
    cache: { label: !known ? 'cache –' : left > 0 ? `cache ${Math.ceil(left / 60_000)}m` : 'cache cold', part: minutes ? share(left / 60_000, minutes) : 0 },
    fix: saidBy('fix', mode ?? 'standard'),
    master: saidBy('master', mode ?? 'standard'),
    lit: lit() ?? null,
    update: news === undefined
      ? null
      : news.isNote
        ? { long: `✓ ${news.version} in a new chat`, short: '✓ new chat', isNote: true }
        : { long: updating ? UPDATING : `↑ Update to ${news.version}`, short: updating ? UPDATING : '↑ Update', isNote: false },
    room: {
      fix: mostOf('fix'),
      master: mostOf('master'),
      ...(news === undefined || news.isNote ? {} : { update: { long: `↑ Update to ${news.version}`.length, short: UPDATING.length } }),
    },
    chooser,
    modes: { isOpen: opened === 'modes', chosen: mode ?? null },
    tone,
  }

  return { props, wide, beside, hasSide, rows: ROWS + rise(props) }
}

function resetSession() {
  // A request still running belongs to the chat that is gone: it is cancelled, and nothing is said about it.
  const old = run
  run = undefined
  try { old?.stop.abort() } catch { /* its answer is ignored either way */ }
  session++
  turn++
  drawing++
  declined = {}
  settled = undefined
  writing = undoing = siding = false
  replaced = []
  held = undefined
  drawn = ''
  isKeyed = isLetGo = false
  undone = finished = written = asideAt = openedAt = unsaved = undefined
  isShell = false
  kept = undefined
  isKeptOld = false
  opened = undefined
  windowSample = undefined
  windowChanged = false
  recovery?.cancel()
  updateCheck?.cancel()
  contextCheck?.cancel()
  ticking?.cancel()
  settling?.cancel()
  swapping?.cancel()
  recovery = updateCheck = contextCheck = ticking = settling = swapping = undefined
  stand.faults = 0
  rose()
}

export const register: Register = (on, options) => {
  const setting = (value: unknown, or: string) => value === undefined ? or : typeof value === 'string' ? value : ''
  const model = setting(options.model, 'claude-fable-5-2')
  const fixModel = setting(options.fixModel, 'claude-opus-5-6')
  const effort = setting(options.effort, 'medium') as ModelEffort
  const advanced: Choice = { model: setting(options.advancedModel, SAME), effort: setting(options.advancedEffort, SAME) }
  // With the frame off, the desktop app's bar leaves the row the app frames and floats above the message box.
  const isFloating = options.frame === false
  // The app does not say whether it is in its light or its dark look, so the frameless bar is told.
  const tone: Tone = options.look === 'light' ? 'light' : 'dark'
  const defaults: Defaults = { fix: { model: fixModel, effort: 'low' }, master: { model, effort }, advanced }
  // What an earlier registration kept of the store, or knew of a release, is not this one's.
  kept = undefined
  heldUp.clear()
  saving = Promise.resolve()
  unsaved = undefined
  latest = installedVersion = undefined
  updating = false
  wantsUpdates = options.updates !== false
  on('session.start', ($, e, next) => {
    resetSession()
    // A reconnect can keep the composer mounted without another width event.
    if (bandColumns !== undefined) $.ui.invalidate('ui.render')
    tick($)
    look($)

    return next(e)
  })

  on('session.end', ($, e, next) => {
    resetSession()
    // After these the same window goes on, and no session.start may follow: the bar, its minutes and its look for a
    // release go on too.
    if (e.reason === 'clear' || e.reason === 'resume') {
      tick($)
      look($)
      $.ui.invalidate('ui.render')
    } else bandColumns = spot = undefined
    return next(e)
  })

  // The app threw one of the bar's own drawings out: it is tried again after a pause (stand.ts says how long).
  on('ui.fault', ($, e, next) => {
    const pause = isFloating && e.surface === 'desktop' ? fell(e.module) : undefined
    if (pause !== undefined) {
      drawing++
      opened = undefined
      // Said once: a bar that never comes back needs another way.
      if (stand.faults === 10) $.ui.log('The app keeps dropping the bar without a frame. It is tried again every half minute. If it stays away, turn the frame option on in the plugin settings and start a new chat.')
      const owner = session
      recovery = $.clock.after(pause, () => {
        if (owner !== session) return
        drawing++
        rose()
        $.ui.invalidate('ui.render')
      })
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
    if (from === undefined || from === 'composer') gone($, 'you sent the message')
    else if (from === 'bridge' && (run !== undefined || replaced.length > 0)) {
      // A message from the phone leaves the draft in this box alone, and so its rewrite and its Undo. Where the app
      // itself sends this way, the box is empty a moment later: that is looked at, and nothing is assumed.
      settling?.cancel()
      settling = $.clock.after(SETTLE_MS, () => emptied($).catch(() => undefined))
    }
    $.ui.invalidate('ui.render')

    return next(e)
  })

  // The box changed without a key: a clear takes the draft away, and the bar's own text can be finished by the app.
  on('prompt.change', ($, e, next) => {
    const by = e.origin
    if (typeof e.text !== 'string') return next(e)
    if (by?.kind === 'plugin' && by.name === own($)) {
      if (written !== undefined && !alike(e.text, written)) finished = { sent: written, box: e.text }
    } else {
      if (by?.kind === 'clear' && e.text.trim() === '') emptied($).catch(() => undefined)
      // An edit taken back, or a draft put back: an Undo that found the box edited may be able to act again.
      const last = replaced[replaced.length - 1]
      if (last?.isAsleep) {
        last.isAsleep = false
        $.ui.invalidate('ui.render')
      }
    }

    return next(e)
  })

  // In the terminal's shell mode the box holds a command without its "!": the line under the box says so.
  on('ui.render', { component: 'PromptHint' }, ($, e, next) => {
    if (e.surface === 'terminal') isShell = e.props?.isShellMode === true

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
    if ((await keptOf($, defaults)).isShut) return next(e) // Side chat folds away with the bar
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
        // One panel at a time. The word that one has shut says nothing about the other.
        if (press === 'chooser') opened = 'models'
        else if (opened === 'models') opened = undefined
        $.ui.invalidate('ui.render')
      } else if (press === 'modes') await offer($, 'modes')
      else if (press === 'modes-shut') {
        if (opened === 'modes') opened = undefined
        $.ui.invalidate('ui.render')
      } else if (press === 'mode:standard' || press === 'mode:advanced') {
        await soon($, pick($, 'desktop', press === 'mode:standard' ? 'standard' : 'advanced', defaults, isFloating))
      } else if (press === 'fold' || press.startsWith('pick:')) {
        // A model and a level pressed at once: the second reads what the first has stored.
        const before = saving
        let done = () => {}
        saving = new Promise<void>(resolve => { done = resolve })
        await before
        let stood: { key: string; was: unknown }[] = [] // what goes back where the store takes only a part
        try {
          const [, name, kind, id, extra] = press.split(':')
          if (extra !== undefined) return {}
          const job = JOBS.find(one => one === name)
          if (press === 'fold') {
            // By what this chat shows: another chat may have folded its own bar since.
            await $.store.set('shut', !(kept?.isShut ?? (await $.store.get('shut')) === true))
          } else if (name === 'look' && kind === 'tone' && (id === 'dark' || id === 'light')) {
            await $.store.set('look', id)
          } else if (job !== undefined && id !== undefined) {
            const showing = kept?.picks[job]
            const now = await choice($, defaults, job)
            // The bar reads the store once a minute, so another chat's newer model may not be on screen yet. A level is
            // pressed for the model that is: never store it for another one unseen.
            if (kind === 'effort' && showing !== undefined && showing.model !== now.model) {
              forget()
              $.ui.toast('Another chat changed this model. Check it, then choose the level again.')
              $.ui.invalidate('ui.render')
              return {}
            }
            // The option this choice is made over: when the person later changes that option, it wins again.
            const over = `${defaults[job].model}|${defaults[job].effort}`
            const saved = await Promise.all(['model', 'effort', 'over'].map(async part => ({ key: `${job}.${part}`, was: await $.store.get(`${job}.${part}`) })))
            const [from, , under] = saved.map(one => one.was)
            if (kind === 'model' && offers(id)) {
              // Advanced is one choice or none: half of one would still go with Master prompt.
              if (job === 'advanced') stood = saved
              await $.store.set(`${job}.model`, id)
              await $.store.set(`${job}.effort`, fit(now.effort, id) || (job === 'advanced' ? 'medium' : ''))
              await $.store.set(`${job}.over`, over)
            } else if (kind === 'effort' && efforts(now.model).some(one => one === id)) {
              // A newer chat may have stored another model over another option. The level belongs to the model shown here.
              // A first level picked for Advanced makes the row its own: Master prompt's next model is not its model.
              if ((under !== undefined && under !== over) || (job === 'advanced' && from === undefined)) {
                // Master prompt's own model may be one that is gone: an empty one is no choice to keep.
                if (!offers(now.model)) {
                  $.ui.toast('Choose a model in this row first, then its level.')
                  return {}
                }
                stood = saved
                await $.store.set(`${job}.model`, now.model)
              } else if (job === 'advanced') stood = saved
              await $.store.set(`${job}.effort`, id)
              await $.store.set(`${job}.over`, over)
            } else return {}
          } else return {}
        } catch {
          // Half a choice would give the newer chat this chat's model.
          for (const one of stood) await note($, one.key, typeof one.was === 'string' ? one.was : undefined)
          $.ui.toast('Could not save all Prompt Bar settings. Check the selection before rewriting.')
        } finally {
          // What was kept of the store is read again: this press changed it.
          forget()
          done()
        }
        $.ui.invalidate('ui.render')
      } else if (press === 'fix') await soon($, rewrite($, 'desktop', 'fix', defaults, isFloating))
      else if (press === 'master') await soon($, master($, 'desktop', defaults, isFloating, 'modes'))
      else if (press === 'undo-fix') await soon($, undo($, 'fix'))
      else if (press === 'undo-master') await soon($, undo($, 'master'))
      else if (press === 'update') await soon($, update($, 'desktop'))

      return {}
    }
    if (e.element !== 'side') return next(e)
    if (e.data !== 'press') return {}
    await soon($, side($))

    return {}
  })

  // The terminal, while the bar holds the keyboard (after Ctrl+X Tab). A key no button answers is typed into the draft
  // by the app, so one of the bar's own keys whose button is not there now, as Fix Text's with the bar folded, is taken
  // here and answered in words. Any other key goes on: a letter is typed, and the keyboard is the message box's again.
  on('ui.key', { component: 'AbovePrompt' }, ($, e, next) => {
    const key = e.ctrl || e.meta || e.key.length !== 1 ? e.key : e.key.toLowerCase()
    if (key === 'return' || (key.length === 1 && drawn.includes(key))) {
      // A button takes it: its press hands the keyboard back.
      isKeyed = true
      return next(e)
    }
    // Before the bar's first drawing nothing is known of its buttons: the key is the app's.
    if (drawn === '' || key.length !== 1 || e.ctrl || e.meta || !KEYS.includes(key)) return next(e)
    // Too narrow for the switch or the fold arrow, or an Undo that gave its room to ↷: the bar still takes the key.
    if (key === 'c') setShut($, true).catch(() => undefined)
    else if (key === 'a' && drawn.includes('f')) flip($, defaults).catch(() => undefined)
    else if (key === 'u' && drawn.includes('f') && run === undefined) undo($, replaced[replaced.length - 1]?.job ?? 'fix').catch(() => undefined)
    else $.ui.toast(
      !drawn.includes('f') ? 'The bar is folded. Press Ctrl+X, Tab, then c to open it.'
        : run !== undefined ? stillWorking(run)
          : key === 'r' ? 'No rewrite is waiting to go in the box.'
            : `Press ${labelFor({ job: key === 'f' ? 'fix' : 'master', mode: unsaved ?? kept?.mode ?? 'standard' }, false)} again.`,
    )
    isLetGo = true
    $.ui.invalidate('ui.render')

    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface === 'desktop' && isFloating) {
      // No row here, so the app draws no frame: the bar floats instead, as wide as this row would have been.
      if (bandColumns !== e.props.bodyColumns) {
        bandColumns = e.props.bodyColumns
        $.ui.invalidate('ui.render')
      }

      return next(e)
    }
    // A survey owns the framed row.
    if (e.props.hasSurvey) return next(e)
    const { saved, read: { context, rateLimits, promptCache, now, hasAnswered } } = await seen($, defaults)
    const { isShut, look, hasLimits } = saved
    const mode = modeIn(saved)
    // The look the person named, in the chooser or in the options. "dark" is also what the option says when nobody
    // set it, so it names nothing: the Undo squares are then drawn to read on either page.
    const named = look === 'dark' || look === 'light' ? look : tone === 'light' ? 'light' : undefined
    const rings: Ring[] = [{ name: 'context', brief: brief('context'), percent: context.percent, at: CONTEXT }, ...limitRings(rateLimits, hasLimits, hasAnswered)]
    const { known, left, minutes } = cacheInfo(promptCache, now)
    const isWarm = left > 0
    const part = minutes ? share(left / 60_000, minutes) : 0
    const cached = !known ? '–' : isWarm ? `warm ${Math.ceil(left / 60_000)}m` : 'cold'
    // The arrow at the side folds the bar down to itself, and back. It is remembered.
    const turn = () => setShut($, !isShut)
    if (e.surface === 'terminal') {
      const { Box, Button: Pressable, Text } = $.ui.resolve(e)
      // The terminal gives the keyboard back to the message box when the bar that holds it has nothing left to press.
      // So after a press by key the bar is drawn once with its buttons as plain words, the same cells, and then again as it was:
      // the next letter is typed into the draft, and Enter sends it, instead of pressing a button a second time.
      const isStill = isLetGo
      isLetGo = false
      drawn = ''
      if (isStill) $.ui.invalidate('ui.render')
      const still = ((props: { label?: string; plain?: true; hotkey?: string; dimColor?: boolean }) => (
        <Text dimColor={props.dimColor}>{props.plain ? `${props.hotkey ? props.hotkey + ': ' : ''}${props.label}` : `[ ${props.label} ]`}</Text>
      )) as unknown as typeof Pressable
      const news = notice()
      const isKept = held !== undefined && run === undefined
      const isLit = lit() !== undefined

      return row({ Box, Button: isStill ? still : Pressable, Text }, {
        columns: e.props.bodyColumns,
        rings: rings.map(({ name, brief: short, percent, at }) => ({ name, brief: short, value: shown(percent), glyph: quarter(percent), color: percent === undefined ? undefined : level(percent, at) })),
        cache: cached,
        part,
        update: news && { ...news, isBusy: updating },
        labels: { fix: saidBy('fix', mode ?? 'standard'), master: saidBy('master', mode ?? 'standard') },
        most: { fix: mostOf('fix'), master: mostOf('master') },
        // One Undo, beside the button whose rewrite is the one to undo, dim while it cannot act. It is there to show
        // where it will light up; while a kept rewrite waits, a dim one gives its room to ↷, and its key is answered in words.
        undo: isLit || !isKept ? { job: replaced[replaced.length - 1]?.job ?? 'fix', isLit } : undefined,
        held: isKept ? held?.job : undefined,
        isShut,
        hotkey: key => {
          drawn += key

          return key
        },
        onFold: () => { handBack($); return turn() },
        onUpdate: press => soon($, update($, press.surface)),
        onUse: (job, press) => soon($, use($, press.surface, job)),
        onUndo: job => soon($, undo($, job)),
        onPress: (job, press) => soon($, job === 'fix' ? rewrite($, press.surface, job, defaults, isFloating) : master($, press.surface, defaults, isFloating)),
        onSwitch: () => soon($, flip($, defaults)),
      })
    }

    const isDesktop = e.surface === 'desktop'
    // A surface this copy has never heard of gets the bar that wraps and cuts nothing, as VS Code does.
    const sizes = (FIT as Record<string, (typeof FIT)[keyof typeof FIT]>)[e.surface] ?? FIT.vscode
    const { labels } = sizes
    const news = notice()
    const body = e.props.bodyColumns
    // The notice takes its room from the bar: its whole words while the long labels still fit beside them, then its
    // short form. The desktop app's bar keeps its one line whatever is out: where the short form would break the
    // line or cost the cache line, the notice is its arrow alone, which takes the least, and where even that would
    // break the line it waits for a wider window or the folded bar.
    const size: 'long' | 'short' | 'mark' | 'none' = news === undefined ? 'none'
      : body - UPDATE_COLUMNS.long >= labels ? 'long'
      : !isDesktop || body < FIT.desktop.one || body - UPDATE_COLUMNS.short >= FIT.desktop.lines ? 'short'
      : body - UPDATE_COLUMNS.mark >= FIT.desktop.one ? 'mark' : 'none'
    const given = size === 'none' ? body : size === 'long' ? body - UPDATE_COLUMNS.long
      : Math.min(labels - 1, body - (size === 'short' ? UPDATE_COLUMNS.short : UPDATE_COLUMNS.mark))
    // The arrow beside Master prompt comes after the notice, and out of the same room.
    const arrow = (ARROW as Record<string, (typeof ARROW)[keyof typeof ARROW]>)[e.surface] ?? ARROW.vscode
    const hasArrow = given - arrow.columns >= arrow.row
      ? !isDesktop || given < FIT.desktop.lines || given - arrow.columns >= FIT.desktop.lines
      : given < arrow.row
    const room = hasArrow ? given - arrow.columns : given
    const isRoomy = room >= sizes.words
    const isTight = room < labels
    const isBare = room < sizes.lines
    const isOneLine = isDesktop && given >= FIT.desktop.one
    const isTiny = isBare || e.props.bodyColumns < 40 // the gauges themselves wrap here, and a divider would be left hanging
    const { Box, Button, Svg, Text } = $.ui.resolve(e)
    const picture = (percent: number | undefined, name: string, at: Marks) => <Svg source={ring(percent, at)} alt={`${name} ring`} width={18} height={18} />
    const divider = () => <Svg source={DIVIDER} alt="" width={2} height={26} />
    // As long as the cache still has: full after a request, gone when it is cold. A mark shows where it is now.
    const heatLine = () => {
      const [width, height] = isTight ? [LINE_WIDTH * 2 / 3, LINE_HEIGHT] : [LINE_WIDTH, LINE_HEIGHT]

      return <Svg source={line(part)} alt={`cache heat: ${Math.ceil(part * minutes)} of ${minutes} minutes left`} width={Math.round(width)} height={Math.round(height)} />
    }
    // The app draws every hotkey as a small box of its own, which pushed the buttons onto a second line: keys are the terminal's alone.
    // One Undo for each button, the arrow beside it. It is always there, so nothing moves when it lights up.
    // The desktop app draws it as a picture. VS Code and the phones drop pictures, so theirs is the arrow itself.
    const undoOf = (job: Job) => {
      const isLit = lit() === job
      if (!isDesktop) return <Button key={`undo-${job}`} label="↶" dimColor={!isLit} onPress={() => soon($, undo($, job))} />
      // It goes by the rewrite it would take back, whatever mode the bar is in now.
      const name = nameOf(replaced.findLast(one => one.job === job) ?? { job, mode: mode ?? 'standard' })

      return (
        <Button key={`undo-${job}`} plain label={`Undo ${name}`} onPress={() => soon($, undo($, job))}>
          <Svg source={undoSquare(isLit, named)} alt={isLit ? `Undo ${name}` : 'Nothing to undo'} width={UNDO_SIZE} height={UNDO_SIZE} />
        </Button>
      )
    }
    // Every ring keeps a name: "context" is "ctx" where the word has no room, and "5h" and "7d" stay at any width.
    // The desktop app's one line has no room for "ctx" at its narrowest, where the dividers go too.
    const hasBrief = !isDesktop || room >= FIT.desktop.lines + BRIEF
    const word = (name: string, short = brief(name)) => {
      const said = isRoomy ? name : hasBrief || short.length < 3 ? short : ''

      return said === '' ? '' : <Text dimColor> {said}</Text>
    }
    const labelOf = (job: Job) => saidBy(job, mode ?? 'standard')[isTight ? 'short' : 'long']
    // Each button keeps the room of the longest thing it says, and stands at that room's left end. The group stands at
    // the bar's right, so a button that shrank to "Stop" drew Undo under the pointer, and gave the room back when done.
    // Never more than the longest label takes by itself, so it costs the line nothing.
    const roomOf = (job: Job) => mostOf(job)[isTight ? 'short' : 'long'] + CHROME
    // VS Code and the phones fill every button: there the lesser ones are outlined, so one stands out.
    const isFilled = e.surface === 'vscode' || e.surface === 'mobile'

    const foldOf = () => {
      if (!isDesktop) return <Button key="fold" plain dimColor label={isShut ? '▸' : '▾'} onPress={turn} />
      const name = isShut ? 'Show the bar' : 'Fold the bar'

      return (
        <Button key="fold" plain label={name} onPress={turn}>
          <Svg source={chevron(isShut)} alt={name} width={FOLD_WIDTH} height={FOLD_HEIGHT} />
        </Button>
      )
    }
    const fold = foldOf()
    // Beside Master prompt an arrow swaps the buttons for the two modes and back: nothing can float over this row.
    const press = (work: () => Promise<unknown>) => () => soon($, work())
    const mark = (key: string, name: string, letter: string, source: string, onPress: () => unknown) => {
      if (!isDesktop) return <Button key={key} plain dimColor label={letter} onPress={onPress} />

      return <Button key={key} plain label={name} onPress={onPress}><Svg source={source} alt={name} width={FOLD_WIDTH} height={FOLD_HEIGHT} /></Button>
    }
    const isSwapped = opened === 'row'
    const chooserOf = () => [
      ...MODES.map(one => (
        <Button
          key={`mode-${one.id}`}
          label={one.name}
          dimColor={mode === undefined ? isFilled : mode !== one.id}
          variant={isFilled && mode === one.id ? 'primary' : undefined}
          onPress={at => soon($, pick($, at.surface, one.id, defaults, isFloating))}
        />
      )),
      mark('mode-back', 'Back to the buttons', '✕', CROSS, press(() => goBack($))),
    ]
    const arrowOf = () => mark('modes', 'Standard or Advanced', '▾', chevron(false), press(() => offer($, 'row')))
    // Once installed it stays as a note: a toast is gone in seconds, and not every surface shows one.
    // Folded, the notice stands beside the arrow with room to spare.
    const form = isShut && news !== undefined ? (body - UPDATE_COLUMNS.long >= 4 ? 'long' : 'short') : size
    const updater = news !== undefined && form !== 'none' && (
      news.isNote
        ? <Text key="update" dimColor>{form === 'mark' ? '✓' : form === 'short' ? '✓ new chat' : `✓ ${news.version} in a new chat`}</Text>
        : <Button key="update" label={form === 'mark' ? '↑' : updating ? UPDATING : form === 'short' ? '↑ Update' : `↑ Update to ${news.version}`} onPress={press => soon($, update($, press.surface))} />
    )
    if (isShut) {
      return (
        <Box flexDirection="row" alignItems="center" gap="sm">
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
      <Box width="100%" flexDirection="row" flexWrap={wrap} alignItems="center" gap="sm" rowGap={0.25}>
        <Box flexDirection="row" flexWrap={wrap} flexShrink={1} minWidth={0} height={isOneLine ? 2 : undefined} width={isDesktop && !isOneLine ? '100%' : undefined} alignItems="center" columnGap={1.1}>
          {fold}
          {rings.map(({ name, brief: short, percent, at }, i) => [
            i > 0 && !isTiny && divider(),
            <Box key={name} flexDirection="row" flexWrap="nowrap" flexShrink={isOneLine ? 1 : 0} minWidth={isOneLine ? 0 : undefined} alignItems="center" gap="xs">
              {picture(percent, name, at)}
              <Text tabular wrap={cut}>
                {shown(percent)}{word(name, short)}
              </Text>
            </Box>,
          ])}
          {!isTiny && divider()}
          <Box flexDirection="column" flexShrink={0} alignItems="center" gap="xs">
            {!isBare && heatLine()}
            <Text tabular wrap={cut}>
              {cached}{word('cache')}
            </Text>
          </Box>
        </Box>
        <Box flexGrow={1} flexShrink={isOneLine ? 0 : 1} minWidth={0} flexDirection="row" flexWrap={wrap} justifyContent="flex-end" alignItems="center" gap="sm">
          {updater}
          {isSwapped && <Box key="modes-row" flexDirection="row" flexWrap="nowrap" alignItems="center" gap={0.75}>{chooserOf()}</Box>}
          {!isSwapped && <Box key="fix-row" flexDirection="row" flexWrap="nowrap" alignItems="center" gap={0.75}>
            {undoOf('fix')}
            <Box key="fix-room" flexDirection="row" flexShrink={0} minWidth={roomOf('fix')}>
              <Button
                key="fix"
                label={labelOf('fix')}
                dimColor={isFilled}
                onPress={press => soon($, rewrite($, press.surface, 'fix', defaults, isFloating))}
              />
            </Box>
          </Box>}
          {!isSwapped && <Box key="master-row" flexDirection="row" flexWrap="nowrap" alignItems="center" gap={0.75}>
            {undoOf('master')}
            <Box key="master-room" flexDirection="row" flexShrink={0} minWidth={roomOf('master')}>
              <Button
                key="master"
                label={labelOf('master')}
                variant={isDesktop ? undefined : 'primary'}
                onPress={press => soon($, master($, press.surface, defaults, isFloating, 'row'))}
              />
            </Box>
            {hasArrow && arrowOf()}
          </Box>}
        </Box>
      </Box>
    )
  })
}
