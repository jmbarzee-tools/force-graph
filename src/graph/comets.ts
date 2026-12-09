// Comets: what playback sends down an edge. The playhead decides when a comet
// leaves; the screen decides how long it takes to cross. Every comet crosses
// its edge in COMET_MS of real time, whatever the edge's length or the
// playback's pace, so comets that leave together arrive together, and a
// faster playback sends them more often rather than faster.

import type { Call, GraphEdge, TimeWindow } from './model'
import { seriesOf } from './model'

/** How long, in real milliseconds, a comet takes to cross its edge. */
export const COMET_MS = 800
/** The most comets one edge carries at once; a departure onto a full edge is dropped, so none in flight vanishes before it lands. */
export const COMETS_PER_EDGE = 3
/** The most bucket starts, or call times, one move of the playhead sends comets for: a long seek sends the last few, not every one it passed. */
export const BUCKETS_PER_MOVE = 2

/** Which way a comet crosses its edge: source to target, or back. */
export type Direction = 'forward' | 'reverse'

/** How far, in pixels, a comet on a two-way edge runs from the edge's line. */
export const LANE_PX = 3

/** A comet's offset from its edge's line, positive to the right of the edge's direction: forward to the right and reverse to the left on a two-way edge, none on any other. */
export function cometLane(direction: Direction, twoWay: boolean): number {
  return !twoWay ? 0 : direction === 'forward' ? LANE_PX : -LANE_PX
}

/** One comet: the edge it crosses and which way, when it left (a `performance.now()` time), its intensity in `(0, 1]`, and the call it carries, if any. */
export interface Comet {
  readonly edgeId: string
  readonly direction: Direction
  readonly at: number
  readonly intensity: number
  readonly call?: Call
}

/**
 * The buckets whose start the playhead passed moving from `from` to `to`, both
 * clock values in `window`: each start in `(from, to]`, the last
 * `BUCKETS_PER_MOVE` of them. From the whole window or moving back, only the
 * bucket that starts at `to`; to the whole window, none.
 */
export function bucketsPassed(window: TimeWindow, from: number | null, to: number | null): number[] {
  if (to === null) return []
  const width = (window.until - window.since) / window.buckets
  const landed = from === null || from > to
  const out: number[] = []
  for (let b = Math.min(window.buckets - 1, Math.floor((to - window.since) / width) + 1); b >= 0 && out.length < BUCKETS_PER_MOVE; b--) {
    const start = window.since + b * width
    if (start > to) continue
    if (landed ? start < to : start <= from) break
    out.unshift(b)
  }
  return out
}

/** The comets that leave at the start of `bucket`: one per edge counting more than 0 there, at its count over `peak`. */
export function departures(edges: readonly GraphEdge[], window: TimeWindow | undefined, peak: number, bucket: number, at: number): Comet[] {
  if (peak <= 0) return []
  const out: Comet[] = []
  for (const edge of edges) {
    const count = seriesOf(edge, window)?.[bucket] ?? 0
    if (count > 0) out.push({ edgeId: edge.id, direction: 'forward', at, intensity: Math.min(1, count / peak) })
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
