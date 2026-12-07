import { OTHER, hasOwn } from './axis'
import type { AxisId, AxisLabels, AxisValue, ResolvedAxis } from './axis'
import { glowSlotsOf } from './glow'
import type { GlowSource } from './glow'
import type { Graph } from './model'
import { cssSuffix, glyphOf, hueOf, pairOf } from './scheme'
import type { Theme, ThemedColor, ThemedHue } from './scheme'
import { NEUTRAL_STROKE } from './shapes'
import { styleLabelFor } from './simulation'
import type { Taxonomy } from './taxonomy'
import { isPlainRecord } from '../json'

/** What a tier does with a value's nodes: colour them, draw them neutral, or (on a sub-group) let each child decide. */
export type TierState = 'off' | 'on' | 'split'

/** One tier: the axis it reads, and each value's state; a value it does not list is on. */
export interface TierColoring {
  /** The axis whose values colour the tier. */
  axis: AxisId
  /** Each listed value's state, by own key. */
  values?: Readonly<Record<AxisValue, TierState>>
}

/** Where the nodes' colours come from, tier by tier. */
export interface Coloring {
  /** Each node's body. */
  fill?: TierColoring
  /** A ring around each node. */
  ring?: TierColoring
  /** A glow over each value's nodes. */
  glow?: TierColoring
}

const TIERS: readonly string[] = ['fill', 'ring', 'glow'] satisfies readonly (keyof Coloring)[]
const STATES: readonly unknown[] = ['off', 'on', 'split'] satisfies readonly TierState[]

/** The colouring JSON.stringify wrote, or undefined when `value` is not that shape. */
export function coloringFromJSON(value: unknown): Coloring | undefined {
  if (!isPlainRecord(value)) return undefined
  const out: Record<string, TierColoring> = {}
  for (const [tier, stored] of Object.entries(value)) {
    if (!TIERS.includes(tier) || !isPlainRecord(stored) || typeof stored.axis !== 'string') return undefined
    const { axis, values } = stored
    if (values === undefined) out[tier] = { axis }
    else if (isPlainRecord(values) && Object.values(values).every(s => STATES.includes(s))) out[tier] = { axis, values: { ...values } as Record<AxisValue, TierState> }
    else return undefined
  }
  return out
}

/** Whether two tiers say the same: their axis, and each value's state. */
export function tiersEqual(a: TierColoring | undefined, b: TierColoring | undefined): boolean {
  if (a === b) return true
  if (!a || !b || a.axis !== b.axis) return false
  const states = Object.entries(a.values ?? {})
  const other = b.values ?? {}
  return states.length === Object.keys(other).length && states.every(([v, s]) => hasOwn(other, v) && other[v] === s)
}

/** A ring over one graph. */
export interface ResolvedColoring {
  /** Every key, in slot order, with its label, hue and glow weight. */
  keys: ReadonlyMap<string, { label: string; hue: ThemedHue; weight?: number }>
  /** Each ringed node's key, by node id. */
  of: ReadonlyMap<string, string>
}

/** The body of a node a tier draws neutral; ringless and glowless besides. */
export const NEUTRAL_FILL: ThemedColor = pairOf(NEUTRAL_STROKE.color)

/** A tier over one graph: every value in `valuesOver` order, with its colour whatever its state; those some node wears, with their colours; and each coloured node's value. */
interface Tier {
  axis: AxisId
  order: readonly AxisValue[]
  colors: ReadonlyMap<AxisValue, ThemedColor>
  keys: ReadonlyMap<AxisValue, { label: string; color: ThemedColor; weight?: number }>
  of: ReadonlyMap<string, AxisValue>
}

/** Each of `order`'s palette slots. */
type Slots = (order: readonly AxisValue[], axis: ResolvedAxis, graph: Graph) => readonly number[]

/** Its place among the values. */
const inOrder: Slots = order => order.map((_, i) => i)

/** Its `glowSlotsOf` slot, each value's members its subtree's nodes: values whose nodes neighbour each other stand apart. The catch-all, last, takes none. */
const apart: Slots = (order, axis, graph) => {
  const values = order.filter(v => v !== OTHER)
  const members = new Map(values.map(v => [v, new Set<string>()]))
  for (const node of graph.nodes) {
    const leaf = axis.leafOf(node)
    for (const v of [leaf, ...axis.ancestors(leaf)]) members.get(v)?.add(node.id)
  }
  return glowSlotsOf(values.map(v => ({ nodeIds: members.get(v)!, declared: axis.value(v).color !== undefined })), graph.edges)
}

/**
 * The tier over `graph`, or undefined when absent or its axis is not the
 * taxonomy's. Each node walks its leaf's sub-groups root first: an off value
 * draws it neutral, an on one or a leaf colours it, a split one hands it to
 * the next.
 */
