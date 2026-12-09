import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { createTaxonomy, engineOf } from './taxonomy'
import { PALETTE, THEMES, pairOf } from './scheme'
import type { Axis } from './axis'
import { OTHER } from './axis'
import { stackBand } from './shapes'
import type { EdgeType, ValueSpec } from './shapes'
import type { GraphEdge } from './model'

const spec = (id: string): ValueSpec => ({
  id, label: id,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
})
const axes = [{ id: 'kind', label: 'kind', values: [spec('service'), spec('queue'), spec('store')] }]
const edge: GraphEdge = { id: 'e', sourceId: 'a', targetId: 'b' }
const dependency = (id: string, ends: Pick<EdgeType, 'sources' | 'targets'>): EdgeType => ({ id, relation: 'dependency', ...ends })

describe('edgeTypeOf', () => {
  it('lets a type with no targets claim an edge to any value', () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes, edgeTypes: [dependency('fromService', { sources: 'service' })] })
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'service', 'queue')).toBe('fromService')
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'service', 'store')).toBe('fromService')
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'queue', 'store')).toBeUndefined()
  })

  it('ranks a type naming both ends over one naming one, over one naming neither, whatever the declaration order', () => {
    const taxonomy = createTaxonomy({
      styleAxis: 'kind', axes, edgeTypes: [
        dependency('any', {}),
        dependency('fromService', { sources: 'service' }),
        dependency('serviceToQueue', { sources: 'service', targets: 'queue' }),
      ],
    })
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'service', 'queue')).toBe('serviceToQueue')
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'service', 'store')).toBe('fromService')
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'queue', 'store')).toBe('any')
  })

  it('drops a type whose match the edge lacks before ranking by ends named', () => {
    const taxonomy = createTaxonomy({
      styleAxis: 'kind', axes, edgeTypes: [
        { ...dependency('calls', { sources: 'service', targets: 'queue' }), match: { kind: 'call' } },
        dependency('fromService', { sources: 'service' }),
      ],
    })
    expect(engineOf(taxonomy).edgeTypeOf({ ...edge, values: { kind: 'signal' } }, 'service', 'queue')).toBe('fromService')
  })

  it('refuses two types naming as many ends that nothing tells apart', () => {
    expect(() => createTaxonomy({
      styleAxis: 'kind', axes, edgeTypes: [dependency('fromService', { sources: 'service' }), dependency('toQueue', { targets: 'queue' })],
    })).toThrow(/"fromService" and "toQueue"/)
  })

  it('refuses a direction on a containment type, even directed', () => {
    for (const direction of ['undirected', 'directed'] as const) {
      expect(() => createTaxonomy({
        styleAxis: 'kind', axes, edgeTypes: [{ id: 'in', relation: 'containment', direction }],
      })).toThrow(/edgeTypes\.in\.direction is declared on a containment type/)
    }
  })

  it('refuses a direction that is neither directed nor undirected', () => {
    expect(() => createTaxonomy({
      styleAxis: 'kind', axes, edgeTypes: [{ ...dependency('calls', {}), direction: 'both' as never }],
    })).toThrow(/edgeTypes\.calls\.direction is "both"/)
  })

  it('leaves an edge untyped when classifyEdge answers null, and keeps the declared type on undefined', () => {
    const taxonomy = createTaxonomy({
      styleAxis: 'kind', axes, edgeTypes: [dependency('calls', { sources: 'service', targets: 'queue' })],
      classifyEdge: e => (e.id === 'skip' ? null : undefined),
    })
    expect(engineOf(taxonomy).edgeTypeOf({ ...edge, id: 'skip' }, 'service', 'queue')).toBeUndefined()
    expect(engineOf(taxonomy).edgeTypeOf(edge, 'service', 'queue')).toBe('calls')
  })
})

describe('edgeTypes', () => {
  it('resolves an end left out to every declared value, and its swatch half to null', () => {
    const [fromService] = createTaxonomy({ styleAxis: 'kind', axes, edgeTypes: [dependency('fromService', { sources: 'service' })] }).edgeTypes()
    expect(fromService!.sources).toEqual(['service'])
    expect(fromService!.targets).toEqual(['service', 'queue', 'store'])
    expect(fromService!.swatch).toEqual(['service', null])
  })
})

