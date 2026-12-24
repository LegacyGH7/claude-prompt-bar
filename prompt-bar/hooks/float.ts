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
 */
export type Tone = 'dark' | 'light'
export const PALETTES = {
  dark: {
    page: '#191919', ink: '#d2d2d2', track: '#474747', mark: '#a6a6a6', markLit: '#ffffff', divider: '#5c5c5c', heat: '#3a3a3a',
    button: ['#363636', '#454545', '#565656'], buttonInk: '#f0f0f0',
    undoLit: ['#f4f4f4', '#252525'], undoAsleep: ['#363636', '#6d6d6d'],
    chooserInk: '#a8a8a8', chooserLit: ['#2f2f2f', '#ffffff'],
    panel: ['#242424', '#4a4a4a'], name: '#e4e4e4', chip: '#9c9c9c', chipOver: ['#333333', '#e0e0e0'], chipChosen: ['#4d4d4d', '#ffffff'],
  },
  light: {
    page: '#ffffff', ink: '#2b2b2b', track: '#dcdcdc', mark: '#7a7a7a', markLit: '#111111', divider: '#c9c9c9', heat: '#e2e2e2',
    button: ['#ececec', '#e0e0e0', '#d2d2d2'], buttonInk: '#1f1f1f',
    undoLit: ['#242424', '#ffffff'], undoAsleep: ['#ececec', '#555555'],
    chooserInk: '#6b6b6b', chooserLit: ['#e8e8e8', '#111111'],
    panel: ['#ffffff', '#cfcfcf'], name: '#222222', chip: '#6b6b6b', chipOver: ['#eeeeee', '#222222'], chipChosen: ['#dcdcdc', '#111111'],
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

/** The models the chooser offers: the newest of each family. */
export const MODELS = [
  { name: 'Fable', id: 'claude-fable-5-2' },
  { name: 'Opus', id: 'opus' },
  { name: 'Sonnet', id: 'sonnet' },
  { name: 'Haiku', id: 'haiku' },
] as const
export const EFFORTS = [
  { name: 'low', id: 'low' },
  { name: 'med', id: 'medium' },
  { name: 'high', id: 'high' },
  { name: 'xhigh', id: 'xhigh' },
  { name: 'max', id: 'max' },
] as const
/** The family a model belongs to, whichever version of it is set: "claude-opus-5-6" is Opus. */
export const family = (model: string) => MODELS.find(one => model.toLowerCase().includes(one.name.toLowerCase()))?.name ?? model

export type Choice = { model: string; effort: string }
export type Chooser = { isOpen: boolean; fix: Choice; master: Choice }

/**
 * The chooser's panel, which opens above the bar's right end: a thin row for Fix Text and one for Master prompt,
 * each with its models and its efforts, and at their right end the bar's own colors, Dark over Light.
 */
export const PANEL = { rows: 3.1, height: 2.8, row: 1.1, pad: 0.25, between: 0.1, name: 7, chip: 1.2, gap: 0.2, line: 0.28 }
export type Chip = { id: string; x: number; y: number; width: number; label: string; isChosen: boolean }

/** Where each chip of the panel stands, counted from the panel's own corner, and how wide the panel is. */
export function chips(chooser: Chooser, tone: Tone = 'dark'): { chips: Chip[]; width: number; names: { label: string; y: number }[]; dividers: number[] } {
  const all: Chip[] = []
  const names: { label: string; y: number }[] = []
  let width = 0
  let dividers: number[] = [] // where the two lines stand: models | efforts | colors
  ;(['fix', 'master'] as const).forEach((job, i) => {
    const y = PANEL.pad + i * (PANEL.row + PANEL.between)
    names.push({ label: job === 'fix' ? 'Fix' : 'Master', y })
    let x = 0.8 + PANEL.name
    for (const one of MODELS) {
      all.push({ id: `pick:${job}:model:${one.id}`, x: round(x), y, width: one.name.length + PANEL.chip, label: one.name, isChosen: family(chooser[job].model) === one.name })
      x += one.name.length + PANEL.chip + PANEL.gap
    }
    const first = round(x + 0.3)
    x += 1.1
    for (const one of EFFORTS) {
      all.push({ id: `pick:${job}:effort:${one.id}`, x: round(x), y, width: one.name.length + PANEL.chip, label: one.name, isChosen: chooser[job].effort === one.id })
      x += one.name.length + PANEL.chip + PANEL.gap
    }
    const second = round(x + 0.3)
    x += 1.1
    // The app does not say which of its two looks it is in, so the person says here which one the bar stands on.
    const look = i === 0 ? 'dark' : 'light'
    all.push({ id: `pick:look:tone:${look}`, x: round(x), y, width: 5 + PANEL.chip, label: look === 'dark' ? 'Dark' : 'Light', isChosen: tone === look })
    x += 5 + PANEL.chip
    dividers = [first, second]
    width = Math.max(width, x + 0.6)
  })

  return { chips: all, width: round(width), names, dividers }
}
export type FloatProps = {
  columns: number
  isShut: boolean
  gauges: Gauge[]
  cache: { label: string; part: number }
  fix: Label
  master: Label
  lit: 'fix' | 'master' | null
  update: (Label & { isNote: boolean }) | null
  chooser: Chooser
  tone: Tone
}

export type Piece =
  | { kind: 'fold'; id: 'fold'; x: number; width: number }
  | { kind: 'gauge'; x: number; width: number; gauge: Gauge; word: string }
  | { kind: 'divider'; x: number; width: number }
  | { kind: 'cache'; x: number; width: number; label: string; word: string }
  | { kind: 'undo'; id: string; x: number; width: number; isLit: boolean }
  | { kind: 'button'; id: string; x: number; width: number; label: string }
  | { kind: 'note'; x: number; width: number; label: string }
  | { kind: 'chooser'; id: 'chooser'; x: number; width: number; label: string }

type Loose = Piece extends infer One ? (One extends Piece ? Omit<One, 'x'> : never) : never

function round(n: number) {
  return Math.round(n * 100) / 100
}

function place(props: FloatProps, hasWords: boolean, isShort: boolean, hasCache = true, isNamed = false) {
  const pieces: Piece[] = []
  let x = BLEED
  const put = (piece: Loose, gap: number) => {
    pieces.push({ ...piece, x: round(x) } as Piece)
    x += piece.width + gap
  }
  const said = (label: Label) => (isShort ? label.short : label.long)
  const update = props.update
  const notice = (): Loose | undefined =>
    update === null
      ? undefined
      : update.isNote
        ? { kind: 'note', width: said(update).length, label: said(update) }
        : { kind: 'button', id: 'update', width: said(update).length + 3, label: said(update) }

  put({ kind: 'fold', id: 'fold', width: 1.6 }, 0.6)
  if (props.isShut) {
    const one = notice()
    if (one !== undefined) put(one, 0)

    return { pieces, isFitting: true }
  }
  props.gauges.forEach((gauge, i) => {
    if (i > 0) put({ kind: 'divider', width: 0.3 }, GAP)
    // "5h" and "7d" stay at any width: without them the rings are unnamed numbers.
    const word = hasWords || gauge.name.length < 3 ? ` ${gauge.name}` : ''
    put({ kind: 'gauge', width: RING_ROOM + 0.3 + gauge.shown.length + word.length, gauge, word }, GAP)
  })
  if (hasCache) {
    put({ kind: 'divider', width: 0.3 }, GAP)
    const word = hasWords ? ' cache' : ''
      // A cell to spare: the app's letters come out a hair wider than a cell, which cut the last word short.
    put({ kind: 'cache', width: Math.max(HEAT, props.cache.label.length + word.length + 1), label: props.cache.label, word }, 0)
  } else x -= GAP
  const leftEnd = x

  const right: [Loose, number][] = []
  const one = notice()
  if (one !== undefined) right.push([one, 1.1])
  // The chooser says what it sets while there is room, and is a small mark otherwise.
  const chosen = isNamed ? 'Model/Effort' : '≡'
  right.push([{ kind: 'chooser', id: 'chooser', width: chosen.length + 2, label: chosen }, 0.8])
  right.push([{ kind: 'undo', id: 'undo-fix', width: 3.2, isLit: props.lit === 'fix' }, 0.6])
  right.push([{ kind: 'button', id: 'fix', width: said(props.fix).length + 3, label: said(props.fix) }, 1.1])
  right.push([{ kind: 'undo', id: 'undo-master', width: 3.2, isLit: props.lit === 'master' }, 0.6])
  right.push([{ kind: 'button', id: 'master', width: said(props.master).length + 3, label: said(props.master) }, 0])
  const wide = right.reduce((sum, [piece, gap]) => sum + piece.width + gap, 0)
  // The buttons stand at the right edge, and never on the gauges.
  x = Math.max(leftEnd + 2, props.columns - EDGE - wide)
  for (const [piece, gap] of right) put(piece, gap)

  return { pieces, isFitting: leftEnd + 2 + wide + EDGE <= props.columns }
}

/**
 * The bar's pieces from left to right: a number to each ring, "5h" and "7d" beside theirs, and the time left under
 * the cache line. As it narrows it gives up the chooser's words, then the long labels, then the cache
 * line; narrower still, its right end is cut.
 */
export function layout(props: FloatProps) {
  const tries = [() => place(props, false, false, true, true), () => place(props, false, false), () => place(props, false, true)]
  for (const one of tries) {
    const placed = one()
    if (placed.isFitting) return placed.pieces
  }

  return place(props, false, true, false).pieces
}

/** Which piece a press at this cell lands on. The fold arrow takes the bar's whole height, a button its own rows. */
export function hit(pieces: Piece[], x: number, y: number): string | undefined {
  const top = (ROWS - BUTTON_ROWS) / 2
  for (const piece of pieces) {
    if (!('id' in piece) || x < piece.x || x >= piece.x + piece.width) continue
    if (piece.kind === 'fold' || (y >= top && y < top + BUTTON_ROWS)) return piece.id
  }

  return undefined
}
