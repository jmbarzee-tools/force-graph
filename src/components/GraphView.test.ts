// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { GraphView } from './GraphView'
import { NEUTRAL_FILL, pairFor } from '../graph/coloring'
import type { Coloring, Fill, ResolvedColoring, TierColoring } from '../graph/coloring'
import type { GraphViewHandle, GraphViewProps } from './GraphView'
import type { Simulation } from '../graph/simulation'
import type { ColorPanelProps } from './ColorPanel'
import { createTaxonomy, engineOf } from '../graph/taxonomy'
import { createTuning, tuningFromJSON, tuningToJSON } from '../graph/tuning'
import type { Tuning } from '../graph/tuning'
import type { Call, Graph, GraphNode } from '../graph/model'
import { COMET_MS, progressOf } from '../graph/comets'
import type { Comet } from '../graph/comets'
import { BURST_MS, burstAgeOf } from '../graph/outcomes'
import type { Burst } from '../graph/outcomes'
import type { BurstHit, CallHit } from './GraphCanvas'
import type { GraphDiagnostic } from '../graph/validate'
import type { FilterState } from '../filter/types'
import { chosenOn, withChosen } from '../filter/types'
import { NODE_FOCUS_STRENGTH } from '../graph/glow'
import type { Glow } from '../graph/glow'
import type { EdgeStroke } from '../graph/scheme'

// What the canvas was last handed, and every simulation the view built.
const drawn = vi.hoisted(() => ({
  strokes: new Map<{ id: string }, EdgeStroke>(), simulations: [] as object[],
  hover: (_id: string | null) => {}, hoverEdge: (_hover: { id: string; x: number; y: number } | null) => {}, hoveredEdgeId: null as string | null,
  select: (_id: string | null, _additive: boolean) => {}, lasso: (_ids: string[]) => {}, selected: new Set<string>() as ReadonlySet<string>,
  ring: null as ResolvedColoring | null, glows: [] as readonly Glow[], fill: undefined as Fill | undefined,
  dimmedNodes: new Set<string>() as ReadonlySet<string>, dimmedEdges: new Set<string>() as ReadonlySet<string>,
  comets: { current: [] as Comet[] }, clock: undefined as { running: boolean; now(): number } | undefined, nodes: [] as { id: string }[], edges: [] as { id: string }[],
  waitingCalls: [] as readonly Call[], busyNodes: new Set<string>() as ReadonlySet<string>,
  twoWayEdges: new Set<string>() as ReadonlySet<string>, bursts: { current: [] as Burst[] },
  hoverCall: (_hit: CallHit | BurstHit | null) => {}, clickCall: (_call: Call) => {},
}))
vi.mock('./GraphCanvas', async () => {
  const { useContext } = await import('react')
  const { FillContext } = await import('./graph-view/useFill')
  return { GraphCanvas: (props: {
    edgeStrokes: typeof drawn.strokes; onHoverNode: typeof drawn.hover; onHoverEdge: typeof drawn.hoverEdge; hoveredEdgeId: string | null
    onSelectNode: typeof drawn.select; onLassoSelect: typeof drawn.lasso; selectedNodeIds: ReadonlySet<string>; ring: ResolvedColoring | null
    nodes: typeof drawn.nodes; edges: typeof drawn.edges
    glows: readonly Glow[]; comets: typeof drawn.comets; clock: typeof drawn.clock; dimmedNodes: ReadonlySet<string>; dimmedEdges: ReadonlySet<string>
    waitingCalls: readonly Call[]; busyNodes: ReadonlySet<string>; onHoverCall: typeof drawn.hoverCall; onClickCall: typeof drawn.clickCall
    twoWayEdges: ReadonlySet<string>; bursts: typeof drawn.bursts
  }) => {
    drawn.strokes = props.edgeStrokes; drawn.hover = props.onHoverNode; drawn.hoverEdge = props.onHoverEdge; drawn.hoveredEdgeId = props.hoveredEdgeId
    drawn.select = props.onSelectNode; drawn.lasso = props.onLassoSelect; drawn.selected = props.selectedNodeIds; drawn.ring = props.ring; drawn.glows = props.glows; drawn.comets = props.comets; drawn.clock = props.clock; drawn.fill = useContext(FillContext)!
    drawn.nodes = props.nodes; drawn.edges = props.edges
    drawn.dimmedNodes = props.dimmedNodes; drawn.dimmedEdges = props.dimmedEdges
    drawn.waitingCalls = props.waitingCalls; drawn.busyNodes = props.busyNodes; drawn.hoverCall = props.onHoverCall; drawn.clickCall = props.onClickCall
    drawn.twoWayEdges = props.twoWayEdges; drawn.bursts = props.bursts
    return null
  } }
})
vi.mock('../graph/simulation', async importOriginal => {
  const actual = await importOriginal<typeof import('../graph/simulation')>()
  class Simulation extends actual.Simulation {
    constructor(...args: ConstructorParameters<typeof actual.Simulation>) { super(...args); drawn.simulations.push(this) }
  }
  return { ...actual, Simulation }
})

/** Real time fixed at 0 for this test, moved through the spy it returns. */
function clockAt0() {
  const real = vi.spyOn(performance, 'now').mockReturnValue(0)
  onTestFinished(() => { real.mockRestore() })
  return real
}

// Every root a test mounts, unmounted after it: a view left alive re-renders and rewrites `drawn`.
const roots: Root[] = []
function newRoot(el: HTMLElement): Root {
  const root = createRoot(el)
  roots.push(root)
  return root
}
afterEach(() => act(() => { for (const root of roots.splice(0)) root.unmount() }))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = () => ({ matches: false }) as MediaQueryList
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
})

// Two allow-lists; `site` opens without `z`, which only the grown graph has, so a re-seed shows.
const taxonomy = createTaxonomy({
  styleAxis: 'kind', axes: [
    { id: 'kind', label: 'kind' },
    { id: 'team', label: 'team', filter: true },
    { id: 'site', label: 'site', filter: { initialChosen: values => values.filter(v => v !== 'z') } },
  ],
})
const graphOf = (...pairs: [string, string][]): Graph => ({ nodes: pairs.map(([team, site], i): GraphNode => ({ id: `n${i}`, name: team, values: { team, site } })), edges: [] })
const first = graphOf(['a', 'x'], ['b', 'y'])
const grown = graphOf(['a', 'x'], ['b', 'y'], ['c', 'z'])

/** Mount a view that keeps its filter, and the last filter it reported. */
async function mount(props: Partial<React.ComponentProps<typeof GraphView>>, start = first) {
  const ref = React.createRef<GraphViewHandle>()
  const reported: FilterState[] = []
  const el = document.createElement('div')
  const root = newRoot(el)
  const render = (graph: Graph) => act(async () => {
    root.render(React.createElement(GraphView, { ref, graph, taxonomy, onFilterChange: next => reported.push(next), ...props }))
  })
  await render(start)
  return { el, ref, render, last: () => reported[reported.length - 1]! }
}

it('writes one axis through updateFilter, and re-seeds the rest when the graph grows', async () => {
  const view = await mount({})
  await act(async () => view.ref.current!.updateFilter(f => withChosen(f, 'team', new Set(['a']))))
  expect(chosenOn(view.last(), 'team')).toEqual(new Set(['a']))
  await view.render(grown)
  expect(chosenOn(view.last(), 'team')).toEqual(new Set(['a']))
  expect(chosenOn(view.last(), 'site')).toEqual({ except: new Set(['z']) })
})

it('keeps the axes defaultFilter changed, and re-seeds the rest', async () => {
  const view = await mount({ defaultFilter: new Map([['team', { except: new Set(['a']) }], ['site', { except: new Set() }]]) }, graphOf())
  await view.render(grown)
  expect(chosenOn(view.last(), 'team')).toEqual({ except: new Set(['a']) })
  expect(chosenOn(view.last(), 'site')).toEqual({ except: new Set(['z']) })
})

it('reports a saved @groups entry once, and not again when a chip toggles', async () => {
  const onDiagnostics = vi.fn<(d: readonly GraphDiagnostic[]) => void>()
  const view = await mount({ defaultFilter: new Map([['team', { except: new Set() }], ['@groups', { except: new Set(['cs']) }]]), onDiagnostics })
  const ignored = () => onDiagnostics.mock.lastCall![0].filter(d => d.code === 'filter-entry-ignored')
  expect(ignored()).toHaveLength(1)
  const calls = onDiagnostics.mock.calls.length
  await act(async () => { view.el.querySelector<HTMLElement>('.gv-chip')!.click() })
  expect(chosenOn(view.last(), 'team')).toEqual({ except: new Set(['a']) })
  expect([onDiagnostics.mock.calls.length, ignored().length]).toEqual([calls, 1])
})

it('names a parent cycle and draws past it with every node hidden', async () => {
  const [a, b, c] = graphOf(['a', 'x'], ['a', 'x'], ['a', 'x']).nodes
  const cycle: Graph = {
    nodes: [{ ...a!, parentId: 'n2' }, { ...b!, parentId: 'n0' }, { ...c!, parentId: 'n1' }],
    edges: [{ id: 'd', sourceId: 'n0', targetId: 'n1' }],
  }
  let reported: readonly GraphDiagnostic[] = []
  const view = await mount({ defaultFilter: new Map([['team', new Set<string>()]]), onDiagnostics: d => { reported = d } }, cycle)
  expect(reported.filter(d => d.code === 'parent-cycle').map(d => d.nodeId)).toEqual(['n0'])
  expect(view.el.textContent).toContain('parent-cycle')
})

