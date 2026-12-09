import { afterEach, expect, it, vi } from 'vitest'
import { LayerClock } from './layerClock'

afterEach(() => { vi.restoreAllMocks() })

it('passes real time only while it runs', () => {
  const real = vi.spyOn(performance, 'now').mockReturnValue(5000)
  const clock = new LayerClock()
  real.mockReturnValue(6000)
  expect(clock.now()).toBe(0)
  clock.run(true)
  real.mockReturnValue(6400)
  expect(clock.now()).toBe(400)
  clock.run(false)
  real.mockReturnValue(9000)
  expect(clock.now()).toBe(400)
  clock.run(true)
  clock.run(true)
  real.mockReturnValue(9100)
  expect(clock.now()).toBe(500)
})
