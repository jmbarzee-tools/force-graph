import { describe, expect, it } from 'vitest'
import { COMET_MS, COMETS_PER_EDGE, AFTERGLOW_MS, afterglowOf, bucketsPassed, departures, inFlight, layerStep, progressOf, settledAt } from './comets'
import type { GraphEdge, TimeWindow } from './model'

const window: TimeWindow = { since: 0, until: 4, buckets: 4 }
const edge = (id: string, series: number[]): GraphEdge => ({ id, sourceId: 'a', targetId: 'b', series })

describe('bucketsPassed', () => {
  // Four buckets of 10 from 100: their starts are 100, 110, 120, 130.
  const clock: TimeWindow = { since: 100, until: 140, buckets: 4 }
  it('passes each bucket start the playhead moves over', () => {
    expect(bucketsPassed(clock, 105, 112)).toEqual([1])
    expect(bucketsPassed(clock, 112, 119)).toEqual([])
    expect(bucketsPassed(clock, 125, 140)).toEqual([3])
  })
  it('passes the bucket play starts on', () => {
    expect(bucketsPassed(clock, null, 100)).toEqual([0])
    expect(bucketsPassed(clock, null, 105)).toEqual([])
  })
  it('passes only the last few on a long seek, and none moving back to mid-bucket', () => {
    expect(bucketsPassed(clock, 105, 135)).toEqual([2, 3])
    expect(bucketsPassed(clock, 135, 115)).toEqual([])
    expect(bucketsPassed(clock, 120, null)).toEqual([])
  })
  it('passes the bucket a move back lands on the start of', () => {
    expect(bucketsPassed(clock, 135, 120)).toEqual([2])
    expect(bucketsPassed(clock, 135, 100)).toEqual([0])
  })
  it('finds a start the clock cannot divide exactly', () => {
    const thirds: TimeWindow = { since: 0, until: 1, buckets: 3 }
    expect(bucketsPassed(thirds, 0.5, 2 / 3)).toEqual([2])
  })
})

describe('departures', () => {
  it('sends one comet per edge active in the bucket, at its count over the peak', () => {
    const sent = departures([edge('e', [0, 4, 8, 0]), edge('f', [0, 0, 2, 0])], window, 8, 2, 100)
    expect(sent).toEqual([{ edgeId: 'e', direction: 'forward', at: 100, intensity: 1 }, { edgeId: 'f', direction: 'forward', at: 100, intensity: 0.25 }])
    expect(departures([edge('e', [0, 4, 8, 0])], window, 8, 0, 100)).toEqual([])
  })
  it('sends nothing for an edge whose series does not read against the window', () => {
    expect(departures([edge('e', [1, 1])], window, 1, 0, 0)).toEqual([])
  })
})

describe('a comet', () => {
  it('crosses in the same real time on every edge', () => {
    const c = { edgeId: 'e', direction: 'forward' as const, at: 1000, intensity: 1 }
    expect(progressOf(c, 1000)).toBe(0)
    expect(progressOf(c, 1000 + COMET_MS / 2)).toBe(0.5)
    expect(progressOf(c, 1000 + COMET_MS * 2)).toBe(1)
  })
  it('leaves its edge an afterglow that fades once it lands, then leaves the flight', () => {
    const old = { edgeId: 'e', direction: 'forward' as const, at: 0, intensity: 1 }
    expect(afterglowOf(old, COMET_MS / 2)).toBe(1)
    expect(afterglowOf(old, COMET_MS + AFTERGLOW_MS / 2)).toBe(0.5)
    expect(inFlight([old], [], COMET_MS)).toEqual([old])
    expect(inFlight([old], [], COMET_MS + AFTERGLOW_MS)).toEqual([])
  })
  it('holds the first few crossing an edge and drops the rest, whatever afterglow is there', () => {
    const burst = Array.from({ length: COMETS_PER_EDGE + 2 }, (_, i) => ({ edgeId: 'e', direction: 'forward' as const, at: i, intensity: 1 }))
    const kept = inFlight([], burst, 10)
    expect(kept).toHaveLength(COMETS_PER_EDGE)
    expect(kept.map(c => c.at)).toEqual(burst.slice(0, COMETS_PER_EDGE).map(c => c.at))
    const late = [{ edgeId: 'e', direction: 'forward' as const, at: 9, intensity: 1 }]
    expect(inFlight(kept, late, 10)).toEqual(kept)
    expect(inFlight(kept.slice(0, 1), late, 10)).toHaveLength(2)
    const landed = { edgeId: 'e', direction: 'forward' as const, at: 10 - COMET_MS, intensity: 1 }
    expect(inFlight([landed, ...kept.slice(1)], late, 10)).toHaveLength(COMETS_PER_EDGE + 1)
  })
})

describe('the layer', () => {
  const comet = { edgeId: 'e', direction: 'forward' as const, at: 0, intensity: 1 }
  it('settles once every comet crossing has landed', () => {
    expect(settledAt([comet, { ...comet, at: 300 }], 500)).toBe(300 + COMET_MS)
    expect(settledAt([comet], COMET_MS + 100)).toBe(COMET_MS + 100)
  })
  it('neither lands a comet nor moves while its clock stands', () => {
    const comets = [comet]
    expect(layerStep(comets, 2000, 2000, true)).toEqual({ comets, moved: false })
    expect(layerStep(comets, 0, COMET_MS + AFTERGLOW_MS, false)).toEqual({ comets: [], moved: true })
    expect(layerStep([], 0, 100, false).moved).toBe(false)
    expect(layerStep([], 0, 100, true).moved).toBe(true)
  })
})
