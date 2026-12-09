import { describe, expect, it } from 'vitest'
import { dropInvalid, filterDiagnostics, validateGraph } from './validate'
import { createTaxonomy } from './taxonomy'
import type { Graph, GraphNode } from './model'

const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }] })
const node = (id: string, parentId?: string): GraphNode => ({ id, name: id, values: {}, parentId })
// `t` hangs off the two-cycle `b`/`c`; `s` is its own parent.
const graph: Graph = { nodes: [node('t', 'c'), node('c', 'b'), node('s', 's'), node('b', 'c')], edges: [] }

describe('a filter entry', () => {
  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true }] })

  it('is reported once when no axis filters on it, as a saved @groups entry', () => {
    expect(filterDiagnostics(taxonomy, ['@groups', 'team'])).toEqual([{
      severity: 'warning', code: 'filter-entry-ignored',
      message: 'the filter\'s "@groups" entry is ignored: no axis the taxonomy declares filters on it',
    }])
  })

  it('is not reported when it names a filtering axis', () => {
    expect(filterDiagnostics(taxonomy, ['team'])).toEqual([])
  })
})

describe('an edge label', () => {
  it('is a warning when it is not a string', () => {
    const labels = ['2', '', undefined, 3 as unknown as string]
    const graph: Graph = { nodes: [node('a'), node('b')], edges: labels.map((label, i) => ({ id: `e${i}`, sourceId: 'a', targetId: 'b', label })) }
    expect(validateGraph(graph, taxonomy).filter(d => d.code === 'edge-label-invalid').map(d => [d.severity, d.edgeId])).toEqual([['warning', 'e3']])
  })
})

describe('a call', () => {
  it('is a warning, and skipped, on an edge the graph lacks or with times not finite or out of order', () => {
    const graph: Graph = {
      nodes: [node('a'), node('b')], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }],
      calls: [
        { id: 'ok', edgeId: 'e', calledAt: 0, startedAt: 1, endedAt: 2 },
        { id: 'lost', edgeId: 'x', calledAt: 0 },
        { id: 'early', edgeId: 'e', calledAt: 1, startedAt: 0 },
        { id: 'nan', edgeId: 'e', calledAt: NaN },
      ],
    }
    expect(validateGraph(graph, taxonomy).filter(d => d.code.startsWith('call-')).map(d => [d.severity, d.code, d.edgeId])).toEqual([
      ['warning', 'call-edge-unknown', undefined],
      ['warning', 'call-times-invalid', 'e'],
      ['warning', 'call-times-invalid', 'e'],
    ])
  })
})

describe('a parent cycle', () => {
  const diagnostics = validateGraph(graph, taxonomy)

  it('is one error per cycle, naming its nodes from the first in graph order', () => {
    expect(diagnostics.filter(d => d.code === 'parent-cycle').map(d => [d.nodeId, d.message])).toEqual([
      ['c', 'parentId runs in a cycle: "c" → "b" → "c"; the view clears "c"\'s parent'],
      ['s', 'parentId runs in a cycle: "s" → "s"; the view clears "s"\'s parent'],
    ])
  })

  it('is broken at that first node, leaving a tree', () => {
    expect(dropInvalid(graph, diagnostics).nodes.map(n => n.parentId)).toEqual(['c', undefined, undefined, 'c'])
  })
})

describe('an edge weight', () => {
  const weights = [undefined, 0, 0.5, 1, -0.1, 1.5, NaN, Infinity]
  const weighted: Graph = {
    nodes: [node('a'), node('b')],
    edges: weights.map((weight, i) => ({ id: `e${i}`, sourceId: 'a', targetId: 'b', weight })),
  }
  const diagnostics = validateGraph(weighted, taxonomy).filter(d => d.code === 'edge-weight-invalid')

  it('is a warning outside [0, 1] or not finite', () => {
    expect(diagnostics.map(d => [d.severity, d.edgeId])).toEqual([['warning', 'e4'], ['warning', 'e5'], ['warning', 'e6'], ['warning', 'e7']])
  })

  it('keeps its edge', () => {
    expect(dropInvalid(weighted, diagnostics).edges).toHaveLength(weights.length)
  })
})

describe('a node off the style axis\'s leaves', () => {
  it('is one message for an undeclared value and for a sub-group', () => {
    const grouped = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'group' }, { id: 'leaf', parent: 'group' }] }] })
    const at = (id: string, kind: string): GraphNode => ({ id, name: id, values: { kind } })
    const diagnostics = validateGraph({ nodes: [at('a', 'mystery'), at('b', 'group'), at('c', 'leaf')], edges: [] }, grouped)
    expect(diagnostics.filter(d => d.code === 'node-value-undeclared').map(d => d.message)).toEqual([
      'node "a" sits at "mystery", which is not a leaf of the style axis; it draws in the catch-all\'s style',
      'node "b" sits at "group", which is not a leaf of the style axis; it draws in the catch-all\'s style',
    ])
  })
})

describe('a parentId pair no type claims', () => {
  it('is one containment-untyped warning, naming the derived edge', () => {
    const diagnostics = validateGraph({ nodes: [node('p'), node('c', 'p')], edges: [] }, taxonomy)
    expect(diagnostics.filter(d => d.code === 'containment-untyped').map(d => [d.severity, d.edgeId])).toEqual([['warning', 'in:c']])
  })
})

describe('a time window', () => {
  const series = (id: string, counts: number[]) => ({ id, sourceId: 'a', targetId: 'b', series: counts })
  const edges = [series('ok', [0, 2]), series('short', [1]), series('negative', [1, -1]), series('nan', [1, NaN])]
  const everySeries = edges.map(e => ['edge-series-invalid', e.id])
  const named = (window: Graph['window']) =>
    validateGraph({ nodes: [node('a'), node('b')], edges, window }, taxonomy)
      .filter(d => d.code === 'window-invalid' || d.code === 'edge-series-invalid')
      .map(d => [d.code, d.edgeId])

  it('names each series that does not read against it', () => {
    expect(named({ since: 0, until: 10, buckets: 2 })).toEqual(everySeries.slice(1))
  })

  it('names itself when it is not one, and every series with it', () => {
    for (const window of [{ since: 10, until: 10, buckets: 2 }, { since: 0, until: Infinity, buckets: 2 }, { since: 0, until: 10, buckets: 1.5 }, { since: 0, until: 10, buckets: 0 }]) {
      expect(named(window)).toEqual([['window-invalid', undefined], ...everySeries])
    }
  })

  it('is what every series needs', () => {
    expect(named(undefined)).toEqual(everySeries)
  })
})

describe('a node span', () => {
  it('is a warning when a bound is not finite or until comes before from', () => {
    const spans = [{ from: 0 }, { from: 0, until: 0 }, { from: 2, until: 1 }, { from: NaN }, { from: 0, until: Infinity }]
    const graph: Graph = { nodes: spans.map((span, i) => ({ ...node(`n${i}`), span })), edges: [] }
    expect(validateGraph(graph, taxonomy).filter(d => d.code === 'node-span-invalid').map(d => [d.severity, d.nodeId])).toEqual([['warning', 'n2'], ['warning', 'n3'], ['warning', 'n4']])
  })
})
