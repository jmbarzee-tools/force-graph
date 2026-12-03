import { OTHER, hasOwn } from './axis'
import type { AxisId, AxisLabels, AxisValue, ResolvedAxis } from './axis'
import { groupSlotsOf, nodeGroupsOf } from './groups'
import type { GlowSource, Groups } from './groups'
import type { Graph } from './model'
import { cssSuffix, hueOf, pairOf } from './scheme'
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

/** Where the nodes' colours come from. No fill: the style colours. No ring or glow: none. */
export interface Coloring {
  /** Each node's body. */
  fill?: TierColoring
  /** A ring around each node. */
  ring?: TierColoring
  /** A glow over each value's nodes, as one group; absent, the view's `groups`. */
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
  /** Every key, in slot order, with its legend label, hue and glow weight. */
  keys: ReadonlyMap<string, { label: string; hue: ThemedHue; weight?: number }>
  /** Each ringed node's keys, by node id. */
  of: ReadonlyMap<string, readonly string[]>
}

const NONE: readonly string[] = Object.freeze([])

/** The body of a node a tier draws neutral; ringless and glowless besides. */
export const NEUTRAL_FILL: ThemedColor = pairOf(NEUTRAL_STROKE.color)

/** A tier over one graph: each value some node wears, in `valuesOver` order, and each coloured node's value. */
interface Tier {
  axis: AxisId
  keys: ReadonlyMap<AxisValue, { label: string; color: ThemedColor; weight?: number }>
  of: ReadonlyMap<string, AxisValue>
}

/** Each of `order`'s palette slots. */
type Slots = (order: readonly AxisValue[], axis: ResolvedAxis, graph: Graph) => readonly number[]

/** Its place among the values. */
const inOrder: Slots = order => order.map((_, i) => i)

/** Its `groupSlotsOf` slot, each value's members its subtree's nodes: values whose nodes neighbour each other stand apart. */
const apart: Slots = (order, axis, graph) => {
  const members = new Map(order.map(v => [v, new Set<string>()]))
  for (const node of graph.nodes) {
    const leaf = axis.leafOf(node)
    for (const v of [leaf, ...axis.ancestors(leaf)]) members.get(v)?.add(node.id)
  }
  return groupSlotsOf(order.map(v => ({ id: v, nodeIds: members.get(v)!, color: axis.value(v).color?.light.fill })), graph.edges)
}

/**
 * The tier over `graph`, or undefined when absent or its axis is not the
 * taxonomy's. Each node walks its leaf's sub-groups root first: an off value
 * draws it neutral, an on one or a leaf colours it, a split one hands it to
 * the next. A value's colour is its own, else a palette slot over the whole
 * graph, so neither a filter nor a state recolours another; the catch-all
 * takes no slot and, uncoloured, draws neutral.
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
  return { axis: axis.id, keys, of }
}

const hueOfFill = (color: ThemedColor): ThemedHue => ({ light: color.light.fill, dark: color.dark.fill })

/** The ring a tier gives a graph: each worn value's fill hue; none when absent. */
export function ringOf(tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, labels?: AxisLabels): ResolvedColoring | null {
  const resolved = tierOf(tier, graph, taxonomy, labels, inOrder)
  if (!resolved) return null
  const single = new Map([...resolved.keys.keys()].map(k => [k, Object.freeze([k])]))
  return {
    keys: new Map([...resolved.keys].map(([id, { label, color, weight }]) => [id, { label, hue: hueOfFill(color), weight }])),
    of: new Map([...resolved.of].map(([id, v]) => [id, single.get(v)!])),
  }
}

/** A node's fill: each key's label, colour and custom property, and each node's key. */
export interface Fill {
  /** The axis the fill follows. */
  axis: AxisId
  /** Every key, in slot order, with its legend label, colour, and the custom property its fill is published under (`-border` for its border). */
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
    const cssVar = cssVarsFor([...resolved.keys.keys()])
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

/** A node's hue: its first key's, else undefined. Allocates nothing, for the draw loop. */
export function hueFor(coloring: ResolvedColoring, id: string): ThemedHue | undefined {
  const key = coloring.of.get(id)?.[0]
  return key === undefined ? undefined : coloring.keys.get(key)?.hue
}

/**
 * What the glow follows: one source per value a tier's nodes wear, coloured
 * by its fill hue, named by its label and swelling by its weight. Absent, or
 * on an axis the taxonomy does not declare, the groups, each in its
 * `groupSlotsOf` slot.
 */
export function glowOf(tier: TierColoring | undefined, graph: Graph, taxonomy: Taxonomy, groups: Groups, labels?: AxisLabels): readonly GlowSource[] {
  const resolved = tierOf(tier, graph, taxonomy, labels, apart)
  if (resolved) {
    const members = new Map([...resolved.keys.keys()].map(k => [k, new Set<string>()]))
    for (const [id, v] of resolved.of) members.get(v)!.add(id)
    return [...resolved.keys].map(([id, { label, color, weight }]) => ({ id, label, nodeIds: members.get(id)!, color: hueOfFill(color), weight }))
  }
  const listed = nodeGroupsOf(groups, graph.nodes).groups
  const slots = groupSlotsOf(listed, graph.edges)
  const named = new Map('of' in groups ? groups.keys.map(k => [k.id, k.label]) : [])
  const sources = new Map<string, GlowSource & { nodeIds: Set<string> }>()
  listed.forEach((g, i) => {
    const source = sources.get(g.id) ?? { id: g.id, label: named.get(g.id) ?? g.id, nodeIds: new Set<string>(), color: hueOf(g.color, slots[i]), weight: g.weight }
    sources.set(g.id, source)
    for (const id of g.nodeIds) source.nodeIds.add(id)
  })
  return [...sources.values()]
}

/** One key of a colour channel as drawn. */
export interface ChannelKey {
  /** The key's id: a value, a group, or what a host function answers. */
  id: string
  /** The key's name, as the chips and the hover box give it. */
  label: string
  /** The key's colour in the pane's theme. */
  color: string
  /** Whether a visible node wears the key. */
  visible: boolean
}

/** Each colour channel's keys as drawn, in slot order; a channel that colours by nothing is absent. */
export interface ColorChannels {
  /** The body's fill. */
  fill?: readonly ChannelKey[]
  /** The glow. */
  glow?: readonly ChannelKey[]
  /** The ring. */
  ring?: readonly ChannelKey[]
}

/**
 * Each channel's keys as drawn in `theme`, visible while a node of
 * `visibleIds` wears them. The fill is always present; the glow and the ring
 * when given.
 */
export function colorChannels(fill: Fill, glow: readonly GlowSource[] | undefined, ring: ResolvedColoring | null, visibleIds: ReadonlySet<string>, theme: Theme): ColorChannels {
  const worn = (keysOf: (id: string) => readonly string[] | undefined) => {
    const out = new Set<string>()
    for (const id of visibleIds) for (const key of keysOf(id) ?? NONE) out.add(key)
    return out
  }
  const fillWorn = worn(id => { const key = fill.of.get(id); return key === undefined ? undefined : [key] })
  const ringWorn = ring && worn(id => ring.of.get(id))
  return {
    fill: [...fill.keys].map(([id, { label, color }]) => ({ id, label, color: color[theme].fill, visible: fillWorn.has(id) })),
    glow: glow?.map(({ id, label, color, nodeIds }) => ({ id, label, color: color[theme], visible: [...nodeIds].some(n => visibleIds.has(n)) })),
    ring: ring ? [...ring.keys].map(([id, { label, hue }]) => ({ id, label, color: hue[theme], visible: ringWorn!.has(id) })) : undefined,
  }
}
