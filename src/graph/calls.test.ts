import { describe, expect, it } from 'vitest'
import { busyAt, callTimesValid, crossings, playableCalls, twoWayEdges, waitingAt } from './calls'
import type { Call } from './model'

// Called at 1, waits to 2, busy to 4.
const full: Call = { id: 'full', edgeId: 'e', calledAt: 1, startedAt: 2, endedAt: 4 }
const sent = (from: number | null, to: number | null, calls: readonly Call[] = [full]) =>
  crossings(calls, from, to).map(c => `${c.call.id} ${c.direction}`)

describe('callTimesValid', () => {
  it('takes finite times in order, any absent one skipped', () => {
    expect(callTimesValid(full)).toBe(true)
    expect(callTimesValid({ id: 'c', edgeId: 'e', calledAt: 1, endedAt: 1 })).toBe(true)
    expect(callTimesValid({ ...full, startedAt: 0 })).toBe(false)
    expect(callTimesValid({ ...full, endedAt: 1.5 })).toBe(false)
    expect(callTimesValid({ id: 'c', edgeId: 'e', calledAt: 3, endedAt: 2 })).toBe(false)
    expect(callTimesValid({ ...full, calledAt: NaN })).toBe(false)
    expect(callTimesValid({ ...full, endedAt: Infinity })).toBe(false)
  })
})

describe('playableCalls', () => {
  it('keeps the calls on an edge the graph holds with their times in order', () => {
    const lost = { ...full, id: 'lost', edgeId: 'x' }
    const backwards = { ...full, id: 'backwards', startedAt: 0 }
    expect(playableCalls({ edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }], calls: [full, lost, backwards] })).toEqual([full])
    expect(playableCalls({ edges: [] })).toEqual([])
  })
})

describe('crossings', () => {
  it('sends a comet out as the playhead passes calledAt, and one back as it passes endedAt', () => {
    expect(sent(0, 1)).toEqual(['full forward'])
    expect(sent(1, 3.9)).toEqual([])
    expect(sent(3.9, 4)).toEqual(['full reverse'])
    expect(sent(0, 5)).toEqual(['full forward', 'full reverse'])
  })
  it('sends nothing back for a call with no endedAt', () => {
    expect(sent(0, 9, [{ id: 'signal', edgeId: 'e', calledAt: 1, startedAt: 1 }])).toEqual(['signal forward'])
  })
  it('sends nothing back for a call that does not return, which takes none of a seek\'s times', () => {
    const other: Call = { id: 'other', edgeId: 'e', calledAt: 0.5 }
    expect(crossings([full, other], 0, 5, c => c !== full).map(c => `${c.call.id} ${c.direction}`)).toEqual(['full forward', 'other forward'])
  })
  it('from the whole window or moving back, sends only what is at the playhead; to the whole window, nothing', () => {
    expect(sent(null, 1)).toEqual(['full forward'])
    expect(sent(null, 2)).toEqual([])
    expect(sent(5, 4)).toEqual(['full reverse'])
    expect(sent(5, 3)).toEqual([])
    expect(sent(0, null)).toEqual([])
  })
  it('sends what is at the last two times a long seek passes, each time all at once', () => {
    const at = (id: string, calledAt: number): Call => ({ id, edgeId: 'e', calledAt })
    expect(sent(0, 10, [at('a', 1), at('b', 2), at('c', 3), at('d', 3)])).toEqual(['b forward', 'c forward', 'd forward'])
  })
})

describe('waitingAt and busyAt', () => {
  const waiting = (at: number, calls: readonly Call[] = [full]) => waitingAt(calls, at).map(c => c.id)
  const busy = (at: number, calls: readonly Call[] = [full]) => busyAt(calls, at).map(c => c.id)

  it('waits from calledAt until startedAt, then is busy until endedAt', () => {
    expect([0.5, 1, 1.5, 2, 3, 4].map(t => [waiting(t).length, busy(t).length])).toEqual([[0, 0], [1, 0], [1, 0], [0, 1], [0, 1], [0, 0]])
  })
  it('does not wait when it starts as it is called', () => {
    expect(waiting(1, [{ ...full, startedAt: 1 }])).toEqual([])
    expect(busy(1, [{ ...full, startedAt: 1 }])).toEqual(['full'])
  })
  it('waits until it ends when it never starts, or for good, and is never busy', () => {
    const unreceived: Call = { id: 'unreceived', edgeId: 'e', calledAt: 1, endedAt: 3, outcome: 'timedOut' }
    const lost: Call = { id: 'lost', edgeId: 'e', calledAt: 1 }
    expect([2.9, 3].map(t => waiting(t, [unreceived]))).toEqual([['unreceived'], []])
    expect(waiting(1e9, [lost])).toEqual(['lost'])
    expect([2, 1e9].map(t => busy(t, [unreceived, lost]))).toEqual([[], []])
  })
  it('plays a retry as its own record under the same id', () => {
    const tries: Call[] = [
      { id: 'r', edgeId: 'e', calledAt: 1, startedAt: 1, endedAt: 2, attempt: 1, outcome: 'failed' },
      { id: 'r', edgeId: 'e', calledAt: 3, startedAt: 4, endedAt: 5, attempt: 2 },
    ]
    const attempts = (calls: Call[]) => calls.map(c => c.attempt)
    expect(attempts(busyAt(tries, 1.5))).toEqual([1])
    expect(attempts(waitingAt(tries, 2.5))).toEqual([])
    expect(attempts(waitingAt(tries, 3.5))).toEqual([2])
    expect(attempts(busyAt(tries, 4.5))).toEqual([2])
    expect(crossings(tries, 0, 9).map(c => [c.call.attempt, c.direction])).toEqual([[2, 'forward'], [2, 'reverse']])
  })
})

describe('twoWayEdges', () => {
  it('names the edges any of whose calls has an endedAt', () => {
    const calls: Call[] = [{ id: 'a', edgeId: 'one', calledAt: 1 }, { id: 'b', edgeId: 'two', calledAt: 1, endedAt: 2 }, { id: 'c', edgeId: 'one', calledAt: 2 }]
    expect([...twoWayEdges(calls)]).toEqual(['two'])
  })
})
