// When the app throws the floating bar out, the framed bar stands in for it. No engine calls here.
//
// The desktop app runs the floating bar by itself and drops it when it does not answer in time (a heavy session
// does that: "did not answer a render within 2000ms"). It then draws the spot again and expects something simpler.
// Handing the same floating bar back fails again, and the person sees no bar at all.

/** How long the framed bar stands in before the floating one is tried again. */
export const RETRY_MS = 120_000
/** After this many faults in one session the framed bar stays. */
export const MOST = 3

export const stand = { isDown: false, faults: 0 }

/** A fault the app reported for one of the bar's own drawings: whether the floating bar gets another go later. */
export function fell(module: string): boolean | undefined {
  // One frame can report both children. Only the first report starts a recovery.
  if (stand.isDown || !/(^|[\\/])(bar|side)\.tsx$/.test(module)) return undefined
  stand.isDown = true
  stand.faults += 1

  return stand.faults <= MOST
}

export function rose() {
  stand.isDown = false
}
