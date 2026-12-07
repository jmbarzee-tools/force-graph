// What the controls offer: only what the post-filter visible set holds — a
// push token per bucket some visible node falls in, a column per such
// bucket on each layout axis, and a pull token per spring category some
// visible edge falls in. The simulation springs exactly the edges the canvas
// draws, a graduated edge on its drawn pair with the spring of the host edge
// it stands for; so the categories are read over those host edges, and a
// token tunes every edge of its category on screen.

import type { GraphEdge } from '../../graph/model'
import type { PhysicsSubject, ResolvedPhysics } from '../../graph/forces'
import { isScalarAxis, presentBuckets, presentSpringCategories } from '../../graph/forces'

export interface PresentSets {
  readonly push: ReadonlySet<string>
  readonly bandX: ReadonlySet<string>
  readonly bandY: ReadonlySet<string>
  readonly springs: ReadonlySet<string>
}

/** The sets, from the visible nodes and the host edge each visible edge stands for. */
export function presentSetsOf(
  visibleNodes: readonly (PhysicsSubject & { id: string })[],
  sprungOrigins: readonly GraphEdge[],
  resolved: ResolvedPhysics,
  getNode: (id: string) => PhysicsSubject | undefined,
): PresentSets {
  return {
    push: new Set(presentBuckets(visibleNodes, resolved.push)),
    bandX: isScalarAxis(resolved.bandX) ? new Set<string>() : new Set(presentBuckets(visibleNodes, resolved.bandX)),
    bandY: isScalarAxis(resolved.bandY) ? new Set<string>() : new Set(presentBuckets(visibleNodes, resolved.bandY)),
    springs: presentSpringCategories(resolved.spring, sprungOrigins, getNode),
  }
}

/** The host edge each visible edge stands for (`origins`, by drawn id), or the visible edge itself where the host holds none. */
export function sprungOriginsOf(
  visibleEdges: readonly GraphEdge[],
  origins: ReadonlyMap<string, string>,
  edgeOf: (id: string) => GraphEdge | undefined,
): GraphEdge[] {
  return visibleEdges.map(e => edgeOf(origins.get(e.id) ?? e.id) ?? e)
}
