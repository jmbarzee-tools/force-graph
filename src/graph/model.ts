// Graph data model for the force-directed graph view.

import type { AxisValues, Relation } from './axis'

/** A node of the host's graph: an opaque id, a name, its values on the host's axes, and an optional parent, copy key, ring, badges, stack and payload. */
export interface GraphNode {
  /**
   * Stable identity, owned by whoever produced the graph.
   *
   * **Opaque.** The engine compares ids and looks them up; it never parses one
   * or reads structure out of it. A host is free to make them hierarchical, or
   * not — the two behave identically here, and that is the property worth
   * keeping: the moment anything splits an id on a separator, the id's format
   * becomes part of this model's contract.
   */
  id: string
  /**
   * Where this node sits on every axis the taxonomy declares. Features elect
   * one axis each and read it from here; nothing composes across axes.
   */
  values: AxisValues
  /** The node's display name. */
  name: string
  /**
   * Metadata the host owns and the library does not interpret.
   *
   * Deliberately opaque: it is per-domain display detail — the things a tooltip
   * shows — and the moment the library reads a key out of it by name, that key
   * is part of the library's vocabulary again. A payload is replaced, never
   * edited in place: the view compares it by identity.
   */
  payload?: Readonly<Record<string, unknown>>
  /**
   * The container this node sits in, when it has one. One string: containment
   * is a tree, and an entity that sits in two containers is modelled as two
   * nodes sharing a `copyKey`. The view derives the containment edge from
   * this node to its container (`withContainmentEdges`) when the host does
   * not list one, so a host writes the fact once; a host may still list
   * containment edges of its own, between any two nodes.
   */
  parentId?: string
  /**
   * A mark the host puts on a node that is set apart: a dashed ring drawn
   * around it. What "set apart" means is the host's — say, a node that
   * has no container. Absent, no ring.
   */
  ring?: 'dashed'

  /**
   * The key every copy of one underlying entity shares. One entity placed in
   * three containers produces three nodes with three `id`s and one `copyKey`;
   * the view draws the copies with a halo, lights them together, counts them
   * once on a chip and tells them apart in the hover box ("copy 2 of 3").
   * Absent, the node is its own key. Like `id`, opaque: the host decides how
   * to derive it.
   */
  copyKey?: string

  /**
   * Short texts drawn as chips above the node, as given — a cardinality, a
   * tag, a count. Display only, never identity. Absent or empty, no chips.
   */
  badges?: readonly string[]

  /**
   * Whether the node stands for many members: drawn as a stack, two fading
   * copies of its body behind it. A mark, never a count. Absent, one body.
   */
  stack?: boolean

  /** When the node exists on the clock, both ends included; absent, always. Outside it the playhead hides the node and its edges, and the layout keeps it. Changing only spans redraws. */
  span?: NodeSpan
}

/** A stretch of the host's clock. */
export interface NodeSpan {
  /** Where it begins. */
  from: number
  /** Where it ends, not before `from`. Absent, it does not end. */
  until?: number
}

/** The span when it is one: finite bounds, `until` not before `from`. A span that is not is `validateGraph`'s to name, and the node shows at every playhead. */
export function spanOf(node: Pick<GraphNode, 'span'>): NodeSpan | undefined {
  const s = node.span
  return s && Number.isFinite(s.from) && (s.until === undefined || (Number.isFinite(s.until) && s.until >= s.from)) ? s : undefined
}

/** Whether the node exists at playhead `at`; at `null`, the whole window, every node does. */
export function presentAt(node: Pick<GraphNode, 'span'>, at: number | null): boolean {
  const s = spanOf(node)
  return at === null || !s || (at >= s.from && (s.until === undefined || at <= s.until))
}

/** The key a node's copies share: its `copyKey`, or its own id. */
export const copyKeyOf = (node: Pick<GraphNode, 'id' | 'copyKey'>): string => node.copyKey ?? node.id

/**
 * Every node id by the key it shares with its copies, over a whole graph —
 * the index the view and a host's listings read. Derived here from the
 * nodes, once per graph, rather than supplied beside them.
 */
export function copyGroups(graph: Pick<Graph, 'nodes'>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const node of graph.nodes) {
    const key = copyKeyOf(node)
    const group = out.get(key)
    if (group) group.add(node.id)
    else out.set(key, new Set([node.id]))
  }
  return out
}

