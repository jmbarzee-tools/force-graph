// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FilterBar, axesOpenedBy, axesReseeded, chipsOf, firstLine, rowLine, tintOf } from './FilterBar'
import { OTHER } from '../graph/axis'
import type { FilterBarProps, FilterChip } from './FilterBar'
import { fillOf } from '../graph/coloring'
import { FillContext } from './graph-view/useFill'
import { createTaxonomy } from '../graph/taxonomy'
import type { FilterState } from '../filter/types'
import type { Graph } from '../graph/model'
import { withLock } from '../filter/types'

describe('firstLine', () => {
  it('measures to the lowest item on the first line', () => {
    // A centred label, then chips 25 high on lines 31 apart.
    const items = [{ top: 4, bottom: 21 }, { top: 0, bottom: 25 }, { top: 0, bottom: 25 }, { top: 31, bottom: 56 }, { top: 62, bottom: 87 }]
    expect(firstLine(items)).toBe(25)
  })

  it('has no height in an empty row', () => {
    expect(firstLine([])).toBe(0)
  })

  it('has no height in a hidden row, whose items have none', () => {
    expect(firstLine([{ top: 0, bottom: 0 }, { top: 0, bottom: 0 }])).toBe(0)
  })
})

describe('rowLine', () => {
  // A label, then a sub-group's box proud of its chips.
  const label = { top: 4, bottom: 21 }

  it('takes its height from a box taller than its chips', () => {
    const box = { top: 0, bottom: 29 }
    expect(rowLine([label, box, { top: 35, bottom: 60 }], [label, { top: 2, bottom: 27 }, { top: 35, bottom: 60 }])).toEqual({ height: 29, rest: 1 })
  })

  it('breaks a box that wraps at the first line, and counts its chips below it', () => {
    const wrapped = { top: 0, bottom: 60 }
    const chips = [label, { top: 2, bottom: 27 }, { top: 33, bottom: 58 }, { top: 66, bottom: 91 }]
    expect(rowLine([label, wrapped, { top: 66, bottom: 91 }], chips)).toEqual({ height: 27, rest: 2 })
  })

  it('keeps whole a box beside one that wraps', () => {
    const chips = [label, { top: 2, bottom: 27 }, { top: 33, bottom: 58 }, { top: 2, bottom: 27 }]
    expect(rowLine([label, { top: 0, bottom: 60 }, { top: 0, bottom: 29 }], chips)).toEqual({ height: 29, rest: 1 })
  })
})

describe('chipsOf', () => {
  const spec = (id: string) => ({ id, label: id, color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } } })
  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [
    { id: 'kind', label: 'kind', values: [spec('service'), spec('queue'), spec('store')], filter: true },
    { id: 'site', label: 'site', values: [{ id: 'z' }, { id: 'missing' }, { id: 'x' }], filter: { emptyMeans: 'all' }, other: { label: 'Nowhere' } },
    { id: 'login', label: 'login', filter: { emptyMeans: 'all' } },
    { id: 'entity', label: 'entity', filter: true, values: [
      { id: 'org' }, { id: 'faculty', parent: 'org' }, { id: 'dept', parent: 'org' },
      { id: 'teaching' }, { id: 'course', parent: 'teaching' }, { id: 'lab', parent: 'teaching' },
    ] },
  ] })
  const ids = (axis: string, values: string[]) => chipsOf(taxonomy.axis(axis)!, values).map(c => c.id)
  const tree = (chips: readonly FilterChip[]): unknown[] => chips.map(c => (c.children.length ? [c.id, c.leaves, tree(c.children)] : c.id))

  it('orders the style axis\'s chips as values declares them, however the nodes are ordered', () => {
    for (const shuffled of [['store', 'service', 'queue'], ['queue', 'service', 'store'], ['service', 'store', 'queue']]) {
      expect(ids('kind', shuffled)).toEqual(['service', 'queue', 'store'])
    }
  })

  it('puts the declared values present first, in their order, the rest after them as encountered, then the catch-all', () => {
    expect(ids('site', [OTHER, 'y', 'x', 'w', 'z'])).toEqual(['z', 'x', 'y', 'w', OTHER])
  })

  it('labels the catch-all from other.label', () => {
    expect(chipsOf(taxonomy.axis('site')!, [OTHER]).map(c => c.label)).toEqual(['Nowhere'])
  })

  it('keeps a chip its value: two values sharing a label stay two chips', () => {
    expect(chipsOf(taxonomy.axis('login')!, ['ada', 'al'], { login: { ada: 'Ada Lovelace', al: 'Ada Lovelace' } }).map(c => [c.id, c.label, c.leaves]))
      .toEqual([['ada', 'Ada Lovelace', ['ada']], ['al', 'Ada Lovelace', ['al']]])
  })

  it('nests a sub-group\'s chips under it, covering its present leaves, and leaves out one with none present', () => {
    expect(tree(chipsOf(taxonomy.axis('entity')!, ['lab', 'faculty', 'dept', OTHER])))
      .toEqual([['org', ['faculty', 'dept'], ['faculty', 'dept']], ['teaching', ['lab'], ['lab']], OTHER])
    expect(tree(chipsOf(taxonomy.axis('entity')!, ['course']))).toEqual([['teaching', ['course'], ['course']]])
  })
})

