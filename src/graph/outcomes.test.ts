import { describe, expect, it } from 'vitest'
import { BURST_MS, burstAgeOf, burstsOf, landingOf, liveBursts, mishapsOf } from './outcomes'
import { COMET_MS } from './comets'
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

describe('mishapsOf', () => {
  const mishaps = (c: Call, landing: 'caller' | 'callee' | null) => mishapsOf(c, landing).map(m => [m.outcome, m.end, m.at])

  it('has a call landing on nothing at its callee go unreceived there once, at calledAt, whatever the host gave', () => {
    expect(mishaps(call, 'callee')).toEqual([['unreceived', 'callee', 2]])
    expect(mishaps({ ...call, outcome: 'failed' }, 'callee')).toEqual([['unreceived', 'callee', 2]])
    expect(mishaps({ ...call, outcome: 'unreceived' }, 'callee')).toEqual([['unreceived', 'callee', 2]])
  })
  it('has a result landing on nothing at its caller go unreceived there, beside the host\'s outcome at the callee', () => {
    expect(mishaps(call, 'caller')).toEqual([['unreceived', 'caller', 5]])
    expect(mishaps({ ...call, outcome: 'timedOut' }, 'caller')).toEqual([['timedOut', 'callee', 5], ['unreceived', 'caller', 5]])
  })
  it('puts the host\'s outcome at the callee at the call\'s end: endedAt, else startedAt, else calledAt', () => {
    expect(mishaps({ ...call, outcome: 'failed' }, null)).toEqual([['failed', 'callee', 5]])
    expect(mishaps({ ...call, endedAt: undefined, outcome: 'cancelled' }, null)).toEqual([['cancelled', 'callee', 3]])
    expect(mishaps({ id: 'c', edgeId: 'e', calledAt: 2, outcome: 'timedOut' }, null)).toEqual([['timedOut', 'callee', 2]])
  })
  it('has none for a call that returned', () => {
    expect(mishapsOf(call, null)).toEqual([])
  })
})

describe('bursts', () => {
  const [unreceived] = mishapsOf(call, 'callee')
  const [failed, lost] = mishapsOf({ ...call, outcome: 'failed' }, 'caller')
  const comet = (direction: 'forward' | 'reverse', at: number) => ({ edgeId: 'e', direction, at, intensity: 1, call: { ...call } })

  it('start as the comet carrying their call to their end lands, else at once', () => {
    expect(burstsOf([unreceived!], [comet('forward', 100)], 100)).toEqual([{ mishap: unreceived, at: 100 + COMET_MS }])
    expect(burstsOf([lost!], [comet('reverse', 100)], 150)).toEqual([{ mishap: lost, at: 100 + COMET_MS }])
    // The result leaving the callee carries nothing to it; a comet already landed carries nothing.
    expect(burstsOf([failed!], [comet('reverse', 100)], 100)).toEqual([{ mishap: failed, at: 100 }])
    expect(burstsOf([unreceived!], [comet('forward', 0)], COMET_MS)).toEqual([{ mishap: unreceived, at: COMET_MS }])
  })

  it('show from their start until their fade ends, and are gone after', () => {
    const burst = { mishap: failed!, at: 100 }
    expect([99, 100, 100 + BURST_MS / 2, 100 + BURST_MS].map(t => burstAgeOf(burst, t))).toEqual([null, 0, 0.5, null])
    expect(liveBursts([burst], 99 + BURST_MS)).toEqual([burst])
    expect(liveBursts([burst], 100 + BURST_MS)).toEqual([])
  })
})
