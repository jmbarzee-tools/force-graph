import { describe, expect, it } from 'vitest'
import { readableGraph } from './model'
import { downstreamReach } from './scalar'

// a → b → c under one container: c a leaf, b one level up, a two.
const graph = readableGraph({
  nodes: ['top', 'a', 'b', 'c'].map(id => ({ id, name: id, values: {}, ...(id === 'top' ? {} : { parentId: 'top' }) })),
  edges: [{ id: 'ab', sourceId: 'a', targetId: 'b' }, { id: 'bc', sourceId: 'b', targetId: 'c' }],
})

describe('reach', () => {
  const at = (contrast: number) => downstreamReach.compute(graph, { contrast })

  it('is the downstream reach at a contrast of 1', () => {
    expect(at(1).get('a')).toBeGreaterThan(at(1).get('b')!)
    expect(at(1).get('b')).toBeGreaterThan(0)
  })

  it('takes each value to the power of the contrast, leaves staying 0 and the top staying 1', () => {
    const [flat, sharp] = [at(1), at(3)]
    expect(sharp.get('b')).not.toBe(flat.get('b'))
    expect(sharp.get('b')).toBeCloseTo(flat.get('b')! ** 3)
    expect(sharp.get('c')).toBe(0)
    expect(sharp.get('top')).toBe(1)
  })

  it('clamps a contrast outside its slider to the range, so 0 behaves as 1', () => {
    expect(at(0)).toEqual(at(1))
    expect(at(99)).toEqual(at(6))
  })
})