describe('tintOf', () => {
  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [
    { id: 'kind', label: 'kind', values: [{ id: 'svc', label: 'Service' }] },
    { id: 'team', label: 'team', filter: { emptyMeans: 'all' }, values: [{ id: 'warm' }, { id: 'red', parent: 'warm' }, { id: 'amber', parent: 'warm' }] },
    { id: 'site', label: 'site', filter: { emptyMeans: 'all' } },
  ] })
  const graph: Graph = { nodes: [{ id: 'a', name: 'a', values: { team: 'red', site: 'x' } }, { id: 'b', name: 'b', values: { team: 'blue' } }], edges: [] }
  const team = taxonomy.axis('team')!
  const chip = (id: string) => ({ id, label: id, leaves: [id], children: [] })

  it('wears the key of a chip\'s value on the fill\'s axis, else nothing', () => {
    const fill = fillOf({ axis: 'team', values: { warm: 'split' } }, graph, taxonomy)
    expect(tintOf(chip('red'), team, fill)).toBe('red')
    expect(tintOf(chip('x'), taxonomy.axis('site')!, fill)).toBeUndefined()
  })

  it('wears its sub-group\'s key under a sub-group that is on, and a split sub-group\'s chip is neutral', () => {
    const on = fillOf({ axis: 'team' }, graph, taxonomy)
    expect(tintOf(chip('red'), team, on)).toBe('warm')
    const split = fillOf({ axis: 'team', values: { warm: 'split' } }, graph, taxonomy)
    expect(tintOf(chip('warm'), team, split)).toBeUndefined()
  })

  it('is neutral for a value that is off', () => {
    expect(tintOf(chip('red'), team, fillOf({ axis: 'team', values: { warm: 'off' } }, graph, taxonomy))).toBeUndefined()
  })
})

describe('axesOpenedBy', () => {
  const before: FilterState = new Map([['team', new Set(['a'])], ['region', new Set()]])
  const after: FilterState = new Map([['team', new Set(['a', 'b'])], ['region', new Set(['north'])]])

  it('opens every axis a change from outside the bar touched', () => {
    expect(axesOpenedBy(before, after, [])).toEqual(['team', 'region'])
  })

  it('leaves the axis the bar clicked as the user has it', () => {
    expect(axesOpenedBy(before, after, ['team'])).toEqual(['region'])
  })

  it('opens nothing when the choices are unchanged', () => {
    expect(axesOpenedBy(before, new Map(before), [])).toEqual([])
  })

  // An allow-list axis, whose seed excludes nothing.
  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true }] })
  const none = new Map([['team', []]])
  const thirty = new Map([['team', Array.from({ length: 30 }, (_, i) => `team ${i}`)]])

  it('leaves an axis as it is when a re-seed follows values that arrived', () => {
    const seeded: FilterState = new Map([['team', { except: new Set() }]])
    expect(axesOpenedBy(new Map(), seeded, axesReseeded(taxonomy, none, thirty, seeded))).toEqual([])
  })

  it('opens an axis whose values arrived when the change is not their seed', () => {
    const one: FilterState = new Map([['team', new Set(['team 3'])]])
    expect(axesOpenedBy(new Map(), one, axesReseeded(taxonomy, none, thirty, one))).toEqual(['team'])
  })
})

