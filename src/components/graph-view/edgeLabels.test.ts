import { expect, it } from 'vitest'
import { edgeLabelsOf } from './edgeLabels'

it('staggers the labels of parallel edges along their line, whichever way each runs', () => {
  const edge = (id: string, sourceId: string, targetId: string, label?: string) => ({ id, sourceId, targetId, label })
  const edges = [edge('x', 'a', 'b', '1'), edge('y', 'b', 'a', '2'), edge('z', 'a', 'c', '3'), edge('w', 'a', 'c', '')]
  const labels = edgeLabelsOf(edges, edges)
  expect([...labels].map(([id, l]) => [id, l.text, l.stop])).toEqual([['x', '1', 0.425], ['y', '2', 0.575], ['z', '3', 0.5]])
})
