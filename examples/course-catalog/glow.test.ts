import { describe, expect, it } from 'vitest'
import { glowOf } from '../../src/graph/coloring'
import { activeGlowsOf } from '../../src/graph/glow'
import { COLORING } from './App'
import { catalog } from './data'
import { buildGraph } from './graph'
import { CAMPUS, PROGRAMME, taxonomy } from './taxonomy'

const graph = buildGraph(catalog)
const sources = glowOf(COLORING.glow, graph, taxonomy)
/** "#RRGGBB" → its hue, in degrees. */
function hueOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}
const colours = (visible: ReadonlySet<string>) => new Map(activeGlowsOf(sources, visible).map(g => [g.id, g.color]))

describe('glow by programme', () => {
  it('opens glowing every programme, faculty by faculty in the catalog’s order, each with members', () => {
    expect(sources.map(s => s.id)).toEqual(catalog.faculties.flatMap(f => catalog.programmes.filter(p => p.faculty === f.id).map(p => p.id)))
    for (const s of sources) expect(s.nodeIds.size).toBeGreaterThan(0)
  })

  it('glows the programmes at least 30° of hue apart, in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const hues = sources.map(s => hueOf(s.color[theme]))
      for (const [i, a] of hues.entries()) for (const b of hues.slice(i + 1)) expect(Math.min(Math.abs(a - b), 360 - Math.abs(a - b))).toBeGreaterThanOrEqual(30)
    }
  })

  it('glows each faculty as one set when none is split', () => {
    expect(glowOf({ axis: PROGRAMME }, graph, taxonomy).map(s => s.id)).toEqual(catalog.faculties.map(f => f.id))
  })

  it('glows a course two programmes list in the first', () => {
    expect([...sources.find(s => s.id === 'bsc-cs')!.nodeIds]).toContain('course:MATH 101')
    expect([...sources.find(s => s.id === 'bsc-biochem')!.nodeIds]).not.toContain('course:MATH 101')
  })

  it('keeps the colours when a filter hides every node of one programme', () => {
    const all = colours(new Set(graph.nodes.map(n => n.id)))
    for (const hidden of sources) {
      const rest = colours(new Set(graph.nodes.map(n => n.id).filter(id => !hidden.nodeIds.has(id))))
      expect(rest.has(hidden.id)).toBe(false)
      for (const [id, colour] of rest) expect(colour).toBe(all.get(id))
    }
  })

  it('glows in different hues when an edge joins two', () => {
    const all = colours(new Set(graph.nodes.map(n => n.id)))
    for (const e of graph.edges) {
      for (const a of sources) {
        for (const b of sources) {
          if (a !== b && a.nodeIds.has(e.sourceId) && b.nodeIds.has(e.targetId)) expect(all.get(a.id)).not.toBe(all.get(b.id))
        }
      }
    }
  })
})

describe('glow by campus', () => {
  it('glows each campus as one set', () => {
    const byCampus = glowOf({ axis: CAMPUS }, graph, taxonomy)
    expect(byCampus.map(s => s.id).sort()).toEqual([...new Set(graph.nodes.flatMap(n => n.values[CAMPUS] ?? []))].sort())
    for (const s of byCampus) for (const id of s.nodeIds) expect(graph.nodes.find(n => n.id === id)!.values[CAMPUS]).toBe(s.id)
  })
})
