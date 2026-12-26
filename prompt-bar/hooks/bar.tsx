import type { ClientModule } from 'claude-code'

import { BUTTON_ROWS, CARD, type Card, card, CELL, CHEVRON, chevronRows, type Chip, chips, family, type FloatProps, HEAT, hit, type Hover, JOBS, layout, MODE_ROW, MODEL_START, modeRows, PALETTES, PANEL, type Piece, POINTER, pointerRows, RING, RING_ROOM, ringRows, rise, ROWS, type Run, TALL } from './float'
import { CELLS, left } from './gauge'

// `card` is the family whose versions are shown: the one the pointer rests on, or has gone up from onto its card.
// `rest` is a family in Master prompt's or Advanced's row that the pointer is on and whose card is not open yet: `n` changes each
// time the wait starts again, and `y` is where it started. `isAway`: the pointer has left the bar.
// `panel` is the panel as last drawn, and `own` the piece of the bar that opens and shuts it.
type Rest = Hover & { n: number; y: number }
type State = { over?: string; down?: string; shown?: number; isClosing?: boolean; isDone?: boolean; card?: Hover; rest?: Rest; isAway?: boolean; panel?: 'closed' | 'open' | 'narrow'; own?: Own }
type Own = 'chooser' | 'modes'

// A panel grows and shrinks in this many steps, one to a tick.
export const STEPS = 4
export const TICK_MS = 30
// The card of a family in a lower row stands on the row above it, right where a pointer coming up from the bar
// is going. So it opens only once the pointer has stayed on the family this long, and going on upward is not staying.
export const REST_MS = 180
const REST_TICKS = REST_MS / TICK_MS
const CLIMB = 0.25 // rows the pointer goes up before the wait starts again
// The open panel lies over the chat. Once the pointer has been off the bar this long, it shuts by itself.
export const AWAY_MS = 2000
const AWAY_TICKS = Math.ceil(AWAY_MS / TICK_MS)
// A press beside the panel, in the clear room left of it or over it, shuts it.
const BESIDE = 'beside'
// Master prompt's green: at rest, under the pointer, pressed. The pressed one is the hairline before its arrow too.
const GREENS = ['#2e8f58', '#37a567', '#257848'] as const
const HAIRLINE = 1 / CELL.width

// A pixel's edge in cells, to four places: more says nothing on screen. Rounding where a run starts and ends, not how
// long it is, keeps the runs of a row from adding up to more than the row.
const edge = (pixel: number) => Math.round((pixel / CELL.width) * 1e4) / 1e4
const between = (from: number, to: number) => Math.round((edge(to) - edge(from)) * 1e4) / 1e4

/** The colored runs of one row of pixels, each with the clear room before it. Nothing is drawn for a clear end. */
export function spans(runs: Run[]): { at: number; clear: number; wide: number; color: string }[] {
  const all: { at: number; clear: number; wide: number; color: string }[] = []
  let [at, done] = [0, 0]
  for (const run of runs) {
    if (run.color !== null) {
      all.push({ at, clear: between(done, at), wide: between(at, at + run.pixels), color: run.color })
      done = at + run.pixels
    }
    at += run.pixels
  }

  return all
}

