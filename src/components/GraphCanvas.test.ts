// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawGhosts, drawRing, edgeAt, FOCUS_DASH, GraphCanvas, SELECTION_WIDTH, traceOutcome } from './GraphCanvas'
import { TaxonomyContext } from './graph-view/useTaxonomy'
import { createTaxonomy, engineOf } from '../graph/taxonomy'
import type { Call, GraphEdge } from '../graph/model'
import { BURST_MS } from '../graph/outcomes'
import type { Mishap } from '../graph/outcomes'
import type { EdgeStroke } from '../graph/scheme'
import { NEUTRAL_STROKE } from '../graph/shapes'
import { AFTERGLOW_MS, COMET_MS } from '../graph/comets'
import { DEFAULT_NODE_SCALE, nodeSizeMul } from '../graph/node-scale'
import type { SimNode } from '../graph/simulation'
import { fillOf } from '../graph/coloring'
import type { Fill } from '../graph/coloring'
import { FillContext } from './graph-view/useFill'

const at = new Map([['a', { x: 0, y: 0 }], ['b', { x: 100, y: 0 }], ['c', { x: 0, y: 10 }], ['d', { x: 100, y: 10 }]])
const vp = { x: 0, y: 0, scale: 1 }
const ab: GraphEdge = { id: 'ab', sourceId: 'a', targetId: 'b' }
const cd: GraphEdge = { id: 'cd', sourceId: 'c', targetId: 'd' }
const none = new Map<string, number>()
const drawn = new Map<GraphEdge, EdgeStroke>()
// The replay layer reads the real time each test fixes.
const realClock = { now: () => performance.now() }

describe('edgeAt', () => {
  it('takes the nearest of the edges in reach', () => {
    expect(edgeAt(50, 4, [ab, cd], at, vp, none, drawn)).toBe(ab)
    expect(edgeAt(50, 6, [ab, cd], at, vp, none, drawn)).toBe(cd)
  })

  it('reaches 4 screen pixels from the stroke, and no further', () => {
    expect(edgeAt(50, 4, [ab], at, vp, none, drawn)).toBe(ab)
    expect(edgeAt(50, 4.5, [ab], at, vp, none, drawn)).toBeNull()
    expect(edgeAt(104.5, 0, [ab], at, vp, none, drawn)).toBeNull()
    expect(edgeAt(100, 5, [ab], at, { x: 0, y: 0, scale: 2 }, none, drawn)).toBeNull()
  })

  it('passes over an edge stroked at alpha 0, which is not drawn', () => {
    const unplayed = new Map([[ab, { ...NEUTRAL_STROKE, alpha: 0 }]])
    const near = new Map([...at, ['e', { x: 0, y: 4 }], ['f', { x: 100, y: 4 }]])
    const ef: GraphEdge = { id: 'ef', sourceId: 'e', targetId: 'f' }
    expect(edgeAt(50, 1, [ab, ef], near, vp, none, drawn)).toBe(ab)
    expect(edgeAt(50, 1, [ab, ef], near, vp, none, unplayed)).toBe(ef)
    expect(edgeAt(50, 0, [ab], near, vp, none, unplayed)).toBeNull()
  })

  it('hits an edge in its lane, not on the line between its ends', () => {
    const ba: GraphEdge = { id: 'ba', sourceId: 'b', targetId: 'a' }
    const lanes = new Map([['ab', 7], ['ba', -7]])
    expect(edgeAt(50, 7, [ab, ba], at, vp, lanes, drawn)).toBe(ab)
    expect(edgeAt(50, -7, [ab, ba], at, vp, lanes, drawn)).toBe(ba)
    expect(edgeAt(50, 0, [ab, ba], at, vp, lanes, drawn)).toBeNull()
  })
})

interface Paint { op: 'fill' | 'stroke'; x?: number; y?: number; radius?: number; line?: [number, number, number, number]; color: unknown; width: number; dash: number[]; alpha: number }