it("renders a host's strings over the defaults, in the pane and in its bar", async () => {
  const view = await mount({ strings: { counts: (nodes, edges) => `${nodes} Knoten, ${edges} Kanten`, searchTitle: key => `Suchen (${key})` } })
  expect(view.el.querySelector('.gv-graph-count')!.textContent).toBe('2 Knoten, 0 Kanten')
  expect(view.el.querySelector('.gv-graph-toolbar-btn')!.textContent).toBe('Fit')
  expect(view.el.querySelector('.gv-header-search-toggle')!.getAttribute('title')).toBe('Suchen (/)')
})

// `a` holds n0 and n1, joined by `e`; `b` holds n2, which `f` joins to n1.
const glowing: Graph = { ...graphOf(['a', 'x'], ['a', 'x'], ['b', 'y']), edges: [{ id: 'e', sourceId: 'n0', targetId: 'n1' }, { id: 'f', sourceId: 'n1', targetId: 'n2' }] }

it("draws one glow per worn value, and lifts the hovered node's to NODE_FOCUS_STRENGTH", async () => {
  await mount({ coloring: { glow: { axis: 'team' } } }, glowing)
  expect(drawn.glows.map(g => [g.id, [...g.nodeIds], g.strength])).toEqual([['a', ['n0', 'n1'], 1], ['b', ['n2'], 1]])
  await act(async () => drawn.hover('n2'))
  expect(drawn.glows.map(g => g.strength)).toEqual([1, NODE_FOCUS_STRENGTH])
})

it('stiffens by glowCohesion only an edge within one glow value', async () => {
  await mount({ coloring: { glow: { axis: 'team' } }, glowCohesion: 3 }, glowing)
  const sim = drawn.simulations[drawn.simulations.length - 1] as { cohesion?: ReadonlyMap<string, number> }
  expect([...sim.cohesion!]).toEqual([['e', 3]])
})

it('holds a kept layout still under glowCohesion', async () => {
  const defaultPositions = new Map(glowing.nodes.map((n, i) => [n.id, { x: i * 50, y: 0 }]))
  await mount({ coloring: { glow: { axis: 'team' } }, glowCohesion: 3, defaultPositions }, glowing)
  const sim = drawn.simulations[drawn.simulations.length - 1] as { alpha: number; params: { alphaMin: number } }
  expect(sim.alpha).toBe(sim.params.alphaMin)
})

it("runs a layout scalar's compute once per edit, for the panel, the overlay and the simulation alike", async () => {
  let computed = 0
  const counted = createTaxonomy({
    styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }],
    scalars: [{ id: 'rank', compute: graph => { computed++; return new Map([...graph.nodes].map((n, i) => [n.id, i])) } }],
  })
  const tuningAt = (gravityY: number) => createTuning({ forces: { bandY: { scalar: 'rank' }, gravityY } }, counted)
  const root = newRoot(document.createElement('div'))
  const render = (tuning: Tuning) => act(async () => {
    root.render(React.createElement(GraphView, { graph: first, taxonomy: counted, tuning, onTuningChange: () => {} }))
  })
  await render(tuningAt(1))
  computed = 0
  await render(tuningAt(2))
  expect(computed).toBe(1)
})

it('reports the retuned tuning on mount when the opening one names an axis the graph lacks', async () => {
  const onTuningChange = vi.fn()
  const noTeam: Graph = { nodes: [{ id: 'n0', name: 'a', values: { site: 'x' } }], edges: [] }
  const defaultTuning = createTuning({ forces: { bandX: { axis: 'team' } } }, taxonomy)
  await act(async () => {
    newRoot(document.createElement('div')).render(React.createElement(GraphView, { graph: noTeam, taxonomy, defaultTuning, onTuningChange }))
  })
  expect(onTuningChange).toHaveBeenCalledTimes(1)
  expect(tuningToJSON(onTuningChange.mock.calls[0]![0]).forces!.bandX).toEqual({ axis: 'kind' })
})

// Two edges over two buckets of one unit: `a` peaks the graph at 4; `b` has no series.
const played: Graph = {
  ...graphOf(['a', 'x'], ['b', 'y']),
  window: { since: 0, until: 2, buckets: 2 },
  edges: [{ id: 'a', sourceId: 'n0', targetId: 'n1', weight: 1, series: [0, 4] }, { id: 'b', sourceId: 'n1', targetId: 'n0', weight: 0.5 }],
}
const strokeOf = (id: string) => [...drawn.strokes].find(([edge]) => edge.id === id)![1]

it('strokes an edge by its weight at every playhead, and leaves the simulation be', async () => {
  const onPlayheadChange = vi.fn()
  const root = newRoot(document.createElement('div'))
  const render = (playhead: number | null) => act(async () => {
    root.render(React.createElement(GraphView, { graph: played, taxonomy, playhead, onPlayheadChange }))
  })
  await render(null)
  const built = drawn.simulations.length
  expect(strokeOf('a')).toMatchObject({ width: 2.4, alpha: 0.7 })
  expect(strokeOf('b').width).toBeCloseTo(1.2 * 1.5)
  for (const at of [0.5, 1.5]) {
    await render(at)
    expect(strokeOf('a')).toMatchObject({ width: 2.4, alpha: 0.7 })
  }
  expect(drawn.simulations.length).toBe(built)
  expect(onPlayheadChange).not.toHaveBeenCalled()
})

describe('a node span', () => {
  // `a` lives over [1, 2], `b` from 2 on, `c` always; every edge touches one of them.
  const spanned: Graph = {
    nodes: [
      { id: 'a', name: 'a', values: {}, span: { from: 1, until: 2 } },
      { id: 'b', name: 'b', values: {}, span: { from: 2 } },
      { id: 'c', name: 'c', values: {} },
    ],
    edges: [{ id: 'ac', sourceId: 'a', targetId: 'c' }, { id: 'bc', sourceId: 'b', targetId: 'c' }, { id: 'ab', sourceId: 'a', targetId: 'b' }],
    window: { since: 0, until: 4, buckets: 4 },
  }
  const ids = (list: { id: string }[]) => list.map(x => x.id)
  const open = async (props: Partial<GraphViewProps> = {}) => {
    const root = newRoot(document.createElement('div'))
    const render = (playhead: number | null) => act(async () => {
      root.render(React.createElement(GraphView, { graph: spanned, taxonomy, playhead, defaultSelectedIds: new Set(['a']), ...props }))
    })
    await render(null)
    return render
  }

  it('draws a node and its edges outside its span, and the hover on it holds across a seek', async () => {
    const onHover = vi.fn()
    const render = await open({ onHover })
    await render(0.5)
    expect([ids(drawn.nodes), ids(drawn.edges)]).toEqual([['a', 'b', 'c'], ['ac', 'bc', 'ab']])
    await act(async () => drawn.hoverEdge({ id: 'bc', x: 1, y: 1 }))
    await render(3)
    expect(drawn.hoveredEdgeId).toBe('bc')
    await act(async () => drawn.hover('a'))
    await render(0.5)
    expect(onHover).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'a' }))
  })

  it('keeps the same simulation, cold and unreheated, and the same edge list, across a seek', async () => {
    const render = await open()
    const built = drawn.simulations.length
    const sim = drawn.simulations[built - 1] as unknown as Simulation
    const edges = drawn.edges
    sim.cool()
    const reheat = vi.spyOn(sim, 'reheat')
    for (const t of [0.5, 1.5, 3, null]) await render(t)
    expect(drawn.simulations.length).toBe(built)
    expect(drawn.edges).toBe(edges)
    expect(reheat).not.toHaveBeenCalled()
    expect(sim.alpha).toBeLessThan(0.0002)
  })

  it('selects a node a focus request names outside its span', async () => {
    const events: string[] = []
    await open({ playhead: 0.5, defaultSelectedIds: new Set(), focus: { id: 'a', key: 'k' }, onFocusResult: (r, shown) => events.push(`${r.key}:${shown}`), onSelectionChange: n => events.push(`select:${n.map(x => x.id)}`) })
    expect(events).toEqual(['k:true', 'select:a'])
  })
})

describe('comets', () => {
  // Three edges busy in bucket 1: a directed dependency, an undirected one, and a containment.
  const peers = createTaxonomy({
    styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }],
    edgeTypes: [{ id: 'peer', relation: 'dependency', direction: 'undirected' }],
    classifyEdge: edge => (edge.id === 'u' ? 'peer' : null),
  })
  const busy = [0, 4, 0]
  const graph: Graph = {
    nodes: [first.nodes[0]!, { ...first.nodes[1]!, parentId: 'n0' }],
    window: { since: 0, until: 3, buckets: 3 },
    edges: [
      { id: 'd', sourceId: 'n0', targetId: 'n1', series: busy },
      { id: 'u', sourceId: 'n0', targetId: 'n1', series: busy },
      { id: 'c', sourceId: 'n1', targetId: 'n0', relation: 'containment', series: busy },
    ],
  }
  const play = async () => {
    const root = newRoot(document.createElement('div'))
    const render = (playhead: number) => act(async () => {
      root.render(React.createElement(GraphView, { graph, taxonomy: peers, playhead }))
    })
    await render(0.5)
    drawn.comets.current = []
    await render(1.5)
    return drawn.comets.current.map(c => c.edgeId)
  }

  it('leave down directed dependency edges as the playhead passes a bucket start, not containment or undirected ones', async () => {
    expect(await play()).toEqual(['d'])
  })

  it('are not sent under reduced motion', async () => {
    window.matchMedia = () => ({ matches: true }) as MediaQueryList
    expect(await play()).toEqual([])
  })
})

