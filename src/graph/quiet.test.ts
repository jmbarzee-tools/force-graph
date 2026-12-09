import { describe, expect, it } from 'vitest'
import { quietUntil } from './quiet'
import type { Call } from './model'

// Ten buckets of one unit; a series counting only in bucket 8.
const window = { since: 0, until: 10, buckets: 10 }
const series = [[0, 0, 0, 0, 0, 0, 0, 0, 3, 0]]

describe('quietUntil', () => {
  it('ends at the next bucket start any series counts in, else the window\'s end', () => {
    expect(quietUntil(window, series, [], [], 0, [])).toBe(8)
    expect(quietUntil(window, series, [], [], 7.5, [])).toBe(8)
    expect(quietUntil(window, series, [], [], 8, [])).toBe(10)
    expect(quietUntil(window, [], [], [], 0, [])).toBe(10)
  })

  it('ends at the next call time or span bound, whichever is first', () => {
    const call: Call = { id: 'c', edgeId: 'e', calledAt: 3, startedAt: 4, endedAt: 5 }
    expect(quietUntil(window, series, [call], [], 0, [call])).toBe(3)
    expect(quietUntil(window, series, [call], [], 5, [call])).toBe(8)
    expect(quietUntil(window, series, [], [{ from: 2, until: 6 }], 0, [])).toBe(2)
    expect(quietUntil(window, series, [], [{ from: 2, until: 6 }], 2, [])).toBe(6)
    expect(quietUntil(window, [], [], [{ from: 2 }], 2, [])).toBe(10)
  })

  it('is not quiet while a call waits or its callee is busy', () => {
    const call: Call = { id: 'c', edgeId: 'e', calledAt: 1, startedAt: 2, endedAt: 4 }
    expect(quietUntil(window, [], [call], [], 1.5, [call])).toBeNull()
    expect(quietUntil(window, [], [call], [], 3, [call])).toBeNull()
    const unended: Call = { id: 'c', edgeId: 'e', calledAt: 1 }
    expect(quietUntil(window, [], [unended], [], 9, [unended])).toBeNull()
    expect(quietUntil(window, [], [call], [], 4, [call])).toBe(10)
    // A call that is not received never waits, but its departure is still an event.
    const lost = { id: 'c', edgeId: 'e', calledAt: 5 }
    expect(quietUntil(window, [], [lost], [], 1, [])).toBe(5)
    expect(quietUntil(window, [], [lost], [], 7, [])).toBe(10)
  })
})
