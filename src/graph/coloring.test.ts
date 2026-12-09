import { describe, expect, it } from 'vitest'
import { NEUTRAL_FILL, coloringFromJSON, fillOf, glowOf, hueFor, nextState, pairFor, ringOf, styleTier, tierTree, tiersEqual, withState } from './coloring'
import type { Coloring, TierColoring, TierRow } from './coloring'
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
  it('has no sources with no glow', () => {
    expect(glowOf(undefined, graph, taxonomy)).toEqual([])
  })

  it('glows each worn value’s nodes as one source, an off value’s none, with its weight', () => {
    const sources = glowOf({ axis: 'hue', values: { warm: 'off' } }, hueGraph, taxonomy)
    expect(sources.map(s => [s.id, [...s.nodeIds], s.weight])).toEqual([['cool', ['c'], 0.5], [OTHER, ['w', 'n'], undefined]])
  })

  it('sets two undeclared neighbouring values apart, and a declared colour wins', () => {
    const twins = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', values: [{ id: 'x' }, { id: 'y' }, { id: 'z', color: '#123456' }] }] })
    const edges: GraphEdge[] = [{ id: 'e', sourceId: 'a', targetId: 'b' }]
    const [x, y, z] = glowOf({ axis: 'team' }, { nodes: [node('a', { team: 'x' }), node('b', { team: 'y' }), node('c', { team: 'z' })], edges }, twins).map(s => s.color)
    expect(x).not.toEqual(y)
    expect(z).toEqual({ light: '#123456', dark: '#123456' })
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

describe('tierTree', () => {
  /** Each row, depth first: its id, its count, its state, and its children's ids. */
  const flat = (rows: readonly TierRow[]): unknown[] => rows.flatMap(r => [[r.id, r.count, r.state, r.children.map(c => c.id)], ...flat(r.children)])
  const colors = (rows: readonly TierRow[]): Record<string, string> => Object.fromEntries(rows.flatMap(r => [[r.id, r.color], ...Object.entries(colors(r.children))]))

  it('nests the values, counting the visible nodes on or under each, a split leaf reading as on', () => {
    const tree = tierTree('fill', { axis: 'hue', values: { warm: 'split', red: 'split' } }, hueGraph, taxonomy, { hue: { cool: 'Cold' } }, new Set(['r', 'o', 'c', 'n']), 'dark')!
    expect(tree.axis).toBe('hue')
    expect(flat(tree.rows)).toEqual([
      ['warm', 2, 'split', ['hot', 'yellow']], ['hot', 2, 'on', ['red', 'orange']], ['red', 1, 'on', []], ['orange', 1, 'on', []], ['yellow', 0, 'on', []],
      ['cool', 1, 'on', []], [OTHER, 1, 'on', []],
    ])
    expect(tree.rows[1]!.label).toBe('Cold')
  })

  it('colours each value as the canvas does in the theme, whatever its state', () => {
    for (const theme of ['light', 'dark'] as const) {
      const tree = tierTree('fill', { axis: 'team', values: { blue: 'off' } }, graph, taxonomy, undefined, new Set(), theme)!
      expect(colors(tree.rows)).toEqual({ blue: PALETTE[0][theme], green: PALETTE[1][theme], red: PALETTE[2][theme], [OTHER]: NEUTRAL_FILL[theme].fill })
    }
    expect(colors(tierTree('fill', { axis: 'hue' }, hueGraph, taxonomy, undefined, new Set(), 'dark')!.rows)[OTHER]).toBe('#999999')
  })

  it('draws each value\'s icon in its glyph colour for the theme, white where it sets none', () => {
    const glyphs = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [
      { id: 'pale', icon: '*', color: { light: { fill: '#222', border: '#000' }, dark: { fill: '#eee', border: '#999', glyph: '#111' } } },
    ] }] })
    const rowOf = (theme: 'light' | 'dark') => tierTree('fill', styleTier(glyphs), { nodes: [{ id: 'a', name: 'a', values: { kind: 'pale' } }], edges: [] }, glyphs, undefined, new Set(['a']), theme)!.rows[0]!
    expect([rowOf('light'), rowOf('dark')].map(r => [r.icon, r.glyph])).toEqual([['*', 'white'], ['*', '#111']])
  })

  it('colours the glow by its own slots', () => {
    const twins = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', values: [{ id: 'x' }, { id: 'y' }] }] })
    const linked = { nodes: [node('a', { team: 'x' }), node('b', { team: 'y' })], edges: [{ id: 'e', sourceId: 'a', targetId: 'b' }] }
    const tree = tierTree('glow', { axis: 'team' }, linked, twins, undefined, new Set(), 'dark')!
    expect(tree.rows.map(r => r.color)).toEqual(glowOf({ axis: 'team' }, linked, twins).map(s => s.color.dark))
  })

  it('lists the catch-all only when a node lands in it', () => {
    const tree = tierTree('ring', { axis: 'team' }, { nodes: nodes.slice(0, 3), edges: [] }, taxonomy, undefined, new Set(), 'dark')!
    expect(tree.rows.map(r => r.id)).toEqual(['blue', 'green', 'red'])
  })

  it('is undefined when absent or on an undeclared axis', () => {
    expect(tierTree('ring', undefined, graph, taxonomy, undefined, new Set(), 'dark')).toBeUndefined()
    expect(tierTree('fill', { axis: 'nowhere' }, graph, taxonomy, undefined, new Set(), 'dark')).toBeUndefined()
  })
})

describe('nextState', () => {
  it('turns a leaf off and on, and runs a sub-group on, off, split', () => {
    const cases = [['on', false, 'off'], ['off', false, 'on'], ['split', false, 'off'], ['on', true, 'off'], ['off', true, 'split'], ['split', true, 'on']] as const
    for (const [state, isGroup, next] of cases) expect([state, isGroup, nextState(state, isGroup)]).toEqual([state, isGroup, next])
  })
})

describe('withState', () => {
  const coloring: Coloring = { fill: { axis: 'team' }, ring: { axis: 'hue', values: { warm: 'split' } } }

  it('lists a value off or split, and unlists one turned on, leaving the other tiers', () => {
    const off = withState(coloring, 'fill', 'red', 'off')
    expect(off).toEqual({ fill: { axis: 'team', values: { red: 'off' } }, ring: coloring.ring })
    expect(withState(off, 'fill', 'red', 'on')).toEqual(coloring)
    expect(withState(coloring, 'ring', 'hot', 'split').ring).toEqual({ axis: 'hue', values: { warm: 'split', hot: 'split' } })
  })

  it('drops values with the last key', () => {
    expect(withState(coloring, 'ring', 'warm', 'on').ring).toEqual({ axis: 'hue' })
  })
})
