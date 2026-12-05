// The colour a control surface paints one bucket of an axis.
//
// On the style axis a bucket IS a style value and takes its style colour —
// the `--gv-style-<suffix>` the pane carries inline in its resolved theme,
// which no fill overwrites. On the axis the fill follows, a bucket IS a fill
// key and takes that key's colour, so a token and its nodes match across
// themes. A bucket on any other axis has no colour of its own, and says so
// with one neutral tone.

import type { AxisMapping } from '../../graph/axis'
import type { Fill } from '../../graph/coloring'
import type { Taxonomy } from '../../graph/taxonomy'
import { engineOf } from '../../graph/taxonomy'

export const NEUTRAL_BUCKET_COLOR = 'var(--gv-color-text-muted)'

export function bucketColor(taxonomy: Taxonomy, fill: Fill, mapping: AxisMapping, bucketId: string): string {
  if (mapping.axis === taxonomy.styleAxis()) return `var(${engineOf(taxonomy).styleVar(bucketId)})`
  const key = mapping.axis === fill.axis ? fill.keys.get(bucketId) : undefined
  return key ? `var(${key.cssVar})` : NEUTRAL_BUCKET_COLOR
}
