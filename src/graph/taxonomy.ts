// The taxonomy, as an injected container rather than an imported singleton.
//
// The library owns the *shape* of a taxonomy, a host supplies the *entries*,
// and every consumer resolves through the container it is handed, so the
// graph engine can be pointed at a different taxonomy without editing the
// engine.
//
// Two properties matter more than the shape itself:
//
//   - **Resolution never throws.** A lookup miss returns the declared catch-all.
//     An unguarded miss is a `TypeError` inside a requestAnimationFrame
//     callback, which React error boundaries do not cover: the canvas freezes
//     on its last good frame with no error UI and no console boundary. It
//     looks like a hang, not a lookup failure.
//   - **Resolution allocates nothing.** It sits in the per-frame draw loop and
//     the O(n²) charge loop, so it is a record lookup and a branch, never a
//     constructed object. Every default is filled in here, once, at
//     construction.

import type { ReactNode } from 'react'
import type { Axis, AxisId, AxisMapping, AxisMappingSpec, AxisValues, AxisValue, ResolvedAxis, ResolvedAxisDescriptor } from './axis'
import { OTHER, createAxisMapping, hasOwn, resolveAxis, resolveDescriptor, treeOrder } from './axis'
import type { GraphEdge, GraphNode } from './model'
import type { EdgeType, EdgeTypeId, ValueSpec, ResolvedEdgeType, ResolvedValueSpec } from './shapes'
import { NEUTRAL_STROKE, edgePairs, endpointValues, resolveEdgeType as resolveEdgeTypeDefaults, resolveValueSpec as resolveValueSpecDefaults } from './shapes'
import type { ResolvedScalar, Scalar } from './scalar'
import type { EdgeStroke } from './scheme'
import { cssSuffix, isSchemeColor } from './scheme'
import { BUILT_IN_SCALARS, resolveScalar } from './scalar'
import { GROUPS } from '../filter/types'

/** A highlight. */
export interface Highlight {
  /** The node ids lit. */
  readonly nodes: ReadonlySet<string>
  /** The edge ids lit; absent, every visible edge between lit nodes. */
  readonly edges?: ReadonlySet<string>
}

/** What a highlight rule may read: the visible graph, and a lookup for any node. */
export interface HighlightGraph {
  /** The nodes the filter shows. */
  readonly visibleNodes: readonly GraphNode[]
  /** The edges drawn between them. */
  readonly visibleEdges: readonly GraphEdge[]
  /** The ids of `visibleNodes`. */
  readonly visibleIds: ReadonlySet<string>
  /** Any node by id, visible or not. */
  getNode(id: string): GraphNode | undefined
}

/** Which way a highlight walks from its node: what it depends on, or what depends on it. */
export type HighlightDirection = 'downstream' | 'upstream'

/** The minimum a consumer needs of a node in order to resolve its style. */
export type StyleSubject = { values: AxisValues }

/** What the hover box shows under a node's name: one line, or several — text or a host's own elements. */
export type ContextLine = ReactNode | readonly ReactNode[]

/**
 * The built taxonomy: what a host reads to filter its own records the way the
 * view does (`filterAxes` and `axisFor`, through `passesChosen`), to draw
 * chrome of its own in the scheme's colours (`styleOf`, `styleValues`,
 * `colorVar`), to show a legend (`edgeTypes`) and to match as the view
 * matches (`searchText`). Built once by `createTaxonomy`; derive a variant
 * from the spec, never by spreading this object.
 */