/**
 * Read one string out of a node's host-owned payload.
 *
 * The library offers the accessor, never the key: a caller that knows the key
 * is by definition domain-aware, and this keeps that knowledge at the call site
 * instead of smuggling it into the model. Returns undefined for a missing key
 * or a non-string value rather than coercing, so a payload shape change surfaces
 * as an absent field instead of "[object Object]" in a tooltip.
 */
export function payloadString(
  node: { payload?: Readonly<Record<string, unknown>> },
  key: string,
): string | undefined {
  const value = node.payload?.[key]
  return typeof value === 'string' ? value : undefined
}

/** Read one number out of a node's host-owned payload; undefined for a missing key or a non-number, never a coercion. */
export function payloadNumber(
  node: { payload?: Readonly<Record<string, unknown>> },
  key: string,
): number | undefined {
  const value = node.payload?.[key]
  return typeof value === 'number' ? value : undefined
}

/** An edge of the host's graph. */
export interface GraphEdge {
  /** Stable identity, opaque like a node's. */
  id: string
  /** The node the edge runs from. */
  sourceId: string
  /** The node the edge runs to. */
  targetId: string
  /**
   * What the edge means to the engine: a `containment` edge runs from a node
   * to its container and is drawn dashed and undirected; a `dependency` edge
   * is directed, walked by the highlight and re-pointed when an end is
   * hidden. Absent, `dependency`. The containment edge from a node to its
   * `parentId` is derived; a host may list containment edges of its own,
   * which are drawn and sprung but never walked as the parent.
   */
  relation?: Relation
  /** Where this edge sits on the host's own axes (a call kind, say) — what an edge type's `match` reads. Absent, none. */
  values?: AxisValues
  /**
   * Metadata the host owns and the library does not interpret — the same
   * contract as `GraphNode.payload`. Per-call-site detail that is not identity
   * and not an axis lives here.
   */
  payload?: Readonly<Record<string, unknown>>
  /** How heavy the edge is, in `[0, 1]`: its stroke is drawn up to twice as wide. Absent, 0. The spring does not read it. */
  weight?: number
  /** One count per bucket of the graph's `window`, which the playhead plays the stroke through. Absent, the edge draws its static stroke at every playhead. */
  series?: readonly number[]
  /** A short text drawn on a chip at the edge's middle, such as how many times a run crossed it; shown from a mid zoom. Absent or empty, none. Changing only labels redraws; it never rebuilds the layout. */
  label?: string
}

/** The edge's weight as drawn: absent or not finite, 0; else clamped to `[0, 1]`. A weight out of range is `validateGraph`'s to name. */
export function unitWeight(edge: Pick<GraphEdge, 'weight'>): number {
  const w = edge.weight
  return w === undefined || !Number.isFinite(w) ? 0 : Math.min(1, Math.max(0, w))
}

/** The graph's window when it is one: finite bounds, `since` before `until`, and a positive whole number of buckets. */
export function windowOf(graph: Pick<Graph, 'window'>): TimeWindow | undefined {
  const w = graph.window
  return w && Number.isFinite(w.since) && Number.isFinite(w.until) && w.since < w.until && Number.isInteger(w.buckets) && w.buckets > 0 ? w : undefined
}

/** The edge's series when it reads against `window`: one finite count of at least 0 per bucket. */
export function seriesOf(edge: Pick<GraphEdge, 'series'>, window: TimeWindow | undefined): readonly number[] | undefined {
  const s = edge.series
  return s && window && s.length === window.buckets && s.every(c => Number.isFinite(c) && c >= 0) ? s : undefined
}

/** The heaviest bucket over every edge's series: what an intensity is read against. */
export function peakOf(edges: readonly Pick<GraphEdge, 'series'>[], window: TimeWindow | undefined): number {
  let peak = 0
  for (const edge of edges) for (const c of seriesOf(edge, window) ?? []) peak = Math.max(peak, c)
  return peak
}

/** Where clock value `at` falls in `window`, as a fractional bucket index (each start whole), clamped to `[0, buckets − 1]`. */
export function bucketAt(window: TimeWindow, at: number): number {
  return Math.min(window.buckets - 1, Math.max(0, ((at - window.since) / (window.until - window.since)) * window.buckets))
}

