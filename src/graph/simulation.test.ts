import { describe, expect, it } from 'vitest'
import { Simulation, axisOptions, defaultParamsFor, labelledParams, namerFor, retunedFor, withPushOverride } from './simulation'
import type { ForceParams, Layout } from './simulation'
import { layoutFrame, resolvePhysics } from './forces'
import { createTaxonomy } from './taxonomy'
import { identityMapping } from './axis'
import { readableGraph } from './model'
import type { Graph, GraphNode } from './model'

const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [{ id: 'kind', label: 'kind', values: [{ id: 'service', label: 'service', color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } } }] }],
})
const node = (id: string): GraphNode => ({ id, name: id, values: { kind: 'service' } })
const graph: Graph = {
  nodes: ['a', 'b', 'c', 'd'].map(node),
  edges: [{ id: 'ab', sourceId: 'a', targetId: 'b' }, { id: 'cd', sourceId: 'c', targetId: 'd' }],
}
// What the view's hook hands over: the taxonomy's defaults under a patch, resolved and framed over the graph.
const layoutOf = (patch: Partial<ForceParams> = {}): Layout => {
  const params = { ...defaultParamsFor(taxonomy), ...patch }
  const resolved = resolvePhysics(params, taxonomy)
  return { params, resolved, frame: layoutFrame(readableGraph(graph), resolved) }
}
const positions = new Map([['a', { x: 0, y: 0 }], ['b', { x: 150, y: 0 }], ['c', { x: 0, y: 400 }], ['d', { x: 150, y: 400 }]])

// Each node's x velocity after one tick under the given cohesion.
const pushed = (cohesion: ReadonlyMap<string, number>) => {
  const sim = new Simulation(graph, layoutOf(), () => 0.5, positions)
  sim.setCohesion(cohesion)
  sim.tick()
  return new Map(sim.nodes.map(n => [n.id, n.vx]))
}

describe('Simulation.setCohesion', () => {
  it('springs a listed edge at its factor times its stiffness, and leaves an unlisted one alone', () => {
    const slack = pushed(new Map([['ab', 0]]))
    const plain = pushed(new Map())
    const tripled = pushed(new Map([['ab', 3]]))
    const spring = plain.get('a')! - slack.get('a')!
    expect(spring).not.toBe(0)
    expect(tripled.get('a')! - slack.get('a')!).toBeCloseTo(3 * spring)
    expect(tripled.get('c')).toBe(plain.get('c'))
  })
})

// Nodes far from the rest band on both axes, so every band pull acts.
const spread = new Map([['a', { x: -250, y: -500 }], ['b', { x: 250, y: -500 }], ['c', { x: -250, y: 500 }], ['d', { x: 250, y: 500 }]])

// Each node's velocity after one tick under the given params, from `spread`.
const velocities = (patch: Partial<ForceParams>) => {
  const sim = new Simulation(graph, layoutOf(patch), () => 0.5, spread)
  sim.tick()
  return sim.nodes.map(n => ({ vx: n.vx, vy: n.vy }))
}

describe('the band exponents', () => {
  const vs = (key: 'vx' | 'vy', patch: Partial<ForceParams>) => velocities(patch).map(v => v[key])
  // Strong enough that the pull is not capped at the distance, which would hide the exponent.
  const strong = { gravityX: 0.02, gravityY: 0.02 }
  const base = (patch: Partial<ForceParams> = {}) => ({ ...strong, ...patch })

  it('act independently: X’s moves only the horizontal pull, Y’s only the vertical', () => {
    expect(vs('vx', base({ gravityXExp: 1.5 }))).not.toEqual(vs('vx', base()))
    expect(vs('vy', base({ gravityXExp: 1.5 }))).toEqual(vs('vy', base()))
    expect(vs('vy', base({ gravityYExp: 1.5 }))).not.toEqual(vs('vy', base()))
    expect(vs('vx', base({ gravityYExp: 1.5 }))).toEqual(vs('vx', base()))
  })

  it('in radial, Y’s shapes the ring pull and X’s changes nothing', () => {
    const radial = base({ radial: true })
    const same = (patch: Partial<ForceParams>) => expect(velocities({ ...radial, ...patch })).toEqual(velocities(radial))
    same({ gravityXExp: 1.5 })
    expect(velocities({ ...radial, gravityYExp: 1.5 })).not.toEqual(velocities(radial))
  })
})

// A simulation that cools fast to the given threshold, from the start or cool.
const simAt = (alphaMin: number, cool = false): Simulation => {
  const sim = new Simulation(graph, layoutOf({ alphaDecay: 0.25, alphaMin }), () => 0.5)
  if (cool) sim.cool()
  return sim
}

// Ticks until the simulation reports stable, or -1 past 100.
const ticksToStop = (sim: Simulation): number => {
  for (let n = 0; n <= 100; n++) {
    if (sim.isStable()) return n
    sim.tick()
  }
  return -1
}

