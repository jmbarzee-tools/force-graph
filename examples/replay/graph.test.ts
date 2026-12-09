import { describe, expect, it } from 'vitest'
import { validateGraph } from '@jmbarzee/force-graph'
import { graph, taxonomy } from './graph'

describe('the replay', () => {
  it('validates with no diagnostics', () => {
    expect(validateGraph(graph, taxonomy)).toEqual([])
  })
})
