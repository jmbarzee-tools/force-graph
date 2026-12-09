import { describe, expect, it } from 'vitest'
import { edgeOffsetsOf } from './edgeOffsets'

const ab = { id: 'ab', sourceId: 'a', targetId: 'b' }
const ba = { id: 'ba', sourceId: 'b', targetId: 'a' }

describe('edgeOffsetsOf', () => {
  it('spreads a parallel pair 7 px apart, and 14 when either carries traffic both ways', () => {
    expect([...edgeOffsetsOf([ab, ba], new Set()).values()]).toEqual([-3.5, 3.5])
    expect([...edgeOffsetsOf([ab, ba], new Set(['ab', 'ba'])).values()]).toEqual([-7, 7])
    expect([...edgeOffsetsOf([ab, ba], new Set(['ba'])).values()]).toEqual([-7, 7])
  })
  it('leaves a lone edge on the line', () => {
    expect(edgeOffsetsOf([ab], new Set(['ab'])).size).toBe(0)
  })
})
