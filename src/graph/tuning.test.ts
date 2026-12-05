import { describe, expect, it } from 'vitest'
import { createTaxonomy } from './taxonomy'
import { createTuning, tuningFromJSON, tuningToJSON } from './tuning'
import type { TuningJSON } from './tuning'
import { retunedFor } from './simulation'
import { defaultTuningFor, makeTuning, openTuning, tuningsEqual } from './tuning-internal'

const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [
    { id: 'kind', label: 'kind', values: [{ id: 'service', label: 'service', color: { light: { fill: '#000000', border: '#000000' }, dark: { fill: '#ffffff', border: '#ffffff' } } }], filter: true },
    { id: 'team', label: 'team', filter: { emptyMeans: 'all' } },
    { id: 'term', label: 'term' },
  ],
})

// A host's mistake, as it would arrive from JavaScript or parsed JSON.
const mistaken = (json: unknown) => json as TuningJSON

describe('createTuning', () => {
  it('answers the taxonomy\'s default tuning for {}', () => {
    expect(tuningsEqual(createTuning({}, taxonomy), defaultTuningFor(taxonomy))).toBe(true)
  })

  it('reads every part it is given over the defaults', () => {
    const json: TuningJSON = {
      forces: {
        pair: { push: { a: { charge: 5, coreRadius: 2 } } },
        bandX: { axis: 'team', overrides: { a: { min: 0.1, max: 0.2 } } },
        bandY: { scalar: 'depth', span: { zero: 1, one: 0 } },
        radial: true,
      },
      nodeScale: { baseMul: 2 },
    }
    const out = tuningToJSON(createTuning(json, taxonomy))
    expect(out.forces).toMatchObject(json.forces!)
    expect(out.nodeScale?.baseMul).toBe(2)
  })

  it('reads a band on a declared axis that does not filter', () => {
    expect(tuningToJSON(createTuning({ forces: { bandX: { axis: 'term' } } }, taxonomy)).forces?.bandX).toEqual({ axis: 'term' })
  })

  it('reads a pair on the style axis as it reads one naming none, and writes it naming none', () => {
    const push = { service: { charge: 5, coreRadius: 2 } }
    const tuning = openTuning(createTuning(mistaken({ forces: { pair: { axis: 'kind', push } } }), taxonomy))
    expect(tuningToJSON(tuning).forces?.pair).toEqual({ push })
    expect(tuning.ignored).toEqual([])
  })

  it.each([
    ['tuning: not an object', []],
    ['forces: not an object', { forces: 1 }],
    ['forces.bandy: no such field', { forces: { bandy: { axis: 'kind' } } }],
    ['forces.topologicalEnabled: no such field', { forces: { topologicalEnabled: true } }],
    ['forces.gravityX: not a finite number', { forces: { gravityX: 'strong' } }],
    ['forces.radial: not a boolean', { forces: { radial: 1 } }],
    ['forces.pair.push.a.charge: not a finite number', { forces: { pair: { axis: 'kind', push: { a: { charge: null, coreRadius: 1 } } } } }],
    ['forces.bandX.axis: not an axis id', { forces: { bandX: {} } }],
    ['forces.bandX.overrides.a.max: not a finite number', { forces: { bandX: { axis: 'kind', overrides: { a: { min: 0 } } } } }],
    ['forces.bandY.scalar: no scalar "credit"', { forces: { bandY: { scalar: 'credit' } } }],
    ['forces.bandY.scalar: not a scalar id', { forces: { bandY: { scalar: 3 } } }],
    ['forces.bandY.settings.contras: no setting "contras" on scalar "reach"', { forces: { bandY: { scalar: 'reach', settings: { contras: 2 } } } }],
    ['forces.bandY.settings.contrast: not a finite number', { forces: { bandY: { scalar: 'reach', settings: { contrast: '3' } } } }],
    ['forces.bandY.settings.contrast: no setting "contrast" on scalar "depth"', { forces: { bandY: { scalar: 'depth', settings: { contrast: 3 } } } }],
    ['forces.bandY.span.one: not a finite number', { forces: { bandY: { scalar: 'depth', span: { zero: 0 } } } }],
    ['forces.gravityBandExp: not a finite number', { forces: { gravityBandExp: 'steep' } }],
    ['nodeScale.baseMul: not a finite number', { nodeScale: { baseMul: Infinity } }],
  ])('throws "%s"', (message, json) => {
    expect(() => createTuning(mistaken(json), taxonomy)).toThrow(message)
  })
})

describe.each([
  ['createTuning', (json: unknown) => createTuning(mistaken(json), taxonomy)],
  ['tuningFromJSON', (json: unknown) => tuningFromJSON(json, taxonomy)!],
])('%s on a pair naming a push axis', (_, read) => {
  const push = { red: { charge: 5, coreRadius: 2 } }
  it.each([
    ['forces.pair.axis "team"', { axis: 'team', push }],
    ['forces.pair.mapping "role"', { mapping: 'role' }],
    ['forces.pair.mapping "role"', { axis: 'kind', mapping: 'role' }],
  ])('ignores %s with its overrides', (path, pair) => {
    const tuning = openTuning(read({ forces: { pair } }))
    expect(tuning.ignored).toEqual([`${path} is ignored with its overrides: push and pull key on the style axis "kind"`])
    expect(tuningToJSON(tuning).forces?.pair).toEqual({})
  })
})

