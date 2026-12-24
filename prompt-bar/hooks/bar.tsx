import type { ClientModule } from 'claude-code'

import { BUTTON_ROWS, CELL, CHEVRON, chevronRows, type FloatProps, HEAT, hit, INK, layout, PAGE, type Piece, POINTER, pointerRows, RING, ringRows, type Run } from './float'
import { CELLS, left } from './gauge'

type State = { over?: string; down?: string }

// The desktop bar with no frame, floating above the message box. This spot takes boxes and letters only, so the
// rings are drawn pixel by pixel in small boxes and the buttons are boxes that this module presses by itself.
// The app pads every outlined box by itself, which leaves the words no room: each one here says padding 0.
const Bar: ClientModule<FloatProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const now = surface.state ?? {}
  const pieces = layout(props)
  surface.onPointer(event => {
    if (event.type === 'leave') {
      if (now.over !== undefined || now.down !== undefined) surface.setState({})
      return
    }
    const id = hit(pieces, event.fine?.x ?? event.x + 0.5, event.fine?.y ?? event.y + 0.5)
    if (event.type === 'down' && event.button === 'left') surface.setState({ over: id, down: id })
    else if (event.type === 'up' && event.button === 'left') {
      // A press is told by its release over the piece: the state of a quick click is a frame behind.
      surface.setState({ over: id })
      if (id !== undefined) surface.post({ press: id })
    } else if (id !== now.over) surface.setState({ ...now, over: id })
  })

  const button = (id: string, width: number, label: string, ink: string, back: string, key: string) => (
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
          <Box width={3 - RING / CELL.width} flexShrink={0} padding={0} />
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
    if (piece.kind === 'undo') return button(piece.id, piece.width, '↶', piece.isLit ? '#252525' : '#6d6d6d', piece.isLit ? '#f4f4f4' : '#363636', key)
    if (piece.kind === 'button') return button(piece.id, piece.width, piece.label, piece.id === 'master' ? '#ffffff' : '#f0f0f0', shade(piece.id), key)

    return (
      <Box key={key} width={piece.width} flexShrink={0} padding={0}>
        <Text dimColor wrap="truncate-end">{piece.label}</Text>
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
    <Box width="100%" height="100%" flexDirection="row" alignItems="center" padding={0} overflow="hidden" backgroundColor={PAGE}>
      {cells}
    </Box>
  )
}

export default Bar
