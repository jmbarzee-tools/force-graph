import type { GraphEdge } from '../../graph/model'
import { isContainment } from '../../graph/model'

/** The gap, in pixels, between parallel edges of one pair; doubled when any of them carries traffic both ways, so their comet lanes keep apart. */
export const PARALLEL_GAP = 7

/**
 * Lane offsets, in screen pixels, for dependency edges that share a pair of
 * endpoints, by edge id: each pair of two or more spread about the line.
 * `twoWay` names the edges with traffic both ways.
 */
export function edgeOffsetsOf(edges: readonly GraphEdge[], twoWay: ReadonlySet<string>): Map<string, number> {
  const byPair = new Map<string, string[]>()
  for (const e of edges) {
    if (isContainment(e)) continue
    const key = e.sourceId < e.targetId ? `${e.sourceId}|${e.targetId}` : `${e.targetId}|${e.sourceId}`
    const list = byPair.get(key)
    if (list) list.push(e.id); else byPair.set(key, [e.id])
  }
  const out = new Map<string, number>()
  for (const ids of byPair.values()) {
    if (ids.length < 2) continue
    const gap = ids.some(id => twoWay.has(id)) ? 2 * PARALLEL_GAP : PARALLEL_GAP
    ids.forEach((id, i) => out.set(id, (i - (ids.length - 1) / 2) * gap))
  }
  return out
}
