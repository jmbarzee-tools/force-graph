import { describe, expect, it } from 'vitest'
import { createTaxonomy } from '../graph/taxonomy'
import type { GraphNode } from '../graph/model'
import { reconcileFilter } from './reconcile'
import { toggleValue } from './toggle'
import type { AxisChosen, FilterState } from './types'
import { changedAxes, filterAxesOf, filterFromJSON, filterToJSON, hiddenMatchesOf, initialFilter, passesChosen, passesDescriptors, reseedFilter, chosenOn, withChosen } from './types'
import { OTHER } from '../graph/axis'

// An allow-list `team` and a narrowing `region`.
const taxonomy = createTaxonomy({
  styleAxis: 'kind', axes: [
    { id: 'kind', label: 'kind' },
    { id: 'team', label: 'team', filter: true },
    { id: 'region', label: 'region', filter: { emptyMeans: 'all' } },
  ],
})
const graphOf = (...teams: string[]) => ({ nodes: teams.map((team, i): GraphNode => ({ id: `n${i}`, name: team, values: { team } })) })
const before = graphOf('a', 'b')
const grown = graphOf('a', 'b', 'c')
const shown = (filter: FilterState, team: string) => passesDescriptors(filter, filterAxesOf(taxonomy), { values: { team } })

/** A filter saved as text, restored over `graph` as a view restores one: the axes it differs from the opening filter on are the user's. */
function restore(saved: FilterState, graph: { nodes: GraphNode[] }) {
  const restored = filterFromJSON(JSON.parse(JSON.stringify(filterToJSON(saved))))!
  return { restored, touched: new Set(changedAxes(initialFilter(taxonomy, graph), restored)) }
}

describe('an axis choice', () => {
  it('seeds an allow-list as an exclusion and a narrowing axis as an empty inclusion', () => {
    expect(chosenOn(initialFilter(taxonomy, before), 'team')).toEqual({ except: new Set() })
    expect(chosenOn(initialFilter(taxonomy, before), 'region')).toEqual(new Set())
  })

  it('keeps its kind through a toggle: a value turned off joins `except`, one turned on leaves it', () => {
    const off = toggleValue(initialFilter(taxonomy, before), 'team', 'a')
    expect(chosenOn(off, 'team')).toEqual({ except: new Set(['a']) })
    expect(chosenOn(toggleValue(off, 'team', 'a'), 'team')).toEqual({ except: new Set() })
    expect(chosenOn(toggleValue(withChosen(off, 'team', new Set(['b'])), 'team', 'a'), 'team')).toEqual(new Set(['a', 'b']))
  })

  it('widens an exclusion for a focus by leaving `except`', () => {
    const off = toggleValue(initialFilter(taxonomy, before), 'team', 'a')
    const { filter } = reconcileFilter({ destination: off, source: off, locks: new Map(), transition: { kind: 'focus', target: { values: { team: 'a' } } }, taxonomy, axes: ['team'] })
    expect(chosenOn(filter, 'team')).toEqual({ except: new Set() })
  })

  it('passes a value an exclusion leaves out, and one an inclusion names', () => {
    const off = toggleValue(initialFilter(taxonomy, before), 'team', 'a')
    expect([shown(off, 'a'), shown(off, 'c')]).toEqual([false, true])
    const only = withChosen(off, 'team', new Set(['a']))
    expect([shown(only, 'a'), shown(only, 'c')]).toEqual([true, false])
  })
})

describe('filterToJSON and filterFromJSON', () => {
  it('write an exclusion as { except } and an inclusion as an array, and read both back', () => {
    const filter: FilterState = new Map<string, AxisChosen>([['team', { except: new Set(['a']) }], ['region', new Set(['north'])]])
    expect(filterToJSON(filter)).toEqual({ team: { except: ['a'] }, region: ['north'] })
    expect(filterFromJSON(filterToJSON(filter))).toEqual(filter)
  })

  it('read text written before exclusions as inclusions', () => {
    expect(filterFromJSON({ team: ['a', 'b'] })).toEqual(new Map([['team', new Set(['a', 'b'])]]))
  })

  it('refuse an exclusion of any other shape', () => {
    expect(filterFromJSON({ team: { except: ['a'], also: [] } })).toBeUndefined()
    expect(filterFromJSON({ team: { except: 'a' } })).toBeUndefined()
  })
})

