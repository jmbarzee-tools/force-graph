import { describe, expect, it } from 'vitest'
import { NEUTRAL_FILL, colorChannels, coloringFromJSON, fillOf, glowOf, hueFor, pairFor, ringOf, tiersEqual } from './coloring'
import type { Coloring, TierColoring } from './coloring'
import { groupSlotsOf } from './groups'
import type { NodeGroup } from './groups'
import { OTHER } from './axis'
import type { GraphEdge, GraphNode } from './model'
import { PALETTE, pairOf } from './scheme'
import type { ValueSpec } from './shapes'
import { createTaxonomy } from './taxonomy'

const style = (id: string, label: string, light: string, dark: string): ValueSpec => ({
  id, label, color: { light: { fill: light, border: light }, dark: { fill: dark, border: dark } },
})
const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [
    { id: 'kind', label: 'kind', values: [style('service', 'Service', '#111111', '#eeeeee'), style('queue', 'Queue', '#222222', '#dddddd'), style('store', 'Store', '#333333', '#cccccc')], filter: { emptyMeans: 'all' } },
    { id: 'team', label: 'team', values: ['blue', 'green', 'red'].map(id => ({ id, label: id.toUpperCase() })), filter: { emptyMeans: 'all' } },
    // warm ⊃ { hot ⊃ { red, orange }, yellow }, and cool, coloured, beside them.
    {
      id: 'hue', label: 'hue', values: [
        { id: 'warm' }, { id: 'hot', parent: 'warm' }, { id: 'red', parent: 'hot' }, { id: 'orange', parent: 'hot' }, { id: 'yellow', parent: 'warm' },
        { id: 'cool', color: '#0000ff', weight: 0.5 },
      ],
      other: { color: '#999999' },
    },
    { id: 'site', label: 'site' },
  ],
})
const node = (id: string, values: Record<string, string>): GraphNode => ({ id, name: id, values })
const nodes = [node('a', { kind: 'queue', team: 'red' }), node('b', { kind: 'service', team: 'blue' }), node('c', { kind: 'service', team: 'green' }), node('d', {})]
const graph = { nodes, edges: [] }
const hues = [node('r', { hue: 'red' }), node('o', { hue: 'orange' }), node('y', { hue: 'yellow' }), node('c', { hue: 'cool' }), node('w', { hue: 'warm' }), node('n', {})]
const hueGraph = { nodes: hues, edges: [] }
/** Each node's fill key, undefined where it draws neutral. */
const keysOf = (tier: TierColoring, of = hueGraph) => { const fill = fillOf(tier, of, taxonomy); return of.nodes.map(n => fill.of.get(n.id)) }