/** The series at fractional bucket `p`, interpolated between its neighbours, over `peak`: in `[0, 1]`, and 0 at a peak of 0. */
export function intensityAt(series: readonly number[], p: number, peak: number): number {
  const i = Math.floor(p)
  const lo = series[i] ?? 0
  const hi = series[i + 1] ?? lo
  return peak > 0 ? (lo + (hi - lo) * (p - i)) / peak : 0
}

/** The edge's relation: as declared, or `dependency`. A misspelt relation is `validateGraph`'s to name. */
export function relationOf(edge: Pick<GraphEdge, 'relation'>): Relation {
  return edge.relation === 'containment' ? 'containment' : 'dependency'
}

/** Does this edge express containment (as opposed to a dependency)? */
export function isContainment(edge: Pick<GraphEdge, 'relation'>): boolean {
  return edge.relation === 'containment'
}

/**
 * Every node by id — the index a reader builds once per graph when it needs
 * lookups. A duplicated id keeps its first node; `validateGraph` names the
 * duplicate and the view drops the later one.
 */
export function nodesById(nodes: Iterable<GraphNode>): Map<string, GraphNode> {
  const out = new Map<string, GraphNode>()
  for (const node of nodes) if (!out.has(node.id)) out.set(node.id, node)
  return out
}

/**
 * The graph with a containment edge from every node to its `parentId`, for
 * each node whose host listed none: `in:<node id>`, from the child to its
 * container. A node whose parent is not in the graph gets none (validation
 * names that), and a host's own edge to the parent stands. The host's
 * objects are not mutated; a graph needing nothing is returned as is.
 */
export function withContainmentEdges(graph: Graph): Graph {
  const byId = nodesById(graph.nodes)
  const listed = new Set<string>()
  const ids = new Set<string>()
  for (const e of graph.edges) {
    ids.add(e.id)
    if (e.relation === 'containment' && e.targetId === byId.get(e.sourceId)?.parentId) listed.add(e.sourceId)
  }
  const added: GraphEdge[] = []
  for (const node of graph.nodes) {
    if (node.parentId === undefined || !byId.has(node.parentId) || listed.has(node.id)) continue
    // `in:<node>`, or the first free numbered variant when a host edge took it.
    let id = `in:${node.id}`
    for (let n = 2; ids.has(id); n++) id = `in:${node.id}#${n}`
    ids.add(id)
    added.push({ id, sourceId: node.id, targetId: node.parentId, relation: 'containment' })
  }
  return added.length === 0 ? graph : { ...graph, edges: [...graph.edges, ...added] }
}

/**
 * A graph as a reader sees it: the shape a computed scalar, the layout frame
 * and the view's visible-graph derivation all read. A `Simulation` satisfies
 * it structurally.
 */
export interface ReadableGraph {
  /** The nodes, in the graph's order. */
  readonly nodes: readonly GraphNode[]
  /** The edges, each naming its two nodes by id. */
  readonly edges: readonly GraphEdge[]
  /** The node with this id, if any — a lookup, not a scan of `nodes`. */
  getNode(id: string): GraphNode | undefined
}

/** A host's graph as a reader sees it: its nodes and edges, and a lookup by id built once. */
export function readableGraph(graph: Graph): ReadableGraph {
  const byId = nodesById(graph.nodes)
  return { nodes: graph.nodes, edges: graph.edges, getNode: id => byId.get(id) }
}

/**
 * The host's graph. Read, never written, by the view, which indexes the
 * nodes itself.
 */
export interface Graph {
  /** The nodes, in the order they are laid out. */
  readonly nodes: readonly GraphNode[]
  /** The edges, each naming its two nodes by id. */
  readonly edges: readonly GraphEdge[]
  /** The time window every edge's `series` is counted over. Absent, the graph draws its static strokes and shows no scrubber. */
  readonly window?: TimeWindow
  /** The calls an execution made, one record per attempt, which playback shows on their edges. Changing only calls redraws; it never rebuilds the layout. */
  readonly calls?: readonly Call[]
}

/** Why a call ended other than by returning: never received, failed, timed out, or cancelled. */
export type CallOutcome = 'unreceived' | 'failed' | 'timedOut' | 'cancelled'

