import { describe, expect, it } from 'vitest'
import { activeGlowsOf, boostGlowsFor, cohesionOf, glowSlotsOf, NODE_FOCUS_STRENGTH } from './glow'
import type { GlowSource } from './glow'
import type { GraphEdge } from './model'

const hue = { light: '#010101', dark: '#fefefe' }
const source = (id: string, ...ids: string[]): GlowSource => ({ id, label: id, nodeIds: new Set(ids), color: hue })

describe('activeGlowsOf', () => {
  const sources = [source('red', 'a', 'b'), source('blue', 'b'), source('green', 'c')]

  it('restricts each source to the visible set and drops the empty', () => {
    expect(activeGlowsOf(sources, new Set(['b', 'c'])).map(g => [g.id, [...g.nodeIds]])).toEqual([['red', ['b']], ['blue', ['b']], ['green', ['c']]])
    expect(activeGlowsOf(sources, new Set(['c'])).map(g => g.id)).toEqual(['green'])
  })

  it('draws each source in its colour for the theme', () => {
    for (const theme of ['light', 'dark'] as const) expect(activeGlowsOf(sources, new Set(['a']), undefined, theme)[0]!.color).toBe(hue[theme])
  })

  it('draws no glow for a source not shown', () => {
    expect(activeGlowsOf(sources, new Set(['a', 'b', 'c']), id => id !== 'red').map(g => g.id)).toEqual(['blue', 'green'])
  })

  it('glows the emphasised source stronger, and boosts any holding a focused node', () => {
    const drawn = activeGlowsOf(sources, new Set(['a', 'b', 'c']), undefined, 'dark', 'green')
    expect(drawn.map(g => g.strength)).toEqual([1, 1, expect.any(Number)])
    expect(drawn[2]!.strength).toBeGreaterThan(1)
    expect(boostGlowsFor(drawn, ['a', null]).map(g => g.strength)).toEqual([NODE_FOCUS_STRENGTH, 1, drawn[2]!.strength])
    expect(boostGlowsFor(drawn, [null])).toBe(drawn)
  })
})

const edge = (sourceId: string, targetId: string): GraphEdge => ({ id: `${sourceId}-${targetId}`, sourceId, targetId })
const value = (...ids: string[]) => ({ nodeIds: new Set(ids), declared: false })

describe('glowSlotsOf', () => {
  it('gives each value its place when no edge joins two', () => {
    expect(glowSlotsOf([value('a'), value('b'), value('c')], [])).toEqual([0, 1, 2])
  })

  it('moves a value off a slot a value whose nodes neighbour its own holds', () => {
    const values = Array.from({ length: 11 }, (_, i) => value(`n${i}`))
    // The eleventh wraps onto the first's slot; an edge between them moves it to the next free one.
    expect(glowSlotsOf(values, [])[10]).toBe(0)
    expect(glowSlotsOf(values, [edge('n0', 'n10')])[10]).toBe(1)
  })

  it('lets a declared value hold no slot', () => {
    const values = Array.from({ length: 11 }, (_, i) => value(`n${i}`))
    values[0] = { ...values[0]!, declared: true }
    expect(glowSlotsOf(values, [edge('n0', 'n10')])[10]).toBe(0)
  })
})

describe('cohesionOf', () => {
  const sources = [source('x', 'a', 'b'), source('y', 'c')]
  const edges = [edge('a', 'b'), edge('b', 'c')]

  it('stiffens only an edge whose ends share a source', () => {
    expect([...cohesionOf(sources, edges, 3)]).toEqual([['a-b', 3]])
  })

  it('answers the default with one shared empty map', () => {
    expect(cohesionOf(sources, edges, 1)).toBe(cohesionOf([], [], 1))
    expect(cohesionOf(sources, edges, 1).size).toBe(0)
  })
})
