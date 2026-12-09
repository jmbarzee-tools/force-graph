// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GraphCanvas } from './GraphCanvas'
import { TaxonomyContext } from './graph-view/useTaxonomy'
import { createTaxonomy, engineOf } from '../graph/taxonomy'
import { DEFAULT_NODE_SCALE, nodeSizeMul } from '../graph/node-scale'
import type { SimNode } from '../graph/simulation'
import { COMET_MS } from '../graph/comets'
import { BURST_MS } from '../graph/outcomes'
import { LayerClock } from './graph-view/layerClock'

// One node at world (0, 0), drawn at screen (100, 100); (300, 300) is empty.
const node: SimNode = { id: 'a', name: 'a', values: {}, x: 0, y: 0, vx: 0, vy: 0, pinned: false }
const viewport = { x: 100, y: 100, scale: 1 }

const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }] })
let root: Root
let canvas: HTMLCanvasElement
let props: Record<string, ReturnType<typeof vi.fn>>

const render = (extra: Record<string, unknown> = {}) => act(async () => root.render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
  React.createElement(GraphCanvas, {
    ...props, nodes: [node], edges: [], viewport, nodeScale: DEFAULT_NODE_SCALE,
    selectedNodeIds: new Set(), highlightedNodes: null, highlightedEdges: null, hoveredNodeId: null, hoveredEdgeId: null,
    focusedNodeId: null, flashNode: null, searchMatchIds: null, running: false, edgeStrokes: new Map(), edgeComets: new Map(), edgeOffsets: new Map(), edgeLabels: new Map(),
    undirectedEdges: new Set(), activeSection: null, activePushBucket: null, activeGravityBucket: null, activePullEdge: null,
    glows: [], markedEdges: new Set(), dimmedNodes: new Set(), dimmedEdges: new Set(),
    comets: { current: [] }, clock: new LayerClock(), waitingCalls: [], twoWayEdges: new Set(), busyNodes: new Set(), bursts: { current: [] },
    // No forceParams, resolved, overlay or theme: only the draw loop reads
    // them, and a canvas with no context never runs it.
    ...extra,
  } as unknown as React.ComponentProps<typeof GraphCanvas>))))

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  HTMLCanvasElement.prototype.getContext = () => null
  HTMLCanvasElement.prototype.setPointerCapture = () => {}
  HTMLCanvasElement.prototype.releasePointerCapture = () => {}
  props = Object.fromEntries(['onViewportChange', 'onNodeDragStart', 'onNodeDragMove', 'onNodeDragEnd', 'onDoubleClickNode',
    'onFitView', 'onHoverNode', 'onSelectNode', 'onLassoSelect', 'onHoverEdge', 'onHoverCall', 'onClickCall'].map(name => [name, vi.fn()]))
  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await render()
  canvas = el.querySelector('canvas')!
})
afterEach(() => {
  vi.restoreAllMocks()
  return act(() => root.unmount())
})

const fire = (type: string, x: number, y: number, ctrlKey = false) =>
  act(async () => { canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ctrlKey })) })
async function drag(ctrlKey: boolean, ...path: [number, number][]) {
  await fire('pointerdown', ...path[0]!, ctrlKey)
  for (const at of path.slice(1)) await fire('pointermove', ...at, ctrlKey)
  await fire('pointerup', ...path[path.length - 1]!, ctrlKey)
}

it('lassoes on a Ctrl+drag over the background, and leaves the viewport be', async () => {
  await drag(true, [50, 50], [150, 50], [150, 150], [50, 150])
  expect(props.onLassoSelect).toHaveBeenCalledWith(['a'])
  expect(props.onViewportChange).not.toHaveBeenCalled()
})

it('pans on a plain drag', async () => {
  await drag(false, [300, 300], [320, 300])
  expect(props.onViewportChange).toHaveBeenCalled()
  expect(props.onLassoSelect).not.toHaveBeenCalled()
})

it('drags a node on a Ctrl+drag that starts on it', async () => {
  await drag(true, [100, 100], [140, 100])
  expect(props.onNodeDragStart).toHaveBeenCalledWith('a', 0, 0)
  expect(props.onNodeDragEnd).toHaveBeenCalled()
  expect(props.onLassoSelect).not.toHaveBeenCalled()
})

it('selects nothing when a lasso or a node drag is cancelled', async () => {
  await fire('pointerdown', 50, 50, true)
  for (const [x, y] of [[150, 50], [150, 150], [50, 150]] as const) await fire('pointermove', x, y, true)
  await fire('pointercancel', 50, 150, true)
  await fire('pointerup', 50, 150, true)
  await fire('pointerdown', 100, 100)
  await fire('pointercancel', 100, 100)
  await fire('pointerup', 100, 100)
  expect(props.onLassoSelect).not.toHaveBeenCalled()
  expect(props.onSelectNode).not.toHaveBeenCalled()
  expect(props.onNodeDragEnd).toHaveBeenCalledTimes(1)
})

it('hovers and clicks a waiting call\'s comet before the edge it sits on', async () => {
  // a at screen (100, 100) calls b at (300, 100); the call waits against b's rim.
  const b: SimNode = { ...node, id: 'b', x: 200 }
  const edge = { id: 'e', sourceId: 'a', targetId: 'b' }
  const call = { id: 'c', edgeId: 'e', calledAt: 0 }
  await render({ nodes: [node, b], edges: [edge], waitingCalls: [call] })
  const r = engineOf(taxonomy).nodeStyleOf(b).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE)
  const rim = 300 - r - 2 - 6
  await fire('pointermove', rim, 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith(expect.objectContaining({ call }))
  expect(props.onHoverEdge).toHaveBeenLastCalledWith(null)
  await fire('pointermove', 200, 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith(null)
  expect(props.onHoverEdge).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'e' }))
  await fire('pointerdown', rim, 100)
  await fire('pointerup', rim, 100)
  expect(props.onClickCall).toHaveBeenCalledWith(call)
  expect(props.onSelectNode).not.toHaveBeenCalled()
})

