// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { PushPullControls } from '../PushPullControls'
import { GravityControls } from '../GravityControls'
import { TaxonomyContext } from '../graph-view/useTaxonomy'
import { computeVisibleGraph } from '../graph-view/visibleGraph'
import { presentSetsOf, sprungOriginsOf } from '../graph-view/present'
import { createTaxonomy } from '../../graph/taxonomy'
import { resolvePhysics } from '../../graph/forces'
import { axisOptions, defaultParamsFor, layoutAxisOptions } from '../../graph/simulation'
import type { ForceParams, SimNode } from '../../graph/simulation'
import { initialFilter } from '../../filter/types'
import type { ValueSpec } from '../../graph/shapes'
import type { Graph } from '../../graph/model'

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

const style = (id: string, parent?: string): ValueSpec => ({
  id, label: id, abbreviation: id, parent,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
})
const graph: Graph = { nodes: ['a', 'b', 'c'].map(kind => ({ id: kind, name: kind, values: { kind, team: `t${kind}` } })), edges: [] }

const roots = new WeakMap<HTMLElement, Root>()

/**
 * Both force tabs over every node, mounted (into `el` again when given),
 * with `a` and `c` under the style sub-group "Pair" and `ta` and `tc` under
 * the team sub-group "Crew" when `grouped`, and X on the team axis when
 * `onTeam`.
 */
async function forceTabs({ grouped = false, onTeam = false, onParamChange = () => {}, el = document.createElement('div') }: {
  grouped?: boolean
  onTeam?: boolean
  onParamChange?: (patch: Partial<ForceParams>) => void
  el?: HTMLElement
} = {}): Promise<HTMLElement> {
  const under = (id: string) => (grouped ? id : undefined)
  const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [
    { id: 'kind', label: 'kind', values: [...(grouped ? [{ id: 'pair', label: 'Pair' }] : []), style('a', under('pair')), style('b'), style('c', under('pair'))] },
    { id: 'team', label: 'Team', values: [...(grouped ? [{ id: 'crew', label: 'Crew' }] : []), { id: 'ta', parent: under('crew') }, { id: 'tb' }, { id: 'tc', parent: under('crew') }] },
  ] })
  const nodes = graph.nodes as SimNode[]
  const getNode = (id: string) => nodes.find(n => n.id === id)
  const axes = axisOptions(taxonomy, graph)
  const defaults = defaultParamsFor(taxonomy)
  const params = onTeam ? { ...defaults, bandX: { mapping: axes.find(m => m.axis === 'team')!, overrides: new Map() } } : defaults
  const resolved = resolvePhysics(params, taxonomy)
  const { visibleNodes, visibleEdges, origins } = computeVisibleGraph({ nodes, edges: graph.edges, getNode }, initialFilter(taxonomy, graph), taxonomy)
  const present = presentSetsOf(visibleNodes, sprungOriginsOf(visibleEdges, origins, id => graph.edges.find(e => e.id === id)), resolved, getNode)
  const noop = () => {}
  const root = roots.get(el) ?? createRoot(el)
  roots.set(el, root)
  await act(async () => root.render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
    React.createElement(PushPullControls, {
      params, resolved, present, onParamChange, onActiveSection: noop,
      hoveredPushBucket: null, onHoverPushBucket: noop, hoveredEdge: null, onHoverEdge: noop,
    }),
    React.createElement(GravityControls, {
      params, resolved, axes: layoutAxisOptions(axes, taxonomy), present,
      onParamChange: noop, onRelayout: noop, hovered: null, onHover: noop,
    }),
  )))
  return el
}
const all = (el: HTMLElement, selector: string) => el.querySelectorAll(selector).length
const GROUPED = ['.gv-spring-chain', '.gv-ctl-subgroup-backdrop', '.gv-ctl-subgroup-toggle']