describe('axes', () => {
  it('builds a style axis with style fields beside an axis of plain values', () => {
    const taxonomy = createTaxonomy({
      styleAxis: 'kind', axes: [
        { id: 'kind', label: 'Kind', values: [{ ...spec('service'), size: { r: 20 }, summaryKind: 'children' }] },
        { id: 'team', label: 'Team', values: [{ id: 'red', label: 'Red team', color: { light: '#aa0000', dark: '#ff5555' }, icon: 'R', abbreviation: 'Rd', tooltip: 'On call', weight: 1 }] },
      ],
    })
    expect(taxonomy.styleOf('service')).toMatchObject({ size: { r: 20 }, summaryKind: 'children' })
    expect(taxonomy.axis('team')!.value('red')).toEqual({ id: 'red', label: 'Red team', abbreviation: 'Rd', icon: 'R', color: pairOf({ light: '#aa0000', dark: '#ff5555' }), tooltip: 'On call', weight: 1 })
    expect(taxonomy.axes().map(a => a.id)).toEqual(['kind', 'team'])
    expect(taxonomy.axis(taxonomy.styleAxis())!.label).toBe('Kind')
  })

  it('styles an undeclared value as the catch-all, labelled "Other"', () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    onTestFinished(() => { vi.restoreAllMocks() })
    expect(taxonomy.styleOf('mystery')).toBe(taxonomy.styleOf(OTHER))
    expect(taxonomy.styleOf(undefined)).toBe(taxonomy.styleOf(OTHER))
    expect(taxonomy.styleOf(OTHER).label).toBe('Other')
  })

  it('warns once of a node naming a sub-group, and draws it as the catch-all', () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'group' }, { id: 'leaf', parent: 'group' }] }] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    onTestFinished(() => { vi.restoreAllMocks() })
    expect(taxonomy.styleOf('group')).toBe(taxonomy.styleOf(OTHER))
    taxonomy.styleOf('group')
    expect(warn.mock.calls).toEqual([['[graph] a node names "group", a sub-group of the style axis, not a leaf; drawing it as the catch-all.']])
  })

  it("takes the style values from the style axis's leaves, in tree order, each band by its place among them", () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'leaf', parent: 'group' }, { id: 'group' }, { id: 'top' }] }] })
    expect(taxonomy.styleValues()).toEqual(['leaf', 'top'])
    expect(taxonomy.styleOf('leaf').physics.band.y).toEqual(stackBand(0, 2))
  })

  it('filters on the axes that say filter, with the policies emptyMeans implies', () => {
    const taxonomy = createTaxonomy({
      styleAxis: 'kind', axes: [
        ...axes,
        { id: 'team', label: 'Team', filter: true },
        { id: 'site', label: 'Site', filter: { emptyMeans: 'all' } },
      ],
    })
    const policies = taxonomy.axes().flatMap(({ id, filter: f }) =>
      (f ? [{ id, emptyMeans: f.emptyMeans, widens: f.widens, keepCamera: f.keepCamera, presentation: f.presentation, initial: f.initialChosen(['a']) }] : []))
    expect(policies).toEqual([
      { id: 'team', emptyMeans: 'none', widens: 'always', keepCamera: false, presentation: 'chip', initial: ['a'] },
      { id: 'site', emptyMeans: 'all', widens: 'whenActive', keepCamera: true, presentation: 'chip', initial: [] },
    ])
    expect(taxonomy.axis('kind')!.filter).toBeUndefined()
  })

  it('builds an axis named "@groups"', () => {
    expect(createTaxonomy({ styleAxis: 'kind', axes: [...axes, { id: '@groups', label: 'Groups', filter: true }] }).axis('@groups')?.filter).toBeDefined()
  })

  const team = (...values: ValueSpec[]): Axis => ({ id: 'team', label: 'Team', values })
  it.each<[string, Axis[], string, RegExp]>([
    ['a parent no value is', [team({ id: 'a', parent: 'nope' })], 'kind', /axes\.team\.values\.a\.parent is "nope", which axes\.team does not declare/],
    ['a parent cycle', [team({ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' })], 'kind', /axes\.team\.values\.a\.parent runs in a cycle \(a → b → a\)/],
    ['a value its own parent', [team({ id: 'a', parent: 'a' })], 'kind', /axes\.team\.values\.a\.parent runs in a cycle \(a → a\)/],
    ['a value id repeated', [team({ id: 'a' }, { id: 'a' })], 'kind', /axes\.team\.values\.a is declared twice/],
    ["the catch-all's id", [team({ id: OTHER })], 'kind', /axes\.team\.values\.@other\.id is the catch-all's/],
    ['a style field off the style axis', [team({ id: 'a', size: { r: 4 } })], 'kind', /axes\.team\.values\.a\.size is a style field/],
    ["a style field on the off-axis catch-all", [{ id: 'team', label: 'Team', other: { whenHidden: 'splice' } }], 'kind', /axes\.team\.other\.whenHidden is a style field/],
    ['a style field on a sub-group', [{ id: 'kind', label: 'kind', values: [{ id: 'g', summaryKind: 'none' }, { id: 'a', parent: 'g' }] }], 'kind', /axes\.kind\.values\.g\.summaryKind is a style field/],
    ['a weight outside 0..1', [team({ id: 'a', weight: 1.5 })], 'kind', /axes\.team\.values\.a\.weight is 1\.5, outside 0\.\.1/],
    ['a colour no reader parses', [team({ id: 'a', color: 'teal' })], 'kind', /axes\.team\.values\.a\.color is "teal"/],
    ["a catch-all's colour no reader parses", [{ id: 'team', label: 'Team', other: { color: { light: '#fff', dark: 'teal' } } }], 'kind', /axes\.team\.other\.color\.dark is "teal"/],
    ['a filter policy outside its vocabulary', [{ id: 'team', label: 'Team', filter: { emptyMeans: 'x' as never } }], 'kind', /axes\.team\.filter\.emptyMeans is "x", not 'all' or 'none'/],
    ["a catch-all's weight outside 0..1", [{ id: 'team', label: 'Team', other: { weight: 2 } }], 'kind', /axes\.team\.other\.weight is 2, outside 0\.\.1/],
    ['an axis id repeated', [team(), team()], 'kind', /axis "team" is declared twice/],
    ['a style axis no axis is', [team()], 'shape', /styleAxis is "shape", which axes does not declare/],
  ])('refuses %s', (_, extra, styleAxis, message) => {
    expect(() => createTaxonomy({ styleAxis, axes: [...axes, ...extra] })).toThrow(message)
  })

  it.each([
    ['a repeated setting id', [{ id: 'a', description: 'd', min: 0, max: 1, step: 0.1, default: 0 }, { id: 'a', description: 'd', min: 0, max: 1, step: 0.1, default: 0 }], /scalar "rank" declares setting "a" twice/],
    ['a default out of range', [{ id: 'a', description: 'd', min: 0, max: 1, step: 0.1, default: 2 }], /scalar "rank"'s setting "a" defaults to 2, outside \[0, 1\]/],
  ])('refuses a scalar with %s', (_, settings, message) => {
    expect(() => createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }], scalars: [{ id: 'rank', settings, compute: () => new Map() }] }))
      .toThrow(new RegExp(`taxonomy is incoherent: .*${message.source}`))
  })

  it('refuses an edge end naming a style sub-group, and says to name its leaves', () => {
    expect(() => createTaxonomy({
      styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'group' }, { id: 'leaf', parent: 'group' }] }],
      edgeTypes: [dependency('calls', { sources: 'group' })],
    })).toThrow(/edgeTypes\.calls\.sources is "group", a sub-group of the style axis; name its leaves/)
  })

  it('names every problem at once', () => {
    expect(() => createTaxonomy({ styleAxis: 'kind', axes: [...axes, team({ id: 'a', parent: 'nope', weight: 2 }, { id: OTHER })] }))
      .toThrow(/@other\.id is the catch-all's.*parent is "nope".*weight is 2,/)
  })
})

