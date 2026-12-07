// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ColorPanel } from './ColorPanel'
import type { ColorPanelProps } from './ColorPanel'
import type { Coloring, TierRow, TierState, TierTree } from '../graph/coloring'
import { TaxonomyContext } from './graph-view/useTaxonomy'
import { createTaxonomy } from '../graph/taxonomy'

const taxonomy = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'Kind' }, { id: 'term', label: 'Term' }, { id: 'site', label: 'Site' }] })

const row = (id: string, state: TierState, children: TierRow[] = [], count = 1): TierRow => ({ id, label: id.toUpperCase(), color: `#00000${children.length}`, glyph: 'white', icon: '', count, state, children })
/** Semesters ⊃ { autumn, spring }, and summer, which no visible node wears. */
const term = (semester: TierState): TierTree => ({ axis: 'term', rows: [row('semester', semester, [row('autumn', 'on'), row('spring', 'off')]), row('summer', 'on', [], 0)] })

let root: Root | undefined
afterEach(() => act(() => root?.unmount()))
beforeEach(() => { ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

/** Mount a panel with `props` over a ring by term, and every colouring it writes. */
async function mount(props: Partial<ColorPanelProps> = {}) {
  const writes: Coloring[] = []
  const el = document.createElement('div')
  root = createRoot(el)
  const coloring: Coloring = { ring: { axis: 'term', values: { semester: 'split' } } }
  await act(async () => root!.render(React.createElement(TaxonomyContext.Provider, { value: taxonomy },
    React.createElement(ColorPanel, { coloring, onColoringChange: next => writes.push(next), trees: { fill: { axis: 'kind', rows: [] }, ring: term('split') }, emphasize: () => {}, ...props }))))
  const slot = () => el.querySelector('.gv-graph-control-section-slot.active')!
  const tab = (name: string) => act(async () => [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(t => t.textContent === name)!.click())
  const item = (label: string) => [...slot().querySelectorAll('.gv-color-item')].find(i => i.querySelector('.gv-color-label')!.textContent === label)!
  const box = (label: string) => item(label).querySelector('input')!
  const caret = () => slot().querySelector<HTMLButtonElement>('button.gv-color-caret')!
  return { el, writes, slot, tab, item, box, caret }
}

describe('ColorPanel', () => {
  it('tabs Fill, Ring and Glow as the control panel does, one slot shown', async () => {
    const view = await mount()
    const tabs = [...view.el.querySelectorAll('[role="tab"]')]
    expect(tabs.map(t => [t.textContent, t.className, t.getAttribute('aria-selected')])).toEqual([
      ['Fill', 'gv-graph-control-tab active', 'true'], ['Ring', 'gv-graph-control-tab', 'false'], ['Glow', 'gv-graph-control-tab', 'false'],
    ])
    await view.tab('Ring')
    expect(view.el.querySelector('[aria-selected="true"]')!.textContent).toBe('Ring')
    expect(view.slot().querySelector('select')!.value).toBe('term')
  })

  it('offers every axis on its picker, None too on Ring and Glow, and writes the axis picked', async () => {
    const view = await mount()
    const options = () => [...view.slot().querySelectorAll('option')].map(o => o.textContent)
    expect([view.slot().querySelector('select')!.value, options()]).toEqual(['kind', ['Kind', 'Term', 'Site']])
    await view.tab('Glow')
    expect([view.slot().querySelector('select')!.value, options()]).toEqual(['', ['None', 'Kind', 'Term', 'Site']])
    const choose = (value: string) => act(async () => {
      const select = view.slot().querySelector('select')!
      select.value = value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await choose('site')
    await view.tab('Ring')
    await choose('')
    expect(view.writes).toEqual([
      { ring: { axis: 'term', values: { semester: 'split' } }, glow: { axis: 'site' } },
      {},
    ])
  })

  it("shows each value's swatch, label and count, one no node wears muted", async () => {
    const view = await mount()
    await view.tab('Ring')
    const summer = view.item('SUMMER')
    expect([summer.querySelector<HTMLElement>('.gv-color-swatch')!.style.background, summer.querySelector('.gv-color-count')!.textContent, summer.classList.contains('empty')])
      .toEqual(['rgb(0, 0, 0)', '0', true])
    expect(view.item('SEMESTER').classList.contains('empty')).toBe(false)
  })

  it('turns a leaf off and on, and runs a sub-group on, off, split, split mixed', async () => {
    for (const [state, checked, mixed, next] of [['on', true, false, 'off'], ['off', false, false, 'split'], ['split', false, true, undefined]] as const) {
      const view = await mount({ coloring: { ring: { axis: 'term', values: state === 'on' ? {} : { semester: state } } }, trees: { fill: { axis: 'kind', rows: [] }, ring: term(state) } })
      await view.tab('Ring')
      expect([view.box('SEMESTER').checked, view.box('SEMESTER').indeterminate]).toEqual([checked, mixed])
      await act(async () => view.box('SEMESTER').click())
      expect(view.writes).toEqual([{ ring: next ? { axis: 'term', values: { semester: next } } : { axis: 'term' } }])
    }
    const view = await mount()
    await view.tab('Ring')
    await act(async () => view.box('SUMMER').click())
    expect(view.writes).toEqual([{ ring: { axis: 'term', values: { semester: 'split', summer: 'off' } } }])
    const off = await mount({ coloring: { ring: { axis: 'term', values: { semester: 'split', spring: 'off' } } } })
    await off.tab('Ring')
    await act(async () => off.caret().click())
    expect(off.box('SPRING').checked).toBe(false)
    await act(async () => off.box('SPRING').click())
    expect(off.writes).toEqual([{ ring: { axis: 'term', values: { semester: 'split' } } }])
  })

  it("rests a value's box while the sub-group above it is on or off", async () => {
    for (const [state, dormant] of [['split', false], ['on', true], ['off', true]] as const) {
      const view = await mount({ trees: { fill: { axis: 'kind', rows: [] }, ring: term(state) } })
      await view.tab('Ring')
      await act(async () => view.caret().click())
      expect([view.box('AUTUMN').disabled, view.item('AUTUMN').getAttribute('title')]).toEqual(dormant ? [true, 'SEMESTER decides: split it to set this value'] : [false, null])
    }
  })

  it('shows and hides a sub-group’s children on its caret, writing nothing, and keeps a leaf’s caret space empty', async () => {
    const view = await mount()
    await view.tab('Ring')
    expect([view.caret().getAttribute('aria-expanded'), view.caret().getAttribute('aria-label')]).toEqual(['false', 'Show or hide the values under SEMESTER'])
    expect(view.slot().textContent).not.toContain('AUTUMN')
    await act(async () => view.caret().click())
    expect([view.caret().getAttribute('aria-expanded'), view.slot().textContent!.includes('AUTUMN')]).toEqual(['true', true])
    await act(async () => view.caret().click())
    expect(view.slot().textContent).not.toContain('AUTUMN')
    expect(view.writes).toEqual([])
    expect(view.item('SUMMER').previousElementSibling!.tagName).toBe('SPAN')
  })

  it('disables every box and picker while the colouring is read-only', async () => {
    const view = await mount({ onColoringChange: undefined })
    await view.tab('Ring')
    await act(async () => view.caret().click())
    expect([...view.el.querySelectorAll('input, select')].every(i => (i as HTMLInputElement).disabled)).toBe(true)
  })

  it('emphasises a hovered Glow row, none once the pointer leaves the tree or the panel unmounts', async () => {
    const emphasize = vi.fn()
    const view = await mount({ trees: { fill: { axis: 'kind', rows: [] }, glow: term('split') }, emphasize })
    await view.tab('Glow')
    const summer = view.item('SUMMER').parentElement!
    await act(async () => { summer.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    await act(async () => { summer.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })) })
    expect(emphasize.mock.calls).toEqual([['summer'], [null]])
    await act(async () => root!.unmount())
    expect(emphasize).toHaveBeenLastCalledWith(null)
  })
})
