import { describe, expect, it } from 'vitest'
import { computeVisibleGraph } from './visibleGraph'
import { presentSetsOf, sprungOriginsOf } from './present'
import { initialFilter, withChosen } from '../../filter/types'
import { createTaxonomy } from '../../graph/taxonomy'
import { layoutFrame, resolvePhysics } from '../../graph/forces'
import { readableGraph } from '../../graph/model'
import { Simulation, defaultParamsFor, withSpringOverride } from '../../graph/simulation'
import type { ForceParams, SimNode } from '../../graph/simulation'
import type { Graph, GraphEdge, GraphNode } from '../../graph/model'
import type { ValueSpec } from '../../graph/shapes'

const style = (id: string): ValueSpec => ({
  id, label: id, icon: id, abbreviation: id,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
  size: { r: 10, iconSize: 10 },
})
// `in` joins a leaf to its middle: once the middle is hidden, only a
// graduated edge carries it.
const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [{ id: 'kind', label: 'kind', values: [style('top'), style('mid'), style('leaf')], filter: true }],
  edgeTypes: [
    { id: 'in', relation: 'containment', sources: 'leaf', targets: 'mid', physics: { strength: 0.5, distance: 40 } },
    { id: 'calls', relation: 'dependency', sources: 'leaf', targets: 'top' },
  ],
})
const node = (id: string, kind: string, parentId?: string): GraphNode => ({ id, name: id, values: { kind }, parentId })

// A ⊃ B ⊃ C, and C calls D outside A.
const graph: Graph = {
  nodes: [node('A', 'top'), node('B', 'mid', 'A'), node('C', 'leaf', 'B'), node('D', 'top')],
  edges: [
    { id: 'CB', sourceId: 'C', targetId: 'B', relation: 'containment' },
    { id: 'BA', sourceId: 'B', targetId: 'A', relation: 'containment' },
    { id: 'CD', sourceId: 'C', targetId: 'D', relation: 'dependency' },
  ] satisfies GraphEdge[],
}
const edgeOf = (id: string) => graph.edges.find(e => e.id === id)

const simOf = (pair?: ForceParams['pair']) => {
  const defaults = defaultParamsFor(taxonomy)
  const params = pair ? { ...defaults, pair } : defaults
  const resolved = resolvePhysics(params, taxonomy)
  const positions = new Map([['A', { x: 0, y: 0 }], ['B', { x: 0, y: 300 }], ['C', { x: 600, y: 0 }], ['D', { x: -600, y: 0 }]])
  const sim = new Simulation(graph, { params, resolved, frame: layoutFrame(readableGraph(graph), resolved) }, () => 0.5, positions)
  return { sim, resolved }
}

// What the view hands the simulation with B filtered out.
const withoutB = (sim: Simulation) => {
  const nodes = sim.nodes as SimNode[]
  return computeVisibleGraph({ nodes, edges: graph.edges, getNode: id => sim.getNode(id) }, withChosen(initialFilter(taxonomy, graph), 'kind', new Set(['top', 'leaf'])), taxonomy)
}

const at = (sim: Simulation, id: string) => sim.getNode(id)!

