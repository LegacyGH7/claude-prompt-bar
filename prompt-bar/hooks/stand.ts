// When the app throws the floating bar out, it comes back by itself. The framed bar never stands in for it: someone
// who turned the frame off does not get it back. No engine calls here.
//
// The desktop app runs the floating bar by itself and drops it when it does not answer in time (a busy computer does
// that: "did not answer a render within 2000ms"). It then draws the spot again and expects something simpler. Handing
// the same floating bar back at once fails again, so nothing is drawn for a few seconds first, a little longer each
// time the computer stays busy, and never longer than half a minute.

/** How long to wait before the floating bar is tried again: after the first fault in a row, the second, and so on. */
export const RETRY_MS = [3_000, 8_000, 15_000, 30_000]
/** After so many ticks of the bar's 15-second clock without a fault, five minutes, the next one counts as the first again. */
export const CALM_TICKS = 20

export const stand = { isDown: false, faults: 0, calm: 0 }

/** A fault the app reported for one of the bar's own drawings: how long until the floating bar gets another go. */
export function fell(module: string): number | undefined {
  // One frame can report both children. Only the first report starts a recovery.
  if (stand.isDown || !/(^|[\\/])(bar|side)\.tsx$/.test(module)) return undefined
  stand.isDown = true
  stand.faults += 1
  stand.calm = 0

  return RETRY_MS[Math.min(stand.faults, RETRY_MS.length) - 1]
}

export function rose() {
  stand.isDown = false
}

/** One tick of the bar's 15-second clock. */
export function calm() {
  if (stand.isDown || stand.faults === 0) return
  stand.calm += 1
  if (stand.calm >= CALM_TICKS) stand.faults = 0
}
