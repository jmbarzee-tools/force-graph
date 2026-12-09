import { describe, expect, it } from 'vitest'
import { endMarksOf, landingOf, marksAt } from './outcomes'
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
  it('lands nowhere for a caller already absent as it calls', () => {
    expect(landingOf(call, until(1), always)).toBe(null)
    expect(landingOf(call, { span: { from: 3 } }, always)).toBe(null)
  })
  it('reaches an end present at the very time', () => {
    expect(landingOf(call, until(5), until(2))).toBe(null)
  })
})

describe('endMarksOf', () => {
  const marks = (c: Call, landing: 'caller' | 'callee' | null) => endMarksOf(c, landing).map(m => [m.outcome, m.end, m.from])

  it('marks a call landing on nothing at its callee once, unreceived there from calledAt, whatever the host gave', () => {
    expect(marks(call, 'callee')).toEqual([['unreceived', 'callee', 2]])
    expect(marks({ ...call, outcome: 'failed' }, 'callee')).toEqual([['unreceived', 'callee', 2]])
    expect(marks({ ...call, outcome: 'unreceived' }, 'callee')).toEqual([['unreceived', 'callee', 2]])
  })
  it('marks a result landing on nothing at its caller unreceived there, beside the host\'s outcome at the callee', () => {
    expect(marks(call, 'caller')).toEqual([['unreceived', 'caller', 5]])
    expect(marks({ ...call, outcome: 'timedOut' }, 'caller')).toEqual([['timedOut', 'callee', 5], ['unreceived', 'caller', 5]])
  })
  it('marks the host\'s outcome at the callee from the call\'s end: endedAt, else startedAt, else calledAt', () => {
    expect(marks({ ...call, outcome: 'failed' }, null)).toEqual([['failed', 'callee', 5]])
    expect(marks({ ...call, endedAt: undefined, outcome: 'cancelled' }, null)).toEqual([['cancelled', 'callee', 3]])
    expect(marks({ id: 'c', edgeId: 'e', calledAt: 2, outcome: 'timedOut' }, null)).toEqual([['timedOut', 'callee', 2]])
  })
  it('marks nothing for a call that returned', () => {
    expect(endMarksOf(call, null)).toEqual([])
  })
})

describe('marksAt', () => {
  it('shows a mark from its time on, and every mark over the whole window', () => {
    const [mark] = endMarksOf({ ...call, outcome: 'failed' }, null)
    expect([4.9, 5, 9].map(t => marksAt([mark!], t).length)).toEqual([0, 1, 1])
    expect(marksAt([mark!], null)).toEqual([mark])
  })
})
