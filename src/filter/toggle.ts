// The chip-toggle reducer, for a host's own control.
//
// Pure, and deliberately outside the component. It rebuilds only the
// choice for the axis it edits, of the kind it was — on an exclusion a
// value turned off joins `except` and one turned on leaves it; every other
// axis is passed through by reference, which `withChosen` guarantees, so a
// no-op edit changes no identity and the view's memos have nothing to
// recompute.

import type { AxisId } from '../graph/axis'
import type { FilterState } from './types'
import { chosenOn, selects, withChosen, withValues } from './types'

/** Toggle one value on one axis. */
export function toggleValue(
  filter: FilterState,
  axis: AxisId,
  value: string,
): FilterState {
  const current = chosenOn(filter, axis)
  return withChosen(filter, axis, withValues(current, [value], !selects(current, value)))
}

