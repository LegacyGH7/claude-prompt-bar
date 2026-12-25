import type { ClientModule } from 'claude-code'

import { BUTTON_ROWS, CARD, type Card, card, CELL, CHEVRON, chevronRows, type Chip, chips, family, type FloatProps, HEAT, hit, type Hover, layout, LIFT, PALETTES, PANEL, type Piece, POINTER, pointerRows, RING, RING_ROOM, ringRows, ROWS, type Run } from './float'
import { CELLS, left } from './gauge'

// `card` is the family whose versions are shown: the one the pointer rests on, or has gone up from onto its card.
type State = { over?: string; down?: string; shown?: number; isClosing?: boolean; isDone?: boolean; card?: Hover; panel?: 'closed' | 'open' | 'narrow' }

// The chooser's panel grows and shrinks in this many steps, one to a tick.
export const STEPS = 4
export const TICK_MS = 30

// The desktop bar with no frame, floating above the message box. This spot takes boxes and letters only, so the
// rings are drawn pixel by pixel in small boxes and the buttons are boxes that this module presses by itself.
// The app pads every outlined box by itself, which leaves the words no room: each one here says padding 0.
const Bar: ClientModule<FloatProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const now = { ...surface.state }
  const initial = surface.state === undefined
  const c = PALETTES[props.tone]
  const pieces = layout(props)
  const isOpen = props.chooser.isOpen
  const panel = chips(props.chooser, props.tone)
  const fits = props.columns >= panel.width
  const mode = !isOpen ? 'closed' : fits ? 'open' : 'narrow'
  if (now.panel !== mode) {
    if (now.panel !== undefined) {
      now.shown = 0
      now.isClosing = now.isDone = false
      now.card = now.down = now.over = undefined
    }
    now.panel = mode
    surface.setState(now)
  }
  // Events can arrive together before a redraw. Carry the press across redraws in this client's state.
  let pressed = now.down
  const shown = isOpen && fits ? Math.min(STEPS, now.shown ?? 0) : 0
  // The panel stands over the bar's right end; the bar itself is the bottom rows of the region.
  const above = isOpen ? LIFT : 0
  const panelLeft = Math.max(0, props.columns - panel.width)
  // A family's versions, once the panel stands open.
  const open = shown === STEPS ? card(props.chooser, now.card, panel) : undefined

  if (initial) {
    // One ticker for the instance's life. It does nothing but while the panel is on its way open or shut.
    surface.every(TICK_MS, () => {
      const state = surface.state ?? {}
      const at = state.shown ?? 0
      if (state.panel === 'closed' || state.isDone) return
      // On resize, give the panel's space back once through the normal close message.
      const closing = state.isClosing || state.panel === 'narrow'
      const goal = closing ? 0 : STEPS
      if (at !== goal) surface.setState({ ...state, shown: at + Math.sign(goal - at) })
      else if (closing) {
        // Shut all the way: now the hooks module can give the room back.
        surface.setState({ ...state, isClosing: false, isDone: true })
        surface.post({ press: 'chooser-shut' })
      }
    })
  }

  const covered = (covering: Card | undefined, x: number, width: number) =>
    covering !== undefined && x < covering.x + covering.width && x + width > covering.x
  const inside = (box: { x: number; y: number; width: number }, tall: number, x: number, y: number) =>
    x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + tall
  surface.onPointer(event => {
    if (event.type === 'leave') {
      pressed = undefined
      surface.setState({ ...now, over: undefined, down: undefined, card: undefined })
      return
    }
    const [x, y] = [event.fine?.x ?? event.x + 0.5, event.fine?.y ?? event.y + 0.5]
    let id: string | undefined
    let hover = now.card
    if (!(x >= 0 && x < props.columns && y >= 0 && y < above + ROWS)) hover = undefined
    else if (y >= above) {
      id = hit(pieces, x, y - above)
      hover = undefined
    } else if (shown < STEPS) hover = undefined
    else {
      // Counted from the panel's own corner, as its chips and the card are.
      const [px, py] = [x - panelLeft, y - CARD.rows]
      if (open !== undefined && inside(open, open.height, px, py)) id = open.chips.find(one => inside(one, PANEL.row, px, py))?.id
      else {
        const under = panel.chips.find(one => inside(one, PANEL.row, px, py)
          && !(open?.job === 'master' && one.y === PANEL.pad && covered(open, one.x, one.width)))
        const [, job, kind] = under?.id.split(':') ?? []
        if (under !== undefined && kind === 'model' && (job === 'fix' || job === 'master')) {
          // Resting on a family opens its versions.
          id = under.id
          hover = { job, family: family(under.label) }
        } else if (open === undefined || !(px >= open.x && px < open.x + open.width && py >= open.y + open.height && py < open.anchor.y)) {
          // Anywhere else the card goes, but for the strip between it and its chip, which the pointer crosses.
          id = under?.isOff ? undefined : under?.id
          hover = undefined
        }
      }
    }
    const isSame = hover?.job === now.card?.job && hover?.family === now.card?.family
    if (event.type === 'down' && event.button === 'left') {
      pressed = id
      surface.setState({ ...now, over: id, down: id, card: hover })
    } else if (event.type === 'up' && event.button === 'left') {
      const start = pressed
      pressed = undefined
      if (start === undefined || start !== id) {
        surface.setState({ ...now, over: id, down: undefined, card: hover })
        return
      }
      if (id === 'chooser' && isOpen) {
        // The panel shuts by itself, step by step, and says so when it is done.
        surface.setState({ ...now, over: id, down: undefined, card: undefined, isClosing: !now.isClosing, isDone: false })
        return
      }
      surface.setState({ ...now, over: id, down: undefined, card: hover })
      if (id !== undefined) surface.post({ press: id })
    } else {
      const cancel = pressed !== undefined && pressed !== id
      if (cancel) pressed = undefined
      if (cancel || id !== now.over || !isSame || now.down !== pressed) surface.setState({ ...now, over: id, down: pressed, card: hover })
    }
  })

  const button = (width: number, label: string, ink: string, back: string, key: string) => (
    <Box
      key={key}
      width={width}
      height={BUTTON_ROWS}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
      padding={0}
      overflow="hidden"
      borderStyle="round"
      borderColor={back}
      backgroundColor={back}
    >
      <Text color={ink} wrap="truncate-end">{label}</Text>
    </Box>
  )
  // A small picture, a box to each run of pixels: this spot draws no pictures of its own.
  const pixels = (rows: Run[][], width: number, key: string) => (
    <Box key={key} width={width / CELL.width} height={rows.length / CELL.height} flexShrink={0} flexDirection="column" padding={0}>
      {rows.map((runs, y) => (
        <Box key={`row-${y}`} height={1 / CELL.height} flexShrink={0} flexDirection="row" padding={0}>
          {(runs.at(-1)?.color === null ? runs.slice(0, -1) : runs).map((run, x) => ( // nothing to draw at a row's end
            <Box key={`run-${x}`} width={run.pixels / CELL.width} height={1 / CELL.height} flexShrink={0} padding={0} backgroundColor={run.color ?? undefined} />
          ))}
        </Box>
      ))}
    </Box>
  )
  // Master prompt is the one that stands out: green, with white words.
  const shade = (id: string) =>
    id === 'master'
      ? now.down === id ? '#257848' : now.over === id ? '#37a567' : '#2e8f58'
      : now.down === id ? c.button[2] : now.over === id ? c.button[1] : c.button[0]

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
    if (piece.kind === 'undo') return button(piece.width, '↶', (piece.isLit ? c.undoLit : c.undoAsleep)[1], (piece.isLit ? c.undoLit : c.undoAsleep)[0], key)
    if (piece.kind === 'button') return button(piece.width, piece.label, piece.id === 'master' ? '#ffffff' : c.buttonInk, shade(piece.id), key)
    if (piece.kind === 'chooser') {
      // Quiet beside the two buttons: no box of its own, a soft patch under the pointer and while its panel is open.
      const isLit = isOpen || now.over === 'chooser'

      return isLit
        ? button(piece.width, piece.label, c.chooserLit[1], c.chooserLit[0], key)
        : (
            <Box key={key} width={piece.width} height={BUTTON_ROWS} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>
              <Text color={c.chooserInk} wrap="truncate-end">{piece.label}</Text>
            </Box>
          )
    }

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
    for (const one of panel.chips.filter(each => each.y === name.y)) if (!isHidden(one.x, one.width)) parts.push({ x: one.x, width: one.width, drawn: chip(one) })
    // A line between the models, the efforts and the bar's colors.
    for (const at of panel.dividers) {
      if (!isHidden(at, PANEL.line)) parts.push({ x: at, width: PANEL.line, drawn: <Box key={`divider-${at}`} width={PANEL.line} height={PANEL.row} flexShrink={0} padding={0} backgroundColor={c.divider} /> })
    }
    if (covering !== undefined) parts.push({ x: covering.x, width: covering.width, drawn: versions(covering) })
    parts.sort((a, b) => a.x - b.x)
    const row: ReturnType<typeof chip>[] = []
    let cursor = 0.8 + PANEL.name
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
  // The lines run on through the gap between the two rows, so each reads as one line.
  const joint = () => {
    const [first, second] = panel.dividers as [number, number]

    return (
      <Box height={PANEL.between} flexShrink={0} flexDirection="row" padding={0}>
        <Box width={first} flexShrink={0} padding={0} />
        <Box width={PANEL.line} height={PANEL.between} flexShrink={0} padding={0} backgroundColor={c.divider} />
        <Box width={Math.round((second - first - PANEL.line) * 100) / 100} flexShrink={0} padding={0} />
        <Box width={PANEL.line} height={PANEL.between} flexShrink={0} padding={0} backgroundColor={c.divider} />
      </Box>
    )
  }

  // Where the card stands: over the panel for Fix Text's row, on Fix Text's row for Master prompt's.
  const over = open?.job === 'fix' ? open : undefined
  const on = open?.job === 'master' ? open : undefined

  const cells: ReturnType<typeof draw>[] = []
  let cursor = 0
  pieces.forEach((piece, i) => {
    if (piece.x > cursor) cells.push(<Box key={`gap-${i}`} width={Math.round((piece.x - cursor) * 100) / 100} flexShrink={0} padding={0} />)
    cells.push(draw(piece, i))
    cursor = piece.x + piece.width
  })

  return (
    <Box width="100%" height="100%" flexDirection="column" padding={0}>
      {isOpen && (
        // The room above the bar. The panel grows up from the bar's edge and shrinks back to it; the rest stays clear.
        <Box key="above" width="100%" height={LIFT} flexShrink={0} flexDirection="column" justifyContent="flex-end" alignItems="flex-end" padding={0}>
          {over !== undefined && (
            // The versions of a family in Fix Text's row stand over the panel, on its top edge.
            <Box key="lift" width={panel.width} height={over.height} flexShrink={0} flexDirection="row" padding={0}>
              <Box width={over.x} flexShrink={0} padding={0} />
              {versions(over)}
            </Box>
          )}
          {shown > 0 && (
            <Box key="panel" width={panel.width} height={(PANEL.height * shown) / STEPS} flexShrink={0} flexDirection="column" padding={0} overflow="hidden" borderStyle="round" borderColor={c.panel[1]} backgroundColor={c.panel[0]}>
              <Box height={on === undefined ? PANEL.pad : on.y} flexShrink={0} padding={0} />
              {line(panel.names[0]!, on)}
              {on === undefined && joint()}
              {line(panel.names[1]!)}
            </Box>
          )}
          <Box height={PANEL.rows - PANEL.height} flexShrink={0} padding={0} />
        </Box>
      )}
      <Box key="bar" width="100%" height={ROWS} flexShrink={0} flexDirection="row" alignItems="center" padding={0} overflow="hidden" backgroundColor={c.page}>
        {cells}
      </Box>
    </Box>
  )
}

export default Bar
