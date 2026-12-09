import { describe, expect, it } from 'vitest'
import { validateGraph } from '@jmbarzee/force-graph'
import type { NodeSpan } from '@jmbarzee/force-graph'
import { graph, taxonomy } from './graph'

/** The clock time the example's 1× reaches in its first ten seconds of play. */
const FIRST_SECONDS = 40

describe('the replay', () => {
  it('validates with no diagnostics', () => {
    expect(validateGraph(graph, taxonomy)).toEqual([])
  })

  it('shows a ripple and a shatter in its first seconds', () => {
    const early = graph.calls!.filter(c => c.calledAt <= FIRST_SECONDS)
    const callee = (edgeId: string) => {
      const targetId = graph.edges.find(e => e.id === edgeId)!.targetId
      return graph.nodes.find(n => n.id === targetId)!
    }
    const absent = (span: NodeSpan | undefined, at: number) =>
      span !== undefined && (at < span.from || (span.until !== undefined && at > span.until))
    expect(early.some(c => absent(callee(c.edgeId).span, c.calledAt))).toBe(true)
    expect(early.some(c => c.outcome && c.outcome !== 'unreceived' && (c.endedAt ?? c.startedAt ?? c.calledAt) <= FIRST_SECONDS)).toBe(true)
  })
})
