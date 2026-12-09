// Calls: what playback shows of each call a host gives. Crossings are events:
// a comet leaves the caller as the playhead passes `calledAt`, and one carries
// the result back as it passes `endedAt`. Waiting and busy are states of the
// playhead, so a seek lands on the right ones.

import { BUCKETS_PER_MOVE } from './comets'
import type { Direction } from './comets'
import type { Call, Graph } from './model'

/** A comet a call sends: forward at `calledAt`, reverse at `endedAt`. */
export interface Crossing {
  readonly call: Call
  readonly direction: Direction
}

const finite = (t: number | undefined): boolean => t === undefined || Number.isFinite(t)

/** Whether a call's times are each finite and in order: `calledAt`, then `startedAt`, then `endedAt`, any absent one skipped. */
export function callTimesValid(call: Call): boolean {
  const { calledAt, startedAt, endedAt } = call
  return Number.isFinite(calledAt) && finite(startedAt) && finite(endedAt)
    && (startedAt === undefined || calledAt <= startedAt)
    && (endedAt === undefined || (startedAt ?? calledAt) <= endedAt)
}

/** What names one attempt of a call across graphs, whose objects a host may rebuild each step: its id, attempt, edge and `calledAt`. */
export const callKey = (call: Call): string => JSON.stringify([call.id, call.attempt ?? 0, call.edgeId, call.calledAt])

/** The calls the graph plays: each on an edge it holds, its times in order. `validateGraph` names the rest. */
export function playableCalls(graph: Pick<Graph, 'edges' | 'calls'>): Call[] {
  if (!graph.calls?.length) return []
  const edges = new Set(graph.edges.map(e => e.id))
  return graph.calls.filter(c => edges.has(c.edgeId) && callTimesValid(c))
}

const timeOf = (c: Crossing): number => (c.direction === 'forward' ? c.call.calledAt : c.call.endedAt!)

/**
 * The crossings the playhead passed moving from `from` to `to`: each at a
 * time in `(from, to]`, at the last `BUCKETS_PER_MOVE` of those times. From
 * the whole window or moving back, only those at `to`; to the whole window,
 * none.
 */
export function crossings(calls: readonly Call[], from: number | null, to: number | null): Crossing[] {
  if (to === null) return []
  const passed = from === null || from > to ? (t: number) => t === to : (t: number) => from < t && t <= to
  const out: Crossing[] = []
  for (const call of calls) {
    if (passed(call.calledAt)) out.push({ call, direction: 'forward' })
    if (call.endedAt !== undefined && passed(call.endedAt)) out.push({ call, direction: 'reverse' })
  }
  const last = [...new Set(out.map(timeOf))].sort((a, b) => a - b).slice(-BUCKETS_PER_MOVE)
  return out.filter(c => last.includes(timeOf(c)))
}

/** The calls waiting at the callee at playhead `at`: called and not started. One that never starts waits until it ends, or for good. */
export function waitingAt(calls: readonly Call[], at: number): Call[] {
  return calls.filter(c => c.calledAt <= at && at < (c.startedAt ?? c.endedAt ?? Infinity))
}

/** The calls whose callee is busy at playhead `at`: started and not ended. */
export function busyAt(calls: readonly Call[], at: number): Call[] {
  return calls.filter(c => c.startedAt !== undefined && c.endedAt !== undefined && c.startedAt <= at && at < c.endedAt)
}

/** Every clock time at which a call departs or changes phase (`calledAt`, `startedAt`, `endedAt`), ascending, once each. */
export function callTimes(calls: readonly Call[]): number[] {
  const times = new Set<number>()
  for (const c of calls) for (const t of [c.calledAt, c.startedAt, c.endedAt]) if (t !== undefined) times.add(t)
  return [...times].sort((a, b) => a - b)
}
