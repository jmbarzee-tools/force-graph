import { describe, expect, it } from 'vitest'
import { validateGraph } from '@jmbarzee/force-graph'
import { highlightOf } from '../../src/graph/highlight'
import { engineOf } from '../../src/graph/taxonomy'
import { catalog } from './data'
import { buildGraph } from './graph'
import { LINK, taxonomy } from './taxonomy'

describe('a cross-listed course', () => {
  const graph = buildGraph(catalog)
  const crossListed = graph.edges.filter(e => e.values?.[LINK] === 'cross-listed')

  it('joins its listings, and only those, with a cross-listed edge', () => {
    expect(crossListed.map(e => [e.sourceId, e.targetId])).toEqual([
      ['course:CHEM 310', 'course:BIOL 310'],
      ['course:LING 340', 'course:COMP 340'],
      ['course:IDST 300', 'course:PHIL 300'],
    ])
  })

  it('classifies as the cross-listed type, with nothing to report', () => {
    for (const e of crossListed) expect(engineOf(taxonomy).edgeTypeOf(e, 'course', 'course')).toBe('cross-listed')
    const ids = new Set(crossListed.map(e => e.id))
    expect(validateGraph(graph, taxonomy).filter(d => d.edgeId !== undefined && ids.has(d.edgeId))).toEqual([])
  })

  it('leaves the other listing out of a department’s highlight, both ways', () => {
    const lit = (dept: string) => highlightOf(taxonomy, [graph.nodes.find(n => n.id === dept)!], 'downstream', {
      visibleNodes: graph.nodes,
      visibleEdges: graph.edges,
      visibleIds: new Set(graph.nodes.map(n => n.id)),
      getNode: id => graph.nodes.find(n => n.id === id),
    }, new Set(crossListed.map(e => e.id))).nodes
    expect([lit('dept:CHEM').has('course:CHEM 310'), lit('dept:CHEM').has('course:BIOL 310')]).toEqual([true, false])
    expect([lit('dept:BIOL').has('course:BIOL 310'), lit('dept:BIOL').has('course:CHEM 310')]).toEqual([true, false])
  })
})
