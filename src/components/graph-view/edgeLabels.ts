import type { GraphEdge } from '../../graph/model'

/** A label's text, and where it sits on its edge: a share of the line from the lower-id end. */
export interface EdgeLabel { text: string; stop: number }

const STEP = 0.15

/**
 * The labels of the `drawn` edges, from the host's current `edges`: each at the
 * middle, or, for labelled edges between one pair, a step apart about it so
 * their chips never overlap.
 */
export function edgeLabelsOf(drawn: readonly GraphEdge[], edges: readonly GraphEdge[]): Map<string, EdgeLabel> {
  const texts = new Map(edges.flatMap(e => typeof e.label === 'string' && e.label !== '' ? [[e.id, e.label] as const] : []))
  const byPair = new Map<string, string[]>()
  for (const e of drawn) {
    if (!texts.has(e.id)) continue
    const key = e.sourceId < e.targetId ? `${e.sourceId}|${e.targetId}` : `${e.targetId}|${e.sourceId}`
    byPair.set(key, [...(byPair.get(key) ?? []), e.id])
  }
  const labels = new Map<string, EdgeLabel>()
  for (const ids of byPair.values()) ids.forEach((id, i) => labels.set(id, { text: texts.get(id)!, stop: 0.5 + (i - (ids.length - 1) / 2) * STEP }))
  return labels
}
