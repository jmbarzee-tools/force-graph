import { describe, expect, it } from 'vitest'
import { alikeShift, rowsOf, subGroupsOn } from './subGroups'
import { createTaxonomy } from '../../graph/taxonomy'
import { namerFor } from '../../graph/simulation'
import { identityMapping } from '../../graph/axis'

// `org` holds `top`, the sub-group `core` and `bottom`; `core` holds `a` and `b`.
const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [
  { id: 'kind', label: 'kind' },
  { id: 'team', label: 'Team', values: [
    { id: 'org', label: 'Org' }, { id: 'top', parent: 'org' }, { id: 'core', label: 'Core', abbreviation: 'C', parent: 'org' },
    { id: 'a', parent: 'core' }, { id: 'b', parent: 'core' }, { id: 'bottom', parent: 'org' },
  ] },
] })
const all = taxonomy.axis('team')!.valuesOver([]).filter(v => taxonomy.axis('team')!.children(v).length === 0)
const mapping = identityMapping(namerFor(taxonomy, 'team'), all)

describe('subGroupsOn', () => {
  it('groups the shown leaves by their parent, across a sub-group between them', () => {
    expect(all).toEqual(['top', 'a', 'b', 'bottom'])
    expect(subGroupsOn(taxonomy, mapping, all)).toEqual([
      { id: 'org', label: 'Org', abbreviation: 'Or', leaves: ['top', 'bottom'] },
      { id: 'core', label: 'Core', abbreviation: 'C', leaves: ['a', 'b'] },
    ])
  })

  it('draws no sub-group with fewer than two of its own leaves shown', () => {
    expect(subGroupsOn(taxonomy, mapping, ['top', 'a', 'b']).map(g => g.id)).toEqual(['core'])
  })

  it('draws none for a sub-group whose shown children are sub-groups', () => {
    expect(subGroupsOn(taxonomy, mapping, ['a', 'b']).map(g => g.id)).toEqual(['core'])
  })

  it('draws none on an axis the taxonomy does not declare', () => {
    const undeclared = identityMapping(namerFor(taxonomy, 'zone'), all)
    expect(subGroupsOn(taxonomy, undeclared, all)).toEqual([])
  })
})

describe('rowsOf', () => {
  const groups = subGroupsOn(taxonomy, mapping, all)

  it('sits a sub-group where its first shown leaf would, its later leaves with it', () => {
    expect(rowsOf(all, groups, new Set())).toEqual([
      { kind: 'subGroup', group: groups[0], collapsed: false },
      { kind: 'subGroup', group: groups[1], collapsed: false },
    ])
  })

  it('marks a sub-group collapsed when its id is', () => {
    expect(rowsOf(all, groups, new Set(['core']))[1]).toEqual({ kind: 'subGroup', group: groups[1], collapsed: true })
  })

  it('is one row per bucket when no sub-group is drawn', () => {
    expect(rowsOf(all, [], new Set())).toEqual(all.map(id => ({ kind: 'bucket', id })))
  })
})

describe('alikeShift', () => {
  const bounds = [{ value: 10, lo: 0, hi: 100 }, { value: 90, lo: 0, hi: 100 }]

  it('passes a shift that keeps every value in range', () => {
    expect(alikeShift(5, bounds)).toBe(5)
  })

  it('stops at the edge the first value reaches, either way', () => {
    expect(alikeShift(30, bounds)).toBe(10)
    expect(alikeShift(-30, bounds)).toBe(-10)
  })

  it('stops a min before it passes its own band’s max', () => {
    // Two bands' mins, each bounded by its own max less a step.
    const mins = [{ value: -100, lo: -600, hi: 0 - 10 }, { value: 50, lo: -600, hi: 80 - 10 }]
    expect(alikeShift(100, mins)).toBe(20)
  })
})
