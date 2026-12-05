import { expect, it } from 'vitest'
import { NEUTRAL_BUCKET_COLOR, bucketColor } from './bucketColor'
import { fillOf } from '../../graph/coloring'
import { createTaxonomy, engineOf } from '../../graph/taxonomy'
import { identityMapping } from '../../graph/axis'
import type { AxisMapping } from '../../graph/axis'
import { namerFor } from '../../graph/simulation'

const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'svc', label: 'Service' }], filter: { emptyMeans: 'all' } }, { id: 'team', label: 'team', filter: { emptyMeans: 'all' } }] })
const graph = { nodes: [{ id: 'a', name: 'a', values: { kind: 'svc', team: 'red' } }], edges: [] }
const fill = fillOf({ axis: 'team' }, graph, taxonomy)
const identity = (axis: string): AxisMapping => identityMapping(namerFor(taxonomy, axis), ['red', 'svc'])

const byKind = fillOf({ axis: 'kind' }, graph, taxonomy)
const style = `var(${engineOf(taxonomy).styleVar('svc')})`

it('wears a style colour on a row bucketing the style axis, whatever the fill follows', () => {
  expect(bucketColor(taxonomy, fill, identity('kind'), 'svc')).toBe(style)
  expect(bucketColor(taxonomy, byKind, identity('kind'), 'svc')).toBe(style)
})

it("wears a key's colour on a row bucketing the fill's axis, and neutral on any other", () => {
  expect(bucketColor(taxonomy, fill, identity('team'), 'red')).toBe(`var(${fill.keys.get('red')!.cssVar})`)
  expect(bucketColor(taxonomy, fill, identity('team'), 'blue')).toBe(NEUTRAL_BUCKET_COLOR)
  expect(bucketColor(taxonomy, byKind, identity('team'), 'red')).toBe(NEUTRAL_BUCKET_COLOR)
})
