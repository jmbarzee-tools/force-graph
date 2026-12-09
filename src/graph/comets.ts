// Comets: what playback sends down an edge. The playhead decides when a comet
// leaves; the screen decides how long it takes to cross. Every comet crosses
// its edge in COMET_MS of real time, whatever the edge's length or the
// playback's pace, so comets that leave together arrive together, and a
// faster playback sends them more often rather than faster.

import type { GraphEdge, TimeWindow } from './model'
import { seriesOf } from './model'

/** How long, in real milliseconds, a comet takes to cross its edge. */
export const COMET_MS = 800
/** The most comets one edge carries at once; a departure onto a full edge is dropped, so none in flight vanishes before it lands. */
export const COMETS_PER_EDGE = 3
/** The most buckets one move of the playhead sends comets for: a long seek sends the last few, not every one it passed. */
export const BUCKETS_PER_MOVE = 2

/** One comet: the edge it crosses, when it left (a `performance.now()` time), and its intensity in `(0, 1]`. */
export interface Comet {
  readonly edgeId: string
  readonly at: number
  readonly intensity: number
}

/**
 * The buckets whose start the playhead passed moving from `from` to `to`:
 * each whole index in `(from, to]`, the last `BUCKETS_PER_MOVE` of them. A
 * playhead that leaves the whole window (`from` null) passes the bucket it
 * lands on when it lands on its start. One that moves back passes the bucket
 * it lands on when it lands on its start (play from the end relies on it),
 * and none otherwise; one that moves to the whole window passes none.
 */
export function bucketsPassed(from: number | null, to: number | null): number[] {
  if (to === null) return []
  const lo = from === null || from > to ? to - 1e-9 : from
  const out: number[] = []
  for (let b = Math.floor(to); b > lo && out.length < BUCKETS_PER_MOVE; b--) out.unshift(b)
  return out
}

/** The comets that leave at the start of `bucket`: one per edge counting more than 0 there, at its count over `peak`. */
export function departures(edges: readonly GraphEdge[], window: TimeWindow | undefined, peak: number, bucket: number, at: number): Comet[] {
  if (peak <= 0) return []
  const out: Comet[] = []
  for (const edge of edges) {
    const count = seriesOf(edge, window)?.[bucket] ?? 0
    if (count > 0) out.push({ edgeId: edge.id, at, intensity: Math.min(1, count / peak) })
  }
  return out
}

/** The comets still crossing at `now`, with `sent` added where its edge has room: each edge holds `COMETS_PER_EDGE`, the earliest to leave. */
export function inFlight(comets: readonly Comet[], sent: readonly Comet[], now: number): Comet[] {
  const perEdge = new Map<string, number>()
  return [...comets, ...sent].filter(c => {
    const n = perEdge.get(c.edgeId) ?? 0
    if (now - c.at >= COMET_MS || n >= COMETS_PER_EDGE) return false
    perEdge.set(c.edgeId, n + 1)
    return true
  })
}

/** How far along its edge a comet is at `now`, in `[0, 1]`. */
export function progressOf(comet: Comet, now: number): number {
  return Math.min(1, Math.max(0, (now - comet.at) / COMET_MS))
}