describe('createTaxonomy', () => {
  it('resolves bare-id value specs to their ids and distinct palette colours in both themes', () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'service' }, { id: 'queue' }, { id: 'store' }] }] })
    expect(taxonomy.styleValues().map(v => taxonomy.styleOf(v).label)).toEqual(['service', 'queue', 'store'])
    expect(taxonomy.styleOf('queue').color).toEqual(pairOf(PALETTE[1]))
    for (const theme of THEMES) {
      expect(new Set(taxonomy.styleValues().map(v => taxonomy.styleOf(v).color[theme].fill)).size).toBe(3)
    }
  })
  it('keeps a declared colour, and refuses one no reader parses', () => {
    expect(createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'q' }, spec('service')] }] }).styleOf('service').color).toEqual(spec('service').color)
    const color = { light: { fill: 'teal', border: '#000' }, dark: { fill: '#fff', border: '#fff' } }
    expect(() => createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'service', color }] }] })).toThrow(/values\.service\.color\.light\.fill is "teal"/)
  })
  it('refuses a glyph no reader parses', () => {
    const color = { light: { fill: '#fff', border: '#000', glyph: 'ink' }, dark: { fill: '#000', border: '#fff' } }
    expect(() => createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'service', color }] }] })).toThrow(/values\.service\.color\.light\.glyph is "ink"/)
  })
})

describe('comet styles', () => {
  const make = (comets: EdgeType['comets'], stroke?: EdgeType['stroke']) =>
    createTaxonomy({ styleAxis: 'kind', axes, edgeTypes: [{ ...dependency('calls', {}), stroke, comets }] })

  it('fills a partial style from the type\'s stroke colour and the default size and tail, field by field', () => {
    const teal = { light: '#0F766E', dark: '#5EEAD4' }
    const [type] = make({ forward: { size: 5 }, reverse: { tail: 12 } }, { color: teal }).edgeTypes()
    expect(type!.comets.forward).toEqual({ color: teal, size: 5, tail: 60 })
    expect(type!.comets.reverse).toEqual({ color: teal, size: 3, tail: 12 })
    expect(make(undefined).edgeTypes()[0]!.comets.reverse.tail).toBe(30)
  })

  it('refuses a colour that is not a hex, rgb() or hsl() colour, and a size or tail that is not finite and positive', () => {
    const color = { light: 'teal', dark: '#000000' }
    expect(() => make({ forward: { color } })).toThrow(/edgeTypes\.calls\.comets\.forward\.color\.light is "teal"/)
    expect(() => make({ reverse: { size: 0 } })).toThrow(/edgeTypes\.calls\.comets\.reverse\.size is 0/)
    expect(() => make({ forward: { tail: Infinity } })).toThrow(/edgeTypes\.calls\.comets\.forward\.tail is Infinity/)
    expect(() => make({ forward: { tail: -2 } })).toThrow(/comets\.forward\.tail is -2/)
  })
})