// The desktop bar with no frame, floating above the message box. This spot takes boxes and letters only, so the
// rings are drawn pixel by pixel in small boxes and the buttons are boxes that this module presses by itself.
// The app pads every outlined box by itself, which leaves the words no room: each one here says padding 0.
const Bar: ClientModule<FloatProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const now = { ...surface.state }
  const initial = surface.state === undefined
  const c = PALETTES[props.tone]
  const pieces = layout(props)
  // One panel at a time: Model/Effort's, or the two modes of Master prompt.
  const own: Own = props.modes?.isOpen ? 'modes' : 'chooser'
  const isOpen = own === 'modes' || props.chooser.isOpen
  const models = chips(props.chooser, props.tone)
  const panel = own === 'modes' ? modeRows(props.modes!.chosen) : models
  const fits = props.columns >= panel.width
  const mode = !isOpen ? 'closed' : fits ? 'open' : 'narrow'
  if (now.panel !== mode || now.own !== own) {
    if (now.panel !== undefined) {
      now.shown = 0
      now.isClosing = now.isDone = false
      now.card = now.down = now.over = now.rest = undefined
      // `isAway` stays as it is: the pointer may have left while the press was on its way to the hooks module and back.
    }
    now.panel = mode
    now.own = own
    surface.setState(now)
  }
  // Events can arrive together before a redraw. Carry the press across redraws in this client's state.
  let pressed = now.down
  let resting = now.rest
  const shown = isOpen && fits ? Math.min(STEPS, now.shown ?? 0) : 0
  // The panel stands over the bar's right end; the bar itself is the bottom rows of the region.
  const above = rise(props)
  // Where the panel's own corner is, down from the region's top: under the room for a card, where there is any.
  const size = own === 'modes' ? PANEL : TALL
  const panelTop = above - size.rows
  const panelLeft = Math.max(0, props.columns - panel.width)
  // A family's versions, once the panel stands open.
  const open = shown === STEPS && own === 'chooser' ? card(props.chooser, now.card, panel) : undefined

  if (initial) {
    // One ticker for the instance's life. It redraws only while the panel is on its way open or shut; while the
    // panel stands open it counts, without a redraw, how long the pointer has rested on a family or been away.
    let waitingOn: number | undefined
    let waited = 0
    let away = 0
    surface.every(TICK_MS, () => {
      const state = surface.state ?? {}
      const at = state.shown ?? 0
      if (state.panel === 'closed' || state.isDone) {
        waited = away = 0
        return
      }
      // On resize, give the panel's space back once through the normal close message.
      const closing = state.isClosing || state.panel === 'narrow'
      const goal = closing ? 0 : STEPS
      if (at !== goal) surface.setState({ ...state, shown: at + Math.sign(goal - at) })
      else if (closing) {
        // Shut all the way: now the hooks module can give the room back.
        waited = away = 0
        surface.setState({ ...state, isClosing: false, isDone: true })
        surface.post({ press: `${state.own}-shut` })
      } else {
        away = state.isAway ? away + 1 : 0
        if (away >= AWAY_TICKS) {
          away = 0
          surface.setState({ ...state, card: undefined, rest: undefined, isClosing: true, isDone: false })
          return
        }
        const rest = state.rest
        if (rest === undefined || rest.n !== waitingOn) {
          waitingOn = rest?.n
          waited = 0
        } else if (++waited >= REST_TICKS) {
          waited = 0
          surface.setState({ ...state, card: { job: rest.job, family: rest.family }, rest: undefined })
        }
      }
    })
  }

  // The row a card stands on: the one over its own. Fix Text's card stands over the panel, on none.
  const under = (one: Card | undefined) => (one === undefined || one.job === 'fix' ? undefined : JOBS.indexOf(one.job) - 1)
  const covered = (covering: Card | undefined, x: number, width: number) =>
    covering !== undefined && x < covering.x + covering.width && x + width > covering.x
  const inside = (box: { x: number; y: number; width: number }, tall: number, x: number, y: number) =>
    x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + tall
  surface.onPointer(event => {
    // As it is by now, not as it was last drawn: a mouse that moves on in the same frame as its click would put the old
    // state back, and the panel that was just told to shut stayed open.
    const live = surface.state ?? now
    if (event.type === 'leave') {
      pressed = resting = undefined
      surface.setState({ ...live, over: undefined, down: undefined, card: undefined, rest: undefined, isAway: true })
      return
    }
    const [x, y] = [event.fine?.x ?? event.x + 0.5, event.fine?.y ?? event.y + 0.5]
    let id: string | undefined
    let hover = live.card
    let rest: Rest | undefined
    if (!(x >= 0 && x < props.columns && y >= 0 && y < above + ROWS)) hover = undefined
    else if (y >= above) {
      id = hit(pieces, x, y - above)
      hover = undefined
    } else if (shown < STEPS) hover = undefined
    else if (x < panelLeft || (y < panelTop && (open?.job !== 'fix' || x - panelLeft < open.x || x - panelLeft >= open.x + open.width))) {
      // The clear room beside the panel, or over it with no card there: the chat shows through, so there is nothing to
      // rest on, and a press shuts the panel.
      id = BESIDE
      hover = undefined
    } else {
      // Counted from the panel's own corner, as its chips and the card are.
      const [px, py] = [x - panelLeft, y - panelTop]
      if (open !== undefined && inside(open, open.height, px, py)) id = open.chips.find(one => inside(one, PANEL.row, px, py))?.id
      else {
        const beneath = under(open)
        const at = panel.chips.find(one => inside(one, PANEL.row, px, py)
          && !(beneath !== undefined && one.y === models.names[beneath]!.y && covered(open, one.x, one.width)))
        const [, name, kind] = at?.id.split(':') ?? []
        const job = JOBS.find(one => one === name)
        if (at !== undefined && kind === 'model' && job !== undefined) {
          id = at.id
          const on: Hover = { job, family: family(at.label) }
          const isShown = live.card?.job === on.job && live.card.family === on.family
          // Fix Text's card stands over the panel and covers nothing: it opens at once, where there is room for it.
          if (job === 'fix') hover = props.chooser.isLow ? undefined : on
          else if (isShown) hover = on
          else {
            // A lower row's card would cover the chip above, which may be where the pointer is going: it waits.
            hover = undefined
            const isSame = resting?.job === on.job && resting.family === on.family
            const isClimbing = isSame && y < resting!.y - CLIMB
            rest = isSame && !isClimbing ? resting : { ...on, n: (resting?.n ?? 0) + 1, y }
          }
        } else if (open === undefined || !(px >= open.x && px < open.x + open.width && py >= open.y + open.height && py < open.anchor.y)) {
          // Anywhere else the card goes, but for the strip between it and its chip, which the pointer crosses.
          id = at?.isOff ? undefined : at?.id
          hover = undefined
        }
      }
    }
    resting = rest
    const isSame = hover?.job === live.card?.job && hover?.family === live.card?.family && rest?.n === live.rest?.n && !live.isAway
    const next = { ...live, card: hover, rest, isAway: false }
    if (event.type === 'down' && event.button === 'left') {
      pressed = id
      surface.setState({ ...next, over: id, down: id })
    } else if (event.type === 'up' && event.button === 'left') {
      const start = pressed
      pressed = undefined
      if (start === undefined || start !== id) {
        surface.setState({ ...next, over: id, down: undefined })
        return
      }
      if ((id === own || id === BESIDE) && isOpen) {
        // The panel shuts by itself, step by step, and says so when it is done.
        surface.setState({ ...next, over: id, down: undefined, card: undefined, rest: undefined, isClosing: id === BESIDE || !live.isClosing, isDone: false })
        return
      }
      // A mode picked is the end of its panel: it shuts while the rewrite starts.
      surface.setState({ ...next, over: id, down: undefined, ...(id?.startsWith('mode:') ? { isClosing: true, isDone: false } : {}) })
      if (id !== undefined && id !== BESIDE) surface.post({ press: id })
    } else {
      const cancel = pressed !== undefined && pressed !== id
      if (cancel) pressed = undefined
      if (cancel || id !== live.over || !isSame || live.down !== pressed) surface.setState({ ...next, over: id, down: pressed })
    }
  })

  const button = (width: number, label: string, ink: string, back: string, key: string, arrow?: ReturnType<typeof pixels>) => (
    <Box
      key={key}
      width={width}
      height={BUTTON_ROWS}
      flexShrink={0}
      {...(arrow === undefined ? {} : { flexDirection: 'row' as const })}
      alignItems="center"
      justifyContent="center"
      padding={0}
      overflow="hidden"
      borderStyle="round"
      borderColor={back}
      backgroundColor={back}
    >
      {arrow === undefined
        ? <Text color={ink} wrap="truncate-end">{label}</Text>
        : (
            <Box key="words" flexGrow={1} flexShrink={1} minWidth={0} alignItems="center" justifyContent="center" padding={0}>
              <Text color={ink} wrap="truncate-end">{label}</Text>
            </Box>
          )}
      {arrow}
    </Box>
  )
  // A small picture, a box to each colored run of pixels: this spot draws no pictures of its own. The three rings
  // are most of what the bar sends the app at every redraw, and the app drops a drawing past 100,000 characters,
  // so a run says no more than it must: where it starts after the one before, how wide it is, and its color. Its
  // height is its row's, which stretches it; a clear run is the next one's margin; and no run can be squeezed, for
  // a row's runs never add up to more than the row.
  const pixels = (rows: Run[][], width: number, key: string) => (
    <Box key={key} width={width / CELL.width} height={rows.length / CELL.height} flexShrink={0} flexDirection="column" padding={0}>
      {rows.map((runs, y) => (
        <Box key={`${y}`} height={1 / CELL.height} flexShrink={0} flexDirection="row" alignItems="stretch" padding={0}>
          {spans(runs).map(({ at, clear, wide, color }) => (
            <Box key={`${at}`} {...(clear > 0 ? { marginLeft: clear } : {})} width={wide} padding={0} backgroundColor={color} />
          ))}
        </Box>
      ))}
    </Box>
  )
  // Master prompt is the one that stands out: green, with white words.
  const shade = (id: string) =>
    id === 'master'
      ? GREENS[now.down === id ? 2 : now.over === id ? 1 : 0]
      : now.down === id ? c.button[2] : now.over === id ? c.button[1] : c.button[0]

  // Master prompt and its arrow are one green box with a darker hairline between them. Under the pointer, and while its
  // panel is open, the arrow has a lighter patch of its own; its outline of the same color rounds it like the button.
  const split = (piece: Piece & { kind: 'button' }, arrow: Piece & { kind: 'arrow' }, key: string) => {
    const patch = now.down === 'modes' ? GREENS[2] : now.over === 'modes' || own === 'modes' ? GREENS[1] : undefined

    return button(piece.width + arrow.width, piece.label, '#ffffff', shade('master'), key, (
      <Box key="modes" width={arrow.width} height="100%" flexShrink={0} flexDirection="row" alignItems="center" padding={0}>
        <Box width={HAIRLINE} height="100%" flexShrink={0} padding={0} backgroundColor={GREENS[2]} />
        <Box flexGrow={1} height="100%" alignItems="center" justifyContent="center" padding={0} {...(patch === undefined ? {} : { borderStyle: 'round', borderColor: patch, backgroundColor: patch })}>
          {pixels(pointerRows('#ffffff'), POINTER.width, 'down')}
        </Box>
      </Box>
    ))
  }

  const draw = (piece: Piece, i: number) => {
    const key = `piece-${i}`
    if (piece.kind === 'fold') {
      return (
        <Box key={key} width={piece.width} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>
          {pixels(chevronRows(props.isShut, now.over === 'fold' ? c.markLit : c.mark), CHEVRON.width, 'chevron')}
        </Box>
      )
    }
    if (piece.kind === 'gauge') {
      return (
        <Box key={key} width={piece.width} flexShrink={0} flexDirection="row" alignItems="center" padding={0}>
          {pixels(ringRows(piece.gauge.percent, piece.gauge.at, props.tone), RING, 'ring')}
          <Box width={RING_ROOM - RING / CELL.width} flexShrink={0} padding={0} />
          <Text color={c.ink} weight="regular" mono={false} wrap="truncate-end">
            {piece.gauge.shown}
            <Text dimColor>{piece.word}</Text>
          </Text>
        </Box>
      )
    }
    if (piece.kind === 'divider') return <Box key={key} width={piece.width} height={BUTTON_ROWS} flexShrink={0} padding={0} backgroundColor={c.divider} />
    if (piece.kind === 'cache') {
      const part = props.cache.part
      const lit = left(part)

      return (
        <Box key={key} width={piece.width} flexShrink={0} flexDirection="column" alignItems="center" padding={0}>
          <Box width={HEAT} height={(POINTER.height + 2) / CELL.height} flexShrink={0} flexDirection="row" padding={0}>
            <Box width={Math.max(0, Math.min(HEAT - POINTER.width / CELL.width, part * HEAT - POINTER.width / CELL.width / 2))} flexShrink={0} padding={0} />
            {part > 0 && pixels(pointerRows(c.mark), POINTER.width, 'pointer')}
          </Box>
          <Box width={HEAT} height={0.25} flexShrink={0} flexDirection="row" padding={0} backgroundColor={c.heat}>
            {lit.map(({ from, to, color }) => (
              <Box key={`heat-${from}`} width={((to - from) / CELLS) * HEAT} height={0.25} flexShrink={0} padding={0} backgroundColor={color} />
            ))}
          </Box>
          <Text color={c.ink} weight="regular" mono={false} wrap="truncate-end">
            {piece.label}
            <Text dimColor>{piece.word}</Text>
          </Text>
        </Box>
      )
    }
    if (piece.kind === 'undo') {
      const [ground, ink] = piece.isLit ? c.undoLit : c.undoAsleep
      const under = !piece.isLit ? undefined : now.down === piece.id ? c.undoUnder[1] : now.over === piece.id ? c.undoUnder[0] : undefined

      return button(piece.width, '↶', ink, under ?? ground, key)
    }
    if (piece.kind === 'button') return button(piece.width, piece.label, piece.id === 'master' ? '#ffffff' : c.buttonInk, shade(piece.id), key)
    if (piece.kind === 'chooser') {
      // Quiet beside the two buttons: no box of its own, a soft patch under the pointer and while its panel is open.
      const isLit = props.chooser.isOpen || now.over === 'chooser'

      return isLit
        ? button(piece.width, piece.label, c.chooserLit[1], c.chooserLit[0], key)
        : (
            <Box key={key} width={piece.width} height={BUTTON_ROWS} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>
              <Text color={c.chooserInk} wrap="truncate-end">{piece.label}</Text>
            </Box>
          )
    }

    if (piece.kind === 'arrow') return undefined // drawn with the button it belongs to

    return (
      <Box key={key} width={piece.width} flexShrink={0} padding={0}>
        <Text dimColor wrap="truncate-end">{piece.label}</Text>
      </Box>
    )
  }

  // One row of the panel: the button's name, then its model chips and its effort chips, each at its own place.
  const chip = (one: Chip) => {
    const isOver = now.over === one.id && !one.isOff
    const back = one.isChosen ? c.chipChosen[0] : isOver ? c.chipOver[0] : undefined
    if (one.says !== undefined) {
      // A mode: a whole line to press, its name and then what it does in a few quieter words.
      const lit = one.isChosen ? c.chipChosen[1] : isOver ? c.chipOver[1] : undefined
      // An outline takes a pixel, so every row has one: the words stay where they are as a row lights up.
      const under = back ?? c.panel[0]

      return (
        <Box key={one.id} width={one.width} height={PANEL.row} flexShrink={0} flexDirection="row" alignItems="center" padding={0} overflow="hidden" borderStyle="round" borderColor={under} backgroundColor={under}>
          <Box width={MODE_ROW.pad} flexShrink={0} padding={0} />
          <Box width={MODE_ROW.name} flexShrink={0} padding={0}><Text color={lit ?? c.name} wrap="truncate-end">{one.label}</Text></Box>
          <Text color={lit ?? c.chip} wrap="truncate-end">{one.says}</Text>
        </Box>
      )
    }
    // A level the chosen model does not take is faint, and no press lands on it.
    const words = <Text color={one.isOff ? c.chipOff : one.isChosen ? c.chipChosen[1] : isOver ? c.chipOver[1] : c.chip} wrap="truncate-end">{one.label}</Text>

    return back === undefined
      ? <Box key={one.id} width={one.width} height={PANEL.row} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>{words}</Box>
      : (
          <Box key={one.id} width={one.width} height={PANEL.row} flexShrink={0} alignItems="center" justifyContent="center" padding={0} overflow="hidden" borderStyle="round" borderColor={back} backgroundColor={back}>
            {words}
          </Box>
        )
  }
  // A family's versions, newest first, in a small box of their own.
  const versions = (one: Card) => (
    <Box key="card" width={one.width} height={one.height} flexShrink={0} flexDirection="row" alignItems="center" padding={0} overflow="hidden" borderStyle="round" borderColor={c.card[1]} backgroundColor={c.card[0]}>
      <Box width={CARD.pad} flexShrink={0} padding={0} />
      {one.chips.flatMap((each, i) => [i > 0 && <Box key={`between-${each.id}`} width={PANEL.gap} flexShrink={0} padding={0} />, chip(each)])}
    </Box>
  )
  // With `covering`, the card of the row below stands on this row, and what it covers is not drawn.
  const line = (name: { label: string; y: number }, covering?: Card) => {
    const isHidden = (x: number, width: number) => covered(covering, x, width)
    const parts: { x: number; width: number; drawn: ReturnType<typeof chip> }[] = []
    for (const one of models.chips.filter(each => each.y === name.y)) if (!isHidden(one.x, one.width)) parts.push({ x: one.x, width: one.width, drawn: chip(one) })
    // A line between the models, the efforts and the bar's colors.
    for (const at of models.dividers) {
      if (!isHidden(at, PANEL.line)) parts.push({ x: at, width: PANEL.line, drawn: <Box key={`divider-${at}`} width={PANEL.line} height={PANEL.row} flexShrink={0} padding={0} backgroundColor={c.divider} /> })
    }
    if (covering !== undefined) parts.push({ x: covering.x, width: covering.width, drawn: versions(covering) })
    parts.sort((a, b) => a.x - b.x)
    const row: ReturnType<typeof chip>[] = []
    let cursor = MODEL_START
    for (const part of parts) {
      if (part.x > cursor) row.push(<Box key={`space-${part.x}`} width={Math.round((part.x - cursor) * 100) / 100} flexShrink={0} padding={0} />)
      row.push(part.drawn)
      cursor = part.x + part.width
    }

    return (
      <Box key={name.label} height={covering === undefined ? PANEL.row : covering.height} flexShrink={0} flexDirection="row" alignItems="center" padding={0}>
        <Box width={0.8} flexShrink={0} padding={0} />
        <Box width={PANEL.name} flexShrink={0} padding={0}>
          <Text color={c.name} wrap="truncate-end">{name.label}</Text>
        </Box>
        {row}
      </Box>
    )
  }
  // The lines run on through the gap between two rows, so each reads as one line.
  const joint = (key: string) => {
    const [first, second] = models.dividers as [number, number]

    return (
      <Box key={key} height={PANEL.between} flexShrink={0} flexDirection="row" padding={0}>
        <Box width={first} flexShrink={0} padding={0} />
        <Box width={PANEL.line} height={PANEL.between} flexShrink={0} padding={0} backgroundColor={c.divider} />
        <Box width={Math.round((second - first - PANEL.line) * 100) / 100} flexShrink={0} padding={0} />
        <Box width={PANEL.line} height={PANEL.between} flexShrink={0} padding={0} backgroundColor={c.divider} />
      </Box>
    )
  }

  // Where the card stands: over the panel for Fix Text's row, on the row above for the other two.
  const over = open?.job === 'fix' ? open : undefined
  const on = under(open)

  const cells: ReturnType<typeof draw>[] = []
  let cursor = 0
  pieces.forEach((piece, i) => {
    if (piece.x > cursor) cells.push(<Box key={`gap-${i}`} width={Math.round((piece.x - cursor) * 100) / 100} flexShrink={0} padding={0} />)
    const next = pieces[i + 1]
    if (piece.kind === 'button' && next?.kind === 'arrow') cells.push(split(piece, next, `piece-${i}`))
    else if (piece.kind !== 'arrow') cells.push(draw(piece, i))
    cursor = piece.x + piece.width
  })

  return (
    <Box width="100%" height="100%" flexDirection="column" padding={0}>
      {isOpen && (
        // The room above the bar. The panel grows up from the bar's edge and shrinks back to it; the rest stays clear.
        <Box key="above" width="100%" height={above} flexShrink={0} flexDirection="column" justifyContent="flex-end" alignItems="flex-end" padding={0}>
          {over !== undefined && (
            // The versions of a family in Fix Text's row stand over the panel, on its top edge.
            <Box key="lift" width={panel.width} height={over.height} flexShrink={0} flexDirection="row" padding={0}>
              <Box width={over.x} flexShrink={0} padding={0} />
              {versions(over)}
            </Box>
          )}
          {shown > 0 && (
            <Box key="panel" width={panel.width} height={(size.height * shown) / STEPS} flexShrink={0} flexDirection="column" padding={0} overflow="hidden" borderStyle="round" borderColor={c.panel[1]} backgroundColor={c.panel[0]}>
              {own === 'modes'
                ? panel.chips.map((one, i) => (
                    // Centered, so the edge is the same on both sides inside the panel's outline.
                    <Box key={`row-${one.id}`} height={PANEL.row} marginTop={i === 0 ? MODE_ROW.top : PANEL.between} flexShrink={0} flexDirection="row" justifyContent="center" padding={0}>{chip(one)}</Box>
                  ))
                : [
                    <Box key="top" height={on === 0 ? open!.y : PANEL.pad} flexShrink={0} padding={0} />,
                    // The card is a little taller than the row it stands on: it takes the gaps beside that row too.
                    ...models.names.flatMap((name, i) => [i > 0 && on !== i && on !== i - 1 && joint(`joint-${i}`), line(name, on === i ? open : undefined)]),
                  ]}
            </Box>
          )}
          <Box height={size.rows - size.height} flexShrink={0} padding={0} />
        </Box>
      )}
      <Box key="bar" width="100%" height={ROWS} flexShrink={0} flexDirection="row" alignItems="center" padding={0} overflow="hidden" backgroundColor={c.page}>
        {cells}
      </Box>
    </Box>
  )
}

export default Bar