describe('calls', () => {
  // n0 calls n1 along `d` twice: a first attempt that fails, and a retry that
  // waits from 1.5 to 2 and is busy to 2.5. `e`, to n2, has only a series.
  const tries: Call[] = [
    { id: 'x', edgeId: 'd', calledAt: 1, startedAt: 1.2, endedAt: 1.4, attempt: 1, outcome: 'failed' },
    { id: 'x', edgeId: 'd', calledAt: 1.5, startedAt: 2, endedAt: 2.5, attempt: 2 },
  ]
  const busy = [0, 4, 0]
  const graph = (calls: Call[] = tries): Graph => ({
    ...graphOf(['a', 'x'], ['b', 'x'], ['c', 'x']),
    window: { since: 0, until: 3, buckets: 3 },
    edges: [
      { id: 'd', sourceId: 'n0', targetId: 'n1', series: busy },
      { id: 'e', sourceId: 'n0', targetId: 'n2', series: busy },
    ],
    calls: [...calls, { id: 'lost', edgeId: 'z', calledAt: 0 }, { id: 'early', edgeId: 'd', calledAt: 2, startedAt: 1 }],
  })
  const view = async (props: Partial<React.ComponentProps<typeof GraphView>> = {}) => {
    const root = newRoot(document.createElement('div'))
    const render = (playhead: number, g = graph()) => act(async () => {
      root.render(React.createElement(GraphView, { graph: g, taxonomy, playhead, ...props }))
    })
    return render
  }
  const sent = () => drawn.comets.current.map(c => [c.edgeId, c.direction, c.call?.attempt])

  it('sends a comet out at each calledAt and back at each endedAt, and no bucket comet down an edge with calls', async () => {
    const render = await view()
    await render(0.5)
    drawn.comets.current = [{ edgeId: 'e', direction: 'forward', at: 0, intensity: 1 }]
    await render(1.5)
    // The seek clears what was in flight, and passed 1, 1.4 and 1.5: the last two times send.
    expect(sent()).toEqual([['e', 'forward', undefined], ['d', 'reverse', 1], ['d', 'forward', 2]])
  })

  it('lets the comets a seek sends while paused land, then holds the layer', async () => {
    const real = clockAt0()
    const render = await view()
    await render(0.5)
    real.mockReturnValue(10_000)
    await render(1.5)
    const sentAt = Math.max(...drawn.comets.current.map(c => c.at))
    expect(drawn.clock!.running).toBe(true)
    real.mockReturnValue(10_000 + COMET_MS)
    expect([drawn.clock!.now(), drawn.clock!.running]).toEqual([sentAt + COMET_MS, false])
    real.mockReturnValue(20_000)
    expect(drawn.clock!.now()).toBe(sentAt + COMET_MS)
  })

  it('shows a call waiting, then its callee busy, wherever the playhead lands', async () => {
    const render = await view()
    await render(1.7)
    expect(drawn.waitingCalls).toEqual([tries[1]])
    expect(drawn.busyNodes).toEqual(new Set())
    await render(2.2)
    expect(drawn.waitingCalls).toEqual([])
    expect(drawn.busyNodes).toEqual(new Set(['n1']))
  })

  it('plays nothing on an edge whose ends are hidden', async () => {
    const render = await view({ defaultFilter: new Map([['team', { except: new Set(['b']) }]]) })
    await render(0.5)
    drawn.comets.current = []
    await render(1.7)
    expect(drawn.waitingCalls).toEqual([])
    expect(sent()).toEqual([])
  })

  const spanned = (id: string, span: { from: number; until?: number }): Graph => {
    const g = graph()
    return { ...g, nodes: g.nodes.map(n => (n.id === id ? { ...n, span } : n)) }
  }
  const burst = () => drawn.bursts.current.map(({ mishap: m }) => [m.call.attempt, m.outcome, m.end])

  it('sends a call toward a callee whose span has not begun down its drawn edge, never waits, and ripples there as it lands', async () => {
    const g = spanned('n1', { from: 2.8 })
    const render = await view()
    await render(0.5, g)
    drawn.comets.current = []
    await render(1.7, g)
    // The seek passed 1, 1.4 and 1.5; nothing returns from the callee at 1.4, so 1 and 1.5 send.
    expect(sent()).toEqual([['e', 'forward', undefined], ['d', 'forward', 1], ['d', 'forward', 2]])
    expect(drawn.waitingCalls).toEqual([])
    expect(drawn.busyNodes).toEqual(new Set())
    expect(drawn.twoWayEdges).toEqual(new Set())
    expect(burst()).toEqual([[1, 'unreceived', 'callee'], [2, 'unreceived', 'callee']])
    const landing = drawn.comets.current.filter(c => c.edgeId === 'd').map(c => c.at + COMET_MS)
    expect(drawn.bursts.current.map(b => b.at)).toEqual(landing)
  })

  it('ripples a result returning to a caller whose span has ended at the caller', async () => {
    const render = await view()
    const g = spanned('n0', { from: 0, until: 2.2 })
    await render(2.4, g)
    await render(2.6, g)
    expect(burst()).toEqual([[2, 'unreceived', 'caller']])
  })

  it('shatters a failure at its callee as the playhead passes its end, at once, and clears at the whole window', async () => {
    clockAt0()
    const render = await view()
    await render(1.3)
    expect(burst()).toEqual([])
    await render(1.4)
    expect(burst()).toEqual([[1, 'failed', 'callee']])
    expect(drawn.bursts.current[0]!.at).toBe(drawn.clock!.now())
    await render(null as unknown as number)
    expect(burst()).toEqual([])
  })

  it('clears a burst already showing on a seek', async () => {
    const render = await view()
    await render(1.3)
    await render(1.4)
    expect(burst()).toEqual([[1, 'failed', 'callee']])
    await render(1.7)
    expect(burst()).toEqual([])
  })

  it('clears the layer at the whole window where no scrubber shows', async () => {
    const render = await view({ chrome: { scrubber: false } })
    await render(1.3)
    await render(1.4)
    expect(burst()).toEqual([[1, 'failed', 'callee']])
    expect(drawn.comets.current).not.toEqual([])
    await render(null as unknown as number)
    expect([burst(), drawn.comets.current]).toEqual([[], []])
  })

  it('holds a ripple a seek while paused sends at its first frame, as its comet lands', async () => {
    const real = clockAt0()
    const g = spanned('n1', { from: 2.8 })
    const render = await view()
    await render(0.5, g)
    real.mockReturnValue(10_000)
    await render(1.7, g)
    real.mockReturnValue(20_000)
    expect(drawn.bursts.current.map(b => burstAgeOf(b, drawn.clock!.now()))).toEqual([0, 0])
  })

  it('sends a burst at once under reduced motion, where no comet carries it', async () => {
    clockAt0()
    window.matchMedia = () => ({ matches: true }) as MediaQueryList
    const render = await view()
    await render(1.3)
    await render(1.4)
    expect([burst(), drawn.comets.current]).toEqual([[[1, 'failed', 'callee']], []])
    expect(drawn.bursts.current[0]!.at).toBe(drawn.clock!.now())
  })

  it('names a hovered burst\'s outcome in a tooltip, and hands the host its call', async () => {
    const onCallHover = vi.fn()
    const el = document.body.appendChild(document.createElement('div'))
    const root = newRoot(el)
    await act(async () => root.render(React.createElement(GraphView, { graph: graph(), taxonomy, playhead: 2, onCallHover })))
    const tooltip = () => el.querySelector('[role="tooltip"]')?.textContent
    await act(async () => drawn.hoverCall({ call: tries[0]!, x: 10, y: 20, outcome: 'failed' }))
    expect(tooltip()).toBe('Failed')
    // It follows the burst as the layout moves it.
    await act(async () => drawn.hoverCall({ call: tries[0]!, x: 30, y: 40, outcome: 'failed' }))
    expect(el.querySelector<HTMLElement>('[role="tooltip"]')!.style.left).toBe('30px')
    expect(onCallHover.mock.calls).toEqual([[tries[0]]])
    await act(async () => drawn.hoverCall(null))
    expect(tooltip()).toBeUndefined()
  })

  it('plays no call on a derived containment edge, which names no host edge', async () => {
    const contained = graph([{ id: 'y', edgeId: 'in:n1', calledAt: 1 }])
    const render = await view()
    await render(1.7, { ...contained, nodes: contained.nodes.map(n => (n.id === 'n1' ? { ...n, parentId: 'n0' } : n)) })
    expect(drawn.waitingCalls).toEqual([])
  })

  it('redraws a change to the calls and keeps the simulation', async () => {
    const render = await view()
    await render(1.7)
    const built = drawn.simulations.length
    await render(1.7, graph([{ id: 'y', edgeId: 'e', calledAt: 1 }]))
    expect(drawn.waitingCalls.map(c => c.id)).toEqual(['y'])
    expect(drawn.simulations.length).toBe(built)
  })

  it('hands the host the record its comet stands for, on hover once and on click', async () => {
    const onCallHover = vi.fn()
    const onCallClick = vi.fn()
    const render = await view({ onCallHover, onCallClick })
    await render(1.7)
    // A host that rebuilds its calls each step hands fresh records for one call.
    await act(async () => { drawn.hoverCall({ call: tries[1]!, x: 0, y: 0 }); drawn.hoverCall({ call: { ...tries[1]! }, x: 0, y: 0 }) })
    await act(async () => drawn.hoverCall(null))
    expect(onCallHover.mock.calls).toEqual([[tries[1]], [null]])
    await act(async () => drawn.clickCall(tries[1]!))
    expect(onCallClick).toHaveBeenCalledWith(tries[1])
  })
})