describe('a saved filter restored after the data gained a value', () => {
  const chipOff = toggleValue(initialFilter(taxonomy, before), 'team', 'a')
  const onlyA = withChosen(initialFilter(taxonomy, before), 'team', new Set(['a']))

  it('shows the value with a chip saved off, which stays off', () => {
    const { restored, touched } = restore(chipOff, grown)
    const filter = reseedFilter(restored, taxonomy, grown, touched)
    expect([shown(filter, 'a'), shown(filter, 'c')]).toEqual([false, true])
  })

  it('hides the value on an axis saved as an inclusion', () => {
    const { restored, touched } = restore(onlyA, grown)
    const filter = reseedFilter(restored, taxonomy, grown, touched)
    expect([shown(filter, 'a'), shown(filter, 'c')]).toEqual([true, false])
  })

  it('holds both when restored over an empty graph before the data arrives', () => {
    for (const [saved, a, c] of [[chipOff, false, true], [onlyA, true, false]] as const) {
      const { restored, touched } = restore(saved, graphOf())
      const filter = reseedFilter(restored, taxonomy, grown, touched)
      expect([shown(filter, 'a'), shown(filter, 'c')]).toEqual([a, c])
    }
  })
})

describe('the catch-all', () => {
  // `team` an allow-list and `site` a narrowing axis, each with a sub-group.
  const nested = createTaxonomy({
    styleAxis: 'kind', axes: [
      { id: 'kind', label: 'kind' },
      { id: 'team', label: 'team', filter: true, values: [{ id: 'warm' }, { id: 'red', parent: 'warm' }, { id: 'amber', parent: 'warm' }, { id: 'blue' }] },
      { id: 'site', label: 'site', filter: { emptyMeans: 'all' }, values: [{ id: 'east' }, { id: 'north', parent: 'east' }, { id: 'west' }] },
    ],
  })
  const nodes: GraphNode[] = [
    { id: 'red', name: 'red', values: { team: 'red', site: 'north' } },
    { id: 'none', name: 'none', values: {} },
    { id: 'group', name: 'group', values: { team: 'warm', site: 'east' } },
  ]
  const passes = (filter: FilterState, axes: string[]) => nodes.filter(node => passesChosen({ filter, taxonomy: nested, axes, node })).map(n => n.id)
  const opening = initialFilter(nested, { nodes })

  it('opens an allow-list with it on', () => {
    expect(chosenOn(opening, 'team')).toEqual({ except: new Set() })
    expect(passes(opening, ['team', 'site'])).toEqual(['red', 'none', 'group'])
  })

  it('passes a node with no value, or one naming a sub-group, exactly when it is chosen, on either kind of axis', () => {
    expect(passes(toggleValue(opening, 'team', OTHER), ['team'])).toEqual(['red'])
    expect(passes(withChosen(opening, 'site', new Set(['north'])), ['site'])).toEqual(['red'])
    expect(passes(withChosen(opening, 'site', new Set(['north', OTHER])), ['site'])).toEqual(['red', 'none', 'group'])
  })

  it('counts a hidden match on it', () => {
    const filter = withChosen(opening, 'site', new Set(['north']))
    const { hiddenByAxis } = hiddenMatchesOf({ nodes, filter, taxonomy: nested, axes: ['team', 'site'], visibleIds: new Set(['red']), matches: () => true })
    expect(hiddenByAxis).toEqual(new Map([['site', new Map([[OTHER, 2]])]]))
  })

  describe('a focus', () => {
    const focus = (filter: FilterState, values: Record<string, string>, locks = new Map<string, boolean>()) =>
      reconcileFilter({ destination: filter, source: filter, locks, transition: { kind: 'focus', target: { values } }, taxonomy: nested, axes: ['team', 'site'] })

    it('on a node with no value turns it on, on an allow-list that has it off', () => {
      expect(chosenOn(focus(toggleValue(opening, 'team', OTHER), {}).filter, 'team')).toEqual({ except: new Set() })
    })

    it('on a leaf under a sub-group that is off turns that leaf on alone', () => {
      const warmOff = withChosen(opening, 'team', { except: new Set(['red', 'amber']) })
      expect(chosenOn(focus(warmOff, { team: 'red' }).filter, 'team')).toEqual({ except: new Set(['amber']) })
    })

    it('leaves an empty choice on a narrowing axis as it is', () => {
      expect(focus(opening, { team: 'red', site: 'west' }).filter).toBe(opening)
    })

    it('reports a locked axis it widened', () => {
      const westOnly = withChosen(opening, 'site', new Set(['west']))
      expect([...focus(westOnly, { site: 'north' }, new Map([['site', true]])).overriddenLocks]).toEqual(['site'])
    })
  })
})

describe('a saved @groups entry', () => {
  const saved = filterFromJSON({ team: { except: [] }, '@groups': { except: ['cs'] } })!

  it('loads as written, and hides nothing', () => {
    expect(chosenOn(saved, '@groups')).toEqual({ except: new Set(['cs']) })
    expect(passesChosen({ filter: saved, taxonomy, axes: ['team', '@groups'], node: { values: { team: 'a' } } })).toBe(true)
  })
})
