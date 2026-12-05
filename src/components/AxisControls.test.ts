// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { AxisControls } from './AxisControls'
import type { LayoutAxis } from './AxisControls'
import { PopProvider } from './controls/PopContext'
import { GravityControls } from './GravityControls'
import { TaxonomyContext } from './graph-view/useTaxonomy'
import { createTaxonomy } from '../graph/taxonomy'
import { resolvePhysics } from '../graph/forces'
import { axisOptions, defaultParamsFor, layoutAxisOptions, mappedTuning } from '../graph/simulation'
import type { ForceParams } from '../graph/simulation'
import type { ValueSpec } from '../graph/shapes'
import type { Graph } from '../graph/model'

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

const style = (id: string): ValueSpec => ({
  id, label: id, abbreviation: id,
  color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } },
})
const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [
  { id: 'kind', label: 'kind', values: ['a', 'b', 'c'].map(id => style(id)) },
  { id: 'team', label: 'Team', values: [{ id: 'ta' }, { id: 'tb' }] },
] })
const graph: Graph = { nodes: ['a', 'b', 'c'].map(kind => ({ id: kind, name: kind, values: { kind, team: kind === 'c' ? 'tb' : 'ta' } })), edges: [] }
const axes = axisOptions(taxonomy, graph)
const team = axes.find(m => m.axis === 'team')!

/** One axis body with X and Y both on the team axis. */
async function mount(axis: LayoutAxis, { onParamChange = () => {}, onRelayout = () => {} }: {
  onParamChange?: (patch: Partial<ForceParams>) => void
  onRelayout?: (patch: Partial<ForceParams>) => void
} = {}): Promise<HTMLElement> {
  const defaults = defaultParamsFor(taxonomy)
  const params = { ...defaults, bandX: { mapping: team, overrides: new Map() }, bandY: { mapping: team, overrides: new Map() } }
  const el = document.createElement('div')
  await act(async () => createRoot(el).render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
    React.createElement(AxisControls, {
      axis, params, resolved: resolvePhysics(params, taxonomy), axes: layoutAxisOptions(axes, taxonomy),
      present: new Set<string>(['ta', 'tb']), onParamChange, onRelayout, hovered: null, onHover: () => {},
    }))))
  return el
}

const TRANSPOSE = 'matrix(0 1 1 0 0 0)'

describe('the axis plot frame', () => {
  it('is transposed on X, with its labels counter-transposed, and not on Y', async () => {
    const x = await mount('x')
    expect(x.querySelector('.gv-gravity-band-frame')?.getAttribute('transform')).toBe(TRANSPOSE)
    const labels = [...x.querySelectorAll('.gv-gravity-band-col text')]
    expect(labels.map(l => l.textContent)).toEqual(['ta', 'tb'])
    for (const l of labels) expect(l.getAttribute('transform')).toBe(TRANSPOSE)

    const y = await mount('y')
    expect(y.querySelector('.gv-gravity-band-frame')?.hasAttribute('transform')).toBe(false)
    expect(y.querySelector('[transform]')).toBeNull()
  })

  it('writes a bucket’s band from the along coordinate when an X handle is dragged', async () => {
    const onParamChange = vi.fn()
    const el = await mount('x', { onParamChange })
    // Along 92.5 of the X frame's 24 to 298 is a quarter of the way: world -300.
    const point = { x: 0, y: 0, matrixTransform: () => ({ y: 92.5 }) }
    const frame = el.querySelector<SVGGElement>('.gv-gravity-band-frame')!
    Object.assign(el.querySelector('svg')!, { createSVGPoint: () => point })
    Object.assign(frame, { getScreenCTM: () => ({ inverse: () => ({}) }) })
    const handle = el.querySelector<SVGElement>('.gv-gravity-band-col .gv-gravity-band-dot')!
    Object.assign(handle, { setPointerCapture: () => {} })
    await act(async () => {
      handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      handle.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }))
    })
    const { overrides } = mappedTuning(onParamChange.mock.lastCall![0].bandX)
    expect([...overrides.keys()]).toEqual(['ta'])
    expect(overrides.get('ta')!.min).toBe(-300)
  })
})

describe('the Radial switch', () => {
  const switches = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]

  it('sits in Y’s body under the name Radial, and calls for a relayout', async () => {
    const onRelayout = vi.fn()
    const el = await mount('y', { onRelayout })
    const [radial, ...rest] = switches(el)
    expect(rest).toHaveLength(0)
    expect(radial!.closest('label')?.textContent).toBe('Radial')
    await act(async () => { radial!.click() })
    expect(onRelayout).toHaveBeenCalledWith({ radial: true })
  })

  it('is not in X’s body or the tablist', async () => {
    expect(switches(await mount('x'))).toHaveLength(0)
    const el = document.createElement('div')
    const defaults = defaultParamsFor(taxonomy)
    const noop = () => {}
    await act(async () => createRoot(el).render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
      React.createElement(GravityControls, {
        params: defaults, resolved: resolvePhysics(defaults, taxonomy), axes: layoutAxisOptions(axes, taxonomy),
        present: { bandX: new Set<string>(), bandY: new Set<string>() }, onParamChange: noop, onRelayout: noop, hovered: null, onHover: noop,
      }))))
    expect(el.querySelector('[role="tablist"] input')).toBeNull()
  })
})

describe('the exponent slider', () => {
  async function mountWithExps(axis: LayoutAxis, onParamChange: (patch: Partial<ForceParams>) => void): Promise<HTMLElement> {
    const params = {
      ...defaultParamsFor(taxonomy), gravityXExp: 2, gravityYExp: 1,
      bandX: { mapping: team, overrides: new Map() }, bandY: { mapping: team, overrides: new Map() },
    }
    const el = document.createElement('div')
    await act(async () => createRoot(el).render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
      React.createElement(PopProvider, null, React.createElement(AxisControls, {
        axis, params, resolved: resolvePhysics(params, taxonomy), axes: layoutAxisOptions(axes, taxonomy),
        present: new Set<string>(['ta', 'tb']), onParamChange, onRelayout: () => {}, hovered: null, onHover: () => {},
      })))))
    return el
  }
  const slider = (el: HTMLElement, id: string) => el.querySelector<HTMLInputElement>(`input[data-pop-id="${id}"]`)!

  it.each([
    ['x', 'bandExpX', '2', 'gravityXExp'],
    ['y', 'bandExpY', '1', 'gravityYExp'],
  ] as const)('on %s shows its own exponent under %s and sets %s', async (axis, id, shown, field) => {
    const onParamChange = vi.fn()
    const el = await mountWithExps(axis, onParamChange)
    const input = slider(el, id)
    expect(input.value).toBe(shown)
    expect(el.querySelector(`[data-pop-id="bandExp${axis === 'x' ? 'Y' : 'X'}"]`)).toBeNull()
    const exp = [...el.querySelectorAll('.gv-ctl-formula-value')].find(v => v.textContent === 'exp')!
    await act(async () => { exp.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    expect(input.classList).toContain('gv-ctl-slider-popped')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '1.5')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(onParamChange).toHaveBeenCalledWith({ [field]: 1.5 })
  })
})