it('keeps its own playhead from defaultPlayhead, moved by the scrubber', async () => {
  const onPlayheadChange = vi.fn()
  const view = await mount({ defaultPlayhead: 0, onPlayheadChange }, played)
  const time = () => view.el.querySelector('.gv-scrubber-time')!.textContent
  expect(time()).toBe('0')
  await act(async () => view.el.querySelector<HTMLButtonElement>('[aria-label="Whole window"]')!.click())
  expect(onPlayheadChange).toHaveBeenLastCalledWith(null)
  expect(time()).toBe('0 – 2')
})

describe('the scrubber', () => {
  const time = (el: HTMLElement) => el.querySelector('.gv-scrubber-time')!.textContent

  it('labels the playhead and the whole window as the host writes them, else by the number', async () => {
    const day = (at: number) => `day ${at}`
    const labelled = (await mount({ playhead: 1.5, playheadLabel: day }, played)).el
    expect(time(labelled)).toBe('day 1.5')
    expect(labelled.querySelector('.gv-scrubber-seek')!.getAttribute('aria-valuetext')).toBe('day 1.5')
    expect(time((await mount({ playhead: null, playheadLabel: day }, played)).el)).toBe('day 0 – day 2')
    expect(time((await mount({ playhead: 1.5 }, played)).el)).toBe(new Intl.NumberFormat().format(1.5))
  })

  // Each frame runs at a real time in ms; play's first frame is its start.
  const frames: FrameRequestCallback[] = []
  const frame = (t: number) => act(async () => { for (const f of frames.splice(0)) f(t) })
  beforeEach(() => {
    frames.length = 0
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
    vi.stubGlobal('cancelAnimationFrame', () => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  // A call busy over the whole window: never quiet, so play keeps its speed.
  const busy: Graph = { ...played, calls: [{ id: 'c', edgeId: 'b', calledAt: 0, startedAt: 0, endedAt: 2 }] }
  const playAt = async (props: Partial<GraphViewProps>) => {
    const onPlayheadChange = vi.fn()
    const view = await mount({ defaultPlayhead: 0, onPlayheadChange, ...props }, busy)
    await act(async () => view.el.querySelector<HTMLButtonElement>('[aria-label="Play the timeline"]')!.click())
    await frame(1000)
    await frame(2000)
    return { at: onPlayheadChange.mock.lastCall![0] as number, el: view.el }
  }

  it('plays at the speed, in clock units per real second', async () => {
    expect((await playAt({ playbackSpeed: 0.5 })).at).toBeCloseTo(0.5)
    expect((await playAt({ playbackSpeed: 1.5 })).at).toBeCloseTo(1.5)
  })

  it('crosses the window in 10 s without a speed, or with one that is not finite and above 0, and names that one', async () => {
    expect((await playAt({})).at).toBeCloseTo(0.2)
    const onDiagnostics = vi.fn<(d: readonly GraphDiagnostic[]) => void>()
    expect((await playAt({ playbackSpeed: -1, onDiagnostics })).at).toBeCloseTo(0.2)
    expect(onDiagnostics.mock.lastCall![0].filter(d => d.code === 'playback-speed-invalid')).toHaveLength(1)
  })

  it('plays from the start out of the whole window or from the end', async () => {
    expect((await playAt({ playbackSpeed: 0.5, defaultPlayhead: null })).at).toBeCloseTo(0.5)
    expect((await playAt({ playbackSpeed: 0.5, defaultPlayhead: 2 })).at).toBeCloseTo(0.5)
  })

  it('goes on from the playhead at a speed changed mid-play', async () => {
    const onPlayheadChange = vi.fn()
    const el = document.createElement('div')
    const root = newRoot(el)
    const render = (playbackSpeed: number) => act(async () => {
      root.render(React.createElement(GraphView, { graph: busy, taxonomy, defaultPlayhead: 0, onPlayheadChange, playbackSpeed }))
    })
    await render(0.5)
    await act(async () => el.querySelector<HTMLButtonElement>('[aria-label="Play the timeline"]')!.click())
    await frame(1000)
    await frame(2000)
    await render(1)
    await frame(3000)
    await frame(4000)
    expect(onPlayheadChange.mock.lastCall![0]).toBeCloseTo(1.5)
  })

  it('runs the replay layer while it plays, keeping what is in flight, holds it on a pause, and resumes it from there', async () => {
    const real = clockAt0()
    const view = await mount({ defaultPlayhead: 0, playbackSpeed: 0.5 }, busy)
    const toggle = () => act(async () => view.el.querySelector<HTMLButtonElement>('.gv-scrubber-btn')!.click())
    real.mockReturnValue(2000)
    expect(drawn.clock!.running).toBe(false)
    await toggle()
    expect(drawn.clock!.running).toBe(true)
    const flying: Comet = { edgeId: 'b', direction: 'forward', at: drawn.clock!.now(), intensity: 1 }
    drawn.comets.current = [flying]
    await frame(1000)
    await frame(1100)
    expect(drawn.comets.current).toContain(flying)
    // Paused mid-edge, the comet is where it was a second later, and resumes from there.
    real.mockReturnValue(2000 + COMET_MS / 2)
    await toggle()
    real.mockReturnValue(3000 + COMET_MS / 2)
    expect([progressOf(flying, drawn.clock!.now()), drawn.clock!.running]).toEqual([0.5, false])
    await toggle()
    real.mockReturnValue(3000 + COMET_MS * 3 / 4)
    expect(progressOf(flying, drawn.clock!.now())).toBe(0.75)
  })

  it('freezes a burst partway through its fade on a pause', async () => {
    const real = clockAt0()
    const view = await mount({ defaultPlayhead: 0, playbackSpeed: 0.5 }, busy)
    const toggle = () => act(async () => view.el.querySelector<HTMLButtonElement>('.gv-scrubber-btn')!.click())
    await toggle()
    const shatter: Burst = { mishap: { call: busy.calls![0]!, outcome: 'failed', end: 'callee', at: 0 }, at: drawn.clock!.now() }
    drawn.bursts.current = [shatter]
    real.mockReturnValue(BURST_MS / 2)
    await toggle()
    real.mockReturnValue(BURST_MS * 2)
    expect([burstAgeOf(shatter, drawn.clock!.now()), drawn.bursts.current]).toEqual([0.5, [shatter]])
  })

  it('stops playing when the scrubber goes away', async () => {
    const el = document.createElement('div')
    const root = newRoot(el)
    const render = (scrubber: boolean) => act(async () => {
      root.render(React.createElement(GraphView, { graph: busy, taxonomy, defaultPlayhead: 0, chrome: { scrubber } }))
    })
    await render(true)
    await act(async () => el.querySelector<HTMLButtonElement>('[aria-label="Play the timeline"]')!.click())
    await render(false)
    await render(true)
    expect(el.querySelector('[aria-label="Play the timeline"]')).not.toBeNull()
  })

  it('clears what is in flight when play starts over from the whole window or the end', async () => {
    for (const defaultPlayhead of [null, 2]) {
      const view = await mount({ defaultPlayhead, playbackSpeed: 0.5 }, busy)
      const stale: Comet = { edgeId: 'b', direction: 'forward', at: drawn.clock!.now(), intensity: 1 }
      drawn.comets.current = [stale]
      await act(async () => view.el.querySelector<HTMLButtonElement>('[aria-label="Play the timeline"]')!.click())
      await frame(1000)
      expect(drawn.comets.current).not.toContain(stale)
    }
  })

  it('pauses at the window\'s end', async () => {
    const { at, el } = await playAt({ playbackSpeed: 5 })
    expect(at).toBe(2)
    expect(el.querySelector('[aria-label="Play the timeline"]')).not.toBeNull()
  })

  it('lets the comets crossing at the window\'s end land, then holds the layer', async () => {
    const real = clockAt0()
    await playAt({ playbackSpeed: 5 })
    expect(drawn.clock!.running).toBe(true)
    real.mockReturnValue(COMET_MS)
    expect(drawn.clock!.running).toBe(false)
  })

  describe('over a quiet stretch', () => {
    // Ten buckets of one unit, and `a` counting only in bucket 8: quiet from 0 to 8.
    const gap: Graph = { ...played, window: { since: 0, until: 10, buckets: 10 }, edges: [{ id: 'a', sourceId: 'n0', targetId: 'n1', series: [0, 0, 0, 0, 0, 0, 0, 0, 3, 0] }] }
    const note = (el: HTMLElement) => el.querySelector('.gv-scrubber-skip-live')!.textContent
    const open = async (defaultPlayhead: number, graph = gap) => {
      const onPlayheadChange = vi.fn()
      const view = await mount({ defaultPlayhead, onPlayheadChange, playbackSpeed: 1 }, graph)
      const play = () => act(async () => view.el.querySelector<HTMLButtonElement>('[aria-label="Play the timeline"]')!.click())
      return { ...view, play, at: () => onPlayheadChange.mock.lastCall![0] as number }
    }
    const landsAt = async (defaultPlayhead: number, graph: Graph) => {
      const view = await open(defaultPlayhead, graph)
      await view.play()
      await frame(1000)
      await frame(1500)
      return view.at()
    }

    it('passes in half a second, back at the speed a quarter-second before the next event, saying so meanwhile', async () => {
      const view = await open(0)
      expect(view.el.querySelector('.gv-scrubber-skip-live')!.getAttribute('role')).toBe('status')
      expect(note(view.el)).toBe('')
      const seek = view.el.querySelector('.gv-scrubber-seek')!
      const skip = view.el.querySelector('.gv-scrubber-skip')!
      const size = skip.querySelector('.gv-scrubber-skip-size')!
      const shape = () => [...seek.parentElement!.querySelectorAll('*')].filter(e => !e.closest('.gv-scrubber-skip-live')).map(e => `${e.tagName}.${[...e.classList].join('.')}`).join()
      const idle = shape()
      await view.play()
      await frame(1000)
      expect(note(view.el)).toBe('Skipping a quiet stretch')
      // The notice is the same element, hidden and shown, so the track never changes.
      expect(view.el.querySelector('.gv-scrubber-skip')).toBe(skip)
      expect(shape()).toBe(idle)
      expect(size.textContent).toBe('Skipping a quiet stretch')
      expect(size.getAttribute('aria-hidden')).toBe('true')
      expect(view.el.querySelector('.gv-scrubber-skip-live svg')).not.toBeNull()
      await frame(1250)
      expect(view.at()).toBeCloseTo(3.875)
      await frame(1500)
      expect(view.at()).toBeCloseTo(7.75)
      expect(note(view.el)).toBe('')
      await frame(1600)
      expect(view.at()).toBeCloseTo(7.85)
    })

    it('does not skip a stretch of a second or less', async () => {
      const view = await open(7)
      await view.play()
      await frame(1000)
      await frame(1500)
      expect(view.at()).toBeCloseTo(7.5)
      expect(note(view.el)).toBe('')
    })

    it('lands a quarter-second before a call time, never a span bound', async () => {
      expect(await landsAt(0, { ...gap, calls: [{ id: 'c', edgeId: 'a', calledAt: 5, endedAt: 5 }] })).toBeCloseTo(4.75)
      expect(await landsAt(0, { ...gap, nodes: [{ ...gap.nodes[0]!, span: { from: 6 } }, gap.nodes[1]!] })).toBeCloseTo(7.75)
    })

    it('lands sooner when a call added mid-skip comes first', async () => {
      const view = await open(0)
      await view.play()
      await frame(1000)
      await frame(1100)
      await view.render({ ...gap, calls: [{ id: 'c', edgeId: 'a', calledAt: 5, endedAt: 5 }] })
      await frame(1300)
      await frame(1400)
      expect(view.at()).toBeCloseTo(4.75)
      expect(note(view.el)).toBe('')
    })

    it('lands sooner when a filter changed mid-skip shows an event first', async () => {
      // `e`, from the node the filter hides, counts in bucket 4.
      const view = await open(0, { ...gap, edges: [...gap.edges, { id: 'e', sourceId: 'n1', targetId: 'n0', series: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0] }] })
      await act(async () => view.ref.current!.updateFilter(f => withChosen(f, 'team', new Set(['a']))))
      await view.play()
      await frame(1000)
      await frame(1100)
      expect(note(view.el)).toBe('Skipping a quiet stretch')
      await act(async () => view.ref.current!.updateFilter(f => withChosen(f, 'team', new Set(['a', 'b']))))
      await frame(1150)
      await frame(1250)
      expect(view.at()).toBeCloseTo(3.75)
      expect(note(view.el)).toBe('')
    })

    it('starts no skip on the frame after one that passed an event', async () => {
      // Under reduced motion no comet is sent, so only this rule holds play at speed.
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
      const view = await open(1.9, { ...gap, calls: [{ id: 'c', edgeId: 'a', calledAt: 2, startedAt: 2 }] })
      await view.play()
      await frame(1000)
      await frame(1200)
      await frame(1300)
      expect(view.at()).toBeCloseTo(2.2)
      expect(note(view.el)).toBe('')
      await frame(1400)
      expect(note(view.el)).toBe('Skipping a quiet stretch')
    })

    it('waits for the last comet sent to land', async () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
      // A call out and back at 8, a tenth after play starts: its comets leave as play passes it.
      const view = await open(7.9, { ...gap, calls: [{ id: 'c', edgeId: 'a', calledAt: 8, endedAt: 8 }] })
      await view.play()
      await frame(1000)
      await frame(1200)
      await frame(1500)
      expect(view.at()).toBeCloseTo(8.4)
      expect(note(view.el)).toBe('')
      now.mockReturnValue(1800)
      await frame(1600)
      expect(note(view.el)).toBe('Skipping a quiet stretch')
    })

    it('skips after a call that lands on nothing, which never waits', async () => {
      // n1 is gone at 1, so a signal to it at 2 with no start or end lands on nothing.
      const gone: Graph = { ...gap, nodes: gap.nodes.map(n => (n.id === 'n1' ? { ...n, span: { from: 0, until: 1 } } : n)), calls: [{ id: 'c', edgeId: 'a', calledAt: 2 }] }
      const view = await open(3, gone)
      await view.play()
      await frame(1000)
      expect(note(view.el)).toBe('Skipping a quiet stretch')
    })

    it('lands before the departure of a call that lands on nothing', async () => {
      const gone: Graph = { ...gap, nodes: gap.nodes.map(n => (n.id === 'n1' ? { ...n, span: { from: 0, until: 1 } } : n)), calls: [{ id: 'c', edgeId: 'a', calledAt: 6 }] }
      const view = await open(2, gone)
      await view.play()
      await frame(1000)
      await frame(1500)
      expect(view.at()).toBeCloseTo(5.75)
    })

    it('stops on a seek, and a seek never skips', async () => {
      const view = await open(0)
      await view.play()
      await frame(1000)
      const seek = view.el.querySelector<HTMLInputElement>('.gv-scrubber-seek')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(seek, '2')
        seek.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(view.at()).toBe(2)
      expect(note(view.el)).toBe('')
    })

    it('skips under reduced motion too', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
      const view = await open(0)
      await view.play()
      await frame(1000)
      await frame(1500)
      expect(view.at()).toBeCloseTo(7.75)
    })
  })
})