export interface Taxonomy {
  /**
   * The axis this taxonomy resolves style on.
   *
   * One axis, named once. Every other feature elects its own — the physics reads
   * its axis off the force params, filters read theirs off the filter — and no
   * feature composes two.
   */
  styleAxis(): AxisId
  /** Every axis, in declaration order. */
  axes(): readonly ResolvedAxis[]
  /** One axis, or undefined when the spec does not declare it. */
  axis(id: AxisId): ResolvedAxis | undefined
  /**
   * The axes that declare a `filter`, with their per-axis policies, every
   * default filled in. The engine reads only the policies and never
   * enumerates the ids.
   */
  filterAxes(): readonly ResolvedAxisDescriptor[]
  /** One axis's policies, or undefined if the host does not declare it. */
  axisFor(axis: AxisId): ResolvedAxisDescriptor | undefined
  /** Every style value: the style axis's leaves in tree order (top of the hierarchy first). */
  styleValues(): readonly AxisValue[]
  /** Every edge type, in control-panel order, its defaults filled in. */
  edgeTypes(): readonly ResolvedEdgeType[]
  /**
   * The custom property a value's fill is published under (`-border` for its
   * border): `--gv-node-` and the value id in kebab case, or a numbered name
   * when the id kebab-cases to nothing or to another value's name. The one
   * way to learn the name; a host's CSS reads it through `schemeVars` or
   * `schemeStylesheet`.
   */
  colorVar(value: AxisValue): string
  /** What the search control matches against for a node — the host's text, or the name. */
  searchText(node: GraphNode): string
  /**
   * Style, size, physics and summary metadata for a value. Never throws — a
   * value the taxonomy does not declare, and an ABSENT value, both resolve to
   * the catch-all.
   */
  styleOf(value: AxisValue | undefined): ResolvedValueSpec
}

/** The engine's half of a taxonomy: resolution for the draw loop, and the host's hooks. */
export interface TaxonomyEngine {
  /** Every computed scalar a layout axis may key on, its words filled in: the built-ins, then the host's. */
  readonly scalars: readonly ResolvedScalar[]
  /** The host's mappings push and pull may key on, built and marked `declared`, in declaration order. */
  readonly pairMappings: readonly AxisMapping[]
  /** How the canvas strokes an edge of this type; the neutral stroke, said once, for an id the taxonomy does not declare. */
  edgeStrokeFor(id: EdgeTypeId): EdgeStroke
  /** The hover box's context line(s) for a node — the host's, or its parent's name. */
  contextLine(node: GraphNode, parent: GraphNode | undefined): ContextLine
  /** The hover box's context line(s) for an edge — the host's, or none. */
  edgeContextLine(edge: GraphEdge, source: GraphNode, target: GraphNode): ContextLine
  /** The highlight for an active node — the host's refinement of the library's transitive walk in the given direction. */
  highlight(active: GraphNode, base: Highlight, graph: HighlightGraph, direction: HighlightDirection): Highlight
  /** Where a node sits on the style axis, or undefined if it sits nowhere. */
  styleValueOf(subject: StyleSubject): AxisValue | undefined
  /**
   * Short label for a value — one or two characters. Control surfaces render a
   * token per value and have no room for a full name. A value the taxonomy
   * does not declare abbreviates to its own first two characters.
   */
  abbreviationFor(value: AxisValue): string
  /** The custom property a style value's fill is published under for the controls, `--gv-style-` and `colorVar`'s suffix: no fill overwrites it. */
  styleVar(value: AxisValue): string
  /** The same as `styleOf`, addressed by a node. The hot-path entry point. */
  nodeStyleOf(subject: StyleSubject): ResolvedValueSpec
  /**
   * Which declared edge type an edge is, given the style values of its two
   * ORIGINAL endpoints, by [the classification
   * table](https://github.com/jmbarzee/force-graph#classifying-an-edge);
   * undefined when it is untyped. Classified once, on the original
   * endpoints; the type is carried through graduation, so a re-pointed edge
   * keeps its stroke and its spring.
   */
  edgeTypeOf(edge: GraphEdge, src: AxisValue | undefined, tgt: AxisValue | undefined): EdgeTypeId | undefined
  /** Which of two graduated edges on one visible pair survives: the host's choice, or the one kept so far. */
  collapse(kept: GraphEdge, candidate: GraphEdge): GraphEdge
}

