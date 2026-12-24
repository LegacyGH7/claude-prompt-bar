import type { ClientModule } from 'claude-code'

import { BUTTON_ROWS, CELL, CHEVRON, chevronRows, type Chip, chips, type FloatProps, HEAT, hit, INK, layout, PAGE, PANEL, type Piece, POINTER, pointerRows, RING, RING_ROOM, ringRows, ROWS, type Run } from './float'
import { CELLS, left } from './gauge'

type State = { over?: string; down?: string; shown?: number; isClosing?: boolean; isDone?: boolean }

// The line between the models and the efforts in the chooser's panel: one line down both rows, 2 pixels wide.
const DIVIDER_WIDTH = 0.28
// The chooser's panel grows and shrinks in this many steps, one to a tick.
export const STEPS = 4
export const TICK_MS = 30
// What the one ticker reads: it is started once and outlives every call of the function below.
const live = { isOpen: false }

// The desktop bar with no frame, floating above the message box. This spot takes boxes and letters only, so the
// rings are drawn pixel by pixel in small boxes and the buttons are boxes that this module presses by itself.
// The app pads every outlined box by itself, which leaves the words no room: each one here says padding 0.
const Bar: ClientModule<FloatProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const now = surface.state ?? {}
  const pieces = layout(props)
  const isOpen = props.chooser.isOpen
  live.isOpen = isOpen
  const panel = chips(props.chooser)
  const shown = isOpen ? Math.min(STEPS, now.shown ?? 0) : 0
  // The panel stands over the bar's right end; the bar itself is the bottom rows of the region.
  const above = isOpen ? PANEL.rows : 0
  const panelLeft = Math.max(0, props.columns - panel.width)

  if (surface.state === undefined) {
    // One ticker for the instance's life. It does nothing but while the panel is on its way open or shut.
    surface.every(TICK_MS, () => {
      const state = surface.state ?? {}
      const at = state.shown ?? 0
      if (!live.isOpen) {
        // The hooks module took the panel away: what is left of its opening is forgotten.
        if (at !== 0 || state.isClosing || state.isDone) surface.setState({ over: state.over, down: state.down })
        return
      }
      if (state.isDone) return
      const goal = state.isClosing ? 0 : STEPS
      if (at !== goal) surface.setState({ ...state, shown: at + Math.sign(goal - at) })
      else if (state.isClosing) {
        // Shut all the way: now the hooks module can give the room back.
        surface.setState({ ...state, isClosing: false, isDone: true })
        surface.post({ press: 'chooser-shut' })
      }
    })
    surface.setState({})
  }

  const chipAt = (x: number, y: number) =>
    shown < STEPS ? undefined : panel.chips.find(one => x >= panelLeft + one.x && x < panelLeft + one.x + one.width && y >= one.y && y < one.y + PANEL.row)?.id
  surface.onPointer(event => {
    if (event.type === 'leave') {
      if (now.over !== undefined || now.down !== undefined) surface.setState({ ...now, over: undefined, down: undefined })
      return
    }
    const [x, y] = [event.fine?.x ?? event.x + 0.5, event.fine?.y ?? event.y + 0.5]
    const id = y < above ? chipAt(x, y) : hit(pieces, x, y - above)
    if (event.type === 'down' && event.button === 'left') surface.setState({ ...now, over: id, down: id })
    else if (event.type === 'up' && event.button === 'left') {
      // A press is told by its release over the piece: the state of a quick click is a frame behind.
      if (id === 'chooser' && isOpen) {
        // The panel shuts by itself, step by step, and says so when it is done.
        surface.setState({ ...now, over: id, down: undefined, isClosing: !now.isClosing, isDone: false })
        return
      }
      surface.setState({ ...now, over: id, down: undefined })
      if (id !== undefined) surface.post({ press: id })
    } else if (id !== now.over) surface.setState({ ...now, over: id })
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
          {runs.map((run, x) => (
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
      : now.down === id ? '#565656' : now.over === id ? '#454545' : '#363636'

  const draw = (piece: Piece, i: number) => {
    const key = `piece-${i}`
    if (piece.kind === 'fold') {
      return (
        <Box key={key} width={piece.width} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>
          {pixels(chevronRows(props.isShut, now.over === 'fold' ? '#ffffff' : undefined), CHEVRON.width, 'chevron')}
        </Box>
      )
    }
    if (piece.kind === 'gauge') {
      return (
        <Box key={key} width={piece.width} flexShrink={0} flexDirection="row" alignItems="center" padding={0}>
          {pixels(ringRows(piece.gauge.percent, piece.gauge.at), RING, 'ring')}
          <Box width={RING_ROOM - RING / CELL.width} flexShrink={0} padding={0} />
          <Text color={INK} weight="regular" mono={false} wrap="truncate-end">
            {piece.gauge.shown}
            <Text dimColor>{piece.word}</Text>
          </Text>
        </Box>
      )
    }
    if (piece.kind === 'divider') return <Box key={key} width={piece.width} height={BUTTON_ROWS} flexShrink={0} padding={0} backgroundColor="#5c5c5c" />
    if (piece.kind === 'cache') {
      const part = props.cache.part
      const lit = left(part)

      return (
        <Box key={key} width={piece.width} flexShrink={0} flexDirection="column" alignItems="center" padding={0}>
          <Box width={HEAT} height={(POINTER.height + 2) / CELL.height} flexShrink={0} flexDirection="row" padding={0}>
            <Box width={Math.max(0, Math.min(HEAT - POINTER.width / CELL.width, part * HEAT - POINTER.width / CELL.width / 2))} flexShrink={0} padding={0} />
            {part > 0 && pixels(pointerRows(), POINTER.width, 'pointer')}
          </Box>
          <Box width={HEAT} height={0.25} flexShrink={0} flexDirection="row" padding={0} backgroundColor="#3a3a3a">
            {lit.map(({ from, to, color }) => (
              <Box key={`heat-${from}`} width={((to - from) / CELLS) * HEAT} height={0.25} flexShrink={0} padding={0} backgroundColor={color} />
            ))}
          </Box>
          <Text color={INK} weight="regular" mono={false} wrap="truncate-end">
            {piece.label}
            <Text dimColor>{piece.word}</Text>
          </Text>
        </Box>
      )
    }
    if (piece.kind === 'undo') return button(piece.width, '↶', piece.isLit ? '#252525' : '#6d6d6d', piece.isLit ? '#f4f4f4' : '#363636', key)
    if (piece.kind === 'button') return button(piece.width, piece.label, piece.id === 'master' ? '#ffffff' : '#f0f0f0', shade(piece.id), key)
    if (piece.kind === 'chooser') {
      // Quiet beside the two buttons: no box of its own, a soft patch under the pointer and while its panel is open.
      const isLit = isOpen || now.over === 'chooser'

      return isLit
        ? button(piece.width, piece.label, '#ffffff', '#2f2f2f', key)
        : (
            <Box key={key} width={piece.width} height={BUTTON_ROWS} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>
              <Text color="#a8a8a8" wrap="truncate-end">{piece.label}</Text>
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
    const isOver = now.over === one.id
    const back = one.isChosen ? '#4d4d4d' : isOver ? '#333333' : undefined
    const words = <Text color={one.isChosen ? '#ffffff' : isOver ? '#e0e0e0' : '#9c9c9c'} wrap="truncate-end">{one.label}</Text>

    return back === undefined
      ? <Box key={one.id} width={one.width} height={PANEL.row} flexShrink={0} alignItems="center" justifyContent="center" padding={0}>{words}</Box>
      : (
          <Box key={one.id} width={one.width} height={PANEL.row} flexShrink={0} alignItems="center" justifyContent="center" padding={0} overflow="hidden" borderStyle="round" borderColor={back} backgroundColor={back}>
            {words}
          </Box>
        )
  }
  const line = (name: { label: string; y: number }) => {
    const row: ReturnType<typeof chip>[] = []
    let cursor = 1 + PANEL.name
    for (const one of panel.chips.filter(each => each.y === name.y)) {
      if (cursor <= panel.divider && one.x > panel.divider) {
        // The line between the models and the efforts.
        row.push(<Box key="before-divider" width={Math.round((panel.divider - cursor) * 100) / 100} flexShrink={0} padding={0} />)
        row.push(<Box key="divider" width={DIVIDER_WIDTH} height={PANEL.row} flexShrink={0} padding={0} backgroundColor="#5c5c5c" />)
        cursor = panel.divider + DIVIDER_WIDTH
      }
      if (one.x > cursor) row.push(<Box key={`space-${one.id}`} width={Math.round((one.x - cursor) * 100) / 100} flexShrink={0} padding={0} />)
      row.push(chip(one))
      cursor = one.x + one.width
    }

    return (
      <Box key={name.label} height={PANEL.row} flexShrink={0} flexDirection="row" alignItems="center" padding={0}>
        <Box width={1} flexShrink={0} padding={0} />
        <Box width={PANEL.name} flexShrink={0} padding={0}>
          <Text color="#e4e4e4" wrap="truncate-end">{name.label}</Text>
        </Box>
        {row}
      </Box>
    )
  }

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
        <Box key="above" width="100%" height={PANEL.rows} flexShrink={0} flexDirection="column" justifyContent="flex-end" alignItems="flex-end" padding={0}>
          {shown > 0 && (
            <Box key="panel" width={panel.width} height={(PANEL.height * shown) / STEPS} flexShrink={0} flexDirection="column" padding={0} overflow="hidden" borderStyle="round" borderColor="#4a4a4a" backgroundColor="#242424">
              <Box height={PANEL.pad} flexShrink={0} padding={0} />
              {line(panel.names[0]!)}
              <Box height={PANEL.between} flexShrink={0} flexDirection="row" padding={0}>
                <Box width={panel.divider} flexShrink={0} padding={0} />
                <Box width={DIVIDER_WIDTH} height={PANEL.between} flexShrink={0} padding={0} backgroundColor="#5c5c5c" />
              </Box>
              {line(panel.names[1]!)}
            </Box>
          )}
          <Box height={PANEL.rows - PANEL.height} flexShrink={0} padding={0} />
        </Box>
      )}
      <Box key="bar" width="100%" height={ROWS} flexShrink={0} flexDirection="row" alignItems="center" padding={0} overflow="hidden" backgroundColor={PAGE}>
        {cells}
      </Box>
    </Box>
  )
}

export default Bar
