import { describe, expect, it } from 'vitest'
import { catalog } from './data'
import { buildGraph } from './graph'

describe('a requirement label', () => {
  const labelled = buildGraph(catalog).edges.filter(e => e.label !== undefined)

  it('is its series total, on at least one edge', () => {
    expect(labelled.length).toBeGreaterThan(0)
    for (const edge of labelled) expect(Number(edge.label)).toBe(edge.series!.reduce((a, b) => a + b, 0))
  })
})