it('shows no scrubber for a graph without a window, or when chrome turns it off', async () => {
  expect((await mount({}, played)).el.querySelector('.gv-scrubber')).not.toBeNull()
  expect((await mount({ chrome: { scrubber: false } }, played)).el.querySelector('.gv-scrubber')).toBeNull()
  expect((await mount({}, { ...played, window: undefined })).el.querySelector('.gv-scrubber')).toBeNull()
})

describe('the playback bar', () => {
  const step = React.createElement('button', { className: 'step' }, 'Step')
  const bar = (el: HTMLElement) => el.querySelector('.gv-playbar')

  it('draws the host\'s playbackControls beside the scrubber', async () => {
    const { el } = await mount({ playbackControls: step }, played)
    expect(bar(el)!.querySelector('.gv-playbar-controls .step')!.textContent).toBe('Step')
    expect(bar(el)!.querySelector('.gv-scrubber')).not.toBeNull()
  })

  it('sizes the bar to its controls only when it holds both', async () => {
    const both = bar((await mount({ playbackControls: step }, played)).el)!
    const bare = bar((await mount({}, played)).el)!
    const alone = bar((await mount({ playbackControls: step, chrome: { scrubber: false } }, played)).el)!
    expect(both.classList.contains('with-controls')).toBe(true)
    expect(bare.className).toBe('gv-playbar')
    expect(alone.classList.contains('with-controls')).toBe(false)
  })

  it('keeps the bar with the controls alone when chrome turns the scrubber off, or the graph has no window', async () => {
    for (const view of [
      await mount({ playbackControls: step, chrome: { scrubber: false } }, played),
      await mount({ playbackControls: step }, { ...played, window: undefined }),
    ]) {
      expect(bar(view.el)!.querySelector('.step')).not.toBeNull()
      expect(view.el.querySelector('.gv-scrubber')).toBeNull()
    }
  })

  it('shows no bar without a window and without controls', async () => {
    expect(bar((await mount({}, { ...played, window: undefined })).el)).toBeNull()
    expect(bar((await mount({ chrome: { scrubber: false } }, played)).el)).toBeNull()
  })
})

it('shows the theme button as chrome.themeToggle says, whatever chrome.transport says', async () => {
  const shown = async (chrome: GraphViewProps['chrome']) => {
    const { el } = await mount({ chrome })
    return { theme: el.querySelector('[aria-label="Colour scheme"]') !== null, fit: el.querySelector('[title="Fit to view (F)"]') !== null }
  }
  expect(await shown({ transport: false })).toEqual({ theme: true, fit: false })
  expect(await shown({ themeToggle: false })).toEqual({ theme: false, fit: true })
  expect(await shown({ transport: false, themeToggle: false })).toEqual({ theme: false, fit: false })
})