const engines = new WeakMap<Taxonomy, TaxonomyEngine>()

/** The engine's half of a taxonomy `createTaxonomy` built; any other object throws. */
export function engineOf(taxonomy: Taxonomy): TaxonomyEngine {
  const engine = engines.get(taxonomy)
  if (engine === undefined) throw new Error('[graph] this taxonomy was not built by createTaxonomy; build a variant from its spec, never by spreading')
  return engine
}

/**
 * What a host declares in order to build an `Taxonomy`: its axes and the
 * one that styles, the edge types and the rule that classifies an edge.
 * Everything with a sensible default is optional.
 */
export interface TaxonomySpec {
  /** Every axis a node is placed on, filtered by or coloured by, in order. */
  axes: readonly Axis[]
  /**
   * The axis every node's style is read on. Its leaves are the style values,
   * top of the hierarchy first: the order places each one's rest band down
   * the stack when it declares none, and orders the control surfaces and the
   * hover box's child counts. Its catch-all is drawn for a value it does not
   * declare and for a node with none; absent, a grey disc with a question
   * mark that rests anywhere in the stack, and a label or colour it leaves
   * out is that disc's.
   */
  styleAxis: AxisId
  /** The edge types, in control-panel order. Absent, none: every edge draws untyped in its relation's stroke, and `validateGraph` says so. */
  edgeTypes?: readonly EdgeType[]
  /**
   * The host's say in classifying an edge, given the style values of its
   * original endpoints and `declared`, the declarations' answer by [the
   * classification
   * table](https://github.com/jmbarzee/force-graph#classifying-an-edge): an
   * id to use, `null` to leave the edge untyped, or undefined to keep
   * `declared`. Required only when two declared types share an edge they
   * cannot tell apart.
   */
  classifyEdge?: (edge: GraphEdge, src: AxisValue | undefined, tgt: AxisValue | undefined, declared: EdgeTypeId | undefined) => EdgeTypeId | null | undefined
  /**
   * Computed scalars this host adds to the built-ins: each reads node
   * metadata — its own payload included — and the graph's structure, and
   * answers a number per node, which the frame maps onto [0, 1] the way the
   * scalar's `normalize` says. Absent, the built-ins alone.
   */
  scalars?: readonly Scalar[]
  /**
   * Coarsenings push and pull may key on: each folds the values of its `axis`
   * into fewer buckets, seven node types into "control" and "work", say.
   * `createTaxonomy` refuses an incoherent one. Absent, none.
   */
  pairMappings?: readonly AxisMappingSpec[]
  /**
   * The hover box's context under the name: what a host wants said there —
   * addressing metadata from its own payload, a parent by another name, an
   * origin — as one line or several. Absent, the line is the parent's name.
   */
  contextLine?: (node: GraphNode, parent: GraphNode | undefined) => ContextLine
  /**
   * The hover box's context for an edge, under its ends: handed the host's
   * edge (the original a graduated edge stands for) and its two nodes.
   * Absent, none.
   */
  edgeContextLine?: (edge: GraphEdge, source: GraphNode, target: GraphNode) => ContextLine
  /**
   * What the search control matches a node on, case-insensitively: a code
   * from the payload beside the name, say. Absent, the name.
   */
  searchText?: (node: GraphNode) => string
  /**
   * The highlight for an active node: given the library's transitive walk
   * from it in `direction`, the host may widen it (members it relates by
   * metadata) or replace it. Absent, the walk is the highlight.
   */
  highlight?: (active: GraphNode, base: Highlight, graph: HighlightGraph, direction: HighlightDirection) => Highlight
  /**
   * When two dependency edges each lose an end to a hidden node and come to
   * run between the same two visible nodes, which of the two originals the
   * drawn edge stands for. Both arguments are the host's own edges, so
   * a host whose edges carry routing metadata may prefer the one that does.
   * Absent, the one met first in the host's edge order is kept. Two edges
   * whose ends are both visible are never collapsed.
   */
  collapse?: (kept: GraphEdge, candidate: GraphEdge) => GraphEdge
}

