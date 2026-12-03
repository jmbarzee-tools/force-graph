// Sub-groups on a control surface: the leaves of one sub-group of the axis a
// surface buckets, set apart, and collapsible to one row that tunes every
// leaf alike. A collapsed row writes one ordinary override per leaf, so the
// tuning never holds a sub-group.

import type { AxisMapping, AxisValue } from '../../graph/axis'
import type { Taxonomy } from '../../graph/taxonomy'

/** A sub-group as drawn: its id, its names, and its shown leaves in bucket order. */
export interface SubGroup {
  id: AxisValue
  label: string
  abbreviation: string
  leaves: readonly AxisValue[]
}

/** One row of a surface: a bucket alone, or a sub-group expanded or collapsed. */
export type Row =
  | { kind: 'bucket'; id: string }
  | { kind: 'subGroup'; group: SubGroup; collapsed: boolean }

/** The sub-groups `mapping` draws over the `shown` buckets: each parent of two or more shown leaves; none on an axis the taxonomy does not declare. */
export function subGroupsOn(taxonomy: Taxonomy, mapping: AxisMapping, shown: readonly string[]): SubGroup[] {
  const axis = taxonomy.axis(mapping.axis)
  if (axis === undefined) return []
  const leaves = new Map<AxisValue, AxisValue[]>()
  for (const v of shown) {
    const parent = axis.ancestors(v)[0]
    if (parent !== undefined) leaves.set(parent, [...(leaves.get(parent) ?? []), v])
  }
  return [...leaves].filter(([, l]) => l.length >= 2).map(([id, l]) => {
    const { label, abbreviation } = axis.value(id)
    return { id, label, abbreviation, leaves: l }
  })
}

/** The rows `shown` makes: a sub-group sits where its first shown leaf would, its later leaves with it. */
export function rowsOf(shown: readonly string[], groups: readonly SubGroup[], collapsed: ReadonlySet<string>): Row[] {
  const groupOf = new Map(groups.flatMap(g => g.leaves.map(l => [l, g] as const)))
  const rows: Row[] = []
  const placed = new Set<string>()
  for (const id of shown) {
    const group = groupOf.get(id)
    if (group === undefined) rows.push({ kind: 'bucket', id })
    else if (!placed.has(group.id)) {
      placed.add(group.id)
      rows.push({ kind: 'subGroup', group, collapsed: collapsed.has(group.id) })
    }
  }
  return rows
}

/** One leaf's value and the range it must stay in. */
export interface Bound {
  value: number
  lo: number
  hi: number
}

/** `delta`, clamped so every value moved by it stays in its own range. */
export function alikeShift(delta: number, bounds: readonly Bound[]): number {
  const lo = Math.max(...bounds.map(b => b.lo - b.value))
  const hi = Math.min(...bounds.map(b => b.hi - b.value))
  return Math.max(lo, Math.min(hi, delta))
}