describe('Simulation', () => {
  it('stops at the tick alpha reaches 0 when the threshold is 0', () => {
    expect(ticksToStop(simAt(0))).toBe(4)
  })

  it('stops at the first tick alpha falls below any other threshold', () => {
    expect(ticksToStop(simAt(0.3))).toBe(3)
  })

  it('ticks once from cool, at the threshold', () => {
    expect(ticksToStop(simAt(0.3, true))).toBe(1)
  })

  it('ticks not at all from cool when the threshold is 0', () => {
    expect(ticksToStop(simAt(0, true))).toBe(0)
  })
})

describe('push and pull', () => {
  const colour = { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } }
  const taxonomyOf = (kinds: string[]) => createTaxonomy({
    styleAxis: 'kind',
    axes: [
      { id: 'kind', label: 'kind', values: kinds.map(id => ({ id, label: id, color: colour })) },
      { id: 'team', label: 'team', filter: { emptyMeans: 'all' } },
    ],
  })
  const before = taxonomyOf(['worker', 'store'])
  const after = taxonomyOf(['worker', 'router'])
  const byKind: Graph = {
    nodes: ['worker', 'store', 'router'].map(kind => ({ id: kind, name: kind, values: { kind, team: 'core' } })),
    edges: [],
  }

  it('are not offered as an axis: the layout axes see the style axis, then the observed ones', () => {
    expect(axisOptions(before, byKind).map(m => m.axis)).toEqual(['kind', 'team'])
  })

  it('keep the push overrides of the style values a taxonomy swap leaves', () => {
    const worker = { charge: 1, coreRadius: 2 }
    const pair = withPushOverride(withPushOverride(defaultParamsFor(before).pair, 'worker', worker), 'store', { charge: 3, coreRadius: 4 })
    const retuned = retunedFor({ ...defaultParamsFor(before), pair }, after, byKind)
    const { push } = resolvePhysics(retuned, after)
    expect(push.byBucket.get('worker')).toEqual(worker)
    expect(push.byBucket.get('router')).toEqual({ charge: after.styleOf('router').physics.charge, coreRadius: after.styleOf('router').physics.coreRadius })
  })
})

describe('axisOptions', () => {
  const taxonomy = createTaxonomy({
    styleAxis: 'kind',
    axes: [
      { id: 'kind', label: 'kind' },
      { id: 'team', label: 'Team', values: [{ id: 'crew' }, { id: 'b', parent: 'crew' }, { id: 'a', parent: 'crew' }, { id: 'c' }] },
    ],
  })
  const team = (...values: (string | undefined)[]): Graph => ({
    nodes: values.map((team, i): GraphNode => ({ id: `n${i}`, name: `n${i}`, values: team === undefined ? {} : { team } })),
    edges: [],
  })
  const buckets = (graph: Graph) => axisOptions(taxonomy, graph).find(m => m.axis === 'team')?.buckets.map(b => b.id)

  it('buckets a declared axis by the leaves the nodes carry, in tree order ahead of the undeclared ones', () => {
    expect(buckets(team('zeta', 'c', 'a', 'b'))).toEqual(['b', 'a', 'c', 'zeta'])
  })

  it('leaves a node naming a sub-group, or none, unbucketed', () => {
    expect(buckets(team('crew', undefined, 'c'))).toEqual(['c'])
  })

  it('offers a declared axis that does not filter', () => {
    expect(buckets(team('a'))).toEqual(['a'])
  })
})

describe('labelledParams', () => {
  const taxonomy = createTaxonomy({
    styleAxis: 'kind',
    axes: [
      { id: 'kind', label: 'kind', values: [{ id: 'svc', label: 'Service', color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } } }] },
      { id: 'login', label: 'login', filter: { emptyMeans: 'all' } },
    ],
  })
  const params = { ...defaultParamsFor(taxonomy), bandX: { mapping: identityMapping(namerFor(taxonomy, 'login'), ['ada', 'grace']), overrides: new Map() } }

  it('names the controls\' buckets by labels, keeping their ids', () => {
    const labels = { login: { ada: 'Ada Lovelace' }, kind: { svc: 'Backend' } }
    const named = labelledParams(params, taxonomy, labels)
    const buckets = (named.bandX as typeof params.bandX).mapping.buckets
    expect(buckets.map(b => [b.id, b.label, b.abbreviation])).toEqual([['ada', 'Ada Lovelace', 'Ad'], ['grace', 'grace', 'gr']])
    expect(resolvePhysics(named, taxonomy, labels).push.mapping.buckets.map(b => [b.id, b.label])).toEqual([['svc', 'Backend']])
  })

  it('names a style bucket labels does not name by its value\'s label', () => {
    const filtered = createTaxonomy({
      styleAxis: 'kind',
      axes: [{ id: 'kind', label: 'kind', values: ['svc', 'db'].map(id => ({ id, label: id === 'db' ? 'Database' : `${id} style`, color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } } })), filter: true }],
    })
    const { push } = resolvePhysics(defaultParamsFor(filtered), filtered, { kind: { svc: 'Service' } })
    expect(push.mapping.buckets.map(b => b.label)).toEqual(['Service', 'Database'])
  })

  it('hands back the same parameters with no labels', () => {
    expect(labelledParams(params, taxonomy, undefined)).toBe(params)
  })
})
