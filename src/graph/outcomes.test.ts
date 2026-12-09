import { describe, expect, it } from 'vitest'
import { endMarkOf, landingOf, marksAt } from './outcomes'
import type { Call } from './model'

const call: Call = { id: 'c', edgeId: 'e', calledAt: 2, startedAt: 3, endedAt: 5 }
const always = {}
const until = (t: number) => ({ span: { from: 0, until: t } })

describe('landingOf', () => {
  it('lands on nothing at a callee absent as it is called, else at a caller absent as the result returns', () => {
    expect(landingOf(call, always, always)).toBe(null)
    expect(landingOf(call, always, until(1))).toBe('callee')
    expect(landingOf(call, always, { span: { from: 2.5 } })).toBe('callee')
    expect(landingOf(call, until(4), always)).toBe('caller')
    expect(landingOf(call, until(1), until(1))).toBe('callee')
    expect(landingOf({ ...call, endedAt: undefined }, until(4), always)).toBe(null)
  })
  it('reaches an end present at the very time', () => {
    expect(landingOf(call, until(5), until(2))).toBe(null)
  })
})

describe('endMarkOf', () => {
  it('marks a call landing on nothing unreceived at that end, from the comet that carries it there', () => {
    expect(endMarkOf(call, 'callee')).toEqual({ call, outcome: 'unreceived', end: 'callee', from: 2 })
    expect(endMarkOf(call, 'caller')).toEqual({ call, outcome: 'unreceived', end: 'caller', from: 5 })
  })
  it('draws one mark for a call the host marks unreceived that also lands on nothing', () => {
    const lost = { ...call, outcome: 'unreceived' as const }
    expect(endMarkOf(lost, 'callee')).toEqual({ call: lost, outcome: 'unreceived', end: 'callee', from: 2 })
  })
  it('marks the host\'s outcome at the callee from the call\'s end: endedAt, else startedAt, else calledAt', () => {
    const at = (c: Call) => endMarkOf(c, null)
    expect(at({ ...call, outcome: 'failed' })).toMatchObject({ outcome: 'failed', end: 'callee', from: 5 })
    expect(at({ ...call, endedAt: undefined, outcome: 'cancelled' })).toMatchObject({ from: 3 })
    expect(at({ id: 'c', edgeId: 'e', calledAt: 2, outcome: 'timedOut' })).toMatchObject({ from: 2 })
  })
  it('marks nothing for a call that returned', () => {
    expect(endMarkOf(call, null)).toBe(null)
  })
})

describe('marksAt', () => {
  it('shows a mark from its time on, and every mark over the whole window', () => {
    const mark = endMarkOf({ ...call, outcome: 'failed' }, null)!
    expect([4.9, 5, 9].map(t => marksAt([mark], t).length)).toEqual([0, 1, 1])
    expect(marksAt([mark], null)).toEqual([mark])
  })
})
