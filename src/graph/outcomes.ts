// Outcomes: where a call ended badly, and from when that shows.

import { presentAt } from './model'
import type { Call, CallOutcome, GraphNode } from './model'

/** An end of a call's edge: its source, the caller, or its target, the callee. */
export type CallEnd = 'caller' | 'callee'

/** A call's outcome, marked at one end of its edge from clock time `from` on. */
export interface EndMark {
  readonly call: Call
  readonly outcome: CallOutcome
  readonly end: CallEnd
  readonly from: number
}

type Spanned = Pick<GraphNode, 'span'>

/** The end a call lands on nothing at: the callee absent as it is called, else the caller absent as its result returns. */
export function landingOf(call: Call, caller: Spanned, callee: Spanned): CallEnd | null {
  if (!presentAt(callee, call.calledAt)) return 'callee'
  if (call.endedAt !== undefined && !presentAt(caller, call.endedAt)) return 'caller'
  return null
}

/**
 * A call's one mark: where it lands on nothing, `unreceived` there from its
 * comet's departure; else the host's outcome at the callee from the call's
 * end, `endedAt`, else `startedAt`, else `calledAt`; else none.
 */
export function endMarkOf(call: Call, landing: CallEnd | null): EndMark | null {
  if (landing === 'callee') return { call, outcome: 'unreceived', end: landing, from: call.calledAt }
  if (landing === 'caller') return { call, outcome: 'unreceived', end: landing, from: call.endedAt! }
  return call.outcome ? { call, outcome: call.outcome, end: 'callee', from: call.endedAt ?? call.startedAt ?? call.calledAt } : null
}

/** The marks showing at playhead `at`: each from its `from` on; at `null`, the whole window, every one. */
export const marksAt = (marks: readonly EndMark[], at: number | null): EndMark[] => marks.filter(m => at === null || m.from <= at)
