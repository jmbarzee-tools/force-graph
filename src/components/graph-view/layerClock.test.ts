import { afterEach, expect, it, vi } from 'vitest'
import { LayerClock } from './layerClock'

afterEach(() => { vi.restoreAllMocks() })

it('passes real time only while it runs, and stops where it was told to', () => {
  const real = vi.spyOn(performance, 'now').mockReturnValue(5000)
  const clock = new LayerClock()
  real.mockReturnValue(6000)
  expect([clock.now(), clock.running]).toEqual([0, false])
  clock.runUntil(Infinity)
  real.mockReturnValue(6400)
  expect([clock.now(), clock.running]).toEqual([400, true])
  clock.runUntil(500)
  real.mockReturnValue(9000)
  expect([clock.now(), clock.running]).toEqual([500, false])
  clock.runUntil(clock.now())
  real.mockReturnValue(9500)
  expect(clock.now()).toBe(500)
  clock.runUntil(Infinity)
  real.mockReturnValue(9600)
  expect(clock.now()).toBe(600)
})
