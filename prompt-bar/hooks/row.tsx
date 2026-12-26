// The terminal's bar: one row at every width. Claude Code gives the message box the room first, and with a long
// draft the band above it is left one row: a bar two rows tall is then shown as "↓ 2 more" and nothing else. So
// nothing here wraps. What does not fit is given up a step at a time, the buttons never. No engine calls here.

import { cell, CELLS } from './gauge'

export type RowJob = 'fix' | 'master'
export type Said = { long: string; short: string }

// A ring where nothing draws pictures: a character for each quarter.
export const quarter = (percent: number | undefined) =>
  percent === undefined || percent < 12.5 ? '○' : percent < 37.5 ? '◔' : percent < 62.5 ? '◑' : percent < 87.5 ? '◕' : '●'

// What the terminal draws around a thing, in columns.
const BUTTON = 4 // "[ " and " ]"
const KEYED = 4 // "c: ▾": a mark with its key, no brackets
const ARROW = 1 + BUTTON // "[ ↶ ]"
const APART = 2 // between the gauges and the buttons, at least
const VALUE = 3 // "99%": a gauge is counted this wide at least, so the row does not change shape as a number grows
const CACHE = 8 // "warm 60m"

export type Plan = {
  /** The 12 cells of cache heat, in front of the cache's words. */
  hasHeat: boolean
  /** "context" and "cache" in full; else "ctx" and no word. */
  hasWords: boolean
  /** "Fix Text" and "Master prompt"; else "Fix" and "Master". */
  hasLongLabels: boolean
  /** The update: its long text, its short one, its mark alone, or nothing until there is room or the bar is folded. */
  update: 'long' | 'short' | 'mark' | 'none'
  /** "│" between the gauges. */
  hasDividers: boolean
  /** The switch between Standard and Advanced. Without it, its key works all the same. */
  hasSwitch: boolean
  /** The cache's state. */
  hasCache: boolean
  /** The ring characters; without them the numbers carry the color. */
  hasGlyphs: boolean
  /** The gauges. */
  hasRings: boolean
  /** The fold arrow. */
  hasFold: boolean
}

const ALL: Plan = { hasHeat: true, hasWords: true, hasLongLabels: true, update: 'long', hasDividers: true, hasSwitch: true, hasCache: true, hasGlyphs: true, hasRings: true, hasFold: true }
// From everything to the buttons alone. Each step gives up one more thing, the gauges late and the buttons never.
const GIVEN_UP: readonly Partial<Plan>[] = [
  {},
  { hasHeat: false },
  { hasWords: false },
  { update: 'short' },
  { hasLongLabels: false },
  { hasDividers: false },
  { update: 'mark' },
  { hasSwitch: false },
  { hasCache: false },
  { hasGlyphs: false },
  { update: 'none' },
  { hasRings: false },
  { hasFold: false },
]
export const STEPS: readonly Plan[] = GIVEN_UP.map((_, i) => Object.assign({}, ALL, ...GIVEN_UP.slice(0, i + 1)))

/** The update: `isNote` once it is on disk and only waits for a new chat, `isBusy` while it is fetched. */
export type News = { version: string; isNote: boolean; isBusy: boolean }
const BUSY = 'Updating…'
const newsOf = (news: News, form: 'long' | 'short' | 'mark') =>
  news.isNote ? { long: `✓ ${news.version} in a new chat`, short: '✓ new chat', mark: '✓' }[form]
    : { long: news.isBusy ? BUSY : `↑ Update to ${news.version}`, short: news.isBusy ? BUSY : '↑ Update', mark: news.isBusy ? '…' : '↑' }[form]

export type Shown = {
  /** The gauges, left to right: what each reads ("12%", "–"), its name, and its name where there is little room. */
  rings: readonly { name: string; brief: string; value: string }[]
  /** "warm 53m", "cold" or "–". */
  cache: string
  update?: News
  /** The letters of the longest thing each button ever says, working or not, in either mode: its words then move nothing. */
  most: Readonly<Record<RowJob, { long: number; short: number }>>
  /** An Undo is drawn, lit or dim. */
  hasUndo: boolean
  /** A rewrite that could not go in the box waits behind ↷. */
  isHeld: boolean
}