describe('a sub-group on the force tabs', () => {
  it('draws nothing of sub-groups where none is declared', async () => {
    const el = await forceTabs()
    for (const s of GROUPED) expect(all(el, s)).toBe(0)
  })

  it('joins its leaves on the push map, backs their columns on each band plot, and offers a toggle under each', async () => {
    const el = await forceTabs({ grouped: true })
    expect(all(el, '.gv-spring-chain')).toBe(1)
    expect(all(el, '.gv-ctl-subgroup-backdrop')).toBe(2)
    expect(all(el, '.gv-ctl-subgroup-toggle[aria-pressed="false"]')).toBe(3)
  })

  it('leads each row of toggles with "Tune as one", and draws no lead where no sub-group is', async () => {
    const lead = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[role="group"]')]
      .filter(g => g.querySelector('.gv-ctl-subgroup-toggle'))
      .map(g => el.querySelector(`[id="${g.getAttribute('aria-labelledby')}"]`)?.textContent)
    expect(lead(await forceTabs({ grouped: true }))).toEqual(Array(3).fill('Tune as one'))
    expect(all(await forceTabs(), '.gv-ctl-subgroup-lead')).toBe(0)
  })

  it('collapses to one row on its own surface', async () => {
    const el = await forceTabs({ grouped: true })
    const columns = all(el, '.gv-gravity-band-col')
    const tokens = all(el, '.gv-spring-map-svg .gv-spring-token')
    const [push, x] = el.querySelectorAll<HTMLButtonElement>('.gv-ctl-subgroup-toggle')
    await act(async () => { push!.click(); x!.click() })
    expect(all(el, '.gv-ctl-subgroup-toggle[aria-pressed="true"]')).toBe(2)
    expect(all(el, '.gv-spring-chain')).toBe(0)
    expect(all(el, '.gv-spring-map-svg .gv-spring-token')).toBe(tokens - 1)
    expect(el.querySelector('.gv-spring-token title')?.textContent).toMatch(/^Pair:/)
    expect(all(el, '.gv-ctl-subgroup-backdrop')).toBe(1)
    expect(all(el, '.gv-gravity-band-col')).toBe(columns - 1)
    // The collapsed column keeps a sub-stripe per leaf.
    expect(all(el, '.gv-gravity-band-stripe')).toBe(6)
  })

  it('writes one override per leaf, and none under the sub-group, when its collapsed token is dragged', async () => {
    const onParamChange = vi.fn()
    const el = await forceTabs({ grouped: true, onParamChange })
    await act(async () => { el.querySelector<HTMLButtonElement>('.gv-ctl-subgroup-toggle')!.click() })
    const svg = el.querySelector<SVGSVGElement>('.gv-spring-map-svg')!
    const point = { x: 0, y: 0, matrixTransform: () => point }
    Object.assign(svg, { createSVGPoint: () => point, getScreenCTM: () => ({ inverse: () => ({}) }) })
    const token = el.querySelector<SVGElement>('.gv-spring-map-svg .gv-spring-token')!
    Object.assign(token, { setPointerCapture: () => {} })
    await act(async () => {
      token.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      token.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }))
    })
    const { pair } = onParamChange.mock.lastCall![0] as Partial<ForceParams>
    expect([...pair!.push.keys()].sort()).toEqual(['a', 'c'])
  })

  it('groups a team axis on the X plot, and collapses it to one column with a stripe per leaf', async () => {
    const el = await forceTabs({ grouped: true, onTeam: true })
    const x = el.querySelectorAll('.gv-gravity-band-svg')[0]!
    expect(x.querySelectorAll('.gv-ctl-subgroup-backdrop')).toHaveLength(1)
    expect(x.querySelector('.gv-ctl-subgroup-label')?.textContent).toBe('Crew')
    const toggles = [...el.querySelectorAll<HTMLButtonElement>('.gv-ctl-subgroup-toggle')]
    expect(toggles.map(t => t.textContent)).toEqual(['Pair', 'Crew', 'Pair'])
    await act(async () => { toggles[1]!.click() })
    expect(x.querySelectorAll('.gv-gravity-band-col')).toHaveLength(2)
    expect(x.querySelectorAll('.gv-gravity-band-stripe')).toHaveLength(3)
  })

  it('opens a plot expanded again once its axis changes', async () => {
    const el = await forceTabs({ grouped: true, onTeam: true })
    await act(async () => { [...el.querySelectorAll<HTMLButtonElement>('.gv-ctl-subgroup-toggle')][1]!.click() })
    await forceTabs({ grouped: true, el })
    await forceTabs({ grouped: true, onTeam: true, el })
    expect(el.querySelectorAll('.gv-ctl-subgroup-toggle[aria-pressed="true"]')).toHaveLength(0)
  })
})