function tierOf(tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, labels: AxisLabels | undefined, slots: Slots): Tier | undefined {
  const axis = tier && taxonomy.axis(tier.axis)
  if (!axis) return undefined
  const states = tier.values ?? {}
  const order = axis.valuesOver(graph.nodes)
  const slot = slots(order, axis, graph)
  const named = new Map(order.map((v, i) => {
    const { label, color, weight } = axis.value(v, labels)
    return [v, { label, weight, color: color ?? (v === OTHER ? undefined : pairOf(hueOf(undefined, slot[i]))) }]
  }))
  const of = new Map<string, AxisValue>()
  for (const node of graph.nodes) {
    const leaf = axis.leafOf(node)
    for (const v of [leaf, ...axis.ancestors(leaf)].reverse()) {
      const state = hasOwn(states, v) ? states[v] : 'on'
      if (state === 'split' && axis.children(v).length > 0) continue
      if (state !== 'off' && named.get(v)!.color) of.set(node.id, v)
      break
    }
  }
  const worn = new Set(of.values())
  const keys = new Map(order.flatMap(v => {
    const { label, color, weight } = named.get(v)!
    return worn.has(v) ? [[v, { label, color: color!, weight }] as const] : []
  }))
  const colors = new Map(order.flatMap(v => { const { color } = named.get(v)!; return color ? [[v, color] as const] : [] }))
  return { axis: axis.id, order, colors, keys, of }
}

const hueOfFill = (color: ThemedColor): ThemedHue => ({ light: color.light.fill, dark: color.dark.fill })

/** The ring a tier gives a graph: each worn value's fill hue; none when absent. */
export function ringOf(tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, labels?: AxisLabels): ResolvedColoring | null {
  const resolved = tierOf(tier, graph, taxonomy, labels, inOrder)
  if (!resolved) return null
  return {
    keys: new Map([...resolved.keys].map(([id, { label, color, weight }]) => [id, { label, hue: hueOfFill(color), weight }])),
    of: resolved.of,
  }
}

/** A node's fill: each key's label, colour and custom property, and each node's key. */
export interface Fill {
  /** The axis the fill follows. */
  axis: AxisId
  /** Every key, in slot order, with its label, colour, and the custom property its fill is published under (`-border` for its border). */
  keys: ReadonlyMap<string, { label: string; color: ThemedColor; cssVar: string }>
  /** Each keyed node's key, by node id. */
  of: ReadonlyMap<string, string>
  /** What a keyless node wears: set by a tier, which draws it neutral; absent on the style colours. */
  neutral?: ThemedColor
}

/**
 * The fill a tier gives a graph: each worn value's colour as a body's fill
 * and border, an off node neutral. Absent, or on an axis the taxonomy does
 * not declare, it is every declared style's own colour. Keys are named
 * through `labels`.
 */
export function fillOf(tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, labels?: AxisLabels): Fill {
  const resolved = tierOf(tier, graph, taxonomy, labels, inOrder)
  if (resolved) {
    const cssVar = cssVarsFor(resolved.order)
    const keys = new Map([...resolved.keys].map(([id, { label, color }]) => [id, { label, color, cssVar: cssVar.get(id)! }]))
    return { axis: resolved.axis, keys, of: resolved.of, neutral: NEUTRAL_FILL }
  }
  const styleAxis = taxonomy.styleAxis()
  const labelFor = styleLabelFor(taxonomy, labels)
  const keys = new Map(taxonomy.styleValues().map(v => [v, { label: labelFor(v), color: taxonomy.styleOf(v).color, cssVar: taxonomy.colorVar(v) }]))
  const of = new Map<string, string>()
  for (const node of graph.nodes) {
    const v = node.values[styleAxis]
    if (v !== undefined && keys.has(v)) of.set(node.id, v)
  }
  return { axis: styleAxis, keys, of }
}

/**
 * Each key's custom property: `--gv-node-` and the key in kebab case,
 * numbered from 2 where an earlier key took the name (`c`, `c-2`), and
 * `k<slot>` where it kebab-cases to nothing.
 */
function cssVarsFor(keys: readonly string[]): Map<string, string> {
  const taken = new Set<string>()
  return new Map(keys.map((key, slot) => {
    const stem = cssSuffix(key) || `k${slot + 1}`
    let name = stem
    for (let n = 2; taken.has(name); n++) name = `${stem}-${n}`
    taken.add(name)
    return [key, `--gv-node-${name}`]
  }))
}

/** A node's fill and border: its key's, else the fill's neutral, else `fallback`. Allocates nothing, for the draw loop. */
export function pairFor(fill: Fill, id: string, fallback: ThemedColor): ThemedColor {
  const key = fill.of.get(id)
  return (key !== undefined && fill.keys.get(key)?.color) || fill.neutral || fallback
}

