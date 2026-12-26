// The desktop bar without the app's frame: where each piece stands, in cells of the app's code font (about 7 by 16
// pixels). The place it floats in takes boxes and letters only, and tells a press by its cell, so every piece has
// a known place and width. No engine calls here.

import { type Marks, stretches } from './gauge'

/** Rows the floating bar and Side chat take. */
export const ROWS = 3.25
/** What the message box is wider than the row the app would have framed, in cells: that frame's own padding. */
export const PAD = 3.4
/**
 * The bar's colors in each of the app's two looks. The app does not tell a plugin which one it is in, so a setting
 * names it. `page` is the app's own page, which the bar stands on: chat text scrolls under it and must not show through.
 * `undoUnder`: the ground of a lit Undo under the pointer, then pressed. Asleep it stays as faint as it is: it cannot act.
 */
export type Tone = 'dark' | 'light'
export const PALETTES = {
  dark: {
    page: '#191919', ink: '#d2d2d2', track: '#474747', mark: '#a6a6a6', markLit: '#ffffff', divider: '#5c5c5c', heat: '#3a3a3a',
    button: ['#363636', '#454545', '#565656'], buttonInk: '#f0f0f0',
    undoLit: ['#f4f4f4', '#252525'], undoUnder: ['#dadada', '#bfbfbf'], undoAsleep: ['#363636', '#6d6d6d'],
    chooserInk: '#a8a8a8', chooserLit: ['#2f2f2f', '#ffffff'],
    panel: ['#242424', '#4a4a4a'], name: '#e4e4e4', chip: '#9c9c9c', chipOver: ['#333333', '#e0e0e0'], chipChosen: ['#4d4d4d', '#ffffff'],
    chipOff: '#565656', card: ['#2d2d2d', '#636363'],
  },
  light: {
    page: '#ffffff', ink: '#2b2b2b', track: '#dcdcdc', mark: '#7a7a7a', markLit: '#111111', divider: '#c9c9c9', heat: '#e2e2e2',
    button: ['#ececec', '#e0e0e0', '#d2d2d2'], buttonInk: '#1f1f1f',
    undoLit: ['#242424', '#ffffff'], undoUnder: ['#3d3d3d', '#575757'], undoAsleep: ['#ececec', '#9c9c9c'],
    chooserInk: '#6b6b6b', chooserLit: ['#e8e8e8', '#111111'],
    panel: ['#ffffff', '#cfcfcf'], name: '#222222', chip: '#6b6b6b', chipOver: ['#eeeeee', '#222222'], chipChosen: ['#dcdcdc', '#111111'],
    chipOff: '#c4c4c4', card: ['#f7f7f7', '#b5b5b5'],
  },
} as const
export const PAGE = PALETTES.dark.page
/** The cache line's length. */
export const HEAT = 12
/** Rows a button takes, in the middle of the bar. */
export const BUTTON_ROWS = 1.6

/**
 * A column of the row the app would have framed, in cells of this spot: that row counts in the app's own letters,
 * which are a little wider. Measured in the app: at 1 the bar came out 48 pixels short of the message box.
 */
export const WIDER = 1.07
/** How far the bar's ground reaches past the message box's left edge, so chat text never shows cut beside it. */
export const BLEED = 1.5

/** Where the spot beside the message box starts, in cells right of the box's edge: measured in the app, 10 pixels. */
export const START = 1.4

const GAP = 1.1 // between a reading and the divider beside it
/** From a ring's left edge to its number. */
export const RING_ROOM = 3.2
const EDGE = 0 // the bar's ends stand on the message box's own edges

/** A ring's side in pixels: one row of the code font. */
export const RING = 16
/** Pixels to a cell, across and down: measured in the app. */
export const CELL = { width: 7.2, height: 16 }
const FINE = 4 // samples to a pixel each way, which smooths the ring's edge

const channels = (color: string) => [1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16))
const two = (n: number) => Math.round(n).toString(16).padStart(2, '0')