/** The style axis's catch-all when it declares no `other`. */
const DEFAULT_OTHER: Omit<ValueSpec, 'id' | 'parent' | 'ladder'> = {
  label: 'Other',
  icon: '?',
  color: { light: { fill: '#CBD5E1', border: '#94A3B8' }, dark: { fill: '#64748B', border: '#94A3B8' } },
  size: { r: 10 },
  summaryKind: 'none',
}

/** The fields only the style axis's leaves and its catch-all take: a node is drawn by them. */
const STYLE_FIELDS = ['size', 'physics', 'whenHidden', 'summaryKind', 'ladder'] as const

/**
 * Build the container, refusing an incoherent spec: an axis declared twice
 * or named `@groups`, a style axis no axis declares, a value
 * declared twice, by the catch-all's id or under a parent that is unknown or
 * its own descendant, a style field off the style axis's leaves and
 * catch-all, a weight outside 0..1, an edge type declared twice, running
 * between values nobody declared or naming no value at an end, a ladder id
 * empty or equal to a value's, a colour no reader can parse, a band whose
 * ends cross, a policy outside its vocabulary, a scalar id already taken, a
 * pair mapping declared twice or whose buckets overlap or hold nothing.
 * Every problem is named at once, by its path in the spec.
 * To derive a variant, build one from a spec (`createTaxonomy({ ...spec, … })`);
 * spreading the built object copies closures that still read the original's
 * fields.
 */
