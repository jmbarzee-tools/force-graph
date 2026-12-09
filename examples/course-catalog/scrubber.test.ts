// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it, vi } from 'vitest'
import { App } from './App'
import { catalog } from './data'
import { buildGraph } from './graph'

vi.mock('../../src/components/GraphCanvas', () => ({ GraphCanvas: () => null }))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia = () => ({ matches: false }) as MediaQueryList
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
})

it('shows the term on the bar as dates', async () => {
  const el = document.body.appendChild(document.createElement('div'))
  await act(async () => createRoot(el).render(React.createElement(App)))
  const { since, until } = buildGraph(catalog).window!
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
  expect(el.querySelector('.gv-scrubber-time')!.textContent).toBe(`${date.format(since)} – ${date.format(until)}`)
})