export type Run = { pixels: number; color: string | null }

/**
 * A ring as rows of colored runs, a pixel tall: this spot draws no pictures, and a letter is no ring. The track is
 * gray, and the filled part goes round from the top: green, then yellow, then red, as the app's own ring does.
 */
export function ringRows(percent: number | null, at: Marks, tone: Tone = 'dark'): Run[][] {
  // The app asks for the bar again each time the chat under it moves, and gives it two seconds: three rings worked out
  // afresh took 11 ms of every redraw. A ring only changes with its number, so each one is worked out once.
  const key = `${percent}|${JSON.stringify(at)}|${tone}`
  const kept = ringsMade.get(key)
  if (kept !== undefined) return kept
  const made = makeRing(percent, at, tone)
  if (ringsMade.size >= 64) ringsMade.clear()
  ringsMade.set(key, made)

  return made
}

const ringsMade = new Map<string, Run[][]>()

function makeRing(percent: number | null, at: Marks, tone: Tone): Run[][] {
  const arcs = percent === null ? [] : stretches(percent, at)
  const page = channels(PALETTES[tone].page)
  const TRACK = PALETTES[tone].track
  const middle = RING / 2
  const [outer, inner] = [middle - 0.5, middle - 3.5]
  const rows: Run[][] = []
  for (let y = 0; y < RING; y++) {
    const runs: Run[] = []
    for (let x = 0; x < RING; x++) {
      const sum = [0, 0, 0]
      let inside = 0
      for (let j = 0; j < FINE; j++) {
        for (let i = 0; i < FINE; i++) {
          const dx = x + (i + 0.5) / FINE - middle
          const dy = y + (j + 0.5) / FINE - middle
          const far = Math.hypot(dx, dy)
          const isRing = far <= outer && far >= inner
          // How far round from the top, in percent of the circle.
          const round = ((Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1) * 100
          const color = isRing ? channels(arcs.find(one => round >= one.from && round < one.to)?.color ?? TRACK) : page
          if (isRing) inside++
          color.forEach((value, c) => (sum[c] = sum[c]! + value))
        }
      }
      const color = inside === 0 ? null : `#${sum.map(value => two(value / (FINE * FINE))).join('')}`
      const last = runs[runs.length - 1]
      if (last !== undefined && last.color === color) last.pixels++
      else runs.push({ pixels: 1, color })
    }
    rows.push(runs)
  }

  return rows
}

const MARK = PALETTES.dark.mark
const drawn = (rows: [number, number][][], wide: number, color: string): Run[][] =>
  rows.map(spans => {
    const runs: Run[] = []
    let x = 0
    for (const [from, to] of spans) {
      if (from > x) runs.push({ pixels: from - x, color: null })
      runs.push({ pixels: to - from, color })
      x = to
    }
    if (x < wide) runs.push({ pixels: wide - x, color: null })

    return runs
  })

/** The mark over the cache line: a small arrow pointing down at where the cache has come to. */
export const POINTER = { width: 9, height: 5 }
export const pointerRows = (color: string = MARK): Run[][] => drawn([[[0, 9]], [[1, 8]], [[2, 7]], [[3, 6]], [[4, 5]]], POINTER.width, color)

/** The fold arrow: it points down while the bar is open and to the right while it is folded. */
export const CHEVRON = { width: 9, height: 9 }
export const chevronRows = (isShut: boolean, color: string = MARK): Run[][] =>
  drawn(
    isShut
      ? [[[2, 4]], [[3, 5]], [[4, 6]], [[5, 7]], [[6, 8]], [[5, 7]], [[4, 6]], [[3, 5]], [[2, 4]]]
      : [[], [], [[0, 2], [7, 9]], [[1, 3], [6, 8]], [[2, 4], [5, 7]], [[3, 6]], [[4, 5]], [], []],
    CHEVRON.width,
    color,
  )

export type Gauge = { name: string; shown: string; percent: number | null; at: Marks; color: string | null }
export type Label = { long: string; short: string }
/** The letters of the longest thing a button ever says in each form, working or not. */
export type Room = { long: number; short: number }

/**
 * The models the chooser offers. A family's chip picks its `id`: the name that follows the newest of the family,
 * where the app has one. Its card, which opens while the pointer rests on the chip, holds each exact version.
 * The app tells a plugin neither which versions there are nor what each takes, so both are written here.
 */
export const MODELS = [
  { name: 'Fable', id: 'fable', versions: [v('5.2', 'claude-fable-5-2'), v('5.1', 'claude-fable-5-1'), v('5', 'claude-fable-5')] },
  { name: 'Opus', id: 'opus', versions: [v('5.6', 'claude-opus-5-6'), v('5.5', 'claude-opus-5-5'), v('5', 'claude-opus-5'), v('4.8', 'claude-opus-4-8'), v('4.7', 'claude-opus-4-7'), v('4.6', 'claude-opus-4-6')] },
  { name: 'Sonnet', id: 'sonnet', versions: [v('5.6', 'claude-sonnet-5-6'), v('5.5', 'claude-sonnet-5-5'), v('5', 'claude-sonnet-5'), v('4.6', 'claude-sonnet-4-6')] },
  { name: 'Haiku', id: 'haiku', versions: [v('5.5', 'claude-haiku-5-5'), v('4.5', 'claude-haiku-4-5')] },
] as const
function v<Label extends string, Id extends string>(label: Label, id: Id) {
  return { label, id }
}
export const EFFORTS = [
  { name: 'low', id: 'low' },
  { name: 'med', id: 'medium' },
  { name: 'high', id: 'high' },
  { name: 'xhigh', id: 'xhigh' },
  { name: 'max', id: 'max' },
] as const
type Effort = (typeof EFFORTS)[number]['id']
/** The family a model belongs to, whichever version of it is set: "claude-opus-5-6" is Opus. */
export const family = (model: string) => MODELS.find(one => model.toLowerCase().includes(one.name.toLowerCase()))?.name ?? model
/** The exact version a model name keeps to, as the card shows it: "5.6". None for a name that follows the newest. */
export const version = (model: string) => MODELS.flatMap(one => [...one.versions]).find(one => one.id === model)?.label
/** Whether the chooser offers this model: a family's own name, or one of its versions. */
export const offers = (model: string) => MODELS.some(one => one.id === model || one.versions.some(each => each.id === model))

const ALL: readonly Effort[] = EFFORTS.map(one => one.id)
/** The levels each model takes, by a part of its name; the first that fits is used. A model not named here takes them all. */
const TAKES: readonly (readonly [string, readonly Effort[]])[] = [
  // From Anthropic's page on effort: xhigh came with the 4.7 models, and Haiku 4.5 has no levels at all.
  ['opus-4-6', ['low', 'medium', 'high', 'max']],
  ['sonnet-4-6', ['low', 'medium', 'high', 'max']],
  ['haiku-4-5', []],
]
/** The reasoning levels this model takes: the chooser offers no other for it. None: the model has no levels. */
export function efforts(model: string): readonly Effort[] {
  // A family's own name is its newest version.
  const exact = MODELS.find(one => one.id === model)?.versions[0].id ?? model

  return TAKES.find(([part]) => exact.includes(part))?.[1] ?? ALL
}
/** The level to use with this model: the one asked for where the model takes it, else the nearest it does take. */
export function fit(effort: string, model: string): string {
  const taken = efforts(model)
  const asked = ALL.indexOf(effort as Effort)
  if (taken.length === 0 || asked < 0 || taken.includes(effort as Effort)) return effort
  // The nearest level, and of two as near, the lower: it never spends more than was asked.
  const near = [...taken].sort((a, b) => Math.abs(ALL.indexOf(a) - asked) - Math.abs(ALL.indexOf(b) - asked) || ALL.indexOf(a) - ALL.indexOf(b))

  return near[0]!
}

export type Choice = { model: string; effort: string }
/** The rows of the chooser: Fix Text, Master prompt as Standard writes it, and Advanced. */
export const JOBS = ['fix', 'master', 'advanced'] as const
export type Row = (typeof JOBS)[number]
/** What Advanced's own options say until they are changed: it uses what Master prompt is set to. */
export const SAME = 'same'
/** `isLow`: the app gives the panel its rows but none over it, so Fix Text's row shows no card of versions. */
export type Chooser = { isOpen: boolean; isLow?: boolean } & Record<Row, Choice>

/**
 * The chooser's panel, which opens above the bar's right end: a thin row each for Fix Text, Master prompt
 * and Advanced, with its models and its efforts, and at their right end the bar's own colors, Dark over Light.
 * `rows` and `height` are the smaller panel's, of the two modes: this one is a row taller, see TALL.
 * `version` is the room every family keeps beside its name for a version, chosen or not: a pick that names a
 * version or drops one moves no other chip, so a second click in the same place never lands on another model.
 */
export const PANEL = { rows: 3.1, height: 2.8, row: 1.1, pad: 0.25, between: 0.1, name: 8.4, chip: 1.1, gap: 0.2, line: 0.28, version: 4 }
/** The chooser's panel: the rows it takes over the bar, and its own height. */
export const TALL = { rows: 4.25, height: 4 } // with a card over it and the bar under it, nine rows
/** The card of a family's versions: the room kept for it over the panel, and its own height. */
export const CARD = { rows: 1.5, height: 1.3, pad: 0.3 }
/** What the bar's region grows by while the chooser is open: the panel, and the room for a card over it. */
export const LIFT = TALL.rows + CARD.rows
/** The rows the open chooser takes over the bar: without room for a card, the panel alone. */
export const lift = (chooser: Chooser) => (chooser.isLow ? TALL.rows : LIFT)
export type Chip = { id: string; x: number; y: number; width: number; label: string; isChosen: boolean; isOff?: boolean; says?: string }

/** Where the first family stands, after the names of the rows. */
export const MODEL_START = round(0.8 + PANEL.name)
const NAMES: Record<Row, string> = { fix: 'Fix', master: 'Master', advanced: 'Advanced' }
/** Where a row of the chooser starts, down from the panel's own top. */
const rowTop = (job: Row) => round(PANEL.pad + JOBS.indexOf(job) * (PANEL.row + PANEL.between))
/** What one family takes of a row: its name, the room for a version, and the gap to the next. */
const slot = (name: string) => name.length + PANEL.version + PANEL.chip + PANEL.gap
const EFFORT_DIVIDER = MODEL_START + MODELS.reduce((sum, one) => sum + slot(one.name), 0)
const LOOK_DIVIDER = EFFORT_DIVIDER + 1.1 + EFFORTS.reduce((sum, one) => sum + one.name.length + PANEL.chip + PANEL.gap, 0)
export const PANEL_WIDTH = round(LOOK_DIVIDER + 1.1 + 5 + PANEL.chip + 0.6)

/** Where each chip of the panel stands, counted from the panel's own corner, and how wide the panel is. */
export function chips(chooser: Chooser, tone: Tone = 'dark'): { chips: Chip[]; width: number; names: { label: string; y: number }[]; dividers: number[] } {
  const all: Chip[] = []
  const names: { label: string; y: number }[] = []
  const dividers = [round(EFFORT_DIVIDER + 0.3), round(LOOK_DIVIDER + 0.3)]
  JOBS.forEach((job, i) => {
    const y = rowTop(job)
    names.push({ label: NAMES[job], y })
    let x = MODEL_START
    for (const one of MODELS) {
      const isChosen = family(chooser[job].model) === one.name
      // The chosen one says which version it keeps to: "Opus 5.6". One that follows the newest is the name alone.
      const kept = isChosen ? version(chooser[job].model) : undefined
      const label = kept === undefined ? one.name : `${one.name} ${kept}`
      all.push({ id: `pick:${job}:model:${one.id}`, x: round(x), y, width: label.length + PANEL.chip, label, isChosen })
      x += slot(one.name)
    }
    x = EFFORT_DIVIDER + 1.1
    const taken = efforts(chooser[job].model)
    for (const one of EFFORTS) {
      const isOff = !taken.includes(one.id)
      all.push({ id: `pick:${job}:effort:${one.id}`, x: round(x), y, width: one.name.length + PANEL.chip, label: one.name, isChosen: !isOff && chooser[job].effort === one.id, ...(isOff ? { isOff } : {}) })
      x += one.name.length + PANEL.chip + PANEL.gap
    }
    x = LOOK_DIVIDER + 1.1
    // The app does not say which of its two looks it is in, so the person says here which one the bar stands on.
    const look = (['dark', 'light'] as const)[i]
    if (look === undefined) return
    all.push({ id: `pick:look:tone:${look}`, x: round(x), y, width: 5 + PANEL.chip, label: look === 'dark' ? 'Dark' : 'Light', isChosen: tone === look })
  })

  return { chips: all, width: PANEL_WIDTH, names, dividers }
}

export type Hover = { job: Row; family: string }
export type Card = Hover & { x: number; y: number; width: number; height: number; chips: Chip[]; anchor: Chip }

/**
 * The card of one family's versions, counted from the panel's own corner as the chips are. It stands in the row
 * over the chip the pointer rests on: over the panel for Fix Text's row, and on the row above for the other two.
 * It reaches across its chip, so the pointer goes from the chip straight up onto it.
 */
export function card(chooser: Chooser, hover: Hover | undefined, panel: { chips: Chip[]; width: number }): Card | undefined {
  const one = MODELS.find(each => each.name === hover?.family)
  if (hover === undefined || one === undefined) return undefined
  const anchor = panel.chips.find(each => each.id === `pick:${hover.job}:model:${one.id}`)
  if (anchor === undefined) return undefined
  // "Newest" is the family's own name.
  const entries: { label: string; id: string }[] = [{ label: 'Newest', id: one.id }, ...one.versions]
  const inner = entries.reduce((sum, each) => sum + each.label.length + PANEL.chip, 0) + PANEL.gap * (entries.length - 1)
  const width = round(inner + CARD.pad * 2)
  // On the first row the name box already occupies the space before MODEL_START.
  const x = round(Math.max(hover.job === 'fix' ? 0.4 : MODEL_START, Math.min(anchor.x - CARD.pad, panel.width - 0.4 - width)))
  const y = round(hover.job === 'fix' ? -CARD.height : anchor.y - CARD.height)
  const top = round(y + (CARD.height - PANEL.row) / 2)
  let at = x + CARD.pad
  const row = entries.map(each => {
    const chip: Chip = { id: `pick:${hover.job}:model:${each.id}`, x: round(at), y: top, width: each.label.length + PANEL.chip, label: each.label, isChosen: chooser[hover.job].model === each.id }
    at += chip.width + PANEL.gap

    return chip
  })

  return { ...hover, x, y, width, height: CARD.height, chips: row, anchor }
}

/** The two ways Master prompt can write. */
export type Mode = 'standard' | 'advanced'
export const MODES = [
  { id: 'standard', name: 'Standard', says: 'Short and clear, quick to read' },
  { id: 'advanced', name: 'Advanced', says: 'A full expert brief, more to read' },
] as const
/** `chosen` is null until the person has picked one. */
export type Modes = { isOpen: boolean; chosen: Mode | null }

// The panel of the two modes: a row for each, as wide as the panel less an even edge, with a name and a few words.
// `more`: the app's letters come out a hair wider than a cell, so the longest line has one to spare.
export const MODE_ROW = { edge: 0.55, top: 0.19, pad: 0.8, name: 10, more: 1.2 }
export const MODES_WIDTH = round(2 * MODE_ROW.edge + MODE_ROW.pad + MODE_ROW.name + Math.max(...MODES.map(one => one.says.length)) + MODE_ROW.more)

/** Where each row of the modes' panel stands, counted from the panel's own corner as the chooser's chips are. */
export const modeRows = (chosen: Mode | null): { chips: Chip[]; width: number } => ({
  width: MODES_WIDTH,
  chips: MODES.map((one, i) => ({
    id: `mode:${one.id}`,
    x: MODE_ROW.edge,
    y: round(MODE_ROW.top + i * (PANEL.row + PANEL.between)),
    width: round(MODES_WIDTH - 2 * MODE_ROW.edge),
    label: one.name,
    says: one.says,
    isChosen: one.id === chosen,
  })),
})

/** The rows an open panel takes over the bar, whichever of the two it is. */
export const rise = (props: { chooser: Chooser; modes?: Modes }) => (props.modes?.isOpen ? PANEL.rows : props.chooser.isOpen ? lift(props.chooser) : 0)

export type FloatProps = {
  columns: number
  isShut: boolean
  gauges: Gauge[]
  cache: { label: string; part: number }
  fix: Label
  master: Label
  lit: 'fix' | 'master' | null
  update: (Label & { isNote: boolean }) | null
  /** Each button is as wide as its longest words all the time, so nothing beside it moves when its words change. */
  room?: { fix?: Room; master?: Room; update?: Room }
  chooser: Chooser
  /** The arrow at Master prompt's right end, and the panel it opens. */
  modes?: Modes
  tone: Tone
}

export type Piece =
  | { kind: 'fold'; id: 'fold'; x: number; width: number }
  | { kind: 'gauge'; x: number; width: number; gauge: Gauge; word: string }
  | { kind: 'divider'; x: number; width: number }
  | { kind: 'cache'; x: number; width: number; label: string; word: string }
  | { kind: 'undo'; id: string; x: number; width: number; isLit: boolean }
  | { kind: 'button'; id: string; x: number; width: number; label: string }
  | { kind: 'arrow'; id: 'modes'; x: number; width: number }
  | { kind: 'note'; x: number; width: number; label: string }
  | { kind: 'chooser'; id: 'chooser'; x: number; width: number; label: string }

type Loose = Piece extends infer One ? (One extends Piece ? Omit<One, 'x'> : never) : never

function round(n: number) {
  return Math.round(n * 100) / 100
}

/** What a ring is called where its whole name has no room: "context" is "ctx". A name of two letters is its own. */
export const brief = (name: string) => (name.length < 3 ? name : name === 'context' ? 'ctx' : '')

/** The letters every ring's number has room for: "100%". A number that gains a digit then moves nothing. */
const NUMBER = 4
/** An Undo square, and the gap to the button it belongs to. */
const UNDO = { width: 3.2, gap: 0.6 }
/** The fold arrow answers a press from the bar's left end to the next piece: the arrow alone is a thin target. */
const FOLD = { width: 1.6, gap: 0.6 }
/** The arrow that is the right end of Master prompt's button, the hairline before it included. */
export const ARROW = 3

// What goes as a narrow window takes the last of the room, one more thing at each step: the chooser's mark, an Undo
// with nothing to undo, the update, Master prompt's arrow, the rings from the right, and Fix Text. Master prompt is
// never among them.
const LEAN = { chooser: 1, undo: 2, update: 3, arrow: 4, rings: 5, fix: 8 }
const MOST_LEAN = LEAN.fix

// `isSpare`: the Undos with nothing to undo give their room to the cache line, see layout(). `news`: the update in words,
// as its mark alone, or not at all.
function place(props: FloatProps, hasWords: boolean, isShort: boolean, hasCache = true, isNamed = false, hasBrief = true, lean = 0, isSpare = false, hasArrow = true, news: 'words' | 'mark' | 'none' = 'words') {
  const pieces: Piece[] = []
  let x = BLEED
  const put = (piece: Loose, gap: number) => {
    pieces.push({ ...piece, x: round(x) } as Piece)
    x += piece.width + gap
  }
  const said = (label: Label) => (isShort ? label.short : label.long)
  // As wide as the longest thing the button says, so "Stop" in place of its name moves nothing.
  const wide = (label: Label, room?: Room) => Math.max(said(label).length, (isShort ? room?.short : room?.long) ?? 0)
  const update = props.update
  const notice = (): Loose | undefined => {
    if (update === null || news === 'none') return undefined
    const mark = update.isNote ? '✓' : update.short.startsWith('↑') ? '↑' : '…'
    const label = news === 'mark' ? mark : said(update)
    // A cell to spare, as the cache's words have: the check mark comes from a wider font, and the last word was cut.
    if (update.isNote) return { kind: 'note', width: label.length + 1, label }

    return { kind: 'button', id: 'update', width: (news === 'mark' ? 1 : wide(update, props.room?.update)) + 3, label }
  }

  put({ kind: 'fold', id: 'fold', width: FOLD.width }, FOLD.gap)
  if (props.isShut) {
    const one = notice()
    if (one !== undefined) {
      if (x + one.width <= props.columns) put(one, 0)
      else if (!isShort) return { pieces, isFitting: false }
    }

    return { pieces, isFitting: true }
  }
  const gauges = props.gauges.slice(0, Math.max(0, props.gauges.length - Math.max(0, lean - LEAN.rings + 1)))
  gauges.forEach((gauge, i) => {
    if (i > 0) put({ kind: 'divider', width: 0.3 }, GAP)
    // A ring without a name is an unnamed number: "5h" and "7d" always keep theirs, and "ctx" goes only where the bar
    // would otherwise lose more.
    const name = hasWords ? gauge.name : hasBrief || gauge.name.length < 3 ? brief(gauge.name) : ''
    const word = name === '' ? '' : ` ${name}`
    put({ kind: 'gauge', width: RING_ROOM + 0.3 + Math.max(NUMBER, gauge.shown.length) + word.length, gauge, word }, GAP)
  })
  if (hasCache) {
    put({ kind: 'divider', width: 0.3 }, GAP)
    const word = hasWords ? ' cache' : ''
      // A cell to spare: the app's letters come out a hair wider than a cell, which cut the last word short.
    put({ kind: 'cache', width: Math.max(HEAT, props.cache.label.length + word.length + 1), label: props.cache.label, word }, 0)
  } else if (gauges.length > 0) x -= GAP
  const leftEnd = x

  // A piece and the gap after it; with no piece, room kept clear.
  const right: [Loose | undefined, number][] = []
  const one = notice()
  if (one !== undefined && lean < LEAN.update) right.push([one, 1.1])
  // The chooser says what it sets while there is room, and is a small mark otherwise.
  const chosen = isNamed ? 'Model/Effort' : '≡'
  // Open, it stays at any width: its mark is what shuts the panel.
  if ((lean < LEAN.chooser && props.columns >= PANEL_WIDTH) || props.chooser.isOpen) right.push([{ kind: 'chooser', id: 'chooser', width: chosen.length + 2, label: chosen }, 0.8])
  const hasUndo = (job: 'fix' | 'master') => (lean < LEAN.undo && !isSpare) || props.lit === job
  if (hasUndo('fix')) right.push([{ kind: 'undo', id: 'undo-fix', width: UNDO.width, isLit: props.lit === 'fix' }, UNDO.gap])
  // One Undo's room stays clear before Fix Text, where its own Undo lights up: the bar fits the same with one lit or
  // none, so lighting one never costs the cache line, a ring or the update, and Master prompt never moves.
  else if ((isSpare || lean >= LEAN.undo) && props.lit === null) right.push([undefined, UNDO.width + UNDO.gap])
  if (lean < LEAN.fix) right.push([{ kind: 'button', id: 'fix', width: wide(props.fix, props.room?.fix) + 3, label: said(props.fix) }, 1.1])
  if (hasUndo('master')) right.push([{ kind: 'undo', id: 'undo-master', width: UNDO.width, isLit: props.lit === 'master' }, UNDO.gap])
  right.push([{ kind: 'button', id: 'master', width: wide(props.master, props.room?.master) + 3, label: said(props.master) }, 0])
  // Part of the button before it, so there is no gap. It goes by the width alone, open or not: Master prompt stays put.
  if (props.modes !== undefined && hasArrow && lean < LEAN.arrow && props.columns >= MODES_WIDTH) right.push([{ kind: 'arrow', id: 'modes', width: ARROW }, 0])
  const taken = right.reduce((sum, [piece, gap]) => sum + (piece?.width ?? 0) + gap, 0)
  // The buttons stand at the right edge, and never on the gauges.
  x = Math.max(leftEnd + 2, props.columns - EDGE - taken)
  for (const [piece, gap] of right) {
    if (piece === undefined) x += gap
    else put(piece, gap)
  }

  return { pieces, isFitting: leftEnd + 2 + taken + EDGE <= props.columns }
}

/**
 * The bar's pieces from left to right: a number to each ring, "ctx", "5h" and "7d" beside theirs, and the time left
 * under the cache line. As it narrows it gives up the chooser's words, then the long labels, then "ctx", then the
 * Undos that have nothing to undo, and only then the cache line: the time left matters more than a square that
 * cannot act. Master prompt's arrow goes for it too, and last an update: its words, then its mark. Without the cache line
 * all of these have their room again. Narrower still, it drops whole pieces (see LEAN) and keeps Master prompt to the last.
 *
 * Which of these it is depends on the width alone, never on what a ring reads or whether a button is working:
 * every number has room for "100%" and every button for its longest words.
 */
export function layout(props: FloatProps) {
  const tries = [
    () => place(props, false, false, true, true),
    () => place(props, false, false),
    () => place(props, false, true),
    () => place(props, false, true, true, false, false),
    () => place(props, false, true, true, false, false, 0, true),
    () => place(props, false, true, true, false, false, 0, true, false),
    ...(props.update === null ? [] : (['mark', 'none'] as const).flatMap(news => [true, false].map(hasArrow => () => place(props, false, true, true, false, false, 0, true, hasArrow, news)))),
    ...Array.from({ length: MOST_LEAN + 1 }, (_, lean) => () => place(props, false, true, false, false, false, lean)),
  ]
  for (const one of tries) {
    const placed = one()
    if (placed.isFitting) return placed.pieces
  }

  // Below the smallest normal layout, keep the fold and any active Undo.
  // Leave out a control that would be partially visible or clickable off the edge.
  const last = place(props, false, true, false, false, false, MOST_LEAN).pieces
  const kept: Piece[] = []
  let next = BLEED
  for (const piece of last) {
    if (piece.kind === 'chooser' && props.columns < PANEL_WIDTH) continue
    if (next + piece.width > props.columns) continue
    const x = piece.kind === 'button' ? round(props.columns - piece.width) : round(next)
    kept.push({ ...piece, x })
    next = round(x + piece.width + 0.6)
  }

  return kept
}

/**
 * Which piece a press at this cell lands on. The fold arrow takes the bar's whole height, and the bar's left end up
 * to the next piece: folded, it is the only thing there, and a press a few pixels beside it must not be lost. A
 * button takes its own rows.
 */
export function hit(pieces: Piece[], x: number, y: number): string | undefined {
  if (!Number.isFinite(x) || !(y >= 0 && y < ROWS)) return undefined
  const top = (ROWS - BUTTON_ROWS) / 2
  for (const piece of pieces) {
    if (!('id' in piece)) continue
    if (piece.kind === 'fold') {
      if (x >= 0 && x < piece.x + piece.width + FOLD.gap) return piece.id
      continue
    }
    if (x < piece.x || x >= piece.x + piece.width) continue
    if (y >= top && y < top + BUTTON_ROWS) return piece.id
  }

  return undefined
}