/** The columns a plan takes with these readings, as the terminal draws it: one blank between two things. */
export function width(plan: Plan, shown: Shown): number {
  const wide = (text: string, least = 0) => Math.max([...text].length, least)
  const left: number[] = []
  if (plan.hasFold) left.push(KEYED)
  if (plan.hasRings) {
    shown.rings.forEach(({ name, brief, value }, i) => {
      if (i > 0 && plan.hasDividers) left.push(1)
      left.push((plan.hasGlyphs ? 2 : 0) + wide(value, VALUE) + 1 + wide(plan.hasWords ? name : brief))
    })
    if (plan.hasCache) {
      if (plan.hasDividers && shown.rings.length > 0) left.push(1)
      left.push((plan.hasHeat ? CELLS + 1 : 0) + wide(shown.cache, CACHE) + (plan.hasWords ? ' cache'.length : 0))
    }
  }
  const label = (job: RowJob) => BUTTON + shown.most[job][plan.hasLongLabels ? 'long' : 'short']
  const right: number[] = []
  if (shown.update !== undefined && plan.update !== 'none') {
    const text = wide(newsOf(shown.update, plan.update))
    right.push(shown.update.isNote ? text : BUTTON + (plan.update === 'mark' ? text : Math.max(text, BUSY.length)))
  }
  right.push(label('fix') + (shown.hasUndo ? ARROW + 1 : 0) + (shown.isHeld ? ARROW + 1 : 0), label('master') + (plan.hasSwitch ? 1 + KEYED : 0))
  const sum = (all: number[], gap: number) => all.reduce((a, b) => a + b, 0) + gap * Math.max(0, all.length - 1)

  return sum(left, 1) + (left.length ? APART : 0) + sum(right, plan.hasLongLabels ? 2 : 1)
}

/** The most that fits in `columns` on one row. Under the last step's width the buttons alone stand, cut by the terminal. */
export const plan = (columns: number, shown: Shown): Plan => STEPS.find(step => width(step, shown) <= columns) ?? STEPS[STEPS.length - 1]!

type Elements = { Box: any; Button: any; Text: any }

export type RowProps = {
  columns: number
  rings: readonly { name: string; brief: string; value: string; glyph: string; color: string | undefined }[]
  cache: string
  /** How much of the cache's time is left, 0 to 1. */
  part: number
  update: News | undefined
  /** What each button says now. */
  labels: Readonly<Record<RowJob, Said>>
  most: Shown['most']
  /** The Undo that is drawn, beside the button it belongs to: lit while it can act, dim otherwise. */
  undo: { job: RowJob; isLit: boolean } | undefined
  /** The button whose rewrite waits behind ↷. */
  held: RowJob | undefined
  isShut: boolean
  /** Told each key that a button answers as this row is drawn. */
  hotkey: (key: string) => string
  onFold: () => unknown
  onUpdate: (press: any) => unknown
  onUse: (job: RowJob, press: any) => unknown
  onUndo: (job: RowJob) => unknown
  onPress: (job: RowJob, press: any) => unknown
  onSwitch: () => unknown
}

