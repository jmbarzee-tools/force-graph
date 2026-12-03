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
    const policies = taxonomy.filterAxes().map(({ id, emptyMeans, absentMeans, widens, keepCamera, presentation, initialChosen }) =>
      ({ id, emptyMeans, absentMeans, widens, keepCamera, presentation, initial: initialChosen(['a']) }))
    expect(policies).toEqual([
      { id: 'team', emptyMeans: 'none', absentMeans: 'hidden', widens: 'always', keepCamera: false, presentation: 'chip', initial: ['a'] },
      { id: 'site', emptyMeans: 'all', absentMeans: 'visible', widens: 'whenActive', keepCamera: true, presentation: 'chip', initial: [] },
    ])
    expect(taxonomy.axisFor('kind')).toBeUndefined()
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
    ["the group filter's id", [{ id: '@groups', label: 'Groups' }], 'kind', /axis "@groups" is the group filter's entry/],
    ['a style axis no axis is', [team()], 'shape', /styleAxis is "shape", which axes does not declare/],
  ])('refuses %s', (_, extra, styleAxis, message) => {
    expect(() => createTaxonomy({ styleAxis, axes: [...axes, ...extra] })).toThrow(message)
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

describe('pairMappings', () => {
  const bucket = (id: string, values: string[]) => ({ id, label: id, abbreviation: id.slice(0, 1), values })
  const mapping = (id: string, buckets: ReturnType<typeof bucket>[]) => ({ id, label: id, axis: 'kind', buckets })

  it('builds each mapping in declaration order', () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes, pairMappings: [mapping('role', [bucket('control', ['service', 'queue']), bucket('work', ['store'])])] })
    expect(engineOf(taxonomy).pairMappings.map(m => m.id)).toEqual(['role'])
    expect(engineOf(taxonomy).pairMappings[0].bucketFor('queue')?.id).toBe('control')
  })

  it.each([
    ['a value in two buckets', [mapping('role', [bucket('a', ['service']), bucket('b', ['service'])])], /"service" is in both a and b/],
    ['an empty bucket', [mapping('role', [bucket('a', [])])], /bucket "a" has no values/],
    ['one id twice', [mapping('role', []), mapping('role', [])], /pair mapping "role" is declared twice/],
  ])('refuses %s', (_, pairMappings, message) => {
    expect(() => createTaxonomy({ styleAxis: 'kind', axes, pairMappings })).toThrow(message)
  })
})

describe('createTaxonomy', () => {
  it('refuses a ladder id that is empty or a value’s', () => {
    expect(() => createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ ...spec('service'), ladder: '' }] }] })).toThrow(/values\.service\.ladder is empty/)
    expect(() => createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ ...spec('service'), ladder: 'queue' }, spec('queue')] }] })).toThrow(/values\.service\.ladder is "queue", a style value's id/)
  })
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
})