describe('a tier', () => {
  it('colours every value when it lists none, each in its slot among the values', () => {
    const fill = fillOf({ axis: 'team' }, graph, taxonomy)
    expect([...fill.keys].map(([id, k]) => [id, k.label, k.color])).toEqual([
      ['blue', 'BLUE', pairOf(PALETTE[0])], ['green', 'GREEN', pairOf(PALETTE[1])], ['red', 'RED', pairOf(PALETTE[2])],
    ])
    expect(nodes.map(n => fill.of.get(n.id))).toEqual(['red', 'blue', 'green', undefined])
  })

  it('no longer takes a by', () => {
    // @ts-expect-error: the by forms are gone.
    const tier: TierColoring = { by: 'axis', axis: 'team' }
    expect(tier.axis).toBe('team')
  })

  it('draws an off value neutral, still keyed by nothing, and keeps every other slot', () => {
    const fill = fillOf({ axis: 'team', values: { blue: 'off' } }, graph, taxonomy)
    expect(fill.of.has('b')).toBe(false)
    expect(pairFor(fill, 'b', taxonomy.styleOf('service').color)).toBe(NEUTRAL_FILL)
    expect(fill.keys.get('green')!.color).toEqual(pairOf(PALETTE[1]))
    expect(fill.keys.has('blue')).toBe(false)
  })

  it('colours a whole subtree by an on sub-group', () => {
    expect(keysOf({ axis: 'hue' })).toEqual(['warm', 'warm', 'warm', 'cool', OTHER, OTHER])
    expect(keysOf({ axis: 'hue', values: { hot: 'off' } })).toEqual(['warm', 'warm', 'warm', 'cool', OTHER, OTHER])
  })

  it('hands a split sub-group’s nodes to its children, at depth two, a split leaf reading as on', () => {
    expect(keysOf({ axis: 'hue', values: { warm: 'split' } })).toEqual(['hot', 'hot', 'yellow', 'cool', OTHER, OTHER])
    expect(keysOf({ axis: 'hue', values: { warm: 'split', hot: 'split', orange: 'off', yellow: 'split' } })).toEqual(['red', undefined, 'yellow', 'cool', OTHER, OTHER])
    expect(keysOf({ axis: 'hue', values: { warm: 'split', hot: 'off' } })).toEqual([undefined, undefined, 'yellow', 'cool', OTHER, OTHER])
  })

  it('lands a node naming a sub-group in the catch-all, which wears other.color, else draws neutral', () => {
    const fill = fillOf({ axis: 'hue' }, hueGraph, taxonomy)
    expect(fill.keys.get(OTHER)!.color).toEqual(pairOf({ light: '#999999', dark: '#999999' }))
    expect(fillOf({ axis: 'team' }, graph, taxonomy).of.has('d')).toBe(false)
  })

  it('takes a declared colour, and keeps every slot whatever the states', () => {
    const slots = (tier: TierColoring) => Object.fromEntries([...fillOf(tier, hueGraph, taxonomy).keys].map(([id, k]) => [id, k.color]))
    const all = slots({ axis: 'hue', values: { warm: 'split', hot: 'split' } })
    expect(all.cool).toEqual(pairOf({ light: '#0000ff', dark: '#0000ff' }))
    expect(all.red).toEqual(pairOf(PALETTE[2]))
    expect(slots({ axis: 'hue', values: { warm: 'split', hot: 'split', red: 'off' } }).orange).toEqual(all.orange)
  })

  it('names its keys through labels', () => {
    expect(fillOf({ axis: 'team' }, graph, taxonomy, { team: { red: 'Crimson' } }).keys.get('red')!.label).toBe('Crimson')
  })

  it('ignores a state naming no value on its axis', () => {
    expect(keysOf({ axis: 'hue', values: { purple: 'off' } })).toEqual(keysOf({ axis: 'hue' }))
  })
})

describe('fillOf', () => {
  it('follows the style axis when absent or on an undeclared axis, in the values’ own colours, with no neutral', () => {
    const fill = fillOf(undefined, graph, taxonomy)
    expect(fill.axis).toBe('kind')
    expect([...fill.keys.keys()]).toEqual(['service', 'queue', 'store'])
    expect(fill.keys.get('queue')).toEqual({ label: 'Queue', color: taxonomy.styleOf('queue').color, cssVar: taxonomy.colorVar('queue') })
    expect(nodes.map(n => fill.of.get(n.id))).toEqual(['queue', 'service', 'service', undefined])
    expect(fill.neutral).toBeUndefined()
    expect(fillOf({ axis: 'nowhere' }, graph, taxonomy)).toEqual(fill)
    expect(fillOf(undefined, graph, taxonomy, { kind: { queue: 'Line' } }).keys.get('queue')!.label).toBe('Line')
  })

  it('pairs each key’s colour as fill and border, published under its own name', () => {
    const fill = fillOf({ axis: 'team' }, graph, taxonomy)
    expect(fill.axis).toBe('team')
    expect(fill.keys.get('blue')).toEqual({ label: 'BLUE', color: pairOf(PALETTE[0]), cssVar: '--gv-node-blue' })
    expect(fill.neutral).toBe(NEUTRAL_FILL)
  })

  it('keeps each key’s custom property when another that kebab-cases alike is off', () => {
    const langs = { nodes: ['C', 'C++', 'Ψ'].map(site => node(site, { site })), edges: [] }
    const vars = (tier: TierColoring) => Object.fromEntries([...fillOf(tier, langs, taxonomy).keys].map(([id, k]) => [id, k.cssVar]))
    expect(vars({ axis: 'site' })).toEqual({ C: '--gv-node-c', 'C++': '--gv-node-c-2', Ψ: '--gv-node-k3' })
    expect(vars({ axis: 'site', values: { C: 'off' } })).toEqual({ 'C++': '--gv-node-c-2', Ψ: '--gv-node-k3' })
  })
})