/** A context that records each fill and stroke, with its arc (none for a path) and the state it was drawn in; every other call does nothing. */
function recordingCtx() {
  const paints: Paint[] = []
  const texts: { text: string; color: unknown }[] = []
  let arc: { x: number; y: number; radius: number } | undefined, from: [number, number] | undefined, line: [number, number, number, number] | undefined, dash: number[] = []
  const state: Record<string | symbol, unknown> = { lineWidth: 1, globalAlpha: 1 }
  const paint = (op: Paint['op']) => () => {
    paints.push({ op, ...arc, ...(line && { line }), color: state[op === 'fill' ? 'fillStyle' : 'strokeStyle'], width: state.lineWidth as number, dash, alpha: state.globalAlpha as number })
  }
  const calls: Record<string, unknown> = {
    setLineDash: (d: number[]) => { dash = d },
    beginPath: () => { arc = undefined; line = undefined },
    moveTo: (x: number, y: number) => { from = [x, y] },
    lineTo: (x: number, y: number) => { line = [...from!, x, y] },
    arc: (x: number, y: number, radius: number) => { arc = { x, y, radius } },
    fill: paint('fill'),
    stroke: paint('stroke'),
    measureText: () => ({ width: 0 }),
    fillText: (text: string) => { texts.push({ text, color: state.fillStyle }) },
  }
  const ctx = new Proxy(state, {
    get: (t, k) => calls[k as string] ?? (k in t ? t[k] : () => {}),
    set: (t, k, v) => { t[k] = v; return true },
  })
  return { ctx: ctx as unknown as CanvasRenderingContext2D, paints, texts }
}

describe('drawRing', () => {
  it('strokes 2px clear of the edge, and answers its outer edge', () => {
    const { ctx, paints } = recordingCtx()
    expect(drawRing(ctx, 0, 0, 10, 2, 'red', [3, 3], 0.2)).toBe(14)
    expect(paints).toEqual([{ op: 'stroke', x: 0, y: 0, radius: 13, color: 'red', width: 2, dash: [3, 3], alpha: 0.2 }])
  })

  it('stacks each ring where the one inside it ends', () => {
    const { ctx, paints } = recordingCtx()
    let edge = 10
    for (const width of [2, 2, 2.5, 2]) edge = drawRing(ctx, 0, 0, edge, width, 'c', [], 1)
    expect(paints.map(s => s.radius)).toEqual([13, 17, 21.25, 25.5])
  })
})

describe('drawGhosts', () => {
  it('fills and borders two copies of the body, the back one first, each a fifth of r further up and right and fainter', () => {
    const { ctx, paints } = recordingCtx()
    drawGhosts(ctx, 0, 0, 10, 'fill', 'border', 1.5, 0.8)
    const ghost = (o: number, alpha: number) => [
      { op: 'fill', x: o, y: -o, radius: 10, color: 'fill', width: 1.5, dash: [], alpha },
      { op: 'stroke', x: o, y: -o, radius: 10, color: 'border', width: 1.5, dash: [], alpha },
    ]
    expect(paints).toEqual([...ghost(4, 0.2), ...ghost(2, 0.4)])
  })
})