describe.each([
  ['createTuning', (json: unknown) => createTuning(mistaken(json), taxonomy)],
  ['tuningFromJSON', (json: unknown) => tuningFromJSON(json, taxonomy)!],
])('%s on the retired topological gravity', (_, read) => {
  it('ignores a pull, saying so, and writes neither field', () => {
    const tuning = openTuning(read({ forces: { gravityTopological: 0.4, gravityTopologicalExp: 3 } }))
    expect(tuning.ignored).toEqual(['forces.gravityTopological 0.4 is ignored: topological gravity is retired; key X or Y on Reach and raise its contrast'])
    expect(tuningToJSON(tuning).forces).not.toHaveProperty('gravityTopological')
    expect(tuningToJSON(tuning).forces).not.toHaveProperty('gravityTopologicalExp')
  })

  it('loads a strength of 0, and an exponent alone, silently', () => {
    expect(openTuning(read({ forces: { gravityTopological: 0, gravityTopologicalExp: 3 } })).ignored).toEqual([])
    expect(openTuning(read({ forces: { gravityTopologicalExp: 3 } })).ignored).toEqual([])
  })
})

describe.each([
  ['createTuning', (json: unknown) => createTuning(mistaken(json), taxonomy)],
  ['tuningFromJSON', (json: unknown) => tuningFromJSON(json, taxonomy)!],
])('%s on a scalar axis\'s settings', (_, read) => {
  it('round-trips them beside the span, and writes none the user did not set', () => {
    const bandY = { scalar: 'reach', span: { zero: 1, one: 0 }, settings: { contrast: 3 } }
    expect(tuningToJSON(read({ forces: { bandY } })).forces?.bandY).toEqual(bandY)
    expect(tuningToJSON(read({ forces: { bandY: { scalar: 'reach' } } })).forces?.bandY).toEqual({ scalar: 'reach' })
  })
})

describe.each([
  ['createTuning', (json: unknown) => createTuning(mistaken(json), taxonomy)],
  ['tuningFromJSON', (json: unknown) => tuningFromJSON(json, taxonomy)!],
])('%s on a retired gravityBandExp', (_, read) => {
  const exps = (json: unknown) => {
    const forces = tuningToJSON(read(json)).forces
    return [forces?.gravityXExp, forces?.gravityYExp]
  }

  it('loads it onto both axes, silently, and writes only the new names', () => {
    const tuning = read({ forces: { gravityBandExp: 2 } })
    expect(exps({ forces: { gravityBandExp: 2 } })).toEqual([2, 2])
    expect(openTuning(tuning).ignored).toEqual([])
    expect(tuningToJSON(tuning).forces).not.toHaveProperty('gravityBandExp')
  })

  it('yields to an exponent named for an axis', () => {
    expect(exps({ forces: { gravityBandExp: 2, gravityYExp: 1.5 } })).toEqual([2, 1.5])
  })
})

describe('a held tuning on a scalar that no longer declares a setting', () => {
  it('drops the setting when retuned, and still reads strictly', () => {
    const held = openTuning(tuningFromJSON({ forces: { bandY: { scalar: 'reach', settings: { contrast: 3 } } } }, taxonomy)!).forces
    const stale = { ...held, bandY: { scalar: 'reach', settings: { contrast: 3, gone: 2 } } }
    const retuned = retunedFor(stale, taxonomy, { nodes: [{ id: 'a', name: 'a', values: {} }], edges: [] })
    expect(retuned.bandY).toEqual({ scalar: 'reach', settings: { contrast: 3 } })
    expect(() => createTuning(tuningToJSON(makeTuning(retuned, defaultTuningFor(taxonomy).nodeScale)), taxonomy)).not.toThrow()
  })
})

describe('tuningFromJSON', () => {
  it('reads back what tuningToJSON wrote', () => {
    const tuning = createTuning({ forces: { bandY: { scalar: 'reach', settings: { contrast: 3 } } } }, taxonomy)
    const back = tuningFromJSON(JSON.parse(JSON.stringify(tuningToJSON(tuning))), taxonomy)
    expect(back && tuningsEqual(back, tuning)).toBe(true)
  })

  it.each([
    ['not an object', 'tuning'],
    ['a part not its shape', { forces: { gravityX: 'strong' } }],
    ['a layout axis with neither axis nor scalar', { forces: { bandX: {} } }],
    ['a node scale not its shape', { nodeScale: { baseMul: null } }],
  ])('answers undefined, never a throw, for %s', (_, value) => {
    expect(tuningFromJSON(value, taxonomy)).toBeUndefined()
  })

  it('passes over a field it has no place for and an axis or scalar the taxonomy does not name, for the view to retune', () => {
    const value = { forces: { topologicalEnabled: true, pair: { axis: 'teem' }, bandY: { scalar: 'credit' } } }
    expect(tuningFromJSON(value, taxonomy)).toBeDefined()
  })
})
