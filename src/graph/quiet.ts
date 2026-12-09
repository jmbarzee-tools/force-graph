// The quiet rule: where play may skip.

import { busyAt, waitingAt } from './calls'
import type { Call, NodeSpan, TimeWindow } from './model'

/**
 * Where the quiet stretch at playhead `at` ends: at the first event after
 * it — a call time, the start of a bucket any series counts in, a span's
 * `from` or `until` — or else the window's `until`. Null when a call is in
 * flight at `at`, waiting or busy.
 */
export function quietUntil(window: TimeWindow, series: readonly (readonly number[])[], calls: readonly Call[], spans: readonly NodeSpan[], at: number): number | null {
  if (waitingAt(calls, at).length > 0 || busyAt(calls, at).length > 0) return null
  let next = window.until
  const event = (t: number | undefined) => { if (t !== undefined && at < t && t < next) next = t }
  for (const c of calls) { event(c.calledAt); event(c.startedAt); event(c.endedAt) }
  for (const s of spans) { event(s.from); event(s.until) }
  const width = (window.until - window.since) / window.buckets
  for (let b = Math.floor((at - window.since) / width) + 1; b < window.buckets && window.since + b * width < next; b++) {
    if (series.some(s => s[b]! > 0)) next = window.since + b * width
  }
  return next
}
