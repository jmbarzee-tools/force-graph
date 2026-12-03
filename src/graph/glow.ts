// The glow the Graph view draws: one source per value of the glow axis a node
// wears, over the WHOLE graph. The view settles membership and palette slots
// once per graph and tier, then restricts each source to the visible set on
// every render and drops the empty — so a value keeps its colour when a filter
// hides others.

import type { AxisValue } from './axis'
import type { GraphEdge } from './model'
import type { Theme, ThemedHue } from './scheme'
import { PALETTE } from './scheme'

// Glow intensity multiplier for the value its control emphasises (hovered in
// its legend, vs. the default 1). Drives both brightness and — since the
// canvas swells focused glows — halo/corridor size.
const HOVER_STRENGTH = 2.2

// Glow intensity multiplier for the value that holds the node currently
// hovered/selected on the canvas. This is the antidote to "tons of glows": with
// many faint ones shown at once, moving over the graph makes the one under the
// pointer surface, so the user can read which value any node wears without
// hunting in the legend. It brightens *and* swells the glow (see
// GLOW_FOCUS_SWELL in GraphCanvas) so it clearly lifts out of the field.
/** The glow strength of the value holding the hovered or selected node. */
export const NODE_FOCUS_STRENGTH = 2.2

/** One glow value over the whole graph: the nodes it colours, its hue per theme, its label, its swell. */
export interface GlowSource {
  /** The value. */
  id: AxisValue
  /** Its name in a legend. */
  label: string
  /** The nodes it colours, visible or not. */
  nodeIds: ReadonlySet<string>
  /** Its hue in each theme. */
  color: ThemedHue
  /** 0..1: how far its halo and corridor swell. */
  weight?: number
}

/**
 * Each value's palette slot, over the whole graph: in order, its own place in
 * the palette, or the next one no earlier undeclared value whose nodes
 * neighbour its own holds; its own place again once every slot is held. Never
 * reads the visible set, so a filter recolours nothing.
 */
export function glowSlotsOf(values: readonly { nodeIds: ReadonlySet<string>; declared: boolean }[], edges: readonly GraphEdge[]): number[] {
  const size = PALETTE.length
  const valuesOf = new Map<string, number[]>()
  values.forEach((v, i) => {
    for (const id of v.nodeIds) {
      const of = valuesOf.get(id) ?? []
      if (of.length === 0) valuesOf.set(id, of)
      of.push(i)
    }
  })
  const joined = values.map(() => new Set<number>())
  for (const e of edges) {
    for (const a of valuesOf.get(e.sourceId) ?? []) {
      for (const b of valuesOf.get(e.targetId) ?? []) if (a !== b) { joined[a].add(b); joined[b].add(a) }
    }
  }
  const slots: number[] = []
  values.forEach((_, i) => {
    const held = new Set([...joined[i]].filter(j => j < i && !values[j].declared).map(j => slots[j]))
    const free = Array.from({ length: size }, (_, k) => (i + k) % size).find(s => !held.has(s))
    slots.push(free ?? i % size)
  })
  return slots
}

const NO_COHESION: ReadonlyMap<string, number> = new Map()

/** `factor` for each edge whose two ends share a source; none when the factor is 1. */
export function cohesionOf(sources: readonly GlowSource[], edges: readonly GraphEdge[], factor: number): ReadonlyMap<string, number> {
  if (factor === 1) return NO_COHESION
  const out = new Map<string, number>()
  for (const e of edges) if (sources.some(g => g.nodeIds.has(e.sourceId) && g.nodeIds.has(e.targetId))) out.set(e.id, factor)
  return out
}

/** A glow as the canvas draws it. */
export interface Glow {
  /** Its value. */
  id: string
  /** The glow's colour in the theme. */
  color: string
  /** The glow's intensity: 1, or more for a value that is emphasised or holds the hovered or selected node. */
  strength: number
  /** The value's visible nodes. */
  nodeIds: ReadonlySet<string>
  /** The value's `weight`. */
  weight?: number
}

/**
 * The glows as drawn: the sources `shown`, each restricted to the visible set
 * (filter-as-source-of-truth), the empty dropped, each in its colour for the
 * theme — so hiding one value recolours none of the others.
 */
export function activeGlowsOf(sources: readonly GlowSource[], visibleIds: ReadonlySet<string>, shown: (id: string) => boolean = () => true, theme: Theme = 'dark', emphasized: string | null = null): Glow[] {
  const out: Glow[] = []
  for (const g of sources) {
    if (!shown(g.id)) continue
    const nodeIds = new Set<string>()
    for (const id of g.nodeIds) if (visibleIds.has(id)) nodeIds.add(id)
    if (nodeIds.size === 0) continue
    out.push({ id: g.id, strength: g.id === emphasized ? HOVER_STRENGTH : 1, nodeIds, color: g.color[theme], weight: g.weight })
  }
  return out
}

/** The active glows with any that holds one of the given nodes glowing at `NODE_FOCUS_STRENGTH`; the same array when none does. */
export function boostGlowsFor(
  glows: Glow[],
  focusIds: Array<string | null>,
): Glow[] {
  const ids = focusIds.filter((id): id is string => !!id)
  if (ids.length === 0) return glows
  let changed = false
  const boosted = glows.map(g => {
    if (ids.some(id => g.nodeIds.has(id))) {
      changed = true
      return { ...g, strength: Math.max(g.strength, NODE_FOCUS_STRENGTH) }
    }
    return g
  })
  return changed ? boosted : glows
}