describe('FilterBar', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.matchMedia = () => ({ matches: false }) as MediaQueryList
    window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  })
  afterEach(() => { document.body.innerHTML = '' })

  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true }] })
  const values = new Map([['team', ['a', 'b']]])
  const onlyA: FilterState = new Map([['team', new Set(['a'])]])
  type Row = { id: string; name: string; values: { team: string } }
  type Props = Partial<Omit<FilterBarProps<Row>, 'values' | 'graph'>>

  /** Mount a bar in the document; `render` re-renders it with new props. */
  async function mount(props: Props) {
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const render = (next: Props) => act(async () => {
      root.render(React.createElement(FilterBar<Row>, { taxonomy, filter: onlyA, onFilterChange: () => {}, ...next, available: values }))
    })
    await render(props)
    return { host, render }
  }
  const slash = () => act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })) })

  it('tints each chip with its own key where two keys kebab-case alike', async () => {
    const langs = fillOf({ axis: 'team' }, { nodes: ['C', 'C++'].map(team => ({ id: team, name: team, values: { team } })), edges: [] }, taxonomy)
    const host = document.createElement('div')
    await act(async () => {
      createRoot(host).render(React.createElement(FillContext.Provider, { value: langs },
        React.createElement(FilterBar, { taxonomy, axes: ['team'], available: new Map([['team', ['C', 'C++', 'D']]]), filter: new Map(), onFilterChange: () => {} })))
    })
    const chips = [...host.querySelectorAll<HTMLElement>('.gv-chip')]
    expect(chips.map(c => c.style.getPropertyValue('--gv-chip-tint'))).toEqual(['var(--gv-node-c)', 'var(--gv-node-c-2)', ''])
    expect(chips.map(c => c.classList.contains('untinted'))).toEqual([false, false, true])
  })

  it('badges the matches its records hide, on their chip and as the search\'s +N', async () => {
    const records: Row[] = [{ id: '1', name: 'xa', values: { team: 'a' } }, { id: '2', name: 'xb', values: { team: 'b' } }, { id: '3', name: 'yb', values: { team: 'b' } }]
    const { host } = await mount({ records, matches: (r, q) => r.name.includes(q), search: { query: 'x', active: true } })
    const chipB = [...host.querySelectorAll('.gv-chip')].find(c => c.querySelector('.gv-chip-label')?.textContent === 'b')!
    expect(chipB.querySelector('.gv-header-hidden-badge')?.textContent).toBe('1')
    expect(host.querySelector('.gv-header-search-badge')?.textContent).toBe('+1')
  })

  it('badges from hiddenMatches over what its records would give', async () => {
    const records: Row[] = [{ id: '1', name: 'xb', values: { team: 'b' } }]
    const hiddenMatches = { hiddenCount: 3, hiddenByAxis: new Map([['team', new Map([['b', 2]])]]) }
    const { host } = await mount({ records, matches: (r, q) => r.name.includes(q), hiddenMatches, search: { query: 'x', active: true } })
    const chipB = [...host.querySelectorAll('.gv-chip')].find(c => c.querySelector('.gv-chip-label')?.textContent === 'b')!
    expect(chipB.querySelector('.gv-header-hidden-badge')?.textContent).toBe('2')
    expect(host.querySelector('.gv-header-search-badge')?.textContent).toBe('+3')
  })

  it('shows a chip by its label and toggles it by its value', async () => {
    const changes: FilterState[] = []
    const { host } = await mount({ labels: { team: { a: 'Alpha', b: 'Alpha' } }, onFilterChange: next => { changes.push(next) } })
    const chips = [...host.querySelectorAll<HTMLElement>('.gv-chip')]
    expect(chips.map(c => c.querySelector('.gv-chip-label')?.textContent)).toEqual(['Alpha', 'Alpha'])
    await act(async () => { chips[1].click() })
    expect(changes.map(f => [...(f.get('team') as Set<string>)])).toEqual([['a', 'b']])
  })

  describe('Alt on a chip', () => {
    const nested = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true, values: [{ id: 'warm', label: 'Warm' }, { id: 'red', parent: 'warm' }, { id: 'amber', parent: 'warm' }] }] })
    const available = new Map([['team', ['red', 'amber', 'blue']]])
    async function bar(filter: FilterState) {
      const changes: FilterState[] = []
      const host = document.body.appendChild(document.createElement('div'))
      await act(async () => {
        createRoot(host).render(React.createElement(FilterBar, { taxonomy: nested, axes: ['team'], available, filter, onFilterChange: next => { changes.push(next) } }))
      })
      const chip = (label: string) => [...host.querySelectorAll<HTMLElement>('.gv-chip')].find(c => c.querySelector('.gv-chip-label')?.textContent === label)!
      const sent = (el: HTMLElement, init: KeyboardEventInit) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })) })
      return { chip, changes, sent, chosen: () => changes.map(f => f.get('team')) }
    }
    const all: FilterState = new Map([['team', { except: new Set<string>() }]])
    const alt = { altKey: true, bubbles: true } as MouseEventInit

    it('keeps only that chip\'s values, as an inclusion', async () => {
      const { chip, chosen } = await bar(all)
      await act(async () => { chip('blue').dispatchEvent(new MouseEvent('click', alt)) })
      expect(chosen()).toEqual([new Set(['blue'])])
    })

    it('keeps only a sub-group\'s children from its label', async () => {
      const { chip, chosen } = await bar(all)
      await act(async () => { chip('Warm').dispatchEvent(new MouseEvent('click', alt)) })
      expect(chosen()).toEqual([new Set(['red', 'amber'])])
    })

    it('brings every value back from a chip already alone, and says so in its title', async () => {
      const { chip, chosen } = await bar(new Map([['team', new Set(['blue'])]]))
      expect(chip('blue').title).toMatch(/Alt-click: show all$/)
      expect(chip('red').title).toMatch(/Alt-click: only red$/)
      await act(async () => { chip('blue').dispatchEvent(new MouseEvent('click', alt)) })
      expect(chosen()).toEqual([{ except: new Set() }])
    })

    it('restores an emptyMeans \'all\' axis to its empty inclusion', async () => {
      const narrowing = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'site', label: 'site', filter: { emptyMeans: 'all' } }] })
      const changes: FilterState[] = []
      const host = document.body.appendChild(document.createElement('div'))
      await act(async () => {
        createRoot(host).render(React.createElement(FilterBar, { taxonomy: narrowing, axes: ['site'], available: new Map([['site', ['x', 'y']]]), filter: new Map([['site', new Set(['x'])]]), onFilterChange: next => { changes.push(next) } }))
      })
      await act(async () => { host.querySelector('.gv-chip')!.dispatchEvent(new MouseEvent('click', alt)) })
      expect(changes.map(f => f.get('site'))).toEqual([new Set()])
    })

    it('gives a chip standing for every value no only: no hint, a plain click', async () => {
      const solo = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true }] })
      const changes: FilterState[] = []
      const host = document.body.appendChild(document.createElement('div'))
      await act(async () => {
        createRoot(host).render(React.createElement(FilterBar, { taxonomy: solo, axes: ['team'], available: new Map([['team', ['a']]]), filter: new Map([['team', new Set(['a'])]]), onFilterChange: next => { changes.push(next) } }))
      })
      const chip = host.querySelector<HTMLElement>('.gv-chip')!
      expect(chip.title).toBe('Hide a')
      await act(async () => { chip.dispatchEvent(new MouseEvent('click', alt)) })
      expect(changes.map(f => f.get('team'))).toEqual([new Set()])
    })

    it('reads an empty inclusion on an emptyMeans \'all\' axis as every value shown', async () => {
      const narrowing = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'site', label: 'site', filter: { emptyMeans: 'all' } }] })
      const host = document.body.appendChild(document.createElement('div'))
      await act(async () => {
        createRoot(host).render(React.createElement(FilterBar, { taxonomy: narrowing, axes: ['site'], available: new Map([['site', ['x', 'y']]]), filter: new Map(), onFilterChange: () => {} }))
      })
      expect(host.querySelector<HTMLElement>('.gv-chip')!.title).toMatch(/Alt-click: only x$/)
    })

    it('leaves the Space keyup after Alt+Space from toggling the chip back', async () => {
      const { chip, chosen, sent } = await bar(all)
      await sent(chip('red'), { key: ' ', altKey: true })
      const up = new KeyboardEvent('keyup', { key: ' ', altKey: true, bubbles: true, cancelable: true })
      await act(async () => { chip('red').dispatchEvent(up) })
      expect(up.defaultPrevented).toBe(true)
      expect(chosen()).toEqual([new Set(['red'])])
    })

    it('takes Alt+Enter and Alt+Space from the keyboard, and leaves a plain Enter to the click', async () => {
      const { chip, chosen, sent } = await bar(all)
      await sent(chip('red'), { key: 'Enter', altKey: true })
      await sent(chip('amber'), { key: ' ', altKey: true })
      await sent(chip('blue'), { key: 'Enter' })
      expect(chosen()).toEqual([new Set(['red']), new Set(['amber'])])
    })
  })

  it('badges chips with faceted counts: each axis under the other\'s choice', async () => {
    const faceted = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true }, { id: 'site', label: 'site', filter: { emptyMeans: 'all' } }] })
    const graph = { nodes: [['a', 'x'], ['a', 'y'], ['b', 'y']].map(([team, site], i) => ({ id: `${i}`, name: team, values: { team, site } })), edges: [] }
    const host = document.body.appendChild(document.createElement('div'))
    const filter: FilterState = new Map([['team', new Set(['a'])], ['site', new Set(['y'])]])
    await act(async () => {
      createRoot(host).render(React.createElement(FilterBar, { taxonomy: faceted, axes: ['team', 'site'], graph, counts: 'faceted', filter, onFilterChange: () => {} }))
    })
    const badges = [...host.querySelectorAll('.gv-chip')].map(c => `${c.querySelector('.gv-chip-label')?.textContent}:${c.querySelector('.gv-header-chip-count')?.textContent}`)
    expect(badges).toEqual(['a:1', 'b:1', 'x:1', 'y:1'])
  })

  describe('a sub-group', () => {
    const nested = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind' }, { id: 'team', label: 'team', filter: true, values: [{ id: 'warm', label: 'Warm' }, { id: 'red', parent: 'warm' }, { id: 'amber', parent: 'warm' }] }] })
    const leaves = new Map([['team', ['red', 'amber', OTHER]]])
    async function bar(filter: FilterState, counts?: ReadonlyMap<string, ReadonlyMap<string, number>>) {
      const changes: FilterState[] = []
      const host = document.body.appendChild(document.createElement('div'))
      await act(async () => {
        createRoot(host).render(React.createElement(FilterBar, { taxonomy: nested, axes: ['team'], available: leaves, counts, filter, onFilterChange: next => { changes.push(next) } }))
      })
      const chip = (label: string) => [...host.querySelectorAll<HTMLElement>('.gv-chip')].find(c => c.querySelector('.gv-chip-label')?.textContent === label)!
      return { host, chip, changes }
    }

    it('groups its chip with its children\'s, and reads mixed while only some are on', async () => {
      const { host, chip } = await bar(new Map([['team', { except: new Set(['amber']) }]]))
      const group = host.querySelector('.gv-chip-subgroup')!
      expect([group.getAttribute('role'), group.getAttribute('aria-label')]).toEqual(['group', 'Warm'])
      expect([...group.querySelectorAll('.gv-chip-label')].map(l => l.textContent)).toEqual(['Warm', 'red', 'amber'])
      expect(['Warm', 'red', 'amber', 'Other'].map(l => chip(l).getAttribute('aria-pressed'))).toEqual(['mixed', 'true', 'false', 'true'])
    })

    it('lends its box its own tint, for the border that wears its state', async () => {
      const warm = fillOf({ axis: 'team' }, { nodes: ['red', 'amber'].map(team => ({ id: team, name: team, values: { team } })), edges: [] }, nested)
      const host = document.createElement('div')
      await act(async () => {
        createRoot(host).render(React.createElement(FillContext.Provider, { value: warm },
          React.createElement(FilterBar, { taxonomy: nested, axes: ['team'], available: leaves, filter: new Map(), onFilterChange: () => {} })))
      })
      const group = host.querySelector<HTMLElement>('.gv-chip-subgroup')!
      const tint = group.style.getPropertyValue('--gv-chip-tint')
      expect([tint, (group.firstElementChild as HTMLElement).style.getPropertyValue('--gv-chip-tint')]).toEqual([expect.stringMatching(/^var\(--gv-node-/), tint])
    })

    it('turns every leaf off while any is on, then every one on', async () => {
      const some = await bar(new Map([['team', { except: new Set(['amber']) }]]))
      await act(async () => { some.chip('Warm').click() })
      expect(some.changes[0]!.get('team')).toEqual({ except: new Set(['amber', 'red']) })
      const none = await bar(new Map([['team', { except: new Set(['amber', 'red']) }]]))
      await act(async () => { none.chip('Warm').click() })
      expect(none.changes[0]!.get('team')).toEqual({ except: new Set() })
    })

    it('breaks on the name\'s line, across the room left there, only while it would wrap below the name', async () => {
      // A 400 px row with a 6 px gap and a 50 px name; the box drops to the second line while it wraps.
      let wraps = true
      const box = (e: HTMLElement) => e.classList.contains('gv-chip-row') ? { left: 0, width: 400, top: 0, height: 60 }
        : e.classList.contains('gv-header-axis-label') ? { left: 0, width: 50, top: 4, height: 17 }
        : e.classList.contains('gv-chip-subgroup') ? { left: 0, width: 300, top: wraps && !('breaks' in e.dataset) ? 31 : 0, height: 29 }
        : { left: 0, width: 0, top: 0, height: 0 }
      const keys = { offsetLeft: 'left', offsetWidth: 'width', offsetTop: 'top', offsetHeight: 'height' } as const
      const saved = Object.keys(keys).map(k => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)!] as const)
      for (const [k, at] of Object.entries(keys)) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get() { return box(this)[at] } })
      const style = document.head.appendChild(document.createElement('style'))
      style.textContent = '.gv-chip-row { column-gap: 6px }'
      try {
        const host = document.body.appendChild(document.createElement('div'))
        const root = createRoot(host)
        const render = () => act(async () => {
          root.render(React.createElement(FilterBar, { taxonomy: nested, axes: ['team'], available: leaves, filter: new Map(), onFilterChange: () => {} }))
        })
        await render()
        const group = host.querySelector<HTMLElement>('.gv-chip-subgroup')!
        expect([group.dataset.breaks, group.style.flexBasis]).toEqual(['', '344px'])
        wraps = false
        await render()
        expect([group.dataset.breaks, group.style.flexBasis]).toEqual([undefined, ''])
      } finally {
        style.remove()
        for (const [k, d] of saved) Object.defineProperty(HTMLElement.prototype, k, d)
      }
    })

    it('badges the sum over its leaves', async () => {
      const { chip } = await bar(new Map(), new Map([['team', new Map([['red', 2], ['amber', 3], [OTHER, 4]])]]))
      expect(['Warm', 'Other'].map(l => chip(l).querySelector('.gv-header-chip-count')?.textContent)).toEqual(['5', '4'])
    })
  })

  it('opens its search on / when shown, and says so', async () => {
    const { host } = await mount({})
    expect(host.querySelector('.gv-header-search-toggle')?.getAttribute('title')).toBe('Search (/)')
    await slash()
    expect(host.querySelector('.gv-header-search-input')).not.toBeNull()
  })

  it('leaves / alone when hidden', async () => {
    const { host } = await mount({})
    host.style.display = 'none'
    await slash()
    expect(host.querySelector('.gv-header-search-input')).toBeNull()
  })

  it('leaves / to a host that focuses the input itself, and names no key', async () => {
    const { host } = await mount({ searchInputRef: React.createRef<HTMLInputElement>() })
    expect(host.querySelector('.gv-header-search-toggle')?.getAttribute('title')).toBe('Search')
    await slash()
    expect(host.querySelector('.gv-header-search-input')).toBeNull()
  })

  it('flashes the overridden locks once per key, not per set', async () => {
    vi.useFakeTimers()
    const locked = { locks: withLock(new Map(), 'team', true), onLocksChange: () => {} }
    const { host, render } = await mount({ ...locked, overriddenLocks: { axes: new Set(['team']), key: 1 } })
    const flashing = () => host.querySelector('.gv-lock-toggle')!.classList.contains('flashing')
    expect(flashing()).toBe(true)
    await act(async () => { vi.advanceTimersByTime(600) })
    await render({ ...locked, overriddenLocks: { axes: new Set(['team']), key: 1 } })
    expect(flashing()).toBe(false)
    await render({ ...locked, overriddenLocks: { axes: new Set(['team']), key: 2 } })
    expect(flashing()).toBe(true)
    vi.useRealTimers()
  })
})
