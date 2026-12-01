import { describe, expect, it } from 'vitest'
import { OTHER, countsOn, identityMapping, labelled, valuesOn } from './axis'
import { pairOf } from './scheme'
import { createTaxonomy } from './taxonomy'
import type { ValueSpec } from './shapes'
import type { AxisChosen, FilterState } from '../filter/types'

const spec = (id: string): ValueSpec => ({
  id, label: id,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
})
const node = (id: string, values: Record<string, string>, copyKey?: string) => ({ id, values, copyKey })

describe('chipsFor', () => {
  it('orders the style axis\'s chips as values declares them, however the nodes are ordered', () => {
    const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [spec('service'), spec('queue'), spec('store')], filter: true }] })
    const nodes = [node('1', { kind: 'store' }), node('2', { kind: 'service' }), node('3', { kind: 'queue' })]
    for (const shuffled of [nodes, [...nodes].reverse(), [nodes[1], nodes[0], nodes[2]]]) {
      expect(taxonomy.filterAxes()[0].chipsFor(valuesOn(shuffled, 'kind')).map(c => c.id)).toEqual(['service', 'queue', 'store'])
    }
  })

  it('puts the declared values first, in their order, and the rest after them as encountered', () => {
    const seen: string[][] = []
    const taxonomy = createTaxonomy({
      styleAxis: 'kind', axes: [
        { id: 'kind', label: 'kind' },
        { id: 'site', label: 'site', values: [{ id: 'z' }, { id: 'missing' }, { id: 'x' }], filter: { emptyMeans: 'all' } },
        { id: 'team', label: 'team', values: [{ id: 'b' }], filter: { emptyMeans: 'all', chipsFor: values => { seen.push([...values]); return [] } } },
      ],
    })
    expect(taxonomy.axisFor('site')!.chipsFor(['y', 'x', 'w', 'z']).map(c => c.id)).toEqual(['z', 'x', 'y', 'w'])
    taxonomy.axisFor('team')!.chipsFor(['a', 'b'])
    expect(seen).toEqual([['b', 'a']])
  })
})

describe('labels', () => {
  const taxonomy = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', values: [spec('service')], filter: true },
      { id: 'login', label: 'login', values: [{ id: 'grace', label: '@grace' }], filter: { emptyMeans: 'all' } },
      { id: 'repo', label: 'repo', values: [{ id: 'fg', abbreviation: 'FG' }], filter: { emptyMeans: 'all' } },
    ],
  })
  const labels = { login: { ada: 'Ada Lovelace', al: 'Ada Lovelace' }, repo: { fg: 'force-graph' }, kind: { service: 'Svc' } }

  it('names a value by labels, then by its own label, then by itself', () => {
    expect(['ada', 'grace'].map(labelled(taxonomy.axisFor('login'), labels)!.labelFor)).toEqual(['Ada Lovelace', '@grace'])
    expect(['fg', 'x'].map(labelled(taxonomy.axisFor('repo'), labels)!.labelFor)).toEqual(['force-graph', 'x'])
    expect(labelled(taxonomy.axisFor('kind'), labels)!.labelFor('service')).toBe('Svc')
  })

  it('abbreviates from the resolved label, unless the value declares one or it is a style value', () => {
    expect(labelled(taxonomy.axisFor('login'), labels)!.abbreviationFor('ada')).toBe('Ad')
    expect(labelled(taxonomy.axisFor('repo'), labels)!.abbreviationFor('fg')).toBe('FG')
    expect(labelled(taxonomy.axisFor('kind'), labels)!.abbreviationFor('service')).toBe(taxonomy.styleOf('service').abbreviation)
  })

  it('keeps a chip its value: two values sharing a label stay two chips, and two buckets', () => {
    const login = labelled(taxonomy.axisFor('login'), labels)!
    expect(login.chipsFor(['ada', 'al']).map(c => [c.id, c.label, c.values])).toEqual([['ada', 'Ada Lovelace', ['ada']], ['al', 'Ada Lovelace', ['al']]])
    expect(identityMapping(login, ['ada', 'al']).buckets.map(b => [b.id, b.abbreviation])).toEqual([['ada', 'Ad'], ['al', 'Ad2']])
  })

  it('leaves an axis labels does not name as the taxonomy resolved it', () => {
    expect(labelled(taxonomy.axisFor('login'), { repo: {} })).toBe(taxonomy.axisFor('login'))
    expect(labelled(taxonomy.axisFor('login'), undefined)).toBe(taxonomy.axisFor('login'))
  })
})