it('hovers and clicks a shatter at its callee\'s rim, naming its outcome, while it shows', async () => {
  const b: SimNode = { ...node, id: 'b', x: 200 }
  const call = { id: 'c', edgeId: 'e', calledAt: 0 }
  const bursts = { current: [{ mishap: { call, outcome: 'timedOut' as const, end: 'callee' as const, at: 0 }, at: 0 }] }
  const rim = 300 - engineOf(taxonomy).nodeStyleOf(b).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE) - 2
  // A clock that never runs: the layer is frozen.
  await render({ nodes: [node, b], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }], bursts })
  await fire('pointermove', rim, 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith({ call, outcome: 'timedOut', x: rim, y: 100 })
  await fire('pointerdown', rim, 100)
  await fire('pointerup', rim, 100)
  expect(props.onClickCall).toHaveBeenCalledWith(call)
  await render({ nodes: [node, b], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }], bursts, clock: { now: () => BURST_MS } })
  await fire('pointermove', rim, 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith(null)
})

it('hovers and clicks a ripple before the node it overlaps', async () => {
  // A result that landed on nothing ripples at a's rim, within a's reach.
  const r = engineOf(taxonomy).nodeStyleOf(node).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE)
  const b: SimNode = { ...node, id: 'b', x: 200 }
  const call = { id: 'c', edgeId: 'e', calledAt: 0 }
  const bursts = { current: [{ mishap: { call, outcome: 'unreceived' as const, end: 'caller' as const, at: 0 }, at: 0 }] }
  await render({ nodes: [node, b], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }], bursts })
  await fire('pointermove', 100 + r - 2, 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith({ call, outcome: 'unreceived', x: 100 + r + 2, y: 100 })
  expect(props.onHoverNode).toHaveBeenLastCalledWith(null)
  await fire('pointerdown', 100 + r - 2, 100)
  await fire('pointerup', 100 + r - 2, 100)
  expect(props.onClickCall).toHaveBeenCalledWith(call)
  expect(props.onSelectNode).not.toHaveBeenCalled()
  expect(props.onNodeDragStart).not.toHaveBeenCalled()
})

it('hovers and clicks a node over a comet crossing from it', async () => {
  // A comet just leaving a's rim, inside a's reach.
  const b: SimNode = { ...node, id: 'b', x: 200 }
  const call = { id: 'c', edgeId: 'e', calledAt: 0 }
  await render({ nodes: [node, b], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }], comets: { current: [{ edgeId: 'e', direction: 'forward', at: 0, intensity: 1, call }] } })
  const r = engineOf(taxonomy).nodeStyleOf(node).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE)
  await fire('pointermove', 100 + r, 100)
  expect(props.onHoverNode).toHaveBeenLastCalledWith('a')
  expect(props.onHoverCall).toHaveBeenLastCalledWith(null)
  await fire('pointerdown', 100 + r, 100)
  await fire('pointerup', 100 + r, 100)
  expect(props.onSelectNode).toHaveBeenCalledWith('a', false)
  expect(props.onClickCall).not.toHaveBeenCalled()
})

it('holds a comet paused mid-edge where it is, hits it there a second later, and resumes it from there', async () => {
  const real = vi.spyOn(performance, 'now').mockReturnValue(0)
  const clock = new LayerClock()
  clock.runUntil(Infinity)
  const b: SimNode = { ...node, id: 'b', x: 200 }
  const call = { id: 'c', edgeId: 'e', calledAt: 0 }
  await render({ nodes: [node, b], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }], clock, comets: { current: [{ edgeId: 'e', direction: 'forward', at: 0, intensity: 1, call }] } })
  // The comet runs from a's rim to 2 px short of b's, a at screen (100, 100) and b at (300, 100).
  const r = engineOf(taxonomy).nodeStyleOf(node).size.r * nodeSizeMul(1, DEFAULT_NODE_SCALE)
  const x = (progress: number) => 100 + r + progress * (198 - 2 * r)
  const hit = (progress: number) => expect.objectContaining({ call, x: expect.closeTo(x(progress)), y: 100 })

  real.mockReturnValue(COMET_MS / 2)
  clock.runUntil(clock.now())
  real.mockReturnValue(COMET_MS / 2 + 1000)
  await fire('pointermove', x(0.5), 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith(hit(0.5))
  await fire('pointerdown', x(0.5), 100)
  await fire('pointerup', x(0.5), 100)
  expect(props.onClickCall).toHaveBeenCalledWith(call)

  clock.runUntil(Infinity)
  real.mockReturnValue(COMET_MS / 2 + 1000 + COMET_MS / 4)
  await fire('pointermove', x(0.75), 100)
  expect(props.onHoverCall).toHaveBeenLastCalledWith(hit(0.75))
})

it('keeps the context menu shut on Ctrl+click only', () => {
  const menu = (ctrlKey: boolean) => !canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ctrlKey }))
  expect(menu(true)).toBe(true)
  expect(menu(false)).toBe(false)
})
