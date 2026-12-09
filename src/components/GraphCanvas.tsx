// Canvas-based graph renderer with mouse interaction.

import { copyKeyOf, isContainment } from '../graph/model'
import React from 'react'
import type { Call, CallOutcome, GraphEdge } from '../graph/model'
import type { ForceParams, SimNode } from '../graph/simulation'
import { bucketOf } from '../graph/forces'
import type { BandOverlay } from '../graph/forces'
import type { ResolvedPhysics } from '../graph/forces'
import { chargeFor, coreRadiusFor, springFor } from '../graph/simulation'
import type { Viewport } from '../graph/viewport'
import { screenToWorld, worldToScreen } from '../graph/viewport'
import { nodeSizeMul, type NodeScaleParams } from '../graph/node-scale'
import type { Taxonomy } from '../graph/taxonomy'
import { engineOf } from '../graph/taxonomy'
import type { Glow } from '../graph/glow'
import { hueFor, pairFor } from '../graph/coloring'
import type { Fill, ResolvedColoring } from '../graph/coloring'
import { useTaxonomy } from './graph-view/useTaxonomy'
import type { EdgeLabel } from './graph-view/edgeLabels'
import { useFill } from './graph-view/useFill'
import { useLatest } from './graph-view/useControllable'
import { usePalette } from './graph-view/usePalette'
import type { Palette } from './graph-view/usePalette'
import { listenWheelZoom } from './graph-view/wheelZoom'
import { lassoed, type Point } from './graph-view/lasso'
import type { EdgeStroke, Theme } from '../graph/scheme'
import { COMET_SIZE, NEUTRAL_STROKE, defaultComets } from '../graph/shapes'
import type { EdgeComets } from '../graph/shapes'
import { afterglowOf, carrying, crossing, layerStep, progressOf } from '../graph/comets'
import { burstAgeOf, liveBursts } from '../graph/outcomes'
import type { Burst } from '../graph/outcomes'
import type { Comet, Direction } from '../graph/comets'
import { reducedMotion } from './graph-view/motion'
import type { LayerClock } from './graph-view/layerClock'
import { glyphOf, withAlpha } from '../graph/scheme'
import type { ForceSection } from './GraphControlPanel'
import type { GravityHover } from './GravityControls'

const DIM_ALPHA = 0.2
// A gentler dim floor used while the glow is active. The glow already pulls
// the eye to the glowing nodes, so the full 0.2 dim on the rest makes them
// illegible — a softer fade keeps the unlit context readable without losing
// the hover/search focus effect when no glow is shown.
const DIM_ALPHA_GLOW = 0.5

// The glow (drawn behind everything). A member's halo extends GLOW_PAD screen
// px beyond its node body so adjacent members' halos overlap and fuse.
const GLOW_PAD = 16
const GLOW_CENTER_ALPHA = 0.42
const GLOW_EDGE_ALPHA = 0.16
const GLOW_EDGE_WIDTH = 9
// A focused glow (strength > 1 — node hover/select or modal hover) doesn't just
// brighten, it SWELLS: its halo radius and corridor width grow so the glow lifts
// out of a field of faint ones. This is the fraction of the strength boost applied
// to size (0 = brighten only, 1 = size grows in lockstep with alpha).
const GLOW_FOCUS_SWELL = 0.6
// A value's `weight` (0..1) swells its glow too, up to doubling it at 1;
// brightness stays the strength's alone.
function glowSwell(g: Glow): number {
  return (1 + Math.max(0, g.strength - 1) * GLOW_FOCUS_SWELL) * (1 + Math.min(1, Math.max(0, g.weight ?? 0)))
}

// A marked edge's band, behind its own stroke so the edge keeps its type's
// colour and dash: dashed in the label ink, the one colour no glow hue takes.
const MARK_DASH = [6, 4]
const MARK_WIDTH = 6
const MARK_ALPHA = 0.55

const LABEL_FONT_PX = 11
// Slight translucency on node labels so they don't read as the only bright
// text on the dark canvas and edges remain visible through them.
const LABEL_ALPHA = 0.78

// Label truncation: names up to LABEL_MAX_CHARS are shown in full; anything
// longer is shortened to LABEL_TRUNC_CHARS characters plus an ellipsis (so a
// truncated label always shows at least LABEL_TRUNC_CHARS characters).
const LABEL_MAX_CHARS = 15
const LABEL_TRUNC_CHARS = 12
function labelText(name: string): string {
  return name.length > LABEL_MAX_CHARS ? name.slice(0, LABEL_TRUNC_CHARS) + '\u2026' : name
}

// The font labels and badges draw in, at a given pixel size. Semibold (600)
// so they read against the canvas background and over edges without needing a
// halo/outline.
function textFont(px: number, family: string): string {
  return `600 ${px.toFixed(1)}px ${family}`
}

// Badges: a host's short texts drawn as a row of chips above the node, as
// given — a cardinality, a tag, a count. A node with none draws without the
// row.
const BADGE_FONT_PX = 9
const BADGE_PAD_X = 4          // horizontal text padding inside a chip
const BADGE_PAD_Y = 2          // vertical text padding inside a chip
const BADGE_GAP = 3            // gap between adjacent chips
const BADGE_NODE_GAP = 4       // gap between the node's top edge and the chip row
// Rounded-rect path helper (arcTo keeps it compatible without relying on
// CanvasRenderingContext2D.roundRect being present).
function roundRectPath(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}
// Total extra screen height a node's badge row occupies above the body at the
// given size multiplier, or 0 when there is none. Used both to place the chip
// row and to grow the hit radius so the badges are part of the node's
// clickable target.
function badgeExtent(node: { badges?: readonly string[] }, mul: number): number {
  if (!node.badges || node.badges.length === 0) return 0
  const chipH = BADGE_FONT_PX * mul + BADGE_PAD_Y * 2 * mul
  return BADGE_NODE_GAP * mul + chipH
}


// What an edge draws as when the view's stroke map has no entry for it — a
// state the view does not produce (the map is built from the same edge array
// this canvas is given), kept quiet because this runs in the draw loop.

const ARROWHEAD_SIZE = 8
const EDGE_HIT_PX = 4
const CULL_MARGIN = 100
const FLASH_MS = 600
const COMET_TAIL = 0.25
const COMET_STEPS = 10
const WAIT_R = 6
/** How far, in pixels, a comet on a two-way edge runs from the edge's line. */
const LANE_PX = 3
const PULSE_MS = 1200
const AFTERGLOW_ALPHA = 0.3
const COMET_HIT_PX = 8
// A burst: its flash's radius, and how far its shards and ripples reach past it.
const BURST_R = 10
const SHARDS = 8
const SHARD_REACH = 28
const RIPPLES = 3
const RIPPLE_REACH = 32

const LABEL_ELIDE_SCALE = 0.25    // hide name labels below this scale (except hovered/selected)
const EDGE_LABEL_SCALE = 0.6      // hide edge labels below this scale: they would run into one another and the nodes
const EDGE_LABEL_PX = 9
const EDGE_LABEL_PAD = 3
const EDGE_LABEL_CHIP_ALPHA = 0.9

// A node's rings stack outward, each RING_GAP screen px clear of the one inside it.
const RING_GAP = 2
const RING_WIDTH = 2
export const SELECTION_WIDTH = 2.5
const NO_DASH: number[] = []
const DATA_DASH = [3, 3]
export const FOCUS_DASH = [2, 2]
const BUSY_SWEEP = Math.PI * 1.5

/** Strokes a ring `RING_GAP` outside `edge`, clockwise from the top through `sweep` radians, and answers its outer edge, where the next ring starts. */
export function drawRing(
  ctx: CanvasRenderingContext2D, x: number, y: number, edge: number,
  width: number, color: string, dash: number[], alpha: number, sweep = Math.PI * 2,
): number {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.arc(x, y, edge + RING_GAP + width / 2, -Math.PI / 2, sweep - Math.PI / 2)
  ctx.stroke()
  return edge + RING_GAP + width
}

// A stacked node's ghost k sits k·GHOST_STEP·r up and right of it, at GHOST_ALPHA[k − 1] of its alpha.
const GHOST_STEP = 0.2
const GHOST_ALPHA = [0.5, 0.25]