it('reads a new graph as unchanged only when its window, weights and series are', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const said = () => warn.mock.calls.some(([m]) => String(m).includes('nothing in it did'))
  const view = await mount({}, played)
  await view.render({ ...played, window: { ...played.window! }, edges: played.edges.map(e => ({ ...e, series: e.series && [3, 4] })) })
  expect(said()).toBe(false)
  await view.render({ ...played, window: { ...played.window!, buckets: 3 } })
  expect(said()).toBe(false)
  await view.render({ ...played, window: { ...played.window!, buckets: 3 }, edges: played.edges.map(e => ({ ...e, weight: 0.25 })) })
  expect(said()).toBe(false)
  await view.render({ ...played, window: { ...played.window!, buckets: 3 }, edges: played.edges.map(e => ({ ...e, weight: 0.25 })) })
  expect(said()).toBe(true)
  warn.mockRestore()
})

it('names a search result\'s style by labels, then by the style\'s label', async () => {
  const styled = createTaxonomy({
    styleAxis: 'kind',
    axes: [{ id: 'kind', label: 'kind', values: ['svc', 'db', 'queue'].map(id => ({ id, label: id === 'db' ? 'Database' : `${id} style`, color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } } })), filter: true }],
  })
  const graph: Graph = { nodes: ['svc', 'db', 'queue'].map((kind, i): GraphNode => ({ id: `n${i}`, name: `match ${kind}`, values: { kind } })), edges: [] }
  const view = await mount({ taxonomy: styled, labels: { kind: { svc: 'Service' } }, search: { query: 'match', active: true }, onSearchChange: () => {} }, graph)
  expect([...view.el.querySelectorAll('.gv-graph-search-result-type')].map(e => e.textContent)).toEqual(['Service', 'Database', 'queue style'])
})

describe('coloring.fill', () => {
  const filled = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', values: [{ id: 'svc', label: 'Service' }] },
      { id: 'team', label: 'team', filter: { emptyMeans: 'all' } },
    ],
  })
  const graph: Graph = { nodes: [{ id: 'n0', name: 'zero', values: { kind: 'svc', team: 'red' } }], edges: [] }
  const byTeam: Coloring = { fill: { axis: 'team' } }

  async function mountFilled(coloring: Coloring = {}) {
    let reported: readonly GraphDiagnostic[] = []
    const el = document.createElement('div')
    const root = newRoot(el)
    const render = (next: Coloring) => act(async () => {
      root.render(React.createElement(GraphView, { graph, taxonomy: filled, coloring: next, onDiagnostics: d => { reported = d } }))
    })
    await render(coloring)
    return { el, render, reported: () => reported }
  }

  it('repaints a new colouring without rebuilding the simulation', async () => {
    const view = await mountFilled()
    const built = drawn.simulations.length
    await view.render(byTeam)
    expect(drawn.fill!.axis).toBe('team')
    expect(drawn.simulations.length).toBe(built)
  })

  it('draws an off node in the neutral fill', async () => {
    await mountFilled({ fill: { axis: 'team', values: { red: 'off' } } })
    expect(pairFor(drawn.fill!, 'n0', filled.styleOf('svc').color)).toBe(NEUTRAL_FILL)
  })

  it("names the hovered node's fill key beside its swatch", async () => {
    const view = await mountFilled(byTeam)
    await act(async () => drawn.hover('n0'))
    const row = view.el.querySelector('.gv-tooltip-fill')!
    expect(row.textContent).toBe('red')
    expect(row.querySelector<HTMLElement>('.gv-tooltip-swatch')!.style.background).toBe('var(--gv-node-red)')
  })

  it("lists the hovered node's other axis values in axis order, without the fill's axis or a catch-all", async () => {
    const wide = createTaxonomy({
      styleAxis: 'kind', axes: [
        { id: 'kind', label: 'kind', values: [{ id: 'svc', label: 'Service' }] },
        { id: 'team', label: 'team', values: [{ id: 'red', label: 'Red team' }] },
        { id: 'zone', label: 'zone' },
        { id: 'tier', label: 'tier' },
      ],
    })
    const sparse: Graph = { nodes: [{ id: 'n0', name: 'zero', values: { kind: 'svc', team: 'red', zone: 'east' } }], edges: [] }
    const view = await mount({ taxonomy: wide, coloring: { fill: { axis: 'team' } } }, sparse)
    await act(async () => drawn.hover('n0'))
    expect(view.el.querySelector('.gv-tooltip-values')!.textContent).toBe('Service · east')
  })

  it("lists the fill's axis too where the node has no fill row", async () => {
    const view = await mountFilled({ fill: { axis: 'team', values: { red: 'off' } } })
    await act(async () => drawn.hover('n0'))
    expect(view.el.querySelector('.gv-tooltip-fill')).toBeNull()
    expect(view.el.querySelector('.gv-tooltip-values')!.textContent).toBe('Service · red')
  })

  it('drops the axis values line when chrome.axisValues is off', async () => {
    const view = await mount({ taxonomy: filled, chrome: { axisValues: false } }, graph)
    await act(async () => drawn.hover('n0'))
    expect(view.el.querySelector('.gv-tooltip-values')).toBeNull()
  })

  it('neither repaints nor re-reports a colouring rebuilt equal to the last', async () => {
    const onDiagnostics = vi.fn()
    const root = newRoot(document.createElement('div'))
    const render = () => act(async () => {
      root.render(React.createElement(GraphView, { graph, taxonomy: filled, coloring: { fill: { axis: 'team', values: { red: 'on' } } }, onDiagnostics }))
    })
    await render()
    const [fill, reported] = [drawn.fill, onDiagnostics.mock.calls.length]
    expect(reported).toBeGreaterThan(0)
    await render()
    expect([drawn.fill, onDiagnostics.mock.calls.length]).toEqual([fill, reported])
  })

  it('starts uncontrolled from defaultColoring, read once', async () => {
    const root = newRoot(document.createElement('div'))
    const render = (defaultColoring: Coloring) => act(async () => {
      root.render(React.createElement(GraphView, { graph, taxonomy: filled, defaultColoring }))
    })
    await render(byTeam)
    await render({})
    expect(drawn.fill!.axis).toBe('team')
  })

  it('reports a tier on an undeclared axis once, and draws it as absent', async () => {
    const view = await mountFilled({ fill: { axis: 'nowhere' } })
    await view.render({ fill: { axis: 'nowhere' } })
    expect(view.reported().filter(d => d.code === 'coloring-axis-unknown')).toHaveLength(1)
    expect(drawn.fill!.axis).toBe('kind')
  })
})

describe('coloring.ring', () => {
  it('hands the canvas a new ring without rebuilding the simulation', async () => {
    const root = newRoot(document.createElement('div'))
    const render = (ring?: TierColoring) => act(async () => {
      root.render(React.createElement(GraphView, { graph: first, taxonomy, coloring: { ring } }))
    })
    await render()
    expect(drawn.ring).toBeNull()
    const built = drawn.simulations.length
    await render({ axis: 'team', values: { b: 'off' } })
    expect([...drawn.ring!.keys.keys()]).toEqual(['a'])
    expect(drawn.simulations.length).toBe(built)
  })
})

/** Mount a view on `glowing`, re-rendered with each set of props. */
async function mountGlowing(props: Partial<GraphViewProps>) {
  const el = document.createElement('div')
  const root = newRoot(el)
  const render = (next: Partial<GraphViewProps>) => act(async () => {
    root.render(React.createElement(GraphView, { graph: glowing, taxonomy, ...next }))
  })
  await render(props)
  return { el, render }
}

describe('coloring.glow', () => {
  it('draws no glow when absent, and repaints a new glow without rebuilding the simulation', async () => {
    const view = await mountGlowing({})
    expect(drawn.glows).toEqual([])
    const built = drawn.simulations.length
    await view.render({ coloring: { glow: { axis: 'team' } } })
    expect(drawn.glows.map(g => [g.id, [...g.nodeIds]])).toEqual([['a', ['n0', 'n1']], ['b', ['n2']]])
    expect(drawn.simulations.length).toBe(built)
  })

  it('warms the layout when a new glow retunes glowCohesion, and not without it', async () => {
    for (const [glowCohesion, warms] of [[3, true], [1, false]] as const) {
      const view = await mountGlowing({ coloring: { glow: { axis: 'team' } }, glowCohesion })
      const nudge = vi.spyOn(drawn.simulations[drawn.simulations.length - 1] as { nudge(by: number): void }, 'nudge')
      await view.render({ coloring: { glow: { axis: 'site' } }, glowCohesion })
      expect(nudge.mock.calls.length > 0).toBe(warms)
    }
  })

  it('warms the layout when glowCohesion changes under one glow', async () => {
    const coloring = { glow: { axis: 'team' } }
    const view = await mountGlowing({ coloring, glowCohesion: 1 })
    const nudge = vi.spyOn(drawn.simulations[drawn.simulations.length - 1] as { nudge(by: number): void }, 'nudge')
    await view.render({ coloring, glowCohesion: 3 })
    expect(nudge).toHaveBeenCalled()
  })
})

