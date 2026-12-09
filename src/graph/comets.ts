// Comets: what playback sends down an edge. The playhead decides when a comet
// leaves; the screen decides how long it takes to cross. Every comet crosses
// its edge in COMET_MS of real time, whatever the edge's length or the
// playback's pace, so comets that leave together arrive together, and a
// faster playback sends them more often rather than faster.

import type { GraphEdge, TimeWindow } from './model'
import { seriesOf } from './model'

/** How long, in real milliseconds, a comet takes to cross its edge. */
export const COMET_MS = 800
/** The most comets one edge carries at once; a newer one replaces the oldest. */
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
 * lands on when it lands on its start; one that moves back, or to the whole
 * window, passes none.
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

/** The comets still crossing at `now`, with `sent` added and each edge held to its newest `COMETS_PER_EDGE`. */
export function inFlight(comets: readonly Comet[], sent: readonly Comet[], now: number): Comet[] {
  const live = [...comets, ...sent].filter(c => now - c.at < COMET_MS)
  const perEdge = new Map<string, number>()
  const kept: Comet[] = []
  for (let i = live.length - 1; i >= 0; i--) {
    const c = live[i]!
    const n = perEdge.get(c.edgeId) ?? 0
    if (n >= COMETS_PER_EDGE) continue
    perEdge.set(c.edgeId, n + 1)
    kept.unshift(c)
  }
  return kept
}

/** How far along its edge a comet is at `now`, in `[0, 1]`. */
export function progressOf(comet: Comet, now: number): number {
  return Math.min(1, Math.max(0, (now - comet.at) / COMET_MS))
}