/** Paints a stacked node's ghosts, back first. */
export function drawGhosts(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number,
  fill: string, border: string, lineWidth: number, alpha: number,
): void {
  ctx.fillStyle = fill
  ctx.strokeStyle = border
  ctx.lineWidth = lineWidth
  for (let k = GHOST_ALPHA.length; k > 0; k--) {
    const o = k * GHOST_STEP * r
    ctx.globalAlpha = GHOST_ALPHA[k - 1] * alpha
    ctx.beginPath()
    ctx.arc(x + o, y - o, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

interface GraphCanvasProps {
  nodes: SimNode[]
  edges: GraphEdge[]
  viewport: Viewport
  onViewportChange: (vp: Viewport) => void
  onNodeDragStart: (id: string, wx: number, wy: number) => void
  onNodeDragMove: (wx: number, wy: number) => void
  onNodeDragEnd: () => void
  onDoubleClickNode: (id: string) => void
  // Frame every visible node (a double-click on the background).
  onFitView: () => void
  onHoverNode: (id: string | null) => void
  /** A click: on a node, `additive` (Ctrl/Meta) toggling it; on the background, null. */
  onSelectNode: (id: string | null, additive: boolean) => void
  /** A Ctrl/Meta+drag from the background released: the nodes it encloses. */
  onLassoSelect: (ids: string[]) => void
  highlightedNodes: Set<string> | null
  highlightedEdges: Set<string> | null
  hoveredNodeId: string | null
  hoveredEdgeId: string | null
  onHoverEdge: (hover: EdgeHover | null) => void
  selectedNodeIds: ReadonlySet<string>
  focusedNodeId: string | null
  /** Flashes `id` for `FLASH_MS` from `at`, a `performance.now()` time. */
  flashNode: { id: string; at: number } | null
  searchMatchIds: ReadonlySet<string> | null
  running: boolean
  forceParams: ForceParams
  /** Dense per-bucket tables for the overlays — resolved once by the view, not per draw. */
  resolved: ResolvedPhysics
  /** The band overlay as data — stripes per axis, rings — computed by the view in the forces' frame. */
  overlay: BandOverlay
  /** The theme the pane draws in, and every visible edge's stroke, resolved once by the view. */
  theme: Theme
  edgeStrokes: ReadonlyMap<GraphEdge, EdgeStroke>
  /** Every visible edge's comet styles, resolved once by the view. */
  edgeComets: ReadonlyMap<GraphEdge, EdgeComets>
  /** Lane offsets in screen pixels for edges that share a pair of endpoints, by edge id; absent means on the line. */
  edgeOffsets: ReadonlyMap<string, number>
  edgeLabels: ReadonlyMap<string, EdgeLabel>
  undirectedEdges: ReadonlySet<string>
  activeSection: ForceSection
  activePushBucket: string | null
  activeGravityBucket: GravityHover | null
  activePullEdge: string | null
  nodeScale: NodeScaleParams
  /** The comets in flight, which the view sends as the playhead moves; the canvas draws and lands them. */
  comets: React.MutableRefObject<Comet[]>
  clock: Pick<LayerClock, 'now'>
  /** The calls waiting at their callee's rim at the playhead, each on a visible edge. */
  waitingCalls: readonly Call[]
  /** The edges with traffic both ways, whose comets run in lanes. */
  twoWayEdges: ReadonlySet<string>
  /** The nodes busy with a call at the playhead, by id. */
  busyNodes: ReadonlySet<string>
  /** The bursts of the calls that ended badly, which the view sends as the playhead moves; the canvas draws and fades them. */
  bursts: React.MutableRefObject<Burst[]>
  /** The call whose comet or burst is under the pointer, or null. */
  onHoverCall: (hit: CallHit | BurstHit | null) => void
  /** A click on a call's comet or burst. */
  onClickCall: (call: Call) => void
  // The glow layer (drawn behind everything). Empty = no overlay.
  glows: Glow[]
  /** The ring colouring; null rings only the nodes marked `ring: 'dashed'`, in their fill. */
  ring: ResolvedColoring | null
  /** The visible edges drawn with a marking band, by id. */
  markedEdges: ReadonlySet<string>
  /** The nodes the host dims, by id, at the alpha the highlight and the search dim to. */
  dimmedNodes: ReadonlySet<string>
  /** The visible edges the host dims, by id, likewise. */
  dimmedEdges: ReadonlySet<string>
}

/**
 * Shift a segment sideways into its lane: parallel edges between one pair of
 * nodes would otherwise draw on top of each other and read as one. The
 * perpendicular is taken in a fixed orientation of the pair (lower id first),
 * so the two directions of a pair take distinct lanes rather than the same
 * one mirrored.
 */
function laneOffset(
  edge: GraphEdge, offset: number, sx: number, sy: number, tx: number, ty: number,
): [number, number, number, number] {
  if (!offset) return [sx, sy, tx, ty]
  const forward = edge.sourceId < edge.targetId
  const dx = forward ? tx - sx : sx - tx
  const dy = forward ? ty - sy : sy - ty
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * offset
  const ny = (dx / len) * offset
  return [sx + nx, sy + ny, tx + nx, ty + ny]
}

/** An edge's stroke on screen, source to target, in its lane. */
function segmentOf(
  edge: GraphEdge, src: Point, tgt: Point, vp: Viewport, offsets: ReadonlyMap<string, number>,
): [number, number, number, number] {
  const [sx, sy] = worldToScreen(vp, src.x, src.y)
  const [tx, ty] = worldToScreen(vp, tgt.x, tgt.y)
  return laneOffset(edge, offsets.get(edge.id) ?? 0, sx, sy, tx, ty)
}

/** The edge under the pointer, and the screen point where the pointer is on it. */
export interface EdgeHover { id: string; x: number; y: number }

/** The drawn edge whose stroke passes within `EDGE_HIT_PX` of a screen point, the nearest when several do; one stroked at alpha 0 is not drawn. */
export function edgeAt(
  px: number, py: number, edges: readonly GraphEdge[], nodeMap: ReadonlyMap<string, Point>,
  vp: Viewport, offsets: ReadonlyMap<string, number>, strokes: ReadonlyMap<GraphEdge, EdgeStroke>,
): GraphEdge | null {
  let hit: GraphEdge | null = null
  let nearest = EDGE_HIT_PX
  for (const edge of edges) {
    if (strokes.get(edge)?.alpha === 0) continue
    const src = nodeMap.get(edge.sourceId)
    const tgt = nodeMap.get(edge.targetId)
    if (!src || !tgt) continue
    const [ax, ay, bx, by] = segmentOf(edge, src, tgt, vp, offsets)
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
    const d = Math.hypot(px - ax - t * dx, py - ay - t * dy)
    if (d <= nearest) { hit = edge; nearest = d }
  }
  return hit
}

/** A comet's track on screen, rim to rim in its edge's lane; null where the bodies meet. */
function cometTrack(edge: GraphEdge, direction: Direction, d: DrawData): { x: number; y: number; ux: number; uy: number; length: number } | null {
  const src = d.nodeMap.get(edge.sourceId)
  const tgt = d.nodeMap.get(edge.targetId)
  if (!src || !tgt) return null
  let [sx, sy, tx, ty] = segmentOf(edge, src, tgt, d.viewport, d.edgeOffsets)
  // On a two-way edge: forward to the right of the edge's direction, reverse to its left.
  const lane = !d.twoWayEdges.has(edge.id) ? 0 : direction === 'forward' ? LANE_PX : -LANE_PX
  if (lane) {
    // To the right of the edge's direction, in screen pixels (y down).
    const n = Math.hypot(tx - sx, ty - sy) || 1
    const ox = (-(ty - sy) / n) * lane, oy = ((tx - sx) / n) * lane
    sx += ox; sy += oy; tx += ox; ty += oy
  }
  const mul = nodeSizeMul(d.viewport.scale, d.nodeScale)
  const rs = engineOf(d.taxonomy).nodeStyleOf(src).size.r * mul
  const rt = engineOf(d.taxonomy).nodeStyleOf(tgt).size.r * mul
  const [ax, ay, ar, bx, by, br] = direction === 'forward' ? [sx, sy, rs, tx, ty, rt] : [tx, ty, rt, sx, sy, rs]
  const len = Math.hypot(bx - ax, by - ay)
  const length = len - ar - (br + 2)
  if (length <= 0) return null
  const ux = (bx - ax) / len, uy = (by - ay) / len
  return { x: ax + ux * ar, y: ay + uy * ar, ux, uy, length }
}

/** A call on screen. */
export interface CallHit {
  readonly call: Call
  readonly x: number
  readonly y: number
}

/** A call's burst on screen, and its outcome. */
export interface BurstHit extends CallHit {
  readonly outcome: CallOutcome
}

/** Where each waiting call's comet sits: `WAIT_R` short of its callee's rim, once the comet carrying it there has landed. */
function waitingMarks(d: DrawData): CallHit[] {
  const now = d.clock.now()
  return d.waitingCalls.flatMap(call => {
    const edge = d.edgeById.get(call.edgeId)
    const track = edge && carrying(d.comets.current, call, 'forward', now).length === 0 && cometTrack(edge, 'forward', d)
    if (!track) return []
    const at = Math.max(0, track.length - WAIT_R)
    return [{ call, x: track.x + track.ux * at, y: track.y + track.uy * at }]
  })
}

/** Where `edge` meets the rim of the node at its `end`, and its direction there: where a comet lands, else, the bodies meeting, on the line between the centres. */
function rimOf(edge: GraphEdge, end: 'caller' | 'callee', d: DrawData): (Point & { ux: number; uy: number }) | null {
  const track = cometTrack(edge, end === 'callee' ? 'forward' : 'reverse', d)
  if (track) return { x: track.x + track.ux * track.length, y: track.y + track.uy * track.length, ux: track.ux, uy: track.uy }
  const src = d.nodeMap.get(edge.sourceId)
  const tgt = d.nodeMap.get(edge.targetId)
  if (!src || !tgt) return null
  const [from, to] = end === 'callee' ? [src, tgt] : [tgt, src]
  const [ax, ay] = worldToScreen(d.viewport, from.x, from.y)
  const [bx, by] = worldToScreen(d.viewport, to.x, to.y)
  const len = Math.hypot(bx - ax, by - ay) || 1
  const ux = (bx - ax) / len, uy = (by - ay) / len
  const r = engineOf(d.taxonomy).nodeStyleOf(to).size.r * nodeSizeMul(d.viewport.scale, d.nodeScale)
  return { x: bx - ux * r, y: by - uy * r, ux, uy }
}

/** Each burst showing, and how far through its fade it is: SPEC › Playback › Outcomes gives where it sits and the fan. */
function burstsShowing(d: DrawData): { hit: BurstHit; age: number }[] {
  const now = d.clock.now()
  const fans = new Map<string, Burst[]>()
  for (const burst of d.bursts.current) {
    if (burstAgeOf(burst, now) === null) continue
    const key = JSON.stringify([burst.mishap.call.edgeId, burst.mishap.end, burst.at])
    fans.set(key, [...(fans.get(key) ?? []), burst])
  }
  return [...fans.values()].flatMap(fan => {
    fan.sort((a, b) => a.mishap.at - b.mishap.at || (a.mishap.call.attempt ?? 0) - (b.mishap.call.attempt ?? 0))
    return fan.flatMap((burst, i) => {
      const { call, outcome, end } = burst.mishap
      const edge = d.edgeById.get(call.edgeId)
      const rim = edge && rimOf(edge, end, d)
      if (!rim) return []
      const side = (i - (fan.length - 1) / 2) * 2 * BURST_R
      return [{ hit: { call, outcome, x: rim.x - rim.uy * side, y: rim.y + rim.ux * side }, age: burstAgeOf(burst, now)! }]
    })
  })
}

/** The hit within `COMET_HIT_PX` of a screen point: the nearest. */
function nearestHit<T extends CallHit>(px: number, py: number, hits: readonly T[]): T | null {
  let hit: T | null = null
  let nearest = COMET_HIT_PX
  for (const candidate of hits) {
    const dist = Math.hypot(px - candidate.x, py - candidate.y)
    if (dist <= nearest) { hit = candidate; nearest = dist }
  }
  return hit
}

/** The call held still at a screen point, a waiting comet or a showing burst, which is hit before any node. */
function restingCallAt(px: number, py: number, d: DrawData): CallHit | BurstHit | null {
  return nearestHit<CallHit | BurstHit>(px, py, [...waitingMarks(d), ...burstsShowing(d).map(b => b.hit)])
}

/** The call whose comet is crossing at a screen point. */
function cometAt(px: number, py: number, d: DrawData): CallHit | null {
  const now = d.clock.now()
  return nearestHit(px, py, d.comets.current.flatMap(comet => {
    const edge = d.edgeById.get(comet.edgeId)
    const track = comet.call && crossing(comet, now) && edge && cometTrack(edge, comet.direction, d)
    if (!track) return []
    const head = track.length * progressOf(comet, now)
    return [{ call: comet.call!, x: track.x + track.ux * head, y: track.y + track.uy * head }]
  }))
}

/** Traces an outcome's glyph within radius `r` of (x, y): a cross, an hourglass, a bar, a slashed circle. */
export function traceOutcome(ctx: CanvasRenderingContext2D, outcome: CallOutcome, x: number, y: number, r: number): void {
  const a = r * 0.6
  ctx.beginPath()
  if (outcome === 'failed') {
    ctx.moveTo(x - a, y - a); ctx.lineTo(x + a, y + a)
    ctx.moveTo(x + a, y - a); ctx.lineTo(x - a, y + a)
  } else if (outcome === 'timedOut') {
    ctx.moveTo(x - a, y - a); ctx.lineTo(x + a, y - a); ctx.lineTo(x - a, y + a); ctx.lineTo(x + a, y + a); ctx.closePath()
  } else if (outcome === 'cancelled') {
    ctx.moveTo(x - a, y); ctx.lineTo(x + a, y)
  } else {
    const s = a * Math.SQRT1_2
    ctx.arc(x, y, a, 0, Math.PI * 2)
    ctx.moveTo(x - s, y + s); ctx.lineTo(x + s, y - s)
  }
}

/** Draws a burst `age` through its fade: SPEC › Playback › Outcomes gives the shatter and the ripple; `still` is the reduced-motion form. */
function drawBurst(
  ctx: CanvasRenderingContext2D, outcome: CallOutcome, x: number, y: number, age: number,
  color: string, halo: string, alpha: number, still: boolean,
): void {
  const fade = alpha * (1 - age * age)
  const spread = still ? 0 : 1 - (1 - age) ** 3
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.globalAlpha = 0.45 * (still ? fade : alpha * Math.max(0, 1 - 4 * age))
  ctx.beginPath()
  ctx.arc(x, y, BURST_R * (1 + spread), 0, Math.PI * 2)
  ctx.fill()
  if (outcome === 'unreceived') {
    ctx.lineWidth = 2
    for (let k = 0; k < (still ? 1 : RIPPLES); k++) {
      const t = (age - 0.15 * k) / 0.6
      if (!still && (t < 0 || t >= 1)) continue
      ctx.globalAlpha = still ? fade : fade * (1 - t)
      ctx.beginPath()
      ctx.arc(x, y, BURST_R + (still ? 4 : RIPPLE_REACH * (1 - (1 - t) ** 2)), 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (!still) {
    ctx.globalAlpha = fade
    for (let i = 0; i < SHARDS; i++) {
      const angle = (2 * Math.PI * i) / SHARDS + 0.4 * Math.sin(i * 2.4)
      const turn = angle + (i % 2 ? 1 : -1) * 1.5 * spread
      const reach = BURST_R + SHARD_REACH * spread * (0.7 + 0.3 * Math.cos(i * 1.7))
      const cx = x + Math.cos(angle) * reach, cy = y + Math.sin(angle) * reach
      const [ox, oy, px, py] = [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn)]
      ctx.beginPath()
      ctx.moveTo(cx + ox * 5, cy + oy * 5)
      ctx.lineTo(cx - ox * 2 + px * 3, cy - oy * 2 + py * 3)
      ctx.lineTo(cx - ox * 2 - px * 3, cy - oy * 2 - py * 3)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.globalAlpha = fade
  traceOutcome(ctx, outcome, x, y, BURST_R)
  ctx.strokeStyle = halo
  ctx.lineWidth = 4.5
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.stroke()
}

/** The edges in drawing order, the hovered one last, so no other edge crosses it. */
function hoveredLast(edges: GraphEdge[], id: string | null): GraphEdge[] {
  const i = id === null ? -1 : edges.findIndex(e => e.id === id)
  return i < 0 ? edges : [...edges.slice(0, i), ...edges.slice(i + 1), edges[i]]
}

// All data the draw function needs, stored in a ref to avoid effect teardown
interface DrawData {
  // Read by the loop rather than closed over: drawData.current is rewritten
  // every render, a closure is not.
  taxonomy: Taxonomy
  fill: Fill
  ring: ResolvedColoring | null
  nodes: SimNode[]
  edges: GraphEdge[]
  edgeById: Map<string, GraphEdge>
  nodeMap: Map<string, SimNode>
  viewport: Viewport
  glows: Glow[]
  markedEdges: ReadonlySet<string>
  dimmedNodes: ReadonlySet<string>
  dimmedEdges: ReadonlySet<string>
  highlightedNodes: Set<string> | null
  highlightedEdges: Set<string> | null
  hoveredNodeId: string | null
  hoveredEdgeId: string | null
  selectedNodeIds: ReadonlySet<string>
  focusedNodeId: string | null
  flashNode: { id: string; at: number } | null
  searchMatchIds: ReadonlySet<string> | null
  forceParams: ForceParams
  resolved: ResolvedPhysics
  overlay: BandOverlay
  theme: Theme
  edgeStrokes: ReadonlyMap<GraphEdge, EdgeStroke>
  edgeComets: ReadonlyMap<GraphEdge, EdgeComets>
  edgeOffsets: ReadonlyMap<string, number>
  edgeLabels: ReadonlyMap<string, EdgeLabel>
  undirectedEdges: ReadonlySet<string>
  activeSection: ForceSection
  activePushBucket: string | null
  activeGravityBucket: GravityHover | null
  activePullEdge: string | null
  nodeScale: NodeScaleParams
  running: boolean
  // Set of node ids where the same underlying definition appears more than
  // once in the visible set (on different hosts). Drawn with a colored halo.
  dupNodeIds: Set<string>
  // The copy keys of the hovered and selected nodes that have copies. All
  // visible nodes sharing one receive the duplicate halo.
  activeDupDefKeys: ReadonlySet<string>
  // The tokens the frame draws in; undefined until the canvas mounts.
  palette: Palette | undefined
  comets: React.MutableRefObject<Comet[]>
  clock: Pick<LayerClock, 'now'>
  waitingCalls: readonly Call[]
  twoWayEdges: ReadonlySet<string>
  busyNodes: ReadonlySet<string>
  bursts: React.MutableRefObject<Burst[]>
}

export function GraphCanvas({
  nodes, edges, viewport, onViewportChange,
  onNodeDragStart, onNodeDragMove, onNodeDragEnd,
  onDoubleClickNode, onFitView, onHoverNode, onSelectNode, onLassoSelect,
  highlightedNodes, highlightedEdges,
  hoveredNodeId, hoveredEdgeId, onHoverEdge, selectedNodeIds, focusedNodeId, flashNode, searchMatchIds,
  running, forceParams, resolved, overlay, theme, edgeStrokes, edgeComets, edgeOffsets, edgeLabels, undirectedEdges, activeSection, activePushBucket,
  activeGravityBucket, activePullEdge, nodeScale, glows, ring, markedEdges, dimmedNodes, dimmedEdges, comets, clock,
  waitingCalls, twoWayEdges, busyNodes, bursts, onHoverCall, onClickCall,
}: GraphCanvasProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const [size, setSize] = React.useState({ w: 0, h: 0 })
  const dragState = React.useRef<(
    | { type: 'pan' | 'node'; startVp?: Viewport }
    /** `path` is the lasso so far, in screen pixels. */
    | { type: 'lasso'; path: Point[] }
  ) & {
    sx: number
    sy: number
    moved: boolean
  } | null>(null)

  // Build node lookup for edge rendering
  const nodeMap = React.useMemo(() => {
    const m = new Map<string, SimNode>()
    for (const n of nodes) m.set(n.id, n)
    return m
  }, [nodes])

  const edgeById = React.useMemo(() => new Map(edges.map(e => [e.id, e])), [edges])

  // IDs of nodes whose entity appears more than once in the visible set.
  // Computed from the visible `nodes` prop so the halo tracks the current filter.
  const dupNodeIds = React.useMemo(() => {
    const countByKey = new Map<string, number>()
    for (const n of nodes) countByKey.set(copyKeyOf(n), (countByKey.get(copyKeyOf(n)) ?? 0) + 1)
    const result = new Set<string>()
    for (const n of nodes) {
      if ((countByKey.get(copyKeyOf(n)) ?? 0) > 1) result.add(n.id)
    }
    return result
  }, [nodes])

  const activeDupDefKeys = React.useMemo(() => new Set(nodes
    .filter(n => dupNodeIds.has(n.id) && (n.id === hoveredNodeId || selectedNodeIds.has(n.id)))
    .map(copyKeyOf)), [nodes, hoveredNodeId, selectedNodeIds, dupNodeIds])

  const taxonomy = useTaxonomy()
  const fill = useFill(taxonomy)
  const palette = usePalette(canvasRef)

  // --- Ref-based draw data (updated every render, read by draw loop) ---
  const drawData = React.useRef<DrawData>({
    taxonomy, fill, ring,
    nodes, edges, edgeById, nodeMap, viewport, glows, markedEdges, dimmedNodes, dimmedEdges, highlightedNodes, highlightedEdges,
    hoveredNodeId, hoveredEdgeId, selectedNodeIds, focusedNodeId, flashNode, searchMatchIds,
    forceParams, resolved, overlay, theme, edgeStrokes, edgeComets, edgeOffsets, edgeLabels, undirectedEdges, activeSection, activePushBucket, activeGravityBucket, activePullEdge, nodeScale, running,
    dupNodeIds, activeDupDefKeys, palette, comets, clock, waitingCalls, twoWayEdges, busyNodes, bursts,
  })
  drawData.current = {
    taxonomy, fill, ring,
    nodes, edges, edgeById, nodeMap, viewport, glows, markedEdges, dimmedNodes, dimmedEdges, highlightedNodes, highlightedEdges,
    hoveredNodeId, hoveredEdgeId, selectedNodeIds, focusedNodeId, flashNode, searchMatchIds,
    forceParams, resolved, overlay, theme, edgeStrokes, edgeComets, edgeOffsets, edgeLabels, undirectedEdges, activeSection, activePushBucket, activeGravityBucket, activePullEdge, nodeScale, running,
    dupNodeIds, activeDupDefKeys, palette, comets, clock, waitingCalls, twoWayEdges, busyNodes, bursts,
  }

  // Resize observer
  React.useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect
      setSize({ w: Math.floor(width), h: Math.floor(height) })
    })
    ro.observe(container)
    return () => ro.disconnect()
  }, [])

  // Hit test: find node under screen coordinates (circular distance check).
  const hitTest = React.useCallback((sx: number, sy: number): SimNode | null => {
    const [wx, wy] = screenToWorld(viewport, sx, sy)
    const mul = nodeSizeMul(viewport.scale, nodeScale)
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i]
      // Match the on-screen size: screen radius is def.r × nodeSizeMul(scale);
      // convert to world units by dividing by scale, plus a small slop. A
      // cardinality badge (parameterized family) sits above the body, so grow
      // the target by its extent to keep the badge part of the clickable node.
      const screenR = engineOf(taxonomy).nodeStyleOf(n).size.r * mul + badgeExtent(n, mul)
      const r = screenR / viewport.scale + 4
      if ((wx - n.x) ** 2 + (wy - n.y) ** 2 <= r * r) return n
    }
    return null
  }, [nodes, viewport, nodeScale, taxonomy])

  // Mouse handlers
  // Wheel zoom, registered once; the camera and its setter are read through refs.
  const viewportRef = useLatest(viewport)
  const onViewportChangeRef = useLatest(onViewportChange)
  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    return listenWheelZoom(canvas, () => viewportRef.current, vp => onViewportChangeRef.current(vp))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Where the pointer last hovered, or null once it left: the call under it
  // is tested again on each drawn frame, so its hover ends when the comet
  // lands, the call ends, or a seek or filter takes it away.
  const pointerAt = React.useRef<Point | null>(null)
  const hoverCallAt = useLatest((at: Point) => {
    const d = drawData.current
    const hit = restingCallAt(at.x, at.y, d) ?? (hitTest(at.x, at.y) ? null : cometAt(at.x, at.y, d))
    onHoverCall(hit)
    return hit
  })

  const handlePointerDown = React.useCallback((e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const node = restingCallAt(sx, sy, drawData.current) ? null : hitTest(sx, sy)

    if (node) {
      dragState.current = { type: 'node', sx, sy, moved: false }
      const [wx, wy] = screenToWorld(viewport, sx, sy)
      onNodeDragStart(node.id, wx, wy)
    } else if (e.ctrlKey || e.metaKey) {
      dragState.current = { type: 'lasso', path: [{ x: sx, y: sy }], sx, sy, moved: false }
      onHoverEdge(null)
    } else {
      dragState.current = { type: 'pan', startVp: { ...viewport }, sx, sy, moved: false }
      onHoverEdge(null)
    }
    canvasRef.current?.setPointerCapture(e.pointerId)
  }, [viewport, hitTest, onNodeDragStart, onHoverEdge])

  const handlePointerMove = React.useCallback((e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = e.clientX - rect.left
    const cy = e.clientY - rect.top

    if (!dragState.current) {
      // Hover detection
      pointerAt.current = { x: cx, y: cy }
      const call = hoverCallAt.current(pointerAt.current)
      const node = call ? null : hitTest(cx, cy)
      onHoverNode(node?.id ?? null)
      const edge = node || call ? null : edgeAt(cx, cy, edges, nodeMap, viewport, edgeOffsets, edgeStrokes)
      onHoverEdge(edge && { id: edge.id, x: cx, y: cy })
      return
    }

    dragState.current.moved = true

    if (dragState.current.type === 'pan' && dragState.current.startVp) {
      const dx = cx - dragState.current.sx
      const dy = cy - dragState.current.sy
      onViewportChange({
        ...dragState.current.startVp,
        x: dragState.current.startVp.x + dx,
        y: dragState.current.startVp.y + dy,
      })
    } else if (dragState.current.type === 'node') {
      const [wx, wy] = screenToWorld(viewport, cx, cy)
      onNodeDragMove(wx, wy)
    } else if (dragState.current.type === 'lasso') {
      dragState.current.path.push({ x: cx, y: cy })
      dirtyRef.current = true
    }
  }, [viewport, hitTest, onViewportChange, onNodeDragMove, onHoverNode, hoverCallAt, onHoverEdge, edges, nodeMap, edgeOffsets, edgeStrokes])

  const handlePointerUp = React.useCallback((e: React.PointerEvent) => {
    const ds = dragState.current
    if (ds?.type === 'node') {
      onNodeDragEnd()
      // Click (no drag) on node → select
      if (!ds.moved) {
        const rect = e.currentTarget.getBoundingClientRect()
        const sx = e.clientX - rect.left
        const sy = e.clientY - rect.top
        const node = hitTest(sx, sy)
        if (node) onSelectNode(node.id, e.ctrlKey || e.metaKey)
      }
    } else if (ds?.type === 'pan' && !ds.moved) {
      // Click on a call's comet or burst → the call; on background → deselect
      const rect = e.currentTarget.getBoundingClientRect()
      const [x, y] = [e.clientX - rect.left, e.clientY - rect.top]
      const hit = restingCallAt(x, y, drawData.current) ?? cometAt(x, y, drawData.current)
      if (hit) onClickCall(hit.call)
      else onSelectNode(null, false)
    } else if (ds?.type === 'lasso' && ds.moved) {
      onLassoSelect(lassoed(ds.path, nodes, viewport))
      dirtyRef.current = true
    }
    dragState.current = null
    canvasRef.current?.releasePointerCapture(e.pointerId)
  }, [onNodeDragEnd, onSelectNode, onClickCall, onLassoSelect, hitTest, nodes, viewport])

  const handlePointerCancel = React.useCallback(() => {
    if (dragState.current?.type === 'node') onNodeDragEnd()
    dragState.current = null
    dirtyRef.current = true
  }, [onNodeDragEnd])

  const handleDoubleClick = React.useCallback((e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const node = hitTest(sx, sy)
    if (node) {
      onDoubleClickNode(node.id)
    } else {
      onFitView()
    }
  }, [hitTest, onFitView, onDoubleClickNode])

  // --- Render loop ---
  // Uses a ref for all draw data so the effect only tears down on size change.
  // A dirty flag triggers single-frame redraws when paused.
  const dirtyRef = React.useRef(true)

  // Mark dirty on any visual change (runs every render, but just sets a flag)
  React.useEffect(() => { dirtyRef.current = true })

  // Main draw effect — only depends on size (canvas allocation)
  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.w === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Allocate canvas bitmap once per resize
    const dpr = window.devicePixelRatio || 1
    canvas.width = size.w * dpr
    canvas.height = size.h * dpr

    let loopId = 0
    let active = true
    let layerAt = drawData.current.clock.now()

    const drawFrame = () => {
      const d = drawData.current
      const p = d.palette
      if (!p) return
      const { w, h } = size
      const hasHighlight = d.highlightedNodes !== null && d.highlightedNodes.size > 0
      const dimAlpha = d.glows.length > 0 ? DIM_ALPHA_GLOW : DIM_ALPHA
      const dimmed = (id: string) =>
        d.dimmedNodes.has(id) || (hasHighlight && !d.highlightedNodes!.has(id)) || (d.searchMatchIds !== null && !d.searchMatchIds.has(id))
      // An edge dims with the host, else with the highlight, else with a search either end misses.
      const edgeDimmedOf = (edge: GraphEdge) => d.dimmedEdges.has(edge.id) || (hasHighlight
        ? !(d.highlightedEdges?.has(edge.id) ?? false)
        : d.searchMatchIds !== null && (!d.searchMatchIds.has(edge.sourceId) || !d.searchMatchIds.has(edge.targetId)))

      const layerNow = d.clock.now()
      const pulse = reducedMotion() ? 1 : 0.5 + 0.5 * Math.cos((2 * Math.PI * layerNow) / PULSE_MS)

      // World coordinates are anchored by hierarchical gravity, so the canvas
      // can project directly through the user's viewport — no per-frame
      // re-centering offset is needed.
      const vp = d.viewport

      // Node + label size multiplier for the current zoom (clamped, tunable).
      // Hoisted so the glow layer (drawn first) and the node layer below
      // share one value.
      const mul = nodeSizeMul(vp.scale, d.nodeScale)
      // A body's border: 1.25px at the lowest zoom keeps the outline visible
      // without turning small nodes into bullseyes.
      const bodyWidth = Math.max(1, Math.min(2, vp.scale * 1.25))

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      // --- Glow (behind everything) ---
      // Drawn before edges/nodes/labels so they all sit on top. Each member
      // node gets a soft radial halo in its value's color; adjacent members'
      // halos overlap and fuse into a continuous blob (no hard boundary). An
      // edge whose endpoints share a value glows as a connecting corridor.
      // A node wears one value per axis, so it belongs to at most one glow.
      if (d.glows.length > 0) {
        const glowByNode = new Map<string, Glow>()
        for (const g of d.glows) {
          for (const id of g.nodeIds) glowByNode.set(id, g)
        }

        ctx.save()
        ctx.lineCap = 'round'
        // Edge corridors first, so node halos sit on top of them.
        for (const edge of d.edges) {
          const gs = glowByNode.get(edge.sourceId)
          const gt = glowByNode.get(edge.targetId)
          if (!gs || !gt || gs.color !== gt.color) continue
          const src = d.nodeMap.get(edge.sourceId)
          const tgt = d.nodeMap.get(edge.targetId)
          if (!src || !tgt) continue
          const [sx, sy] = worldToScreen(vp, src.x, src.y)
          const [tx, ty] = worldToScreen(vp, tgt.x, tgt.y)
          if (Math.max(sx, tx) < -CULL_MARGIN || Math.min(sx, tx) > w + CULL_MARGIN ||
            Math.max(sy, ty) < -CULL_MARGIN || Math.min(sy, ty) > h + CULL_MARGIN) continue
          ctx.globalAlpha = Math.min(0.5, GLOW_EDGE_ALPHA * gs.strength)
          ctx.strokeStyle = gs.color
          ctx.lineWidth = GLOW_EDGE_WIDTH * glowSwell(gs)
          ctx.beginPath()
          ctx.moveTo(sx, sy)
          ctx.lineTo(tx, ty)
          ctx.stroke()
        }

        // Node halos: radial gradient from the glow's color (at strength-scaled
        // alpha) to transparent, so overlapping members merge with no gap.
        ctx.globalAlpha = 1
        for (const [id, g] of glowByNode) {
          const node = d.nodeMap.get(id)
          if (!node) continue
          const [sx, sy] = worldToScreen(vp, node.x, node.y)
          const gr = engineOf(d.taxonomy).nodeStyleOf(node).size.r * mul + GLOW_PAD * glowSwell(g)
          if (sx + gr < 0 || sx - gr > w || sy + gr < 0 || sy - gr > h) continue
          const a = Math.min(0.92, GLOW_CENTER_ALPHA * g.strength)
          const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, gr)
          grad.addColorStop(0, withAlpha(g.color, a))
          grad.addColorStop(0.6, withAlpha(g.color, a * 0.5))
          grad.addColorStop(1, withAlpha(g.color, 0))
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(sx, sy, gr, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
        ctx.globalAlpha = 1
      }

      // Stacked nodes' ghosts, behind every edge and body.
      for (const node of d.nodes) {
        if (!node.stack) continue
        const sx = node.x * vp.scale + vp.x, sy = node.y * vp.scale + vp.y
        const def = engineOf(d.taxonomy).nodeStyleOf(node)
        const r = def.size.r * mul
        const reach = r * (1 + GHOST_ALPHA.length * GHOST_STEP)
        if (sx + reach < 0 || sx - reach > w || sy + reach < 0 || sy - reach > h) continue
        const { fill, border } = pairFor(d.fill, node.id, def.color)[d.theme]
        drawGhosts(ctx, sx, sy, r, fill, border, bodyWidth, dimmed(node.id) ? dimAlpha : 1)
      }
      ctx.globalAlpha = 1

      // Draw edges
      for (const edge of hoveredLast(d.edges, d.hoveredEdgeId)) {
        const src = d.nodeMap.get(edge.sourceId)
        const tgt = d.nodeMap.get(edge.targetId)
        if (!src || !tgt) continue

        const [sx, sy, tx, ty] = segmentOf(edge, src, tgt, vp, d.edgeOffsets)

        if (Math.max(sx, tx) < -CULL_MARGIN || Math.min(sx, tx) > w + CULL_MARGIN ||
          Math.max(sy, ty) < -CULL_MARGIN || Math.min(sy, ty) > h + CULL_MARGIN) continue

        const edgeHighlighted = d.highlightedEdges?.has(edge.id) ?? false
        const stroke = d.edgeStrokes.get(edge) ?? NEUTRAL_STROKE
        const baseAlpha = stroke.alpha
        // Highlights override the per-stroke alpha so the active subgraph
        // pops; dim non-highlighted/non-matching edges down to DIM_ALPHA.
        const edgeDimmed = edgeDimmedOf(edge)
        const hovered = edge.id === d.hoveredEdgeId
        const edgeAlpha = hovered ? 1 : edgeDimmed ? dimAlpha : hasHighlight && edgeHighlighted ? 1 : baseAlpha

        if (d.markedEdges.has(edge.id)) {
          ctx.globalAlpha = edgeDimmed ? dimAlpha : MARK_ALPHA
          ctx.beginPath()
          ctx.setLineDash(MARK_DASH)
          ctx.strokeStyle = p.colorGraphLabel
          ctx.lineWidth = MARK_WIDTH
          ctx.moveTo(sx, sy)
          ctx.lineTo(tx, ty)
          ctx.stroke()
        }

        ctx.globalAlpha = edgeAlpha
        ctx.beginPath()
        ctx.setLineDash([...stroke.dash])
        ctx.strokeStyle = stroke.color[d.theme]
        ctx.lineWidth = stroke.width + (hovered ? 2 : 0)
        ctx.moveTo(sx, sy)
        ctx.lineTo(tx, ty)
        ctx.stroke()
        ctx.setLineDash([])

        // Arrowhead for directed dependency edges (containment is
        // hierarchical, no direction is interesting to show).
        if (!isContainment(edge) && !d.undirectedEdges.has(edge.id)) {
          const angle = Math.atan2(ty - sy, tx - sx)
          // Stop the arrowhead at the target's on-screen edge (screen radius =
          // def.r × nodeSizeMul(scale)) so it tracks the zoom-scaled node body.
          const tgtR = engineOf(d.taxonomy).nodeStyleOf(tgt).size.r * nodeSizeMul(vp.scale, d.nodeScale)
          const offset = tgtR + 2
          const ax = tx - Math.cos(angle) * offset
          const ay = ty - Math.sin(angle) * offset
          ctx.beginPath()
          ctx.moveTo(ax, ay)
          ctx.lineTo(
            ax - ARROWHEAD_SIZE * Math.cos(angle - Math.PI / 6),
            ay - ARROWHEAD_SIZE * Math.sin(angle - Math.PI / 6),
          )
          ctx.lineTo(
            ax - ARROWHEAD_SIZE * Math.cos(angle + Math.PI / 6),
            ay - ARROWHEAD_SIZE * Math.sin(angle + Math.PI / 6),
          )
          ctx.closePath()
          ctx.fillStyle = stroke.color[d.theme]
          ctx.fill()
        }

        ctx.globalAlpha = 1
      }

      // Edge labels, over every stroke and under the comets.
      if (vp.scale >= EDGE_LABEL_SCALE) {
        ctx.font = textFont(EDGE_LABEL_PX, p.fontSans)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const chipH = EDGE_LABEL_PX + EDGE_LABEL_PAD * 2
        for (const edge of d.edges) {
          const label = d.edgeLabels.get(edge.id)
          const src = d.nodeMap.get(edge.sourceId)
          const tgt = d.nodeMap.get(edge.targetId)
          if (!label || !src || !tgt) continue
          const [sx, sy, tx, ty] = segmentOf(edge, src, tgt, vp, d.edgeOffsets)
          // From the end the lane offsets are taken from, so a pair's stops agree across directions.
          const [fx, fy, gx, gy] = edge.sourceId < edge.targetId ? [sx, sy, tx, ty] : [tx, ty, sx, sy]
          const mx = fx + (gx - fx) * label.stop
          const my = fy + (gy - fy) * label.stop
          if (mx < -CULL_MARGIN || mx > w + CULL_MARGIN || my < -CULL_MARGIN || my > h + CULL_MARGIN) continue
          const alpha = edgeDimmedOf(edge) ? dimAlpha : 1
          const chipW = ctx.measureText(label.text).width + EDGE_LABEL_PAD * 2
          ctx.globalAlpha = alpha * EDGE_LABEL_CHIP_ALPHA
          roundRectPath(ctx, mx - chipW / 2, my - chipH / 2, chipW, chipH, chipH / 2)
          ctx.fillStyle = p.badgeFill
          ctx.fill()
          ctx.globalAlpha = alpha
          ctx.fillStyle = p.badgeText
          ctx.fillText(label.text, mx, my + 0.5)
        }
        ctx.globalAlpha = 1
      }

      // Comets: each its afterglow, then, while it crosses, a head and a fading
      // tail, from the rim it leaves to the rim it reaches; then each
      // waiting call's head at its callee's rim.
      if (d.comets.current.length > 0 || d.waitingCalls.length > 0) {
        const cometsOf = (edge: GraphEdge) => d.edgeComets.get(edge) ?? defaultComets(d.edgeStrokes.get(edge) ?? NEUTRAL_STROKE)
        const paint = (edge: GraphEdge, color: string) => {
          ctx.strokeStyle = color
          ctx.fillStyle = color
          return edgeDimmedOf(edge) ? dimAlpha : 1
        }
        ctx.lineCap = 'round'
        for (const comet of d.comets.current) {
          const edge = d.edgeById.get(comet.edgeId)
          const track = edge && cometTrack(edge, comet.direction, d)
          if (!edge || !track) continue
          const { x, y, ux, uy, length } = track
          const head = length * progressOf(comet, layerNow)
          const style = cometsOf(edge)[comet.direction]
          const scale = style.size / COMET_SIZE
          const dim = paint(edge, style.color[d.theme])
          ctx.globalAlpha = dim * AFTERGLOW_ALPHA * afterglowOf(comet, layerNow)
          ctx.lineWidth = 2 * scale
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + ux * head, y + uy * head)
          ctx.stroke()
          if (!crossing(comet, layerNow)) continue
          const reverse = comet.direction === 'reverse'
          const u = comet.intensity
          const ring = style.size * (1 + u)
          // A reverse comet's tail starts behind its ring, a cap's reach clear of it, so the head reads hollow.
          const start = reverse ? Math.max(0, head - ring - (1.25 + 2 * u) * scale) : head
          const tail = Math.min(start, style.tail, length * COMET_TAIL * (reverse ? 0.5 : 1))
          for (let i = 0; i < COMET_STEPS; i++) {
            const a = start - (tail * i) / COMET_STEPS, b = start - (tail * (i + 1)) / COMET_STEPS
            const fade = 1 - i / COMET_STEPS
            ctx.globalAlpha = dim * (0.55 + 0.45 * u) * fade
            ctx.lineWidth = (2.5 + 4 * u) * scale * fade
            ctx.beginPath()
            ctx.moveTo(x + ux * a, y + uy * a)
            ctx.lineTo(x + ux * b, y + uy * b)
            ctx.stroke()
          }
          ctx.globalAlpha = dim * (0.7 + 0.3 * u)
          ctx.beginPath()
          ctx.arc(x + ux * head, y + uy * head, ring, 0, Math.PI * 2)
          if (reverse) { ctx.lineWidth = 1.5; ctx.stroke() } else ctx.fill()
        }
        for (const { call, x, y } of waitingMarks(d)) {
          const edge = d.edgeById.get(call.edgeId)!
          ctx.globalAlpha = paint(edge, cometsOf(edge).forward.color[d.theme]) * (0.5 + 0.5 * pulse)
          ctx.beginPath()
          ctx.arc(x, y, WAIT_R * (2 + pulse) / 3, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.lineCap = 'butt'
        ctx.globalAlpha = 1
      }

      // --- Force field visualizations ---
      const pushActive = d.activeSection === 'push'
      const pullActive = d.activeSection === 'pull'
      const gravityActive = d.activeSection === 'gravity'

      // PUSH: charge field rings.
      //
      // Rings are placed at distances where the force on a unit test particle
      // crosses absolute thresholds (FORCE_THRESHOLDS, in raw force units).
      // Solving F = pushMul·|q| / (d² + soft)^exp = T for d gives
      //   d = sqrt((pushMul·|q| / T)^(1/exp) − soft)
      // which is real only when the threshold is reachable for that node's
      // charge. As a result, stronger charges show larger rings (more reach),
      // and the weakest types may render only the outermost ring — exactly
      // the visual the user intuits when they tune a per-type charge.
      //
      // `soft` is now per-type: a single node's field uses its own effective
      // core radius (rEff = coreRadiusMultiplier × coreRadius[type])², the
      // self-pair case of the simulation's per-pair softening.
      //
      // Rings are hover-only: the persistent toggle was removed, so they show
      // only while the PUSH section (or a charge token) is hovered.
      const FORCE_THRESHOLDS = [0.2, 0.5, 1.5]
      if (pushActive) {
        const exp = d.forceParams.chargeExponent
        const pushMul = d.forceParams.pushMultiplier
        const crMul = d.forceParams.coreRadiusMultiplier
        const bucketFilter = d.activePushBucket

        for (const node of d.nodes) {
          const [sx, sy] = worldToScreen(vp, node.x, node.y)
          const maxRing = 2000
          if (sx + maxRing < 0 || sx - maxRing > w ||
            sy + maxRing < 0 || sy - maxRing > h) continue

          const highlighted = bucketFilter === null || bucketOf(d.resolved.push, node) === bucketFilter
          const baseAlpha = highlighted ? 0.28 : 0.05
          const stepAlpha = highlighted ? 0.06 : 0.015

          const color = pairFor(d.fill, node.id, engineOf(d.taxonomy).nodeStyleOf(node).color)[d.theme].fill
          ctx.strokeStyle = color

          const effectiveCharge = Math.abs(chargeFor(d.resolved.push, node)) * pushMul
          if (effectiveCharge <= 0) continue

          const rEff = crMul * coreRadiusFor(d.resolved.push, node)
          const soft = rEff * rEff

          // Collect every reachable ring radius. Outer rings (lower threshold
          // T, larger d, weaker force) draw fainter than inner rings — this
          // preserves the "field fades with distance" reading.
          const ringRadii: number[] = []
          for (let ti = 0; ti < FORCE_THRESHOLDS.length; ti++) {
            const T = FORCE_THRESHOLDS[ti]
            const ratio = effectiveCharge / T
            const inner = Math.pow(ratio, 1 / Math.max(exp, 0.01)) - soft
            if (inner <= 0) continue
            const dd = Math.sqrt(inner)
            const r = dd * vp.scale
            if (r < 2 || r > 2000) continue
            ringRadii.push(r)
          }

          if (ringRadii.length === 0) continue

          // Outline rings only — no per-node disc fill. Filling each field
          // washed the screen into a solid colour where many nodes overlap;
          // the ring outlines alone read as "reach" without stacking opacity.
          ctx.strokeStyle = color
          for (let ri = 0; ri < ringRadii.length; ri++) {
            const r = ringRadii[ri]
            const ringIdxFromInner = ringRadii.length - 1 - ri
            ctx.beginPath()
            ctx.arc(sx, sy, r, 0, Math.PI * 2)
            ctx.globalAlpha = baseAlpha + ringIdxFromInner * stepAlpha
            ctx.lineWidth = highlighted ? 1.5 : 1
            ctx.stroke()
          }
        }
        ctx.globalAlpha = 1
      }

      // PULL: edge tension. When a specific edge category is being tuned in
      // the spring map (activePullEdge), highlight only that category — drawn
      // as a border (a tension-coloured casing with the edge's own colour
      // redrawn on top) so the edge's identity colour stays clear. Otherwise
      // (section hover, no specific token) colour all edges by tension.
      const activePullKey = d.activePullEdge
      if (pullActive || activePullKey) {
        const distMul = d.forceParams.distanceMultiplier
        // Tension palette drawn from the app's own colours (theme-aware) so the
        // highlight reads as part of the view, not a generic stoplight:
        // amber = stretched, cool blue = compressed, calm
        // timer-teal = near rest.
        for (const edge of d.edges) {
          const src = d.nodeMap.get(edge.sourceId)
          const tgt = d.nodeMap.get(edge.targetId)
          if (!src || !tgt) continue

          const cat = springFor(d.resolved.spring, edge, src, tgt)
          if (activePullKey && cat.key !== activePullKey) continue

          const [sx, sy, tx, ty] = segmentOf(edge, src, tgt, vp, d.edgeOffsets)
          if (Math.max(sx, tx) < -CULL_MARGIN || Math.min(sx, tx) > w + CULL_MARGIN ||
            Math.max(sy, ty) < -CULL_MARGIN || Math.min(sy, ty) > h + CULL_MARGIN) continue

          const restDist = cat.distance * distMul
          const dx = tgt.x - src.x
          const dy = tgt.y - src.y
          const dist = Math.sqrt(dx * dx + dy * dy)
          const ratio = dist / Math.max(restDist, 0.1)

          let tensionColor: string
          if (ratio > 1.15) {
            tensionColor = p.tensionStretch
          } else if (ratio < 0.85) {
            tensionColor = p.tensionCompress
          } else {
            tensionColor = p.tensionRest
          }

          if (activePullKey) {
            // Border: a tension-coloured casing wider than the edge, then the
            // edge's own colour redrawn on top at full opacity.
            const stroke = d.edgeStrokes.get(edge) ?? NEUTRAL_STROKE
            ctx.beginPath()
            ctx.moveTo(sx, sy)
            ctx.lineTo(tx, ty)
            ctx.strokeStyle = tensionColor
            ctx.globalAlpha = 0.9
            ctx.lineWidth = stroke.width + 5
            ctx.setLineDash([])
            ctx.stroke()

            ctx.beginPath()
            ctx.moveTo(sx, sy)
            ctx.lineTo(tx, ty)
            ctx.strokeStyle = stroke.color[d.theme]
            ctx.globalAlpha = 1
            ctx.lineWidth = stroke.width
            ctx.setLineDash([...stroke.dash])
            ctx.stroke()
            ctx.setLineDash([])
            continue
          }

          ctx.beginPath()
          ctx.moveTo(sx, sy)
          ctx.lineTo(tx, ty)
          ctx.strokeStyle = tensionColor
          ctx.globalAlpha = 0.5
          ctx.lineWidth = 3
          ctx.setLineDash([])
          ctx.stroke()

          const angle = Math.atan2(dy, dx)
          const perpX = -Math.sin(angle)
          const perpY = Math.cos(angle)
          const tickLen = 5
          const restScreen = restDist * vp.scale
          if (restScreen > 10 && restScreen < Math.sqrt((tx - sx) ** 2 + (ty - sy) ** 2) * 2) {
            const mx1 = sx + Math.cos(angle) * restScreen
            const my1 = sy + Math.sin(angle) * restScreen
            ctx.beginPath()
            ctx.moveTo(mx1 - perpX * tickLen, my1 - perpY * tickLen)
            ctx.lineTo(mx1 + perpX * tickLen, my1 + perpY * tickLen)
            ctx.strokeStyle = p.tensionRest
            ctx.globalAlpha = 0.7
            ctx.lineWidth = 1.5
            ctx.stroke()
            const mx2 = tx - Math.cos(angle) * restScreen
            const my2 = ty - Math.sin(angle) * restScreen
            ctx.beginPath()
            ctx.moveTo(mx2 - perpX * tickLen, my2 - perpY * tickLen)
            ctx.lineTo(mx2 + perpX * tickLen, my2 + perpY * tickLen)
            ctx.stroke()
          }
        }
        ctx.globalAlpha = 1
        ctx.setLineDash([])
      }

      // GRAVITY: the band overlay, drawn from the data the view computed in the
      // forces' frame (`bandOverlay`): stripes per axis in cartesian, rings in
      // radial, only for buckets some node falls in, only while an axis acts.
      // Hovering a column highlights its bucket's stripe or ring on that axis;
      // a hovered bucket that is drawn nowhere dims nothing.
      if (gravityActive && d.overlay.acting) {
        const hover = d.activeGravityBucket
        const fillOf = (bucket: string | undefined): string => {
          const color = bucket !== undefined ? d.overlay.colors.get(bucket) : undefined
          return color ?? p.colorTextMuted
        }
        const drawnOn = (axis: 'x' | 'y') => hover !== null && hover.axis === axis &&
          (axis === 'y' && d.overlay.rings.length > 0
            ? d.overlay.rings.some(r => r.buckets.includes(hover.bucket))
            : (axis === 'x' ? d.overlay.x : d.overlay.y).some(st => st.buckets.includes(hover.bucket)))

        if (d.overlay.rings.length > 0) {
          const [ox, oy] = worldToScreen(vp, 0, 0)
          const highlight = drawnOn('y')
          for (const ring of d.overlay.rings) {
            const isActive = highlight && hover !== null && ring.buckets.includes(hover.bucket)
            const isDimmed = highlight && !isActive
            ctx.strokeStyle = fillOf(ring.buckets[0])
            ctx.globalAlpha = isActive ? 0.6 : isDimmed ? 0.1 : 0.28
            ctx.lineWidth = isActive ? 1.5 : 1
            ctx.setLineDash([])
            ctx.beginPath()
            ctx.arc(ox, oy, ring.radius * vp.scale, 0, Math.PI * 2)
            ctx.stroke()
          }
        }
        const stripes = (coord: 'x' | 'y') => {
          const list = coord === 'x' ? d.overlay.x : d.overlay.y
          const highlight = drawnOn(coord)
          const toScreen = (v: number) => (coord === 'y' ? worldToScreen(vp, 0, v)[1] : worldToScreen(vp, v, 0)[0])
          for (const { lo, hi, buckets, gradient } of list) {
            const s1 = toScreen(lo)
            const s2 = toScreen(hi)
            if (s2 < 0 || s1 > (coord === 'y' ? h : w)) continue
            const isActive = highlight && hover !== null && buckets.includes(hover.bucket)
            const isDimmed = highlight && !isActive
            const color = fillOf(buckets[0])
            if (gradient) {
              // A scalar axis: one gradient from its 0 end to its 1 end.
              const z = toScreen(gradient.zero), o = toScreen(gradient.one)
              const g = coord === 'y' ? ctx.createLinearGradient(0, z, 0, o) : ctx.createLinearGradient(z, 0, o, 0)
              g.addColorStop(0, p.colorTextMuted)
              g.addColorStop(1, p.colorText)
              ctx.fillStyle = g
              ctx.globalAlpha = 0.12
            } else {
              ctx.fillStyle = color
              ctx.globalAlpha = isActive ? 0.20 : isDimmed ? 0.04 : 0.10
            }
            if (coord === 'y') ctx.fillRect(0, s1, w, s2 - s1)
            else ctx.fillRect(s1, 0, s2 - s1, h)
            ctx.strokeStyle = color
            ctx.globalAlpha = isActive ? 0.55 : isDimmed ? 0.08 : 0.22
            ctx.lineWidth = isActive ? 1.5 : 1
            ctx.setLineDash([])
            ctx.beginPath()
            if (coord === 'y') { ctx.moveTo(0, s1); ctx.lineTo(w, s1); ctx.moveTo(0, s2); ctx.lineTo(w, s2) }
            else { ctx.moveTo(s1, 0); ctx.lineTo(s1, h); ctx.moveTo(s2, 0); ctx.lineTo(s2, h) }
            ctx.stroke()
          }
        }
        stripes('y')
        stripes('x')
        ctx.globalAlpha = 1
      }

      // Draw nodes
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      // Bounding boxes of labels already placed this frame, for collision
      // avoidance (see the label block below). Reset every frame.
      const labelBoxes: { x: number; y: number; w: number; h: number }[] = []

      // Screen-space circle for every node, so a label can also avoid
      // overlapping any node body (not just other labels). Precomputed because a
      // label may collide with a node drawn later in the same loop.
      const nodeCircles = d.nodes.map(n => {
        const [nx, ny] = worldToScreen(vp, n.x, n.y)
        return { x: nx, y: ny, r: engineOf(d.taxonomy).nodeStyleOf(n).size.r * mul }
      })

      for (const node of d.nodes) {
        const [sx, sy] = worldToScreen(vp, node.x, node.y)
        const def = engineOf(d.taxonomy).nodeStyleOf(node)
        const r = def.size.r * mul
        const hw = r  // nodes are circles: half-width = half-height = r

        if (sx + hw < -CULL_MARGIN || sx - hw > w + CULL_MARGIN ||
          sy + hw < -CULL_MARGIN || sy - hw > h + CULL_MARGIN) continue

        const nodeDimmed = dimmed(node.id)
        const nodeAlpha = nodeDimmed ? dimAlpha : 1
        ctx.globalAlpha = nodeAlpha

        const pair = pairFor(d.fill, node.id, def.color)[d.theme]
        const { fill, border } = pair
        const icon   = def.icon

        // Filled body + crisp border, ~3 stops darker than the fill.
        ctx.beginPath()
        ctx.arc(sx, sy, r, 0, Math.PI * 2)
        ctx.fillStyle = fill
        ctx.fill()
        ctx.lineWidth = bodyWidth
        ctx.strokeStyle = border
        ctx.stroke()

        // Icon glyph at the node centre (single unicode char). Only drawn
        // once we're above the label-elision scale — at very low zoom the
        // icon bleeds into the fill anyway and just adds noise.
        if (vp.scale >= LABEL_ELIDE_SCALE && icon) {
          ctx.save()
          ctx.font = `${def.size.iconSize * mul}px ${p.fontSans}`
          ctx.fillStyle = glyphOf(pair)
          ctx.globalAlpha = nodeAlpha * 0.92
          ctx.fillText(icon, sx, sy + 0.5)
          ctx.restore()
        }

        // No search-match ring: search is expressed as opacity only (full vs.
        // DIM_ALPHA above) — the ring vocabulary is reserved for other
        // decoration.

        // The rings, outward: the data ring, the copy halo (on every visible
        // copy while any is hovered or selected, undimmed so it pops), the
        // busy mark, the selection ring, the focus ring, and a flash's pulse expanding past them.
        const hue = d.ring && hueFor(d.ring, node.id)
        ctx.save()
        let edge = r
        if (hue || node.ring === 'dashed') {
          edge = drawRing(ctx, sx, sy, edge, RING_WIDTH, hue ? hue[d.theme] : fill, node.ring === 'dashed' ? DATA_DASH : NO_DASH, nodeAlpha)
        }
        if (d.activeDupDefKeys.has(copyKeyOf(node))) edge = drawRing(ctx, sx, sy, edge, RING_WIDTH, fill, NO_DASH, 0.55)
        if (d.busyNodes.has(node.id)) edge = drawRing(ctx, sx, sy, edge, RING_WIDTH, p.colorGraphLabel, NO_DASH, nodeAlpha * (0.5 + 0.5 * pulse), BUSY_SWEEP)
        if (d.selectedNodeIds.has(node.id)) edge = drawRing(ctx, sx, sy, edge, SELECTION_WIDTH, p.selectionRingColor, NO_DASH, nodeAlpha)
        if (node.id === d.focusedNodeId) edge = drawRing(ctx, sx, sy, edge, RING_WIDTH, p.focusRingColor, FOCUS_DASH, nodeAlpha)
        if (node.id === d.flashNode?.id) {
          const t = (performance.now() - d.flashNode.at) / FLASH_MS
          if (t < 1) drawRing(ctx, sx, sy, edge + 10 * t, 3, p.selectionRingColor, NO_DASH, 1 - t)
        }
        ctx.restore()

        ctx.globalAlpha = 1

        // Badges — the host's chip row above the node. Gated on the same
        // elision scale as icons and labels: at very low zoom the chips are
        // noise. A node with none draws without the row.
        if (
          node.badges && node.badges.length > 0 &&
          vp.scale >= LABEL_ELIDE_SCALE
        ) {
          const badgePx = BADGE_FONT_PX * mul
          const chipH = badgePx + BADGE_PAD_Y * 2 * mul
          const padX = BADGE_PAD_X * mul
          const gap = BADGE_GAP * mul
          ctx.save()
          ctx.font = textFont(badgePx, p.fontSans)
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          // Measure each chip, then centre the whole row horizontally on the node.
          const chips = node.badges.map(p => {
            const text = p
            return { text, w: ctx.measureText(text).width + padX * 2 }
          })
          const totalW = chips.reduce((s, c) => s + c.w, 0) + gap * (chips.length - 1)
          const rowY = sy - r - BADGE_NODE_GAP * mul - chipH
          let cx = sx - totalW / 2
          ctx.globalAlpha = nodeAlpha
          for (const chip of chips) {
            roundRectPath(ctx, cx, rowY, chip.w, chipH, chipH / 2)
            ctx.fillStyle = p.badgeFill
            ctx.fill()
            ctx.fillStyle = p.badgeText
            ctx.fillText(chip.text, cx + chip.w / 2, rowY + chipH / 2 + 0.5)
            cx += chip.w + gap
          }
          ctx.restore()
          ctx.globalAlpha = 1
        }

        // Label — node name only; all other detail lives in the hover box.
        // Elided at low zoom; always shown for the hovered/selected node.
        // Collision avoidance: a name is drawn only if its box overlaps neither
        // an already-placed label nor any node body this frame (active nodes
        // always win). Greedy in node order — which is stable — so the set of
        // shown labels doesn't flicker once the layout settles. O(n²) worst
        // case, fine at this scale.
        const isActiveNode = node.id === d.hoveredNodeId || d.selectedNodeIds.has(node.id)
        if (vp.scale >= LABEL_ELIDE_SCALE || isActiveNode) {
          // Active nodes (hovered/selected) keep a readable floor size even when
          // zoomed out, since they're deliberately surfaced; others scale freely.
          const labelPx = LABEL_FONT_PX * (isActiveNode ? Math.max(mul, 1) : mul)
          const labelY = sy + r + 4 + labelPx * 0.7
          ctx.font = textFont(labelPx, p.fontSans)
          const text = labelText(node.name)
          const tw = ctx.measureText(text).width
          const box = { x: sx - tw / 2 - 2, y: labelY - labelPx / 2 - 1, w: tw + 4, h: labelPx + 2 }
          const hitsLabel = labelBoxes.some(b =>
            box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y)
          // Box-vs-circle: closest point on the label box to each node centre.
          const hitsNode = !hitsLabel && nodeCircles.some(c => {
            const cx = Math.max(box.x, Math.min(c.x, box.x + box.w))
            const cy = Math.max(box.y, Math.min(c.y, box.y + box.h))
            return (c.x - cx) ** 2 + (c.y - cy) ** 2 < c.r * c.r
          })
          if (isActiveNode || (!hitsLabel && !hitsNode)) {
            labelBoxes.push(box)
            // Softened + slightly translucent so names aren't the only bright
            // text on the dark canvas and edges stay visible through them.
            ctx.globalAlpha = nodeDimmed ? DIM_ALPHA : LABEL_ALPHA
            ctx.fillStyle = p.colorGraphLabel
            ctx.fillText(text, sx, labelY)
            ctx.globalAlpha = 1
          }
        }
      }

      // After the nodes: a burst is drawn over them.
      for (const { hit: { call, outcome, x, y }, age } of burstsShowing(d)) {
        const edge = d.edgeById.get(call.edgeId)!
        const color = outcome === 'unreceived' ? p.diagnosticWarning : p.diagnosticError
        drawBurst(ctx, outcome, x, y, age, color, p.badgeFill, edgeDimmedOf(edge) ? dimAlpha : 1, reducedMotion())
      }
      ctx.globalAlpha = 1

      const lasso = dragState.current?.type === 'lasso' && dragState.current.path
      if (lasso) {
        ctx.save()
        ctx.strokeStyle = p.selectionRingColor
        ctx.lineWidth = 1.5
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        for (const pt of lasso) ctx.lineTo(pt.x, pt.y)
        ctx.closePath()
        ctx.stroke()
        ctx.restore()
      }
    }

    // Animation loop: runs continuously when simulation is running.
    // When paused, a single frame is drawn on demand via the dirty flag.
    const loop = () => {
      if (!active) return
      const { running: isRunning, flashNode, clock, comets, bursts, waitingCalls, busyNodes } = drawData.current
      const flashing = flashNode !== null && performance.now() - flashNode.at < FLASH_MS
      const now = clock.now()
      const layer = layerStep(comets.current, layerAt, now, bursts.current.length > 0 || ((waitingCalls.length > 0 || busyNodes.size > 0) && !reducedMotion()))
      comets.current = layer.comets
      bursts.current = liveBursts(bursts.current, now)
      layerAt = now
      if (isRunning || flashing || layer.moved || dirtyRef.current) {
        // A flash's last frame is followed by one without it.
        dirtyRef.current = flashing
        drawFrame()
        if (pointerAt.current && !dragState.current) hoverCallAt.current(pointerAt.current)
      }
      loopId = requestAnimationFrame(loop)
    }
    loopId = requestAnimationFrame(loop)

    return () => { active = false; cancelAnimationFrame(loopId) }
  }, [size]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={containerRef} className="gv-graph-canvas-container">
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => { pointerAt.current = null; onHoverNode(null); onHoverCall(null); onHoverEdge(null) }}
        onPointerCancel={handlePointerCancel}
        onDoubleClick={handleDoubleClick}
        // macOS raises the context menu on Ctrl+click, the selection's toggle.
        onContextMenu={e => { if (e.ctrlKey) e.preventDefault() }}
      />
    </div>
  )
}
