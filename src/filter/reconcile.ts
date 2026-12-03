// reconcileFilter — the one decision point for what a destination view's
// filter is after a switch: what it adopts from the source on a manual
// switch, and how far it widens to reveal a focus target. Pure: the
// destination's filter, locks and axes, the source's filter, the transition
// and the taxonomy in; the new filter and the locks it had to override out.
// What differs per axis — what an empty choice means, how far a focus
// widens — is each axis's declared policy, read here, never assumed
// uniform: a shared rule would hide the whole graph on a focus into a
// narrowing axis.

import type {
  FilterState,
  AxisLocks,
  ViewTransition,
  ReconcileResult,
  FocusTarget,
} from './types'
import type { FilterAxis } from './types'
import {
  filterAxesOf,
  filterStatesEqual,
  isEmptyChosen,
  lockedFor,
  chosenOn,
  selects,
  withChosen,
  withValues,
} from './types'
import type { AxisId, AxisValues } from '../graph/axis'
import type { Taxonomy } from '../graph/taxonomy'

/** What a reconciliation reads. */
export interface ReconcileInput {
  /** The view being switched to: its filter as it stands. */
  destination: FilterState
  /** The view being switched from. Read on a manual switch; a focus reads only the destination. */
  source: FilterState
  /** The destination's locks. */
  locks: AxisLocks
  /** A manual switch, or a focus and its target. */
  transition: ViewTransition
  /** Resolves the axes. */
  taxonomy: Pick<Taxonomy, 'axis'>
  /**
   * The axes the destination view SHOWS, by id — not every declared axis:
   * an axis the user removed from the bar is not filtering there, and
   * adopting a choice on it would revive what they reset. One the
   * taxonomy does not declare is skipped.
   */
  axes: readonly AxisId[]
}

/**
 * The destination view's filter after a switch: on a manual switch it adopts
 * the source's choices on the axes it shows, except where locked; on a
 * focus it widens just enough to show the target, overriding locks, which
 * come back in `overriddenLocks` for the bar to flash. The same filter object
 * comes back when nothing changed.
 */
export function reconcileFilter({ destination, source, locks, transition, taxonomy, axes }: ReconcileInput): ReconcileResult {
  const filtering = filterAxesOf(taxonomy, axes)
  switch (transition.kind) {
    case 'manual':
      return reconcileManual(destination, source, locks, filtering)
    case 'focus':
      return reconcileFocus(destination, locks, transition.target, filtering)
  }
}

/**
 * manual: per axis, keep the destination's choice where locked, otherwise
 * adopt the source's. Locks are never overridden here, so nothing flashes.
 * Built with `withChosen`, so an axis whose content did not change keeps
 * its Set: the view reads a kept identity as "unchanged" and neither reheats
 * nor refits for it.
 */
function reconcileManual(
  destFilter: FilterState,
  sourceFilter: FilterState,
  destLocks: AxisLocks,
  axes: readonly FilterAxis[],
): ReconcileResult {
  let next = destFilter
  for (const axis of axes) {
    if (lockedFor(destLocks, axis.id)) continue
    next = withChosen(next, axis.id, chosenOn(sourceFilter, axis.id))
  }
  return { filter: next, overriddenLocks: new Set<AxisId>() }
}

/**
 * focus: widen the destination just enough to show the target. Per axis, by
 * its `widens`: `always` adds the target's leaf; `whenActive` adds it only
 * while a choice is active — on a narrowing axis an empty choice already
 * shows everything, and adding the first leaf would narrow to it. Locks are
 * not changed; each locked axis that had to widen is reported, so the
 * destination's bar can flash it.
 */
function reconcileFocus(
  destFilter: FilterState,
  destLocks: AxisLocks,
  target: FocusTarget,
  axes: readonly FilterAxis[],
): ReconcileResult {
  let next = destFilter
  const overridden = new Set<AxisId>()

  for (const axis of axes) {
    const value = axis.leafOf(target as { values: AxisValues })
    const current = chosenOn(destFilter, axis.id)
    if (selects(current, value)) continue
    if (axis.filter.widens === 'whenActive' && isEmptyChosen(current)) continue

    next = withChosen(next, axis.id, withValues(current, [value], true))
    if (lockedFor(destLocks, axis.id)) overridden.add(axis.id)
  }

  return {
    filter: filterStatesEqual(next, destFilter) ? destFilter : next,
    overriddenLocks: overridden,
  }
}
