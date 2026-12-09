// Comets: what playback sends down an edge. The playhead decides when a comet
// leaves; the screen decides how long it takes to cross. Every comet crosses
// its edge in COMET_MS of real time, whatever the edge's length or the
// playback's pace, so comets that leave together arrive together, and a
// faster playback sends them more often rather than faster.

import { callKey } from './calls'
import type { Call, GraphEdge, TimeWindow } from './model'
import { seriesOf } from './model'

/** How long, in real milliseconds, a comet takes to cross its edge. */
export const COMET_MS = 800
/** How long, in real milliseconds, the afterglow a comet leaves on its edge takes to fade once it lands. */
export const AFTERGLOW_MS = 600
/** The most comets one edge carries at once; a departure onto a full edge is dropped, so none in flight vanishes before it lands. */
export const COMETS_PER_EDGE = 3
/** The most bucket starts, or call times, one move of the playhead sends comets for: a long seek sends the last few, not every one it passed. */
export const BUCKETS_PER_MOVE = 2

/** Which way a comet crosses its edge: source to target, or back. */
export type Direction = 'forward' | 'reverse'

/** One comet: the edge it crosses and which way, when it left (a time on the replay layer's clock), its intensity in `(0, 1]`, and the call it carries, if any. */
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

/** Whether `comet` is still crossing its edge at `now`. */
export const crossing = (comet: Comet, now: number): boolean => now - comet.at < COMET_MS

/** The comets still crossing or in afterglow at `now`, with `sent` added where its edge has room: each edge carries `COMETS_PER_EDGE` crossing, the earliest to leave. */
export function inFlight(comets: readonly Comet[], sent: readonly Comet[], now: number): Comet[] {
  const perEdge = new Map<string, number>()
  return [...comets, ...sent].filter(c => {
    if (!crossing(c, now)) return now - c.at < COMET_MS + AFTERGLOW_MS
    const n = perEdge.get(c.edgeId) ?? 0
    if (n >= COMETS_PER_EDGE) return false
    perEdge.set(c.edgeId, n + 1)
    return true
  })
}

/** The comets crossing at `now` that carry `call` in `direction`. */
export function carrying(comets: readonly Comet[], call: Call, direction: Direction, now: number): Comet[] {
  const key = callKey(call)
  return comets.filter(c => c.call && c.direction === direction && crossing(c, now) && callKey(c.call) === key)
}

/** How far along its edge a comet is at `now`, in `[0, 1]`. */
export function progressOf(comet: Comet, now: number): number {
  return Math.min(1, Math.max(0, (now - comet.at) / COMET_MS))
}

/** How bright the afterglow a comet leaves on its edge is at `now`, in `[0, 1]`: whole while it crosses, fading out over `AFTERGLOW_MS` once it lands. */
export function afterglowOf(comet: Comet, now: number): number {
  return Math.min(1, Math.max(0, 1 - (now - comet.at - COMET_MS) / AFTERGLOW_MS))
}

/** When every comet crossing at `now` has landed: `now`, when none crosses. */
export function settledAt(comets: readonly Comet[], now: number): number {
  return Math.max(now, ...comets.map(c => c.at + COMET_MS))
}

/** One frame of the layer, from the last frame's time `from` to `now`: the comets still on it, and whether anything on it moved, a comet or, where `animating`, a pulse or a burst. Nothing moves while the clock stands. */
export function layerStep(comets: Comet[], from: number, now: number, animating: boolean): { comets: Comet[]; moved: boolean } {
  if (now === from) return { comets, moved: false }
  return { comets: inFlight(comets, [], now), moved: comets.length > 0 || animating }
}
