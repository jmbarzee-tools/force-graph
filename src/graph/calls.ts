// Calls: the phase rules playback reads.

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

/** The edges with traffic both ways: those any of whose calls has an `endedAt`. */
export function twoWayEdges(calls: readonly Call[]): Set<string> {
  return new Set(calls.filter(c => c.endedAt !== undefined).map(c => c.edgeId))
}

const timeOf = (c: Crossing): number => (c.direction === 'forward' ? c.call.calledAt : c.call.endedAt!)

/**
 * What the playhead passed moving from `from` to `to`: each item at a time in
 * `(from, to]`, at the last `BUCKETS_PER_MOVE` of those times. From the whole
 * window or moving back, only those at `to`; to the whole window, none.
 */
export function passed<T>(items: readonly T[], time: (item: T) => number, from: number | null, to: number | null): T[] {
  if (to === null) return []
  const within = from === null || from > to ? (t: number) => t === to : (t: number) => from < t && t <= to
  const out = items.filter(item => within(time(item)))
  const last = [...new Set(out.map(time))].sort((a, b) => a - b).slice(-BUCKETS_PER_MOVE)
  return out.filter(item => last.includes(time(item)))
}

/** The crossings the playhead passed moving from `from` to `to`, as `passed` says. A call `returns` refuses sends nothing back. */
export function crossings(calls: readonly Call[], from: number | null, to: number | null, returns = (_call: Call) => true): Crossing[] {
  const all = calls.flatMap(call => [
    { call, direction: 'forward' as const },
    ...(call.endedAt !== undefined && returns(call) ? [{ call, direction: 'reverse' as const }] : []),
  ])
  return passed(all, timeOf, from, to)
}

/** The calls waiting at the callee at playhead `at`: called and not started. One that never starts waits until it ends, or for good. */
export function waitingAt(calls: readonly Call[], at: number): Call[] {
  return calls.filter(c => c.calledAt <= at && at < (c.startedAt ?? c.endedAt ?? Infinity))
}

/** The calls whose callee is busy at playhead `at`: started and not ended. */
export function busyAt(calls: readonly Call[], at: number): Call[] {
  return calls.filter(c => c.startedAt !== undefined && c.endedAt !== undefined && c.startedAt <= at && at < c.endedAt)
}
