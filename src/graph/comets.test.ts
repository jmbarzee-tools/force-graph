import { describe, expect, it } from 'vitest'
import { COMET_MS, COMETS_PER_EDGE, bucketsPassed, departures, inFlight, progressOf } from './comets'
import type { GraphEdge, TimeWindow } from './model'

const window: TimeWindow = { since: 0, until: 4, buckets: 4 }
const edge = (id: string, series: number[]): GraphEdge => ({ id, sourceId: 'a', targetId: 'b', series })

describe('bucketsPassed', () => {
  it('passes each bucket start the playhead moves over', () => {
    expect(bucketsPassed(0.5, 1.2)).toEqual([1])
    expect(bucketsPassed(1.2, 1.9)).toEqual([])
  })
  it('passes the bucket play starts on', () => {
    expect(bucketsPassed(null, 0)).toEqual([0])
    expect(bucketsPassed(null, 0.5)).toEqual([])
  })
  it('passes only the last few on a long seek, and none moving back to mid-bucket', () => {
    expect(bucketsPassed(0.5, 3.5)).toEqual([2, 3])
    expect(bucketsPassed(3.5, 1.5)).toEqual([])
    expect(bucketsPassed(2, null)).toEqual([])
  })
})

it('passes the bucket a move back lands on the start of', () => {
  expect(bucketsPassed(3.5, 2)).toEqual([2])
  expect(bucketsPassed(3.5, 0)).toEqual([0])
})

describe('departures', () => {
  it('sends one comet per edge active in the bucket, at its count over the peak', () => {
    const sent = departures([edge('e', [0, 4, 8, 0]), edge('f', [0, 0, 2, 0])], window, 8, 2, 100)
    expect(sent).toEqual([{ edgeId: 'e', at: 100, intensity: 1 }, { edgeId: 'f', at: 100, intensity: 0.25 }])
    expect(departures([edge('e', [0, 4, 8, 0])], window, 8, 0, 100)).toEqual([])
  })
  it('sends nothing for an edge whose series does not read against the window', () => {
    expect(departures([edge('e', [1, 1])], window, 1, 0, 0)).toEqual([])
  })
})

describe('a comet', () => {
  it('crosses in the same real time on every edge', () => {
    const c = { edgeId: 'e', at: 1000, intensity: 1 }
    expect(progressOf(c, 1000)).toBe(0)
    expect(progressOf(c, 1000 + COMET_MS / 2)).toBe(0.5)
    expect(progressOf(c, 1000 + COMET_MS * 2)).toBe(1)
  })
  it('lands and leaves the flight; an edge holds the first few and drops the rest', () => {
    const old = { edgeId: 'e', at: 0, intensity: 1 }
    expect(inFlight([old], [], COMET_MS)).toEqual([])
    const burst = Array.from({ length: COMETS_PER_EDGE + 2 }, (_, i) => ({ edgeId: 'e', at: i, intensity: 1 }))
    const kept = inFlight([], burst, 10)
    expect(kept).toHaveLength(COMETS_PER_EDGE)
    expect(kept.map(c => c.at)).toEqual(burst.slice(0, COMETS_PER_EDGE).map(c => c.at))
    const late = [{ edgeId: 'e', at: 9, intensity: 1 }]
    expect(inFlight(kept, late, 10)).toEqual(kept)
    expect(inFlight(kept.slice(0, 1), late, 10)).toHaveLength(2)
  })
})