describe('dimmedNodes and dimmedEdges', () => {
  it('dims nothing when absent, and repaints a new set without rebuilding the simulation', async () => {
    const view = await mountGlowing({})
    expect([drawn.dimmedNodes.size, drawn.dimmedEdges.size]).toEqual([0, 0])
    const built = drawn.simulations.length
    await view.render({ dimmedNodes: new Set(['n0']), dimmedEdges: new Set(['f']) })
    expect([[...drawn.dimmedNodes], [...drawn.dimmedEdges]]).toEqual([['n0'], ['f']])
    await view.render({ dimmedNodes: new Set(['n1']), dimmedEdges: new Set() })
    expect([[...drawn.dimmedNodes], [...drawn.dimmedEdges]]).toEqual([['n1'], []])
    expect(drawn.simulations.length).toBe(built)
  })
})

describe('the colour panel', () => {
  /** The box beside `label` in the shown tab. */
  const box = (el: HTMLElement, label: string) => [...el.querySelectorAll('.gv-graph-control-section-slot.active .gv-color-item')]
    .find(item => item.querySelector('.gv-color-label')!.textContent === label)!.querySelector('input')!

  it('shows no fill as the style colours, sub-groups split, and an unticked leaf leaves its siblings their own', async () => {
    const color = (c: string) => ({ light: { fill: c, border: c }, dark: { fill: c, border: c } })
    const nested = createTaxonomy({
      styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [
        { id: 'org', label: 'org' }, { id: 'inner', label: 'inner', parent: 'org' },
        { id: 'fac', label: 'fac', parent: 'inner', color: color('#111111') }, { id: 'dep', label: 'dep', parent: 'inner', color: color('#222222') },
      ] }],
    })
    const graph: Graph = { nodes: ['fac', 'dep'].map(kind => ({ id: kind, name: kind, values: { kind } })), edges: [] }
    // The undeclared axis first, so the canvas left drawn is the view's own colouring.
    for (const coloring of [{ fill: { axis: 'nowhere' } }, undefined]) {
      const heard: Coloring[] = []
      const el = document.createElement('div')
      await act(async () => newRoot(el).render(React.createElement(GraphView, { graph, taxonomy: nested, coloring, onColoringChange: next => heard.push(next) })))
      const caret = () => el.querySelector<HTMLButtonElement>('.gv-graph-control-section-slot.active button.gv-color-caret[aria-expanded=false]')
      for (let c = caret(); c; c = caret()) await act(async () => c.click())
      expect([box(el, 'org').indeterminate, box(el, 'inner').indeterminate]).toEqual([true, true])
      await act(async () => box(el, 'fac').click())
      expect(heard).toEqual([{ fill: { axis: 'kind', values: { org: 'split', inner: 'split', fac: 'off' } } }])
    }
    expect(['fac', 'dep'].map(id => pairFor(drawn.fill!, id, NEUTRAL_FILL))).toEqual([NEUTRAL_FILL, nested.styleOf('dep').color])
  })

  it('returns Fill to the style colours, sub-groups split, when its picker picks the style axis; Ring and Glow take the axis alone', async () => {
    const heard: Coloring[] = []
    const nested = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'org' }, { id: 'fac', parent: 'org' }] }, { id: 'team', label: 'team' }] })
    const el = document.createElement('div')
    await act(async () => newRoot(el).render(React.createElement(GraphView, { graph: first, taxonomy: nested, coloring: { fill: { axis: 'team' } }, onColoringChange: next => heard.push(next) })))
    const pickKind = () => act(async () => {
      const select = el.querySelector<HTMLSelectElement>('.gv-graph-control-section-slot.active select')!
      select.value = 'kind'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await pickKind()
    const tab = (name: string) => act(async () => [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(t => t.textContent === name)!.click())
    await tab('Ring')
    await pickKind()
    await tab('Glow')
    await pickKind()
    expect(heard).toEqual([
      { fill: { axis: 'kind', values: { org: 'split' } } },
      { fill: { axis: 'team' }, ring: { axis: 'kind' } },
      { fill: { axis: 'team' }, glow: { axis: 'kind' } },
    ])
  })

  it('draws by default, and not under chrome.coloring false', async () => {
    expect((await mountGlowing({})).el.querySelector('section.gv-color-panel')?.getAttribute('aria-label')).toBe('Colours')
    expect((await mountGlowing({ chrome: { coloring: false } })).el.querySelector('.gv-color-panel')).toBeNull()
  })

  it("hands the host's legend what its own panel takes, in its place", async () => {
    let handed: ColorPanelProps | undefined
    const view = await mountGlowing({ defaultColoring: { ring: { axis: 'team' } }, legend: panel => { handed = panel; return null } })
    expect(view.el.querySelector('.gv-color-panel')).toBeNull()
    expect(handed!.coloring).toEqual({ ring: { axis: 'team' } })
    expect([handed!.trees.fill.axis, handed!.trees.ring!.axis, handed!.trees.glow]).toEqual(['kind', 'team', undefined])
    expect(handed!.onColoringChange).toBeTypeOf('function')
    await view.render({ coloring: { ring: { axis: 'team' } }, legend: panel => { handed = panel; return null } })
    expect(handed!.onColoringChange).toBeUndefined()
  })

  it('draws an unticked value neutral and keeps it drawn, on its own colouring', async () => {
    const view = await mountGlowing({ defaultColoring: { fill: { axis: 'team' } } })
    await act(async () => box(view.el, 'a').click())
    expect(['n0', 'n2'].map(id => pairFor(drawn.fill!, id, NEUTRAL_FILL) === NEUTRAL_FILL)).toEqual([true, false])
    expect(box(view.el, 'a').checked).toBe(false)
  })

  it('tells a controlling host the next colouring, and draws what it hands back', async () => {
    const heard: Coloring[] = []
    const view = await mountGlowing({ coloring: { fill: { axis: 'team' } }, onColoringChange: next => heard.push(next) })
    await act(async () => box(view.el, 'a').click())
    expect(heard).toEqual([{ fill: { axis: 'team', values: { a: 'off' } } }])
    expect(box(view.el, 'a').checked).toBe(true)
  })

  it('glows a hovered Glow row stronger, until the pointer leaves the tree', async () => {
    const view = await mountGlowing({ coloring: { glow: { axis: 'team' } } })
    const row = (label: string) => box(view.el, label).closest('.gv-color-row')!
    await act(async () => (view.el.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2]!).click())
    await act(async () => { row('b').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    expect(drawn.glows.map(g => g.strength > 1)).toEqual([false, true])
    await act(async () => { row('b').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })) })
    expect(drawn.glows.map(g => g.strength > 1)).toEqual([false, false])
  })
})

it('says so when the filter draws no node, and stops once it draws one', async () => {
  const view = await mount({ defaultFilter: new Map([['team', { except: new Set(['a', 'b']) }], ['site', { except: new Set() }]]) })
  expect(view.el.querySelector('.gv-graph-empty')?.textContent).toBe('No nodes match the filter.')
  await act(async () => view.ref.current!.updateFilter(f => withChosen(f, 'team', new Set(['a']))))
  expect(view.el.querySelector('.gv-graph-empty')).toBeNull()
})

it('leaves an empty graph to the host', async () => {
  const view = await mount({}, graphOf())
  expect(view.el.querySelector('.gv-graph-empty')).toBeNull()
})

it("shows its fallback for a hook's throw, leaves the host's siblings mounted, and nulls the ref", async () => {
  // The boundary logs the throw, and React dispatches it as a window error.
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const quiet = (e: ErrorEvent) => e.preventDefault()
  window.addEventListener('error', quiet)
  onTestFinished(() => { window.removeEventListener('error', quiet); error.mockRestore() })
  const refusing = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind' },
      { id: 'team', label: 'team', filter: { initialChosen: () => { throw new Error('seed refused') } } },
    ],
  })
  const ref = React.createRef<GraphViewHandle>()
  const el = document.createElement('div')
  await act(async () => {
    newRoot(el).render(React.createElement('div', null,
      React.createElement('p', { id: 'sibling' }),
      React.createElement(GraphView, { ref, graph: first, taxonomy: refusing })))
  })
  expect(el.querySelector('[role="alert"]')?.textContent).toContain('seed refused')
  expect(el.querySelector('#sibling')).not.toBeNull()
  expect(ref.current).toBeNull()
})