/** The terminal's bar, one row tall whatever the width and whatever it shows. */
export function row({ Box, Button, Text }: Elements, props: RowProps) {
  const { hotkey, update } = props
  const fold = () => <Button key="fold" plain dimColor label={props.isShut ? '▸' : '▾'} hotkey={hotkey('c')} onPress={props.onFold} />
  // Once installed it stays as a note: a toast is gone in seconds.
  const updater = (form: Plan['update']) => update !== undefined && form !== 'none' && (
    update.isNote ? <Text key="update" dimColor>{newsOf(update, form)}</Text> : <Button key="update" label={newsOf(update, form)} onPress={props.onUpdate} />
  )
  if (props.isShut) {
    // Folded, the bar is the arrow and the update: there is room for its words nearly always.
    const form = update === undefined ? 'none'
      : (['long', 'short', 'mark'] as const).find(one => KEYED + 1 + BUTTON + newsOf(update, one).length <= props.columns) ?? 'mark'

    return (
      <Box height={1} flexDirection="row" flexWrap="nowrap" alignItems="center" gap={1}>
        {fold()}
        {updater(form)}
      </Box>
    )
  }
  const at = plan(props.columns, { ...props, hasUndo: props.undo !== undefined, isHeld: props.held !== undefined })
  const lit = Math.ceil(props.part * CELLS)
  const button = (job: RowJob) => [
    // A rewrite that could not go in the box stands before its button as ↷, which puts it in.
    props.held === job && <Button key={`use-${job}`} label="↷" hotkey={hotkey('r')} onPress={(press: any) => props.onUse(job, press)} />,
    props.undo?.job === job && <Button key={`undo-${job}`} label="↶" dimColor={!props.undo.isLit} hotkey={hotkey('u')} onPress={() => props.onUndo(job)} />,
    // In the room of its longest words, at the left end: the row's buttons stand at the right, so one that shrank to
    // "Stop" drew Undo under the pointer that had just pressed it.
    <Box key={`${job}-room`} flexDirection="row" flexWrap="nowrap" flexShrink={0} width={BUTTON + props.most[job][at.hasLongLabels ? 'long' : 'short']}>
      <Button
        key={job}
        label={props.labels[job][at.hasLongLabels ? 'long' : 'short']}
        hotkey={hotkey(job === 'fix' ? 'f' : 'm')}
        variant={job === 'master' ? 'primary' : undefined}
        onPress={(press: any) => props.onPress(job, press)}
      />
    </Box>,
    // One press and done, for the bar gives the keyboard back after each.
    job === 'master' && at.hasSwitch && <Button key="modes" plain dimColor label="⇄" hotkey={hotkey('a')} onPress={props.onSwitch} />,
  ]

  return (
    <Box width="100%" height={1} flexDirection="row" flexWrap="nowrap" justifyContent={at.hasFold ? 'space-between' : 'flex-end'} alignItems="center" gap={APART}>
      {/* The arrow is the last thing to go on this side: without it nothing stands here, and no gap either. */}
      {at.hasFold && <Box key="left" flexDirection="row" flexWrap="nowrap" flexShrink={0} alignItems="center" gap={1}>
        {fold()}
        {at.hasRings && props.rings.map(({ name, brief, value, glyph, color }, i) => [
          i > 0 && at.hasDividers && <Text key={`bar-${name}`} dimColor>│</Text>,
          <Box key={name} flexDirection="row" flexWrap="nowrap" flexShrink={0} alignItems="center" gap={1}>
            {at.hasGlyphs && <Text color={color ?? 'inactive'}>{glyph}</Text>}
            <Text tabular>
              {at.hasGlyphs ? value : <Text color={color}>{value}</Text>}
              <Text dimColor> {at.hasWords ? name : brief}</Text>
            </Text>
          </Box>,
        ])}
        {at.hasRings && at.hasCache && at.hasDividers && props.rings.length > 0 && <Text key="bar-cache" dimColor>│</Text>}
        {at.hasRings && at.hasCache && (
          <Box key="cache" flexDirection="row" flexWrap="nowrap" flexShrink={0} alignItems="center" gap={1}>
            {at.hasHeat && (
              // As long as the cache still has: full after a request, gone when it is cold. A mark shows where it is now.
              <Text>
                {Array.from({ length: CELLS }, (_, i) => (
                  i === lit - 1 ? <Text>┃</Text> : i < lit ? <Text color={cell(i)}>━</Text> : <Text dimColor>─</Text>
                ))}
              </Text>
            )}
            <Text tabular>
              {props.cache}{at.hasWords && <Text dimColor> cache</Text>}
            </Text>
          </Box>
        )}
      </Box>}
      <Box flexDirection="row" flexWrap="nowrap" flexShrink={0} alignItems="center" gap={at.hasLongLabels ? 2 : 1}>
        {updater(at.update)}
        <Box key="fix-row" flexDirection="row" flexWrap="nowrap" alignItems="center" gap={1}>{button('fix')}</Box>
        <Box key="master-row" flexDirection="row" flexWrap="nowrap" alignItems="center" gap={1}>{button('master')}</Box>
      </Box>
    </Box>
  )
}
