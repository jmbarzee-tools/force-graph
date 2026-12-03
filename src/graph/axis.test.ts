import { describe, expect, it } from 'vitest'
import { OTHER, countsOn, identityMapping, leavesOn } from './axis'
import { namerFor } from './simulation'
import { pairOf } from './scheme'
import { createTaxonomy } from './taxonomy'
import type { ValueSpec } from './shapes'
import type { AxisChosen, FilterState } from '../filter/types'

const spec = (id: string): ValueSpec => ({
  id, label: id,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
})
const node = (id: string, values: Record<string, string>, copyKey?: string) => ({ id, values, copyKey })

describe('labels', () => {
  const taxonomy = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind', values: [spec('service')], filter: true },
      { id: 'login', label: 'login', values: [{ id: 'grace', label: '@grace' }], filter: { emptyMeans: 'all' } },
      { id: 'repo', label: 'repo', values: [{ id: 'fg', abbreviation: 'FG' }], filter: { emptyMeans: 'all' } },
    ],
  })
  const labels = { login: { ada: 'Ada Lovelace', al: 'Ada Lovelace' }, repo: { fg: 'force-graph' }, kind: { service: 'Svc' } }
  const named = (axis: string, v: string) => taxonomy.axis(axis)!.value(v, labels)

  it('names a value by labels, then by its own label, then by itself', () => {
    expect([named('login', 'ada'), named('login', 'grace'), named('repo', 'fg'), named('repo', 'x'), named('kind', 'service')].map(v => v.label))
      .toEqual(['Ada Lovelace', '@grace', 'force-graph', 'x', 'Svc'])
  })

  it('abbreviates from the resolved label, unless the value declares one', () => {
    expect([named('login', 'ada'), named('repo', 'fg')].map(v => v.abbreviation)).toEqual(['Ad', 'FG'])
  })

  it('keeps a bucket its value: two values sharing a label stay two buckets', () => {
    expect(identityMapping(namerFor(taxonomy, 'login', labels), ['ada', 'al']).buckets.map(b => [b.id, b.abbreviation])).toEqual([['ada', 'Ad'], ['al', 'Ad2']])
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
      // Under site = south: the north course and the dept, which has no site, are out.
      kind: { course: 1, lab: 1 },
      // Under kind ≠ lab: the lab is out.
      site: { north: 1, south: 1, [OTHER]: 1 },
    })
  })

  it('counts a subject with no value, or one naming a sub-group, on the catch-all, given the taxonomy', () => {
    const nested = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'site', label: 'site', values: [{ id: 'east' }, { id: 'north', parent: 'east' }] }] })
    const subjects = [...nodes, node('e1', { kind: 'dept', site: 'east' }), node('e1b', { kind: 'dept', site: 'east' }, 'd1')]
    expect(tally(countsOn(subjects, ['site'], { taxonomy: nested }))).toEqual({ site: { north: 1, south: 2, [OTHER]: 2 } })
  })
})

describe('leavesOn', () => {
  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'site', label: 'site', values: [{ id: 'east' }, { id: 'north', parent: 'east' }, { id: 'south', parent: 'east' }] }] })
  const site = taxonomy.axis('site')!

  it('lists the leaves the subjects land on in tree order, the catch-all last', () => {
    expect(leavesOn(site, [node('a', { site: 'west' }), node('b', {}), node('c', { site: 'south' })])).toEqual(['south', 'west', OTHER])
    expect(leavesOn(site, [node('a', { site: 'east' })])).toEqual([OTHER])
  })
})