describe('ringOf', () => {
  it('rings none when absent, and each coloured node in its value’s fill hue', () => {
    expect(ringOf(undefined, graph, taxonomy)).toBeNull()
    const ring = ringOf({ axis: 'team', values: { green: 'off' } }, graph, taxonomy)!
    expect([...ring.keys]).toEqual([['blue', { label: 'BLUE', hue: PALETTE[0], weight: undefined }], ['red', { label: 'RED', hue: PALETTE[2], weight: undefined }]])
    expect(hueFor(ring, 'a')).toEqual(PALETTE[2])
    expect(hueFor(ring, 'c')).toBeUndefined()
    expect(hueFor(ring, 'd')).toBeUndefined()
  })
})

describe('glowOf', () => {
  it('follows the groups when absent, each in its groupSlotsOf slot and carrying its weight', () => {
    const groups: NodeGroup[] = Array.from({ length: 11 }, (_, i) => ({ id: `g${i}`, nodeIds: new Set([`n${i}`]), weight: i / 10 }))
    const edges: GraphEdge[] = [{ id: 'e', sourceId: 'n0', targetId: 'n10' }]
    const sources = glowOf(undefined, { nodes: groups.map(g => node([...g.nodeIds][0]!, {})), edges }, taxonomy, groups)
    const slots = groupSlotsOf(groups, edges)
    expect(slots[10]).toBe(1)
    expect(sources.map(s => [s.id, [...s.nodeIds], s.color, s.weight])).toEqual(groups.map((g, i) => [g.id, [...g.nodeIds], PALETTE[slots[i]!], g.weight]))
  })

  it('has no sources with no glow and no groups', () => {
    expect(glowOf(undefined, graph, taxonomy, [])).toEqual([])
  })

  it('reads derived groups with their labels', () => {
    const sources = glowOf(undefined, graph, taxonomy, { keys: [{ id: 'x', label: 'Ex' }], of: n => (n.id === 'a' ? ['x'] : []) })
    expect(sources.map(s => [s.id, s.label, [...s.nodeIds]])).toEqual([['x', 'Ex', ['a']]])
  })

  it('glows each worn value’s nodes as one source, an off value’s none, with its weight', () => {
    const sources = glowOf({ axis: 'hue', values: { warm: 'off' } }, hueGraph, taxonomy, [])
    expect(sources.map(s => [s.id, [...s.nodeIds], s.weight])).toEqual([['cool', ['c'], 0.5], [OTHER, ['w', 'n'], undefined]])
  })

  it('sets two undeclared neighbouring values apart, a declared colour wins, and an uncoloured catch-all holds no slot', () => {
    const twins = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', values: [{ id: 'x' }, { id: 'y' }, { id: 'z', color: '#123456' }] }] })
    const glow = (edges: GraphEdge[]) => glowOf({ axis: 'team' }, { nodes: [node('a', { team: 'x' }), node('b', { team: 'y' }), node('c', { team: 'z' }), node('d', {})], edges }, twins, [])
    const [x, y, z] = glow([{ id: 'e', sourceId: 'a', targetId: 'b' }]).map(s => s.color)
    expect(x).not.toEqual(y)
    expect(z).toEqual({ light: '#123456', dark: '#123456' })
    const beside = glow([{ id: 'e', sourceId: 'd', targetId: 'b' }])
    expect(beside.map(s => [s.id, s.color])).toEqual([['x', PALETTE[0]], ['y', PALETTE[1]], ['z', { light: '#123456', dark: '#123456' }]])
  })
})