describe('a graduated edge', () => {
  it('is sprung on the pair it is drawn between', () => {
    const { sim } = simOf()
    const vg = withoutB(sim)
    expect(vg.visibleEdges.some(e => e.sourceId === 'C' && e.targetId === 'A')).toBe(true)
    const pulled = simOf().sim
    pulled.tick({ ids: vg.visibleIds, edges: vg.visibleEdges, origins: vg.origins })
    const loose = simOf().sim
    loose.tick({ ids: vg.visibleIds, edges: vg.visibleEdges.filter(e => !(e.sourceId === 'C' && e.targetId === 'A')), origins: vg.origins })
    // C sits right of A, and hidden B apart from A: the spring acts on C–A,
    // so A, which a spring on the origin pair C–B would leave alone, is
    // pulled toward C.
    expect(at(pulled, 'C').vx).toBeLessThan(at(loose, 'C').vx)
    expect(at(pulled, 'A').vx).toBeGreaterThan(at(loose, 'A').vx)
  })

  it('settles a node whose parent is hidden where a host edge of its type on that pair would hold it', () => {
    const { sim } = simOf()
    const vg = withoutB(sim)
    const settle = (s: Simulation, visible: Parameters<Simulation['tick']>[0]) => {
      for (let n = 0; n < 2000 && !s.isStable(); n++) s.tick(visible)
      const c = at(s, 'C'), a = at(s, 'A')
      return Math.hypot(c.x - a.x, c.y - a.y)
    }
    const graduated = settle(sim, { ids: vg.visibleIds, edges: vg.visibleEdges, origins: vg.origins })

    // The same pair as host edges: C held in A directly, under `in`'s spring.
    const direct = createTaxonomy({
      styleAxis: 'kind',
      axes: [{ id: 'kind', label: 'kind', values: [style('top'), style('mid'), style('leaf')], filter: true }],
      edgeTypes: [
        { id: 'in', relation: 'containment', sources: 'leaf', targets: 'top', physics: { strength: 0.5, distance: 40 } },
        { id: 'calls', relation: 'dependency', sources: 'leaf', targets: 'top' },
      ],
    })
    const flat: Graph = {
      nodes: [node('A', 'top'), node('C', 'leaf', 'A'), node('D', 'top')],
      edges: [
        { id: 'CA', sourceId: 'C', targetId: 'A', relation: 'containment' },
        { id: 'CD', sourceId: 'C', targetId: 'D', relation: 'dependency' },
      ],
    }
    const params = defaultParamsFor(direct)
    const resolved = resolvePhysics(params, direct)
    const positions = new Map([['A', { x: 0, y: 0 }], ['C', { x: 600, y: 0 }], ['D', { x: -600, y: 0 }]])
    const host = settle(new Simulation(flat, { params, resolved, frame: layoutFrame(readableGraph(flat), resolved) }, () => 0.5, positions), undefined)

    const unsprung = settle(simOf().sim, { ids: vg.visibleIds, edges: vg.visibleEdges.filter(e => e.targetId !== 'A'), origins: vg.origins })
    expect(graduated).toBeCloseTo(host, 6)
    expect(graduated).toBeLessThan(unsprung / 2)
  })

  it('offers a pull token for a type only graduated edges carry, and that token tunes them', () => {
    const { sim, resolved } = simOf()
    const vg = withoutB(sim)
    const present = presentSetsOf(vg.visibleNodes, sprungOriginsOf(vg.visibleEdges, vg.origins, edgeOf), resolved, id => sim.getNode(id))
    expect(present.springs.has('in')).toBe(true)

    const cVelocity = (pair?: ForceParams['pair']) => {
      const s = simOf(pair).sim
      const v = withoutB(s)
      s.tick({ ids: v.visibleIds, edges: v.visibleEdges, origins: v.origins })
      return at(s, 'C').vx
    }
    const base = defaultParamsFor(taxonomy).pair
    expect(cVelocity(withSpringOverride(base, 'in', { strength: 2, distance: 40 }))).not.toBe(cVelocity())
  })
})

describe('a graduated dependency edge', () => {
  // B feeds D; with B hidden, the edge ascends to A → D and keeps `feeds`.
  const feeding = createTaxonomy({
    styleAxis: 'kind',
    axes: [{ id: 'kind', label: 'kind', values: [style('top'), style('mid')], filter: true }],
    edgeTypes: [{ id: 'feeds', relation: 'dependency', sources: 'mid', targets: 'top', physics: { strength: 0.5, distance: 40 } }],
  })
  const fed: Graph = {
    nodes: [node('A', 'top'), node('B', 'mid', 'A'), node('D', 'top')],
    edges: [
      { id: 'BA', sourceId: 'B', targetId: 'A', relation: 'containment' },
      { id: 'BD', sourceId: 'B', targetId: 'D', relation: 'dependency' },
    ],
  }
  const run = (keep: (e: GraphEdge) => boolean) => {
    const params = defaultParamsFor(feeding)
    const resolved = resolvePhysics(params, feeding)
    const positions = new Map([['A', { x: 0, y: 0 }], ['B', { x: 0, y: 300 }], ['D', { x: 600, y: 0 }]])
    const s = new Simulation(fed, { params, resolved, frame: layoutFrame(readableGraph(fed), resolved) }, () => 0.5, positions)
    const vg = computeVisibleGraph({ nodes: s.nodes as SimNode[], edges: fed.edges, getNode: id => s.getNode(id) }, withChosen(initialFilter(feeding, fed), 'kind', new Set(['top'])), feeding)
    s.tick({ ids: vg.visibleIds, edges: vg.visibleEdges.filter(keep), origins: vg.origins })
    const present = presentSetsOf(vg.visibleNodes, sprungOriginsOf(vg.visibleEdges, vg.origins, id => fed.edges.find(e => e.id === id)), resolved, id => s.getNode(id))
    return { s, vg, present }
  }

  it('pulls its two drawn ends together, under the type it carries', () => {
    const { s: pulled, vg, present } = run(() => true)
    expect(vg.visibleEdges.some(e => e.sourceId === 'A' && e.targetId === 'D')).toBe(true)
    expect(present.springs.has('feeds')).toBe(true)
    const { s: loose } = run(e => !(e.sourceId === 'A' && e.targetId === 'D'))
    expect(at(pulled, 'A').vx).toBeGreaterThan(at(loose, 'A').vx)
    expect(at(pulled, 'D').vx).toBeLessThan(at(loose, 'D').vx)
  })
})
