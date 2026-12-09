import { describe, expect, it } from 'vitest'
import { graphEquals, layoutEquals, type Graph } from './model'

describe('graphEquals', () => {
  it('tells apart two graphs that differ only in a node\'s stack', () => {
    const graph = (stack?: boolean): Graph => ({ nodes: [{ id: 'a', name: 'a', values: {}, stack }], edges: [] })
    expect(graphEquals(graph(), graph())).toBe(true)
    expect(graphEquals(graph(), graph(true))).toBe(false)
  })

  it('tells apart an edge label, which layoutEquals does not', () => {
    const graph = (label?: string): Graph => ({ nodes: [], edges: [{ id: 'e', sourceId: 'a', targetId: 'b', label }] })
    expect(graphEquals(graph('2'), graph('3'))).toBe(false)
    expect(layoutEquals(graph('2'), graph('3'))).toBe(true)
    expect(layoutEquals(graph('2'), { ...graph('2'), edges: [{ id: 'f', sourceId: 'a', targetId: 'b', label: '2' }] })).toBe(false)
  })

  it('tells apart the calls, which layoutEquals does not', () => {
    const graph: Graph = { nodes: [], edges: [], calls: [{ id: 'c', edgeId: 'e', calledAt: 0 }] }
    expect(graphEquals(graph, { ...graph, calls: [] })).toBe(false)
    expect(layoutEquals(graph, { ...graph, calls: [] })).toBe(true)
  })
})
