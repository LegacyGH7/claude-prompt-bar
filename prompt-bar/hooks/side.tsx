import type { ClientModule } from 'claude-code'

// In cells of the app's code font, about 7 by 16 pixels: a dot is 3 pixels each way.
const DOT = { width: 0.42, height: 0.1875, gap: 0.28 }
// The button itself. Its region is a little wider: the app cuts at the region's edge, which would shave the right side of its patch.
export const BUTTON = 7.5

type State = { isOver: boolean; isDown: boolean }

// The Side chat button beside the bar: a bubble and two words, with no box of its own. A soft patch shows under
// the pointer, and a press lands anywhere on the button, seen or not. This spot takes boxes and letters only, no pictures.
// The app pads every outlined box by itself, which leaves the words no room: each one here says padding 0.
const Side: ClientModule<null, State> = (_, surface) => {
  const { Box, Text } = surface.elements
  const now = surface.state ?? { isOver: false, isDown: false }
  let pressed = now.isDown
  surface.onPointer(event => {
    if (event.type === 'leave') {
      pressed = false
      surface.setState({ isOver: false, isDown: false })
      return
    }
    const x = event.fine?.x ?? event.x + 0.5
    const y = event.fine?.y ?? event.y + 0.5
    const isInside = x >= 0 && y >= 0 && x < BUTTON && y < (surface.rows || 4)
    if (event.type === 'down' && event.button === 'left') {
      pressed = isInside
      surface.setState({ isOver: isInside, isDown: isInside })
    } else if (event.type === 'up' && event.button === 'left') {
      const clicked = pressed && isInside
      pressed = false
      surface.setState({ isOver: isInside, isDown: false })
      if (clicked) surface.post('press')
    } else {
      const cancel = pressed && !isInside
      if (cancel) pressed = false
      if (cancel || now.isOver !== isInside || now.isDown !== pressed) surface.setState({ isOver: isInside, isDown: pressed })
    }
  })
  // The theme's own colors, so it reads on a light page as on a dark one.
  const ink = 'text'
  // The patch under the pointer. An outline of its own color rounds its corners. The button's size is fixed
  // and its marks are centered, so nothing moves as the patch comes and goes.
  const patch = now.isOver ? { borderStyle: 'round', borderColor: 'promptBorder', backgroundColor: 'promptBorder' } : {}

  return (
    <Box
      width={BUTTON}
      height="100%"
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      padding={0}
      overflow="hidden"
      {...patch}
    >
      <Box
        width={2.94}
        height={0.8125}
        marginBottom={0.1875}
        flexShrink={0}
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={DOT.gap}
        padding={0}
        borderStyle="round"
        borderColor={ink}
      >
        {[0, 1, 2].map(i => (
          <Box key={`dot-${i}`} width={DOT.width} height={DOT.height} flexShrink={0} padding={0} borderStyle="round" borderColor={ink} backgroundColor={ink} />
        ))}
      </Box>
      <Text color={ink} wrap="truncate-end">Side</Text>
      <Text color={ink} wrap="truncate-end">chat</Text>
    </Box>
  )
}

export default Side