/** One attempt of a call along an edge, its times on the graph's clock. */
export interface Call {
  /** The host's key, handed back on hover and click; a retry is another record with this `id` and a higher `attempt`. */
  id: string
  /** The host's edge the call runs along, source (caller) to target (callee). */
  edgeId: string
  /** When the call leaves the caller. */
  calledAt: number
  /** When the callee starts it; until then the call waits at the callee. Equal to `calledAt`, no wait; absent, it never started. */
  startedAt?: number
  /** When the callee finishes and the result returns to the caller. Absent, nothing returns and the callee is never busy: for busy to the window's end, give its `until`. */
  endedAt?: number
  /** Which attempt this record is. */
  attempt?: number
  /** Why the call ended, when not by returning, marked where it ended. */
  outcome?: CallOutcome
}

/**
 * A span of the host's clock in equal buckets: `buckets` of them from `since`
 * to `until`. The clock is a monotonic number in the host's own units (a day,
 * a step, a sequence row, a millisecond), never read as a date; equal values
 * are simultaneous.
 */
export interface TimeWindow {
  /** The window's start. */
  since: number
  /** The window's end, after `since`. */
  until: number
  /** How many equal buckets the window is cut into: a positive whole number. */
  buckets: number
}

const sameValues = (a: AxisValues | undefined, b: AxisValues | undefined): boolean => {
  if (a === b) return true
  if (a === undefined || b === undefined) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const k of keys) if (a[k] !== b[k]) return false
  return true
}
const sameList = <T>(a: readonly T[] | undefined, b: readonly T[] | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.length === b.length && a.every((v, i) => v === b[i]))

/** How one field of a graph, node or edge is compared, and what a change to it costs: a `layout` change rebuilds the simulation, a `redraw` one only draws again. */
interface Field<V> {
  readonly on: 'layout' | 'redraw'
  /** Whether two values are one; `all` is false when the redraw fields are not being asked about. */
  readonly same: (a: V, b: V, all: boolean) => boolean
}
type Fields<T> = { readonly [K in keyof T]-?: Field<T[K]> }

const identical: Field<unknown>['same'] = (a, b) => a === b
const layout: Field<unknown> = { on: 'layout', same: identical }
const redraw: Field<unknown> = { on: 'redraw', same: identical }

/** What each field of a node, edge and graph costs when it changes. */
const NODE = {
  id: layout, name: layout, parentId: layout, copyKey: layout, ring: layout, stack: layout,
  payload: layout, span: { on: 'redraw', same: (a, b) => a?.from === b?.from && a?.until === b?.until },
  values: { on: 'layout', same: sameValues }, badges: { on: 'layout', same: sameList },
} satisfies Fields<GraphNode>
const EDGE = {
  id: layout, sourceId: layout, targetId: layout, relation: layout, payload: layout, weight: layout,
  values: { on: 'layout', same: sameValues }, series: { on: 'layout', same: sameList },
  label: redraw,
} satisfies Fields<GraphEdge>
const GRAPH = {
  nodes: { on: 'layout', same: (a, b, all) => sameItems(a, b, NODE, all) },
  edges: { on: 'layout', same: (a, b, all) => sameItems(a, b, EDGE, all) },
  window: { on: 'layout', same: (a, b) => a === b || (a?.since === b?.since && a?.until === b?.until && a?.buckets === b?.buckets) },
  calls: redraw,
} satisfies Fields<Graph>

const sameField = <T extends object>(fields: Fields<T>, a: T, b: T, all: boolean): boolean =>
  (Object.keys(fields) as (keyof T)[]).every(k => {
    const field = fields[k] as Field<unknown>
    return (!all && field.on === 'redraw') || field.same(a[k], b[k], all)
  })

const sameItems = <T extends object>(a: readonly T[], b: readonly T[], fields: Fields<T>, all: boolean): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i] || sameField(fields, x, b[i]!, all))

/** Whether two graphs say the same thing, as the table of fields compares them. A new graph object equal to the last is the sign of a host rebuilding what it could have kept; the view says so once. */
export function graphEquals(a: Graph, b: Graph): boolean {
  return a === b || sameField(GRAPH, a, b, true)
}

/** Whether two graphs differ at most in the fields that only redraw, such as an edge's label: what the simulation builds from is the same. */
export function layoutEquals(a: Graph, b: Graph): boolean {
  return a === b || sameField(GRAPH, a, b, false)
}