describe('GraphCanvas', () => {
  it('clears node, call and edge hover when the pointer leaves it', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
    const onHoverNode = vi.fn()
    const onHoverEdge = vi.fn()
    const onHoverCall = vi.fn()
    const props = { nodes: [], edges: [], onHoverNode, onHoverEdge, onHoverCall } as unknown as React.ComponentProps<typeof GraphCanvas>
    const el = document.body.appendChild(document.createElement('div'))
    const root = createRoot(el)
    act(() => root.render(React.createElement(TaxonomyContext.Provider, { value: createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }] }) },
      React.createElement(GraphCanvas, props))))
    act(() => { el.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointerout', { bubbles: true })) })
    expect(onHoverNode).toHaveBeenCalledWith(null)
    expect(onHoverEdge).toHaveBeenCalledWith(null)
    expect(onHoverCall).toHaveBeenCalledWith(null)
    act(() => root.unmount())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** Paints one frame of a canvas over `props`, its viewport at (200, 200), and answers what it painted. */
  function paintFrame(props: Partial<React.ComponentProps<typeof GraphCanvas>>, taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }] }), fill: Fill | null = null) {
    const { ctx, paints, texts } = recordingCtx()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx)
    vi.stubGlobal('ResizeObserver', class {
      constructor(private cb: (entries: unknown[]) => void) {}
      observe() { this.cb([{ contentRect: { width: 400, height: 400 } }]) }
      disconnect() {}
    })
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frame = cb; return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const base = {
      edges: [], viewport: { x: 200, y: 200, scale: 1 }, nodeScale: DEFAULT_NODE_SCALE, theme: 'light',
      selectedNodeIds: new Set(), focusedNodeId: null, highlightedNodes: null, highlightedEdges: null, hoveredNodeId: null,
      hoveredEdgeId: null, flashNode: null, searchMatchIds: null, running: false, edgeStrokes: new Map(), edgeComets: new Map(), edgeOffsets: new Map(), edgeLabels: new Map(),
      undirectedEdges: new Set(), activeSection: null, glows: [], markedEdges: new Set(), dimmedNodes: new Set(), dimmedEdges: new Set(), comets: { current: [] }, clock: realClock,
      waitingCalls: [], twoWayEdges: new Set(), busyNodes: new Set(), bursts: { current: [] }, ...props,
    }
    const all = base as unknown as React.ComponentProps<typeof GraphCanvas>
    const el = document.body.appendChild(document.createElement('div'))
    const root = createRoot(el)
    act(() => root.render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
      React.createElement(FillContext.Provider, { value: fill }, React.createElement(GraphCanvas, all)))))
    act(() => frame!(0))
    act(() => root.unmount())
    return { paints, texts }
  }

  const simNode = (id: string, x: number, extra: Partial<SimNode> = {}): SimNode =>
    ({ id, name: id, values: {}, x, y: 0, vx: 0, vy: 0, pinned: false, ...extra })

  it('paints stacked nodes\' ghosts behind every edge, and rings only the body', () => {
    // A stacked course at screen (200, 200), and its stacked lab at (300, 200), selected and focused.
    const { paints } = paintFrame({
      nodes: [simNode('course', 0, { stack: true }), simNode('lab', 100, { stack: true, parentId: 'course' })],
      edges: [{ id: 'e', sourceId: 'lab', targetId: 'course' }], selectedNodeIds: new Set(['lab']), focusedNodeId: 'lab',
    })

    const onBody = (p: Paint) => p.y === 200 && (p.x === 200 || p.x === 300)
    const ghosts = paints.filter(p => p.radius !== undefined && !onBody(p))
    expect(ghosts.filter(p => p.op === 'fill')).toHaveLength(4)
    const labBody = paints.find(p => p.op === 'fill' && p.x === 300 && p.y === 200)!
    expect(ghosts.find(p => p.op === 'fill')!.color).toBe(labBody.color)
    const firstEdge = paints.findIndex(p => p.op === 'stroke' && p.radius === undefined)
    expect(paints.indexOf(ghosts[ghosts.length - 1])).toBeLessThan(firstEdge)
    const rings = paints.filter(p => p.width === SELECTION_WIDTH || p.dash === FOCUS_DASH)
    expect(rings.map(p => [p.x, p.y])).toEqual([[300, 200], [300, 200]])
  })

  it('draws a host-dimmed node and edge at the dim alpha, with the highlight and the search', () => {
    const nodes = [simNode('a', 0), simNode('b', 100)]
    const edges = [{ id: 'e', sourceId: 'a', targetId: 'b' }]
    const strokes = new Map([[edges[0], { ...NEUTRAL_STROKE, alpha: 1 }]])
    const alphas = (props: Partial<React.ComponentProps<typeof GraphCanvas>>) => {
      const { paints } = paintFrame({ nodes, edges, edgeStrokes: strokes, ...props })
      const at = (x: number) => paints.find(p => p.op === 'fill' && p.x === x)!.alpha
      return [at(200), at(300), paints.find(p => p.radius === undefined)!.alpha]
    }
    expect(alphas({})).toEqual([1, 1, 1])
    expect(alphas({ dimmedNodes: new Set(['a']), dimmedEdges: new Set(['e']) })).toEqual([0.2, 1, 0.2])
    // A host dim holds under a highlight of the same node and edge, and under a search matching it.
    expect(alphas({ dimmedNodes: new Set(['a']), dimmedEdges: new Set(['e']), highlightedNodes: new Set(['a', 'b']), highlightedEdges: new Set(['e']) })).toEqual([0.2, 1, 0.2])
    expect(alphas({ dimmedNodes: new Set(['a']), searchMatchIds: new Set(['a', 'b']) })).toEqual([0.2, 1, 1])
    // And the highlight and the search still dim what the host does not.
    expect(alphas({ highlightedNodes: new Set(['a']), highlightedEdges: new Set() })).toEqual([1, 0.2, 0.2])
  })

  it('draws a hovered dimmed edge at 1, and its marked band and comet at the dim alpha', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const nodes = [simNode('a', 0), simNode('b', 100)]
    const edges = [{ id: 'e', sourceId: 'a', targetId: 'b' }]
    const strokes = new Map([[edges[0], { ...NEUTRAL_STROKE, alpha: 0.7 }]])
    const paths = (props: Partial<React.ComponentProps<typeof GraphCanvas>>) =>
      paintFrame({ nodes, edges, edgeStrokes: strokes, dimmedEdges: new Set(['e']), ...props }).paints.filter(p => p.radius === undefined).map(p => p.alpha)
    expect(new Set(paths({ hoveredEdgeId: 'e' }))).toEqual(new Set([1]))
    const unmarked = paths({}), marked = paths({ markedEdges: new Set(['e']) })
    expect(marked.length).toBe(unmarked.length + 1)
    expect(new Set(marked)).toEqual(new Set([0.2]))
    const comets = paths({ comets: { current: [{ edgeId: 'e', direction: 'forward', at: 1000, intensity: 1 }] } })
    expect(comets.length).toBeGreaterThan(1)
    expect(Math.max(...comets)).toBe(0.2)
  })

  describe('a call', () => {
    // a at screen 200 calls b at screen 300.
    const nodes = [simNode('a', 0), simNode('b', 100)]
    const edges = [{ id: 'e', sourceId: 'a', targetId: 'b' }]
    const call = { id: 'c', edgeId: 'e', calledAt: 0 }
    const heads = (props: Partial<React.ComponentProps<typeof GraphCanvas>>) =>
      paintFrame({ nodes, edges, ...props }).paints.filter(p => (p.op === 'fill' || p.radius !== undefined) && p.y === 200 && p.x! > 200 && p.x! < 300)
    // A lone comet's strokes along its lane on a two-way edge, at `y`: its afterglow first, under its tail.
    const lane = (paints: Paint[], y: number) => {
      const [afterglow, ...tail] = paints.filter(p => p.line && p.line[1] === y)
      return { afterglow, tail }
    }

    it('crosses from the caller, and its result back from the callee', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000)
      const leaving = (direction: 'forward' | 'reverse') => heads({ comets: { current: [{ edgeId: 'e', direction, at: 1000, intensity: 1, call }] } })[0]!.x!
      expect(leaving('forward')).toBeLessThan(250)
      expect(leaving('reverse')).toBeGreaterThan(250)
    })

    it('runs a forward comet to the right of a two-way edge, a reverse one to its left with a hollow head, and one-way on the line', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000)
      const at = (direction: 'forward' | 'reverse', twoWay: boolean) => {
        const { paints } = paintFrame({ nodes, edges, twoWayEdges: new Set(twoWay ? ['e'] : []), comets: { current: [{ edgeId: 'e', direction, at: 1000, intensity: 1, call }] } })
        const head = (op: string) => paints.find(p => p.op === op && p.radius === 6 && p.x! > 200 && p.x! < 300)
        return { y: (head('fill') ?? head('stroke'))!.y, hollow: head('stroke') !== undefined && head('fill') === undefined }
      }
      expect(at('forward', true)).toEqual({ y: 203, hollow: false })
      expect(at('reverse', true)).toEqual({ y: 197, hollow: true })
      expect(at('forward', false).y).toBe(200)
      expect(at('reverse', false).y).toBe(200)
    })

    it.each([3, 6])('starts a size-%i reverse comet\'s tail behind its ring, so the head reads hollow', size => {
      vi.spyOn(performance, 'now').mockReturnValue(1000)
      const stroke = { color: { light: '#000000', dark: '#000000' }, size, tail: 60 }
      const edgeComets = new Map([[edges[0]!, { forward: stroke, reverse: stroke }]])
      const { paints } = paintFrame({ nodes, edges, edgeComets, twoWayEdges: new Set(['e']), comets: { current: [{ edgeId: 'e', direction: 'reverse', at: 600, intensity: 1, call }] } })
      const ring = paints.find(p => p.op === 'stroke' && p.radius === 2 * size && p.x! > 200 && p.x! < 300)!
      const { tail } = lane(paints, 197)
      expect(tail.length).toBeGreaterThan(0)
      // Each tail stroke, with its round caps, lies behind the ring: right of its trailing edge, as the comet moves left.
      for (const { line, width } of tail) expect(Math.min(line![0], line![2]) - width / 2).toBeGreaterThanOrEqual(ring.x! + ring.radius!)
    })

    it('caps a reverse comet\'s tail at 60 px, or at an eighth of a short edge', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000)
      const span = (far: number) => {
        const { paints } = paintFrame({
          nodes: [simNode('a', 0), simNode('b', far)], edges, twoWayEdges: new Set(['e']),
          comets: { current: [{ edgeId: 'e', direction: 'reverse', at: 600, intensity: 1, call }] },
        })
        const xs = lane(paints, 197).tail.flatMap(p => [p.line![0], p.line![2]])
        return Math.max(...xs) - Math.min(...xs)
      }
      expect(span(1000)).toBeCloseTo(60)
      expect(span(100)).toBeLessThan(100 / 8)
    })

    it('draws a styled forward and reverse comet at their own size and colour', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000)
      const style = (color: string, size: number) => ({ color: { light: color, dark: color }, size, tail: 20 })
      const edgeComets = new Map([[edges[0]!, { forward: style('#ff0000', 5), reverse: style('#0000ff', 4) }]])
      const draw = (direction: 'forward' | 'reverse') => {
        const { paints } = paintFrame({ nodes, edges, edgeComets, comets: { current: [{ edgeId: 'e', direction, at: 1000, intensity: 1, call }] } })
        const head = paints.find(p => p.radius !== undefined && p.x! > 200 && p.x! < 300)!
        return { op: head.op, radius: head.radius, color: head.color }
      }
      expect(draw('forward')).toEqual({ op: 'fill', radius: 10, color: '#ff0000' })
      expect(draw('reverse')).toEqual({ op: 'stroke', radius: 8, color: '#0000ff' })
    })

    it('waits against the callee\'s rim once its comet lands, still under reduced motion', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000)
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
      const [mark] = heads({ waitingCalls: [call] })
      expect(mark!.x).toBeGreaterThan(250)
      expect([mark!.radius, mark!.alpha]).toEqual([6, 1])
      // While its comet crosses, under a record the host rebuilt, no mark shows yet.
      expect(heads({ waitingCalls: [call], comets: { current: [{ edgeId: 'e', direction: 'forward', at: 1000, intensity: 1, call: { ...call } }] } })).toHaveLength(1)
    })

    it('ends its hover on the next drawn frame once it no longer waits under the pointer', () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(recordingCtx().ctx)
      vi.stubGlobal('ResizeObserver', class {
        constructor(private cb: (entries: unknown[]) => void) {}
        observe() { this.cb([{ contentRect: { width: 400, height: 400 } }]) }
        disconnect() {}
      })
      let frame: FrameRequestCallback | undefined
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frame = cb; return 1 })
      vi.stubGlobal('cancelAnimationFrame', () => {})
      const onHoverCall = vi.fn()
      const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }] })
      const props = (waitingCalls: Call[]) => ({
        nodes, edges, viewport: { x: 200, y: 200, scale: 1 }, nodeScale: DEFAULT_NODE_SCALE, theme: 'light',
        selectedNodeIds: new Set(), focusedNodeId: null, highlightedNodes: null, highlightedEdges: null, hoveredNodeId: null,
        hoveredEdgeId: null, flashNode: null, searchMatchIds: null, running: false, edgeStrokes: new Map(), edgeComets: new Map(), edgeOffsets: new Map(), edgeLabels: new Map(),
        undirectedEdges: new Set(), activeSection: null, glows: [], markedEdges: new Set(), dimmedNodes: new Set(), dimmedEdges: new Set(), comets: { current: [] }, clock: realClock,
        waitingCalls, twoWayEdges: new Set(), busyNodes: new Set(), bursts: { current: [] }, onHoverNode: () => {}, onHoverEdge: () => {}, onHoverCall,
      }) as unknown as React.ComponentProps<typeof GraphCanvas>
      const el = document.body.appendChild(document.createElement('div'))
      const root = createRoot(el)
      const render = (waitingCalls: Call[]) => act(() => root.render(React.createElement(TaxonomyContext.Provider, { value: taxonomy }, React.createElement(GraphCanvas, props(waitingCalls)))))
      render([call])
      const rim = 300 - engineOf(taxonomy).nodeStyleOf(nodes[1]!).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE) - 2 - 6
      act(() => { el.querySelector('canvas')!.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: rim, clientY: 200 })) })
      expect(onHoverCall).toHaveBeenLastCalledWith(expect.objectContaining({ call }))
      render([])
      act(() => frame!(0))
      expect(onHoverCall).toHaveBeenLastCalledWith(null)
      act(() => root.unmount())
    })

    it('leaves its edge an afterglow that fades once it lands', () => {
      const comets = { current: [{ edgeId: 'e', direction: 'forward' as const, at: 0, intensity: 1, call }] }
      const at = (now: number) => lane(paintFrame({ nodes, edges, twoWayEdges: new Set(['e']), clock: { now: () => now }, comets }).paints, 203)
      expect(at(COMET_MS / 2).afterglow!.alpha).toBe(0.3)
      const landed = at(COMET_MS + AFTERGLOW_MS / 2)
      expect([landed.afterglow!.alpha, landed.tail]).toEqual([0.15, []])
      expect(heads({ clock: { now: () => COMET_MS + AFTERGLOW_MS / 2 }, comets })).toEqual([])
    })

    it('marks its callee busy with one more ring, pulsing, and still under reduced motion', () => {
      const busy = (busyNodes: Set<string>, now = 0) => paintFrame({ nodes, edges, busyNodes, clock: { now: () => now } }).paints.filter(p => p.op === 'stroke' && p.x === 300)
      expect(busy(new Set(['b'])).length).toBe(busy(new Set()).length + 1)
      const alpha = (now: number) => busy(new Set(['b']), now).slice(-1)[0]!.alpha
      expect([alpha(0), alpha(600)]).toEqual([1, 0.5])
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
      expect(alpha(600)).toBe(1)
    })

    describe('that ended badly', () => {
      const r = engineOf(createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }] })).nodeStyleOf(nodes[1]!).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE)
      const failed: Mishap = { call, outcome: 'failed', end: 'callee', at: 0 }
      const lost: Mishap = { call, outcome: 'unreceived', end: 'caller', at: 0 }
      // What a burst begun at layer time 0 paints at `now`, over the rest of the frame; its rim.
      const burst = (mishap: Mishap, now: number) => {
        const x = mishap.end === 'callee' ? 300 - r - 2 : 200 + r + 2
        const drawn = paintFrame({ nodes, edges, clock: { now: () => now } }).paints.length
        const ours = paintFrame({ nodes, edges, clock: { now: () => now }, bursts: { current: [{ mishap, at: 0 }] } }).paints.slice(drawn)
        expect(ours.every(p => p.x === undefined || (p.x === x && p.y === 200))).toBe(true)
        return {
          x, flash: ours.find(p => p.op === 'fill' && p.radius !== undefined), rings: ours.filter(p => p.op === 'stroke' && p.radius! >= 10),
          shards: ours.filter(p => p.op === 'fill' && p.radius === undefined), glyph: ours.filter(p => p.op === 'stroke' && p.radius === undefined),
        }
      }

      it('shatters at the callee\'s rim from its first frame, the shards just breaking, and is gone after its fade', () => {
        const start = burst(failed, 0)
        expect([start.flash!.radius, start.flash!.alpha, start.shards.length]).toEqual([10, 0.45, 8])
        const later = burst(failed, BURST_MS / 2)
        expect(later.shards.length).toBe(8)
        expect(Math.max(...later.shards.map(s => Math.hypot(s.line![0] - later.x, s.line![1] - 200)))).toBeGreaterThan(Math.max(...start.shards.map(s => Math.hypot(s.line![0] - start.x, s.line![1] - 200))))
        expect(burst(failed, BURST_MS)).toEqual({ x: start.x, flash: undefined, rings: [], shards: [], glyph: [] })
      })

      it('ripples at the rim of the node a missed message failed to reach, its rings spreading', () => {
        expect(burst(lost, 0).rings.map(p => p.radius)).toEqual([10])
        const later = burst(lost, BURST_MS * 0.4).rings.map(p => p.radius!)
        expect(later.length).toBe(3)
        expect(later[0]).toBeGreaterThan(later[1]!)
        expect(burst(lost, BURST_MS).rings).toEqual([])
      })

      it('under reduced motion is a still flash, or a still ring, fading by opacity alone', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
        const [start, later] = [burst(failed, 0), burst(failed, BURST_MS / 2)]
        expect([start.shards, later.shards]).toEqual([[], []])
        expect(later.flash!.radius).toBe(start.flash!.radius)
        expect(later.flash!.alpha).toBeLessThan(start.flash!.alpha)
        const [ring, faded] = [burst(lost, 0).rings, burst(lost, BURST_MS / 2).rings]
        expect([ring.length, faded.length, faded[0]!.radius]).toEqual([1, 1, ring[0]!.radius])
        expect(faded[0]!.alpha).toBeLessThan(ring[0]!.alpha)
        expect(burst(lost, BURST_MS / 2).flash!.radius).toBe(start.flash!.radius)
      })

      it('shatters each failure in its own glyph', () => {
        const glyphs = (['failed', 'timedOut', 'cancelled'] as const).map(outcome => JSON.stringify(burst({ ...failed, outcome }, 0).glyph.map(p => p.line)))
        expect(new Set(glyphs).size).toBe(3)
      })

      it('sits on the callee\'s rim on the line between the centres where the bodies meet', () => {
        const near = [simNode('a', 0), simNode('b', 5)]
        const { paints } = paintFrame({ nodes: near, edges, clock: { now: () => 0 }, bursts: { current: [{ mishap: failed, at: 0 }] } })
        const flash = paints.filter(p => p.op === 'fill' && p.radius === 10)
        expect(flash.map(p => [p.x, p.y])).toEqual([[205 - r, 200]])
      })

      it('fans bursts that start together at one end of one edge along the rim, in the order their calls end', () => {
        const second: Mishap = { ...failed, call: { ...call, attempt: 2 }, at: 1 }
        const { paints } = paintFrame({ nodes, edges, clock: { now: () => 0 }, bursts: { current: [{ mishap: second, at: 0 }, { mishap: failed, at: 0 }] } })
        const flash = paints.filter(p => p.op === 'fill' && p.radius === 10)
        expect(flash.map(p => [p.x, p.y])).toEqual([[300 - r - 2, 190], [300 - r - 2, 210]])
      })

      it('draws each outcome in its own shape', () => {
        const shapes = (['failed', 'timedOut', 'cancelled', 'unreceived'] as const).map(outcome => {
          const ops: string[] = []
          const ctx = new Proxy({}, { get: (_t, k) => (...args: number[]) => { ops.push(`${String(k)}${args.length}`) } })
          traceOutcome(ctx as CanvasRenderingContext2D, outcome, 0, 0, 7)
          return ops.join(' ')
        })
        expect(new Set(shapes).size).toBe(4)
      })
    })
  })

  it('draws an edge label from a mid zoom', () => {
    const nodes = [simNode('a', 0), simNode('b', 100)]
    const edges = [{ id: 'e', sourceId: 'a', targetId: 'b' }]
    const edgeLabels = new Map([['e', { text: '7', stop: 0.5 }]])
    const label = (scale: number) => paintFrame({ nodes, edges, edgeLabels, viewport: { x: 200, y: 200, scale } }).texts.find(t => t.text === '7')
    expect(label(1)).toBeDefined()
    expect(label(0.5)).toBeUndefined()
  })

  it('starts a flash outside the node\'s rings', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    // Two copies of one entity, the first dashed, hovered and flashing.
    const { paints } = paintFrame({
      nodes: [simNode('a', 0, { copyKey: 'k', ring: 'dashed' }), simNode('b', 100, { copyKey: 'k' })],
      hoveredNodeId: 'a', flashNode: { id: 'a', at: 1000 },
    })

    const halo = paints.find(p => p.op === 'stroke' && p.alpha === 0.55 && p.x === 200)!
    const flash = paints.find(p => p.op === 'stroke' && p.width === 3)!
    expect(flash.radius! - flash.width / 2).toBeGreaterThan(halo.radius! + halo.width / 2)
  })

  it('draws a node\'s icon in the glyph of the colour that fills it', () => {
    const pale = { light: { fill: '#eee', border: '#999', glyph: '#111' }, dark: { fill: '#111', border: '#000' } }
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', values: [{ id: 'svc', icon: '*', color: pale }] },
      { id: 'team', label: 'team', values: [{ id: 'red', color: { light: { fill: '#c00', border: '#800' }, dark: pale.dark } }] },
    ] })
    const nodes = [simNode('n', 0, { values: { kind: 'svc', team: 'red' } })]
    const glyph = (axis?: string) => paintFrame({ nodes }, taxonomy, fillOf(axis ? { axis } : undefined, { nodes, edges: [] }, taxonomy)).texts.find(t => t.text === '*')!.color
    expect([glyph(), glyph('team')]).toEqual(['#111', 'white'])
  })
})