describe('edge hover', () => {
  const [a, b] = first.nodes
  const prerequisite = { id: 'e', sourceId: 'n0', targetId: 'n1' }
  const graph: Graph = { nodes: [a!, { ...b!, parentId: 'n0' }], edges: [prerequisite] }

  it('hands the host its own edge and boxes it, a node winning over it, and null 150 ms after the pointer leaves', async () => {
    vi.useFakeTimers()
    try {
      const onEdgeHover = vi.fn()
      const view = await mount({ onEdgeHover }, graph)
      await act(async () => drawn.hoverEdge({ id: 'e', x: 10, y: 20 }))
      expect(onEdgeHover.mock.lastCall![0]).toBe(prerequisite)
      expect(drawn.hoveredEdgeId).toBe('e')
      expect(view.el.querySelector('.gv-tooltip-name')!.textContent).toBe('a → b')

      // The pointer onto a node, then back onto the edge within the node's grace.
      await act(async () => { drawn.hover('n0'); drawn.hoverEdge(null) })
      expect(onEdgeHover).toHaveBeenLastCalledWith(null)
      expect(drawn.hoveredEdgeId).toBeNull()
      await act(async () => { drawn.hover(null); drawn.hoverEdge({ id: 'e', x: 10, y: 20 }) })
      expect(drawn.hoveredEdgeId).toBeNull()
      await act(async () => { vi.advanceTimersByTime(150) })
      expect(onEdgeHover).toHaveBeenLastCalledWith(prerequisite)

      // The null is timed from the pointer leaving, however long it keeps moving.
      await act(async () => drawn.hoverEdge(null))
      await act(async () => { vi.advanceTimersByTime(100); drawn.hoverEdge(null); vi.advanceTimersByTime(49) })
      expect(onEdgeHover).toHaveBeenLastCalledWith(prerequisite)
      await act(async () => { vi.advanceTimersByTime(1) })
      expect(onEdgeHover).toHaveBeenLastCalledWith(null)
      expect(view.el.querySelector('.gv-graph-hover-tooltip')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('hands a derived containment edge as derived', async () => {
    const onEdgeHover = vi.fn()
    await mount({ onEdgeHover }, graph)
    await act(async () => drawn.hoverEdge({ id: 'in:n1', x: 0, y: 0 }))
    expect(onEdgeHover).toHaveBeenLastCalledWith({ id: 'in:n1', sourceId: 'n1', targetId: 'n0', relation: 'containment' })
  })
})

describe('selection', () => {
  const three = graphOf(['a', 'x'], ['b', 'y'], ['c', 'x'])
  const idsOf = (nodes: readonly GraphNode[]) => nodes.map(n => n.id)

  it('selects alone on a click, toggles on Ctrl/Meta+click, adds a lasso, and clears on the background', async () => {
    const reported: string[][] = []
    await mount({ onSelectionChange: nodes => reported.push(idsOf(nodes)) }, three)
    await act(async () => drawn.select('n1', false))
    await act(async () => drawn.select('n0', true))
    await act(async () => drawn.lasso(['n0', 'n2']))
    expect(drawn.selected).toEqual(new Set(['n1', 'n0', 'n2']))
    await act(async () => drawn.select('n0', true))
    await act(async () => drawn.select('n2', false))
    await act(async () => drawn.select(null, false))
    expect(reported).toEqual([['n1'], ['n1', 'n0'], ['n1', 'n0', 'n2'], ['n1', 'n2'], ['n2'], []])
    expect(drawn.selected).toEqual(new Set())
  })

  it('reports the nodes a reload keeps of its own selection', async () => {
    const reported: string[][] = []
    const view = await mount({ defaultSelectedIds: new Set(['n0', 'n1']), onSelectionChange: nodes => reported.push(idsOf(nodes)) }, three)
    expect(reported).toEqual([])
    await view.render(graphOf(['a', 'x']))
    expect(reported).toEqual([['n0']])
    expect(drawn.selected).toEqual(new Set(['n0']))
  })

  it("reports nothing for the host's own change, and the user's through the handle", async () => {
    const ref = React.createRef<GraphViewHandle>()
    const reported: string[][] = []
    const root = newRoot(document.createElement('div'))
    const render = (selectedIds: ReadonlySet<string>) => act(async () => {
      root.render(React.createElement(GraphView, { ref, graph: three, taxonomy, selectedIds, onSelectionChange: nodes => reported.push(idsOf(nodes)) }))
    })
    await render(new Set(['n0']))
    await render(new Set(['n0', 'n2']))
    const shown = drawn.selected
    await render(new Set(['n0', 'n2']))
    expect(drawn.selected).toBe(shown)
    await act(async () => ref.current!.select('n1'))
    expect(reported).toEqual([['n1']])
    expect(drawn.selected).toEqual(new Set(['n0', 'n2']))
  })

  it('warns once of a selected id the graph lacks, and keeps the held one selected', async () => {
    const onDiagnostics = vi.fn()
    const root = newRoot(document.createElement('div'))
    const render = (selectedIds: ReadonlySet<string>) => act(async () => {
      root.render(React.createElement(GraphView, { graph: three, taxonomy, selectedIds, onDiagnostics }))
    })
    await render(new Set(['n0', 'nope']))
    await render(new Set(['n0', 'nope']))
    expect(onDiagnostics).toHaveBeenCalledTimes(1)
    expect(onDiagnostics.mock.calls[0]![0]).toEqual([expect.objectContaining({ severity: 'warning', code: 'selected-node-missing', nodeId: 'nope' })])
    expect(drawn.selected).toEqual(new Set(['n0']))
    await render(new Set(['n1', 'nope']))
    expect(onDiagnostics).toHaveBeenCalledTimes(1)
  })

  it('warns of a default selected id the graph lacks, and not again on a selection the user makes', async () => {
    const onDiagnostics = vi.fn()
    await mount({ defaultSelectedIds: new Set(['n0', 'nope']), onDiagnostics }, three)
    await act(async () => drawn.select('n1', false))
    expect(onDiagnostics).toHaveBeenCalledTimes(1)
    expect(onDiagnostics.mock.calls[0]![0]).toEqual([expect.objectContaining({ severity: 'warning', code: 'selected-node-missing', nodeId: 'nope' })])
  })

  it('checks the default once, at mount: a later graph that lacks it does not warn', async () => {
    let reported: readonly GraphDiagnostic[] = []
    const view = await mount({ defaultSelectedIds: new Set(['n2']), onDiagnostics: d => { reported = d } }, three)
    await act(async () => drawn.select('n1', false))
    await view.render(graphOf(['a', 'x'], ['b', 'y']))
    expect(reported.filter(d => d.code === 'selected-node-missing')).toEqual([])
  })

  it('warns of a controlled id a new graph no longer holds', async () => {
    let reported: readonly GraphDiagnostic[] = []
    const view = await mount({ selectedIds: new Set(['n0', 'n2']), onDiagnostics: d => { reported = d } }, three)
    expect(reported).toEqual([])
    await view.render(graphOf(['a', 'x'], ['b', 'y']))
    expect(reported).toEqual([expect.objectContaining({ severity: 'warning', code: 'selected-node-missing', nodeId: 'n2' })])
  })
})

describe('push and pull', () => {
  const styled = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', values: [{ id: 'svc', label: 'Service' }, { id: 'db', label: 'Database' }] },
      { id: 'team', label: 'team', filter: { emptyMeans: 'all' } },
    ],
  })
  const graph: Graph = { nodes: [{ id: 'n0', name: 'zero', values: { kind: 'svc', team: 'red' } }, { id: 'n1', name: 'one', values: { kind: 'db', team: 'blue' } }], edges: [] }
  const byTeam = { forces: { pair: { axis: 'team' } } } as never

  async function mountControls(props: Partial<GraphViewProps>) {
    let reported: readonly GraphDiagnostic[] = []
    const el = document.createElement('div')
    const root = newRoot(el)
    await act(async () => {
      root.render(React.createElement(GraphView, { graph, taxonomy: styled, onDiagnostics: d => { reported = d }, ...props }))
    })
    await act(async () => el.querySelector<HTMLButtonElement>('.gv-graph-control-panel-toggle')!.click())
    return { tab: el.querySelector('.gv-pushpull-controls')!, ignored: () => reported.filter(d => d.code === 'tuning-field-ignored') }
  }

  it('offers no axis to key on', async () => {
    const { tab } = await mountControls({})
    expect(tab.querySelector('select')).toBeNull()
  })

  it('draws every push token in its style colour while the fill follows another axis', async () => {
    const { tab } = await mountControls({ coloring: { fill: { axis: 'team' } } })
    const fills = [...tab.querySelectorAll('.gv-spring-token > circle:not([fill="none"])')].map(c => c.getAttribute('fill'))
    expect(fills).toEqual(['svc', 'db'].map(v => `var(${engineOf(styled).styleVar(v)})`))
  })

  it('reports a default tuning that names a push axis, once', async () => {
    const { ignored } = await mountControls({ defaultTuning: createTuning(byTeam, styled) })
    expect(ignored()).toEqual([expect.objectContaining({ severity: 'warning', message: expect.stringContaining(`the tuning's forces.pair.axis "team"`) })])
  })

  it('reports a preset that names a push axis, once', async () => {
    const { ignored } = await mountControls({ presets: [{ label: 'By team', tuning: byTeam }] })
    expect(ignored()).toEqual([expect.objectContaining({ severity: 'warning', message: expect.stringContaining(`the preset "By team"'s forces.pair.axis "team"`) })])
  })

  it('stops reporting a controlled tuning once the host hands back what it saved', async () => {
    let reported: readonly GraphDiagnostic[] = []
    const root = newRoot(document.createElement('div'))
    const render = (tuning: Tuning) => act(async () => {
      root.render(React.createElement(GraphView, { graph, taxonomy: styled, tuning, onDiagnostics: d => { reported = d } }))
    })
    const named = createTuning(byTeam, styled)
    await render(named)
    expect(reported.filter(d => d.code === 'tuning-field-ignored')).toHaveLength(1)
    await render(tuningFromJSON(JSON.parse(JSON.stringify(tuningToJSON(named))), styled)!)
    expect(reported.filter(d => d.code === 'tuning-field-ignored')).toEqual([])
  })

  it('reports once to a host that re-renders on every report with inline presets', async () => {
    const onDiagnostics = vi.fn()
    function Host() {
      const [, setReported] = React.useState<readonly GraphDiagnostic[]>([])
      return React.createElement(GraphView, {
        graph, taxonomy: styled, presets: [{ label: 'By team', tuning: byTeam }],
        onDiagnostics: d => { onDiagnostics(d); setReported(d) },
      })
    }
    await act(async () => newRoot(document.createElement('div')).render(React.createElement(Host)))
    expect(onDiagnostics).toHaveBeenCalledTimes(1)
  })
})
