// Outcomes: where a call ended badly, and the burst that shows it there.

import { COMET_MS, crossing } from './comets'
import type { Comet } from './comets'
import { callKey } from './calls'
import { presentAt } from './model'
import type { Call, CallOutcome, GraphNode } from './model'

/** An end of a call's edge: its source, the caller, or its target, the callee. */
type CallEnd = 'caller' | 'callee'

/** Where a call ended badly: its outcome, at one end of its edge, at clock time `at`. */
export interface Mishap {
  readonly call: Call
  readonly outcome: CallOutcome
  readonly end: CallEnd
  readonly at: number
}

type Spanned = Pick<GraphNode, 'span'>

/** The end a call lands on nothing at: the callee absent as it is called, else the caller, present as it calls, absent as its result returns. */
export function landingOf(call: Call, caller: Spanned, callee: Spanned): CallEnd | null {
  if (!presentAt(callee, call.calledAt)) return 'callee'
  if (call.endedAt !== undefined && presentAt(caller, call.calledAt) && !presentAt(caller, call.endedAt)) return 'caller'
  return null
}

/** A call's mishaps: `unreceived` alone at its callee at `calledAt` where it lands on nothing there; else the host's `outcome` at the callee and, where its result lands on nothing, `unreceived` at the caller, each at the call's end. */
export function mishapsOf(call: Call, landing: CallEnd | null): Mishap[] {
  if (landing === 'callee') return [{ call, outcome: 'unreceived', end: landing, at: call.calledAt }]
  const end = call.endedAt ?? call.startedAt ?? call.calledAt
  return [
    ...(call.outcome ? [{ call, outcome: call.outcome, end: 'callee' as const, at: end }] : []),
    ...(landing === 'caller' ? [{ call, outcome: 'unreceived' as const, end: landing, at: end }] : []),
  ]
}

/** How long, in real milliseconds, a burst takes to fade. */
export const BURST_MS = 2000

/** A mishap as the replay layer draws it, from `at` on the layer's clock: a shatter, or for `unreceived` a ripple. */
export interface Burst {
  readonly mishap: Mishap
  readonly at: number
}

/** The bursts of `mishaps` at layer time `now`: each as the comet carrying its call to its end lands, or at once where none crosses. */
export function burstsOf(mishaps: readonly Mishap[], comets: readonly Comet[], now: number): Burst[] {
  return mishaps.map(mishap => {
    const key = callKey(mishap.call)
    const toward = mishap.end === 'callee' ? 'forward' : 'reverse'
    const carrying = comets.filter(c => c.call && c.direction === toward && crossing(c, now) && callKey(c.call) === key)
    return { mishap, at: Math.max(now, ...carrying.map(c => c.at + COMET_MS)) }
  })
}

/** How far through its fade a burst is at `now`, in `[0, 1)`; null before it starts and once it has faded. */
export function burstAgeOf(burst: Burst, now: number): number | null {
  const age = (now - burst.at) / BURST_MS
  return age >= 0 && age < 1 ? age : null
}

/** The bursts yet to fade at `now`. */
export const liveBursts = (bursts: readonly Burst[], now: number): Burst[] => bursts.filter(b => now - b.at < BURST_MS)
