// Outcomes: where a call ended badly, and from when that shows.

import { presentAt } from './model'
import type { Call, CallOutcome, GraphNode } from './model'

/** An end of a call's edge: its source, the caller, or its target, the callee. */
type CallEnd = 'caller' | 'callee'

/** A call's outcome, marked at one end of its edge from clock time `from` on. */
export interface EndMark {
  readonly call: Call
  readonly outcome: CallOutcome
  readonly end: CallEnd
  readonly from: number
}

type Spanned = Pick<GraphNode, 'span'>

/** The end a call lands on nothing at: the callee absent as it is called, else the caller, present as it calls, absent as its result returns. */
export function landingOf(call: Call, caller: Spanned, callee: Spanned): CallEnd | null {
  if (!presentAt(callee, call.calledAt)) return 'callee'
  if (call.endedAt !== undefined && presentAt(caller, call.calledAt) && !presentAt(caller, call.endedAt)) return 'caller'
  return null
}

/**
 * A call's marks. Landing on nothing at its callee, one: `unreceived` there
 * from `calledAt`, whatever the host gave. Otherwise the host's `outcome` at
 * the callee from the call's end, `endedAt`, else `startedAt`, else
 * `calledAt`; and, its result landing on nothing at its caller, `unreceived`
 * there from `endedAt`.
 */
export function endMarksOf(call: Call, landing: CallEnd | null): EndMark[] {
  if (landing === 'callee') return [{ call, outcome: 'unreceived', end: landing, from: call.calledAt }]
  const end = call.endedAt ?? call.startedAt ?? call.calledAt
  return [
    ...(call.outcome ? [{ call, outcome: call.outcome, end: 'callee' as const, from: end }] : []),
    ...(landing === 'caller' ? [{ call, outcome: 'unreceived' as const, end: landing, from: end }] : []),
  ]
}

/** The marks showing at playhead `at`: each from its `from` on; at `null`, the whole window, every one. */
export const marksAt = (marks: readonly EndMark[], at: number | null): EndMark[] => marks.filter(m => at === null || m.from <= at)