/** A node's hue: its key's, else undefined. Allocates nothing, for the draw loop. */
export function hueFor(coloring: ResolvedColoring, id: string): ThemedHue | undefined {
  const key = coloring.of.get(id)
  return key === undefined ? undefined : coloring.keys.get(key)?.hue
}

/**
 * What the glow follows: one source per value a tier's nodes wear, coloured
 * by its fill hue, named by its label and swelling by its weight. None when
 * absent, or on an axis the taxonomy does not declare.
 */
export function glowOf(tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, labels?: AxisLabels): readonly GlowSource[] {
  const resolved = tierOf(tier, graph, taxonomy, labels, apart)
  if (!resolved) return []
  const members = new Map([...resolved.keys.keys()].map(k => [k, new Set<string>()]))
  for (const [id, v] of resolved.of) members.get(v)!.add(id)
  return [...resolved.keys].map(([id, { label, color, weight }]) => ({ id, label, nodeIds: members.get(id)!, color: hueOfFill(color), weight }))
}

/** One value as a tier draws it. */
export interface TierRow {
  /** On the tree's axis. */
  id: AxisValue
  /** Its name, through `labels`. */
  label: string
  /** Its own colour on this tier in the pane's theme, whatever its state; neutral for an uncoloured catch-all. */
  color: string
  /** The colour its icon is drawn in on `color`. */
  glyph: string
  /** Its icon; empty when it has none. */
  icon: string
  /** Visible nodes on it or under it. */
  count: number
  /** As the tier reads it: unlisted is `on`, a leaf is never `split`. */
  state: TierState
  /** [] for a leaf. */
  children: readonly TierRow[]
}

/** A tier's axis and its values, roots first in `valuesOver` order. */
export interface TierTree {
  /** The axis the tier reads. */
  axis: AxisId
  /** The roots. */
  rows: readonly TierRow[]
}

/**
 * Tier `name`'s values as the canvas draws them in `theme`, each counting the
 * nodes of `visibleIds` on it or under it. Undefined when absent, or on an
 * axis the taxonomy does not declare.
 */
export function tierTree(name: keyof Coloring, tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, labels: AxisLabels | undefined, visibleIds: ReadonlySet<string>, theme: Theme): TierTree | undefined {
  const resolved = tierOf(tier, graph, taxonomy, labels, name === 'glow' ? apart : inOrder)
  if (!resolved) return undefined
  const axis = taxonomy.axis(resolved.axis)!
  const states = tier!.values ?? {}
  const count = new Map<AxisValue, number>()
  for (const node of graph.nodes) {
    if (!visibleIds.has(node.id)) continue
    const leaf = axis.leafOf(node)
    for (const v of [leaf, ...axis.ancestors(leaf)]) count.set(v, (count.get(v) ?? 0) + 1)
  }
  const rowOf = (id: AxisValue): TierRow => {
    const children = axis.children(id).map(rowOf)
    const state = hasOwn(states, id) ? states[id] : 'on'
    const { label, icon } = axis.value(id, labels)
    const pair = (resolved.colors.get(id) ?? NEUTRAL_FILL)[theme]
    return {
      id,
      label,
      color: pair.fill,
      glyph: glyphOf(pair),
      icon,
      count: count.get(id) ?? 0,
      state: state === 'split' && children.length === 0 ? 'on' : state,
      children,
    }
  }
  return { axis: resolved.axis, rows: resolved.order.filter(v => axis.ancestors(v).length === 0).map(rowOf) }
}

/** The tier an absent fill draws: the style axis, every sub-group split, so each leaf wears its own style colour. */
export function styleTier(taxonomy: Taxonomy): TierColoring {
  const axis = taxonomy.axis(taxonomy.styleAxis())!
  return { axis: axis.id, values: Object.fromEntries(axis.valuesOver([]).filter(v => axis.children(v).length > 0).map(v => [v, 'split' as const])) }
}

/** What a click on a value's box makes its state: a leaf turns off and on, a sub-group runs on, off, split. */
export function nextState(state: TierState, isGroup: boolean): TierState {
  if (!isGroup) return state === 'off' ? 'on' : 'off'
  return state === 'on' ? 'off' : state === 'off' ? 'split' : 'on'
}

/** `coloring` with one value's state on tier `name`, which it holds: `on` unlists the value, and a tier listing none drops `values`. */
export function withState(coloring: Coloring, name: keyof Coloring, value: AxisValue, state: TierState): Coloring {
  const { axis, values = {} } = coloring[name]!
  const kept = Object.entries(values).filter(([v]) => v !== value)
  const next = Object.fromEntries(state === 'on' ? kept : [...kept, [value, state]])
  return { ...coloring, [name]: Object.keys(next).length > 0 ? { axis, values: next } : { axis } }
}
