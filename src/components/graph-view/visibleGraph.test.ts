import { describe, expect, it } from 'vitest'
import { computeVisibleGraph, neighborhoodOf, visibleEdgesIn } from './visibleGraph'
import { createTaxonomy } from '../../graph/taxonomy'
import { initialFilter, withChosen } from '../../filter/types'
import type { ValueSpec } from '../../graph/shapes'
import type { Graph, GraphEdge, GraphNode } from '../../graph/model'
import type { SimNode } from '../../graph/simulation'

const style = (id: string): ValueSpec => ({
  id, label: id, icon: id, abbreviation: id,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
  size: { r: 10, iconSize: 10 },
})
const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [style('parent'), style('child')], filter: true }] })
const node = (id: string, kind: string, parentId?: string): GraphNode => ({ id, name: id, values: { kind }, parentId })

// Two parents, each holding a child; the children's dependency edge
// graduates to the parents when the children are hidden.
const graph: Graph = {
  nodes: [node('p1', 'parent'), node('p2', 'parent'), node('c1', 'child', 'p1'), node('c2', 'child', 'p2')],
  edges: [
    { id: 'in1', sourceId: 'c1', targetId: 'p1', relation: 'containment' },
    { id: 'in2', sourceId: 'c2', targetId: 'p2', relation: 'containment' },
    { id: 'call', sourceId: 'c1', targetId: 'c2', relation: 'dependency' },
  ] satisfies GraphEdge[],
}
const nodes = graph.nodes as SimNode[]
const sim = { nodes, edges: graph.edges, getNode: (id: string) => nodes.find(n => n.id === id) }

describe('computeVisibleGraph origins', () => {
  it('names each visible edge as given', () => {
    const vg = computeVisibleGraph(sim, withChosen(initialFilter(taxonomy, graph), 'kind', new Set(['parent', 'child'])), taxonomy)
    for (const e of vg.visibleEdges) expect(vg.origins.get(e.id)).toBe(e.id)
  })

  it('names a graduated edge by the edge it stands for', () => {
    const vg = computeVisibleGraph(sim, withChosen(initialFilter(taxonomy, graph), 'kind', new Set(['parent'])), taxonomy)
    const grad = vg.visibleEdges.find(e => e.sourceId === 'p1' && e.targetId === 'p2')
    expect(grad).toBeDefined()
    expect(grad!.id).not.toBe('call')
    expect(vg.origins.get(grad!.id)).toBe('call')
  })

  it("carries the weight of the original the taxonomy's collapse keeps", () => {
    const edges = [...graph.edges, { id: 'heavy', sourceId: 'c1', targetId: 'c2', relation: 'dependency' as const, weight: 0.9 }]
    const heaviest = createTaxonomy({
      styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [style('parent'), style('child')], filter: true }],
      collapse: (kept, candidate) => ((candidate.weight ?? 0) > (kept.weight ?? 0) ? candidate : kept),
    })
    for (const [t, weight] of [[taxonomy, undefined], [heaviest, 0.9]] as const) {
      const vg = computeVisibleGraph({ ...sim, edges }, withChosen(initialFilter(t, graph), 'kind', new Set(['parent'])), t)
      expect(vg.visibleEdges.find(e => e.sourceId === 'p1' && e.targetId === 'p2')!.weight).toBe(weight)
    }
  })
})

describe('visibleEdgesIn', () => {
  it('holds a graduated edge when the edge it stands for is named, and nothing when absent', () => {
    const vg = computeVisibleGraph(sim, withChosen(initialFilter(taxonomy, graph), 'kind', new Set(['parent'])), taxonomy)
    const grad = vg.visibleEdges.find(e => e.sourceId === 'p1' && e.targetId === 'p2')!
    expect(visibleEdgesIn(new Set(['call']), vg.visibleEdges, vg.origins)).toEqual(new Set([grad.id]))
    expect(visibleEdgesIn(new Set(['in1']), vg.visibleEdges, vg.origins)).toEqual(new Set())
    expect(visibleEdgesIn(undefined, vg.visibleEdges, vg.origins)).toEqual(new Set())
  })
})

describe('computeVisibleGraph undirected', () => {
  it('names a visible edge of an undirected type, graduated or not', () => {
    const peers = createTaxonomy({
      styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [style('parent'), style('child')], filter: true }],
      edgeTypes: [{ id: 'peer', sources: 'child', targets: 'child', relation: 'dependency', direction: 'undirected' }],
    })
    const all = computeVisibleGraph(sim, withChosen(initialFilter(peers, graph), 'kind', new Set(['parent', 'child'])), peers)
    expect([...all.undirected]).toEqual(['call'])
    const parents = computeVisibleGraph(sim, withChosen(initialFilter(peers, graph), 'kind', new Set(['parent'])), peers)
    expect([...parents.undirected]).toEqual(['grad:p1↔p2'])
  })

  it('draws one undirected edge on a pair an original joins in the other order', () => {
    const peers = createTaxonomy({
      styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [style('parent'), style('child')], filter: true }],
      edgeTypes: [{ id: 'peer', relation: 'dependency', direction: 'undirected' }],
    })
    const edges = [...graph.edges, { id: 'back', sourceId: 'p2', targetId: 'p1', relation: 'dependency' as const }]
    const vg = computeVisibleGraph({ ...sim, edges }, withChosen(initialFilter(peers, graph), 'kind', new Set(['parent'])), peers)
    expect(vg.visibleEdges.filter(e => e.relation === 'dependency').map(e => e.id)).toEqual(['back'])
  })
})

describe('neighborhoodOf', () => {
  it('leaves out a hidden neighbor', () => {
    const vg = computeVisibleGraph(sim, withChosen(initialFilter(taxonomy, graph), 'kind', new Set(['parent'])), taxonomy)
    expect(neighborhoodOf('p1', vg.visibleEdges)).toEqual(new Set(['p1', 'p2']))
  })
})