describe('tiersEqual', () => {
  it('holds two tiers equal by axis and each value’s state', () => {
    expect(tiersEqual({ axis: 'team' }, { axis: 'team', values: {} })).toBe(true)
    expect(tiersEqual({ axis: 'team', values: { red: 'off' } }, { axis: 'team', values: { red: 'off' } })).toBe(true)
    expect(tiersEqual({ axis: 'team', values: { red: 'off' } }, { axis: 'team', values: { red: 'split' } })).toBe(false)
    expect(tiersEqual({ axis: 'team', values: { red: 'off' } }, { axis: 'team', values: { blue: 'off' } })).toBe(false)
    expect(tiersEqual({ axis: 'team' }, { axis: 'site' })).toBe(false)
    expect(tiersEqual(undefined, { axis: 'team' })).toBe(false)
  })
})

describe('coloringFromJSON', () => {
  it('reads back what JSON.stringify wrote, for each state and tier', () => {
    const coloring: Coloring = { fill: { axis: 'team', values: { red: 'off', blue: 'on' } }, ring: { axis: 'hue', values: { warm: 'split' } }, glow: { axis: 'site' } }
    expect(coloringFromJSON(JSON.parse(JSON.stringify(coloring)))).toEqual(coloring)
    expect(coloringFromJSON({})).toEqual({})
  })

  it('refuses any other shape', () => {
    for (const bad of [null, [], 'fill', { halo: { axis: 'team' } }, { fill: { axis: 3 } }, { fill: 'team' }, { fill: { axis: 'team', values: { red: 'dim' } } }, { fill: { axis: 'team', values: ['off'] } }]) {
      expect(coloringFromJSON(bad)).toBeUndefined()
    }
  })

  it('reads values by own key only', () => {
    const values = JSON.parse('{"__proto__": "off"}')
    expect(coloringFromJSON({ fill: { axis: 'team', values } })!.fill!.values).toEqual(values)
    expect(coloringFromJSON({ fill: { axis: 'team', values: Object.create({ red: 'off' }) } })).toBeUndefined()
  })
})

describe('colorChannels', () => {
  const fill = fillOf({ axis: 'team' }, graph, taxonomy)
  const sources = glowOf({ axis: 'kind' }, graph, taxonomy, [])
  const ring = ringOf({ axis: 'team', values: { blue: 'off', green: 'off' } }, graph, taxonomy)

  it('gives each key its label and its colour in the theme, visible while a visible node wears it', () => {
    const channels = colorChannels(fill, sources, ring, new Set(['b', 'c']), 'dark')
    expect(channels.fill).toEqual([
      { id: 'blue', label: 'BLUE', color: PALETTE[0].dark, visible: true },
      { id: 'green', label: 'GREEN', color: PALETTE[1].dark, visible: true },
      { id: 'red', label: 'RED', color: PALETTE[2].dark, visible: false },
    ])
    expect(channels.glow).toEqual([
      { id: 'service', label: 'Service', color: '#eeeeee', visible: true },
      { id: 'queue', label: 'Queue', color: '#dddddd', visible: false },
      { id: OTHER, label: 'Other', color: taxonomy.styleOf(OTHER).color.dark.fill, visible: false },
    ])
    expect(channels.ring).toEqual([{ id: 'red', label: 'RED', color: PALETTE[2].dark, visible: false }])
  })

  it('leaves out a glow and a ring not given', () => {
    const channels = colorChannels(fill, undefined, null, new Set(), 'light')
    expect([channels.fill!.length, channels.glow, channels.ring]).toEqual([3, undefined, undefined])
  })
})