describe('a resolved axis', () => {
  // `web` is declared before its parent `apps`; `db` sits two deep, under `infra` under `ops`.
  const taxonomy = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', values: [spec('service')] },
      {
        id: 'team', label: 'Team', other: { label: 'Unowned' },
        values: [{ id: 'web', parent: 'apps', color: '#336699', icon: 'W', tooltip: 'The web team', weight: 0.5 }, { id: 'ops' }, { id: 'infra', parent: 'ops' }, { id: 'db', parent: 'infra' }, { id: 'apps' }, { id: 'api', parent: 'apps' }],
      },
      { id: 'site', label: 'Site' },
    ],
  })
  const team = taxonomy.axis('team')!
  const declared = ['ops', 'infra', 'db', 'apps', 'web', 'api']

  it('places a node on the leaf it names, declared or not, and in the catch-all when it names none or a sub-group', () => {
    expect([node('1', { team: 'db' }), node('2', { team: 'mobile' }), node('3', {}), node('4', { team: 'infra' })].map(n => team.leafOf(n))).toEqual(['db', 'mobile', OTHER, OTHER])
  })

  it('labels the catch-all "Other", or as other says', () => {
    expect(taxonomy.axis('site')!.value(OTHER).label).toBe('Other')
    expect(team.value(OTHER).label).toBe('Unowned')
  })

  it('lists parents before children, then the undeclared values as encountered, then the catch-all once a node lands in it', () => {
    expect(team.valuesOver([])).toEqual(declared)
    expect(team.valuesOver([node('1', { team: 'zeta' }), node('2', { team: 'db' }), node('3', { team: 'alpha' })])).toEqual([...declared, 'zeta', 'alpha'])
    expect(team.valuesOver([node('1', {}), node('2', { team: 'zeta' })])).toEqual([...declared, 'zeta', OTHER])
  })

  it('names a value by labels first, then its own label, then its id', () => {
    expect(['web', 'api'].map(v => team.value(v, { team: { web: 'Web' } }).label)).toEqual(['Web', 'api'])
  })

  it('resolves a declared value, and gives an undeclared one no colour, icon, tooltip or weight', () => {
    expect(team.value('web')).toEqual({ id: 'web', label: 'web', abbreviation: 'we', icon: 'W', color: pairOf({ light: '#336699', dark: '#336699' }), tooltip: 'The web team', weight: 0.5 })
    expect(team.value('mobile')).toEqual({ id: 'mobile', label: 'mobile', abbreviation: 'mo', icon: '', color: undefined, tooltip: undefined, weight: undefined })
  })

  it('colours a value on the style axis by its style, an undeclared one by the catch-all', () => {
    const kind = taxonomy.axis('kind')!
    expect(kind.value('service').color).toBe(taxonomy.styleOf('service').color)
    expect(kind.value('mystery').color).toBe(taxonomy.styleOf(OTHER).color)
  })

  it('colours a sub-group on the style axis by its own colour, or none', () => {
    const nested = createTaxonomy({
      styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', values: [{ id: 'coloured', color: '#336699' }, { id: 'plain' }, { id: 'a', parent: 'coloured' }, { id: 'b', parent: 'plain' }] }],
    }).axis('kind')!
    expect(nested.value('coloured').color).toEqual(pairOf({ light: '#336699', dark: '#336699' }))
    expect(nested.value('plain').color).toBeUndefined()
  })

  it('answers a value\'s sub-groups nearest first, and a sub-group\'s children in declaration order', () => {
    expect(team.ancestors('db')).toEqual(['infra', 'ops'])
    expect(team.children('apps')).toEqual(['web', 'api'])
    for (const v of ['ops', 'mobile', OTHER]) expect(team.ancestors(v)).toEqual([])
    for (const v of ['db', 'mobile', OTHER]) expect(team.children(v)).toEqual([])
  })
})

describe('countsOn', () => {
  const taxonomy = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', filter: true },
      { id: 'site', label: 'site', filter: { emptyMeans: 'all' } },
    ],
  })
  const nodes = [
    node('c1', { kind: 'course', site: 'north' }, 'course:1'),
    node('c1b', { kind: 'course', site: 'north' }, 'course:1'),
    node('c2', { kind: 'course', site: 'south' }),
    node('l1', { kind: 'lab', site: 'south' }),
    node('d1', { kind: 'dept' }),
  ]
  const tally = (counts: ReturnType<typeof countsOn>) => Object.fromEntries([...counts].map(([axis, m]) => [axis, Object.fromEntries(m)]))

  it('counts every entity once per value without facets', () => {
    expect(tally(countsOn(nodes, ['kind', 'site']))).toEqual({
      kind: { course: 2, lab: 1, dept: 1 },
      site: { north: 1, south: 2 },
    })
  })

  it('counts each axis under the other axes\' choices, of either kind, and not under its own', () => {
    const filter: FilterState = new Map<string, AxisChosen>([['kind', { except: new Set(['lab']) }], ['site', new Set(['south'])]])
    expect(tally(countsOn(nodes, ['kind', 'site'], { filter, taxonomy }))).toEqual({
      // Under site = south: the north course is out; the dept has no site and stays.
      kind: { course: 1, lab: 1, dept: 1 },
      // Under kind ≠ lab: the lab is out.
      site: { north: 1, south: 1 },
    })
  })
})