export function createTaxonomy(spec: TaxonomySpec): Taxonomy {
  const problems: string[] = []
  // Every colour must be a form every reader parses without a browser (hex,
  // rgb() or hsl()); the canvas would otherwise ignore it silently.
  const colour = (where: string, c: string) => { if (!isSchemeColor(c)) problems.push(`${where} is ${JSON.stringify(c)}, not a hex, rgb() or hsl() colour`) }
  const band = (where: string, b: { min: number; max: number } | undefined) => {
    if (b && !(b.min <= b.max)) problems.push(`${where} runs from ${b.min} to ${b.max}; a band's min must not exceed its max`)
  }
  const checkValue = (where: string, declared: Omit<ValueSpec, 'id'>, styled: boolean) => {
    const c = declared.color
    if (typeof c === 'string') colour(`${where}.color`, c)
    else if (c !== undefined) {
      for (const theme of ['light', 'dark'] as const) {
        const t = c[theme]
        if (typeof t === 'string') colour(`${where}.color.${theme}`, t)
        else {
          colour(`${where}.color.${theme}.fill`, t.fill)
          colour(`${where}.color.${theme}.border`, t.border)
        }
      }
    }
    if (declared.weight !== undefined && !(declared.weight >= 0 && declared.weight <= 1)) problems.push(`${where}.weight is ${declared.weight}, outside 0..1`)
    if (!styled) {
      for (const field of STYLE_FIELDS) {
        if (declared[field] !== undefined) problems.push(`${where}.${field} is a style field; only the style axis's leaves and its catch-all take one`)
      }
      return
    }
    if (declared.whenHidden !== undefined && declared.whenHidden !== 'ascend' && declared.whenHidden !== 'splice') {
      problems.push(`${where}.whenHidden is ${JSON.stringify(declared.whenHidden)}, not 'ascend' or 'splice'`)
    }
    if (declared.summaryKind !== undefined && declared.summaryKind !== 'children' && declared.summaryKind !== 'degree' && declared.summaryKind !== 'none') {
      problems.push(`${where}.summaryKind is ${JSON.stringify(declared.summaryKind)}, not 'children', 'degree' or 'none'`)
    }
    band(`${where}.physics.band.x`, declared.physics?.band?.x)
    band(`${where}.physics.band.y`, declared.physics?.band?.y)
  }
  const axisIds = new Set<AxisId>()
  let styleGroups = new Set<AxisValue | undefined>()
  for (const a of spec.axes) {
    if (axisIds.has(a.id)) problems.push(`axis ${JSON.stringify(a.id)} is declared twice`)
    if (a.id === GROUPS) problems.push(`axis ${JSON.stringify(a.id)} is the group filter's entry; name the axis otherwise`)
    axisIds.add(a.id)
    const where = `axes.${a.id}`
    const onStyle = a.id === spec.styleAxis
    const ids = new Set<AxisValue>()
    const parentOf = new Map<AxisValue, AxisValue | undefined>()
    for (const v of a.values ?? []) {
      if (ids.has(v.id)) problems.push(`${where}.values.${v.id} is declared twice`)
      if (v.id === OTHER) problems.push(`${where}.values.${v.id}.id is the catch-all's; declare it as other`)
      ids.add(v.id)
      parentOf.set(v.id, v.parent)
    }
    const groups = new Set(parentOf.values())
    if (onStyle) styleGroups = groups
    for (const v of a.values ?? []) {
      const at = `${where}.values.${v.id}`
      if (v.parent !== undefined && !ids.has(v.parent)) problems.push(`${at}.parent is ${JSON.stringify(v.parent)}, which ${where} does not declare`)
      const path = [v.id]
      let p = v.parent
      while (p !== undefined && !path.includes(p)) { path.push(p); p = parentOf.get(p) }
      if (p === v.id) problems.push(`${at}.parent runs in a cycle (${[...path, p].join(' → ')})`)
      checkValue(at, v, onStyle && !groups.has(v.id))
    }
    if (a.other) checkValue(`${where}.other`, a.other, onStyle)
    const emptyMeans = a.filter === true ? undefined : a.filter?.emptyMeans
    if (emptyMeans !== undefined && emptyMeans !== 'all' && emptyMeans !== 'none') {
      problems.push(`${where}.filter.emptyMeans is ${JSON.stringify(emptyMeans)}, not 'all' or 'none'`)
    }
  }
  if (!axisIds.has(spec.styleAxis)) problems.push(`styleAxis is ${JSON.stringify(spec.styleAxis)}, which axes does not declare`)
  const style = spec.axes.find(a => a.id === spec.styleAxis)
  const styleSpecs = new Map((style?.values ?? []).map(v => [v.id, v]))
  const values = treeOrder(style?.values ?? []).filter(v => !styleGroups.has(v))
  const valueSet = new Set<AxisValue>(values)
  // The custom-property name is the value id in kebab case where that is
  // unique and non-empty; a value whose id kebab-cases to nothing or to
  // another value's name takes a numbered one, so any string a host's data
  // produces is a value.
  const suffixCount = new Map<string, number>()
  for (const v of values) suffixCount.set(cssSuffix(v), (suffixCount.get(cssSuffix(v)) ?? 0) + 1)
  const suffixOf = new Map<AxisValue, string>()
  values.forEach((v, i) => {
    const kebab = cssSuffix(v)
    suffixOf.set(v, kebab !== '' && suffixCount.get(kebab) === 1 ? kebab : `v${i + 1}`)
  })
  for (const v of values) {
    // A collapsed ladder is a token named by its id, so the id is no value's.
    const { ladder } = styleSpecs.get(v)!
    const where = `axes.${spec.styleAxis}.values.${v}.ladder`
    if (ladder === '') problems.push(`${where} is empty; name the ladder, or leave it out`)
    else if (ladder !== undefined && valueSet.has(ladder)) problems.push(`${where} is ${JSON.stringify(ladder)}, a style value's id; name the ladder apart from its values`)
  }
  const edgeIds = new Set<EdgeTypeId>()
  const pairKey = (relation: string, a: AxisValue, b: AxisValue) => JSON.stringify(a <= b ? [relation, a, b] : [relation, b, a])
  const byPair = new Map<string, EdgeType[]>()
  const declaredEdgeTypes = spec.edgeTypes ?? []
  for (const e of declaredEdgeTypes) {
    if (edgeIds.has(e.id)) problems.push(`edge type ${JSON.stringify(e.id)} is declared twice`)
    edgeIds.add(e.id)
    if (e.stroke?.color?.light !== undefined) colour(`edgeTypes.${e.id}.stroke.color.light`, e.stroke.color.light)
    if (e.stroke?.color?.dark !== undefined) colour(`edgeTypes.${e.id}.stroke.color.dark`, e.stroke.color.dark)
    for (const end of ['sources', 'targets'] as const) {
      if (e[end] === undefined) continue
      const declared = endpointValues(e[end], values)
      if (declared.length === 0) problems.push(`edgeTypes.${e.id}.${end} names no value; name at least one, or leave it out for any`)
      declared.forEach((v, i) => {
        const at = `edgeTypes.${e.id}.${end}${declared.length > 1 ? `[${i}]` : ''} is ${JSON.stringify(v)}`
        if (styleGroups.has(v)) problems.push(`${at}, a sub-group of the style axis; name its leaves`)
        else if (!valueSet.has(v)) problems.push(`${at}, which the style axis does not declare`)
      })
    }
    if (e.relation !== 'containment' && e.relation !== 'dependency') {
      problems.push(`edgeTypes.${e.id}.relation is ${JSON.stringify(e.relation)}, not 'containment' or 'dependency'`)
    }
    if (e.direction !== undefined && e.relation === 'containment') {
      problems.push(`edgeTypes.${e.id}.direction is declared on a containment type, which runs from child to container; leave it out`)
    } else if (e.direction !== undefined && e.direction !== 'directed' && e.direction !== 'undirected') {
      problems.push(`edgeTypes.${e.id}.direction is ${JSON.stringify(e.direction)}, not 'directed' or 'undirected'`)
    }
    if (e.match !== undefined) {
      // An empty match would be "specific" and win every edge on its pair,
      // leaving a type without one unreachable; it is refused, not read as absent.
      if (Object.keys(e.match).length === 0) problems.push(`edgeTypes.${e.id}.match is empty; leave it out`)
      for (const [axis, value] of Object.entries(e.match)) {
        if (typeof value !== 'string') problems.push(`edgeTypes.${e.id}.match.${axis} is ${JSON.stringify(value)}, not a value`)
      }
    }
    // Indexed under every pair it runs between; a type on several pairs is
    // a candidate on each.
    for (const [s, t] of edgePairs(e, values)) {
      const key = pairKey(e.relation, s, t)
      const sharing = byPair.get(key) ?? []
      if (!sharing.includes(e)) sharing.push(e)
      byPair.set(key, sharing)
    }
  }
  // Two types nothing tells apart: as many ends named, the same orientation
  // and the same `match` (or none). Only the host's rule can settle those.
  const named = (t: EdgeType): number => +(t.sources !== undefined) + +(t.targets !== undefined)
  const sameMatch = (a: EdgeType, b: EdgeType): boolean => {
    if (a.match === undefined || b.match === undefined) return a.match === b.match
    const keys = Object.keys(a.match)
    return keys.length === Object.keys(b.match).length && keys.every(k => a.match![k] === b.match![k])
  }
  if (!spec.classifyEdge) {
    const sameOrientedPair = (a: EdgeType, b: EdgeType): boolean => edgePairs(a, values).some(([s, t]) => edgePairs(b, values).some(([s2, t2]) => s === s2 && t === t2))
    const said = new Set<string>()
    for (const [key, types] of byPair) {
      for (let i = 0; i < types.length; i++) {
        for (let j = i + 1; j < types.length; j++) {
          const a = types[i], b = types[j]
          const once = `${a.id}\u0000${b.id}`
          if (said.has(once) || named(a) !== named(b) || !sameOrientedPair(a, b) || !sameMatch(a, b)) continue
          said.add(once)
          problems.push(`edge types ${JSON.stringify(a.id)} and ${JSON.stringify(b.id)} run between the same values with the same relation (${JSON.parse(key)[0]}) and nothing tells them apart; give one a match on an edge axis, declare them in opposite orientations, or give classifyEdge`)
        }
      }
    }
  }
  const scalars = [...BUILT_IN_SCALARS, ...(spec.scalars ?? [])].map(resolveScalar)
  const scalarIds = new Set<string>()
  for (const sc of scalars) {
    if (scalarIds.has(sc.id)) problems.push(`scalar ${JSON.stringify(sc.id)} is declared twice (the built-ins are reach, degree and depth)`)
    scalarIds.add(sc.id)
  }
  const pairMappings: AxisMapping[] = []
  const mappingIds = new Set<string>()
  for (const m of spec.pairMappings ?? []) {
    if (mappingIds.has(m.id)) problems.push(`pair mapping ${JSON.stringify(m.id)} is declared twice`)
    mappingIds.add(m.id)
    try {
      pairMappings.push({ ...createAxisMapping(m), declared: true })
    } catch (e) {
      problems.push((e as Error).message)
    }
  }
  if (problems.length > 0) throw new Error(`taxonomy is incoherent: ${problems.join('; ')}`)

  // Every default filled in once. The specs are one object per value for
  // the life of the container: the draw loop compares them by reference.
  const n = values.length
  const specs: Record<AxisValue, ResolvedValueSpec> = Object.create(null)
  values.forEach((v, i) => { specs[v] = resolveValueSpecDefaults(styleSpecs.get(v)!, i, n) })
  // The catch-all rests anywhere in the stack: it is nobody's tier.
  const otherSpec = style!.other ?? DEFAULT_OTHER
  const catchAll = resolveValueSpecDefaults({ id: OTHER, ...otherSpec, label: otherSpec.label ?? DEFAULT_OTHER.label, color: otherSpec.color ?? DEFAULT_OTHER.color }, 0, 1)
  if (n > 0 && otherSpec.physics?.band?.y === undefined) {
    catchAll.physics.band.y = { min: specs[values[0]].physics.band.y.min, max: specs[values[n - 1]].physics.band.y.max }
  }
  const edgeTypes = declaredEdgeTypes.map(e => resolveEdgeTypeDefaults(e, values))
  const strokeById = new Map(edgeTypes.map(e => [e.id, e.stroke] as const))
  const unstroked = new Set<string>()
  const edgeStrokeFor = (id: EdgeTypeId): EdgeStroke => {
    const stroke = strokeById.get(id)
    if (stroke) return stroke
    if (!unstroked.has(id)) {
      unstroked.add(id)
      console.warn(`[graph] edge type ${JSON.stringify(id)} has no stroke: the taxonomy does not declare it; drawing it neutral`)
    }
    return NEUTRAL_STROKE
  }
  const satisfies = (edge: GraphEdge, match: Readonly<Record<AxisId, AxisValue>>): boolean => {
    for (const axis of Object.keys(match)) if (edge.values?.[axis] !== match[axis]) return false
    return true
  }
  // What the declarations say an edge is: of the types of its relation on its
  // endpoint pair whose `match` it satisfies, the first by the classification
  // table's precedence. The candidates are in declaration order and the sort
  // is stable.
  const declaredTypeOf = (edge: GraphEdge, src: AxisValue | undefined, tgt: AxisValue | undefined): EdgeTypeId | undefined => {
    if (src === undefined || tgt === undefined) return undefined
    const candidates = byPair.get(pairKey(edge.relation === 'containment' ? 'containment' : 'dependency', src, tgt))
    if (candidates === undefined) return undefined
    const matched = (t: EdgeType): number => +(t.match !== undefined)
    const oriented = (t: EdgeType): number => +edgePairs(t, values).some(([s, g]) => s === src && g === tgt)
    return candidates
      .filter(t => t.match === undefined || satisfies(edge, t.match))
      .sort((a, b) => named(b) - named(a) || matched(b) - matched(a) || oriented(b) - oriented(a))[0]?.id
  }
  const edgeTypeOf = (edge: GraphEdge, src: AxisValue | undefined, tgt: AxisValue | undefined): EdgeTypeId | undefined => {
    const declared = declaredTypeOf(edge, src, tgt)
    const said = spec.classifyEdge?.(edge, src, tgt, declared)
    return said === null ? undefined : said ?? declared
  }

  // Warn once per unrecognized value, and once PER ONTOLOGY: this resolves per
  // node per frame, so a warning on every miss buries the first under sixty a
  // second — but a process-global set would also silence a second taxonomy that
  // is missing the same value, which is a different bug being hidden by the
  // de-duplication meant for the first.
  const warned = new Set<string>()
  const styleOf = (value: AxisValue | undefined): ResolvedValueSpec => {
    // `hasOwn`, not a plain index: values are host-supplied strings, and
    // `specs['constructor']` on a table with a prototype would walk the chain
    // and return the `Object` function. The table has no prototype, and the
    // check keeps that from mattering.
    const spec = value !== undefined && hasOwn(specs, value) ? specs[value] : undefined
    if (spec !== undefined) return spec
    const label = value ?? '<absent>'
    if (value !== OTHER && !warned.has(label)) {
      warned.add(label)
      console.warn(styleGroups.has(label)
        ? `[graph] a node names ${JSON.stringify(label)}, a sub-group of the style axis, not a leaf; drawing it as the catch-all.`
        : `[graph] no style declared for value ${JSON.stringify(label)}; drawing it as the catch-all. ` +
          'The graph will render, but this node is drawn with placeholder styling.')
    }
    return catchAll
  }
  const { styleAxis } = spec
  const styleValueOf = (subject: StyleSubject): AxisValue | undefined => subject.values[styleAxis]
  const abbreviationFor = (value: AxisValue): string => byId.get(styleAxis)!.value(value).abbreviation
  const suffix = (value: AxisValue): string => suffixOf.get(value) ?? (cssSuffix(value) || 'undeclared')
  const axes = spec.axes.map(a => resolveAxis(a, a.id === styleAxis ? styleOf : undefined))
  const byId = new Map(axes.map(a => [a.id, a]))
  const filterAxes = axes.flatMap(a => (a.filter ? [resolveDescriptor(a, a.filter, a.id === styleAxis)] : []))
  const byAxis = new Map(filterAxes.map(d => [d.id, d]))
  const taxonomy: Taxonomy = {
    styleAxis: () => styleAxis,
    axes: () => axes,
    axis: id => byId.get(id),
    filterAxes: () => filterAxes,
    axisFor: id => byAxis.get(id),
    styleValues: () => values,
    edgeTypes: () => edgeTypes,
    colorVar: value => `--gv-node-${suffix(value)}`,
    styleOf,
    searchText: spec.searchText ?? (node => node.name),
  }
  engines.set(taxonomy, {
    abbreviationFor,
    styleVar: value => `--gv-style-${suffix(value)}`,
    scalars,
    pairMappings,
    edgeStrokeFor,
    styleValueOf,
    // Hot path: one property read, one record lookup, one branch. No allocation
    // — this runs per node per frame in the draw loop.
    nodeStyleOf: subject => styleOf(styleValueOf(subject)),
    edgeTypeOf,
    collapse: spec.collapse ?? (kept => kept),
    contextLine: spec.contextLine ?? ((_node, parent) => parent?.name),
    edgeContextLine: spec.edgeContextLine ?? (() => undefined),
    highlight: spec.highlight ?? ((_active, base) => base),
  })
  return taxonomy
}
