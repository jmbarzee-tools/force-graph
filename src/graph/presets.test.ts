import { describe, expect, it } from 'vitest'
import { createTaxonomy } from './taxonomy'
import { createTuning } from './tuning'
import type { TuningJSON } from './tuning'
import { defaultTuningFor, makeTuning, openTuning, tuningsEqual } from './tuning-internal'
import { ignoredDiagnostics, presetChoices, presetIndex, presetTarget, tweenTuning, TUNING_PRESETS } from './presets'
import type { PresetChoice } from './presets'
import { DEFAULT_NODE_SCALE } from './node-scale'

const bare = createTaxonomy({ styleAxis: 'kind', axes: [{ id: 'kind', label: 'kind', filter: true }] })
const empty = { nodes: [], edges: [] }

const readable = (c: PresetChoice) => {
  if (!('tuning' in c)) throw new Error(`${c.label}: ${c.reason}`)
  return c
}

describe('the library presets', () => {
  it('read on a bare taxonomy', () => {
    for (const p of TUNING_PRESETS) expect(() => createTuning(p.tuning, bare), p.label).not.toThrow()
  })
})

describe('presetChoices', () => {
  it('lists a preset naming an axis or scalar the taxonomy lacks with createTuning\'s message', () => {
    const choices = presetChoices([
      { label: 'By team', tuning: { forces: { bandX: { axis: 'teem' } } } },
      { label: 'By credit', tuning: { forces: { bandY: { scalar: 'credit' } } } },
      { label: 'Plain', tuning: {} },
    ], bare, empty)
    expect(choices).toEqual([
      { label: 'By team', reason: 'forces.bandX.axis: no axis "teem"' },
      { label: 'By credit', reason: 'forces.bandY.scalar: no scalar "credit"' },
      expect.objectContaining({ label: 'Plain', keepsScale: true }),
    ])
  })

  it('lists a preset naming a push axis, the axis ignored and recorded on its tuning', () => {
    const [c] = presetChoices([{ label: 'By team', tuning: { forces: { pair: { axis: 'teem' } } } as TuningJSON }], bare, empty)
    expect(openTuning(readable(c).tuning).ignored).toEqual(['forces.pair.axis "teem" is ignored with its overrides: push and pull key on the style axis "kind"'])
  })

  it('lists a preset naming a pair mapping, the mapping ignored and recorded on its tuning', () => {
    const [c] = presetChoices([{ label: 'By role', tuning: { forces: { pair: { mapping: 'role' } } } as TuningJSON }], bare, empty)
    expect(openTuning(readable(c).tuning).ignored).toEqual(['forces.pair.mapping "role" is ignored with its overrides: push and pull key on the style axis "kind"'])
  })

  it('reports a retired topological pull as a warning naming the tuning', () => {
    const old = createTuning({ forces: { gravityTopological: 0.4 } } as TuningJSON, bare)
    expect(ignoredDiagnostics(old, [])).toEqual([{
      severity: 'warning', code: 'tuning-field-ignored',
      message: `the tuning's forces.gravityTopological 0.4 is ignored: topological gravity is retired; key X or Y on Reach and raise its contrast`,
    }])
  })

  it('lists a preset holding a topological pull, the pull ignored and recorded on its tuning', () => {
    const [c] = presetChoices([{ label: 'Old', tuning: { forces: { gravityTopological: 0.4 } } as TuningJSON }], bare, empty)
    expect(openTuning(readable(c).tuning).ignored).toEqual(['forces.gravityTopological 0.4 is ignored: topological gravity is retired; key X or Y on Reach and raise its contrast'])
  })

  it('lists a malformed preset with why', () => {
    const [c] = presetChoices([{ label: 'Broken', tuning: { forces: { gravityX: 'strong' } } as never }], bare, empty)
    expect(c).toEqual({ label: 'Broken', reason: 'forces.gravityX: not a finite number' })
  })
})

describe('presetIndex', () => {
  const choices = presetChoices(TUNING_PRESETS, bare, empty)
  const index = (t: ReturnType<typeof defaultTuningFor>) => presetIndex(choices, t)

  it('finds the preset the tuning is, whatever the node scale when the preset leaves it out', () => {
    const base = defaultTuningFor(bare)
    expect(index(base)).toBe(0)
    expect(index(makeTuning(base.forces, { ...DEFAULT_NODE_SCALE, baseMul: 2 }))).toBe(0)
    expect(index(openTuning(presetTarget(readable(choices[1]), base)))).toBe(1)
  })

  it('is -1, custom, once a control moves', () => {
    const base = defaultTuningFor(bare)
    expect(index(makeTuning({ ...base.forces, pushMultiplier: 0.7 }, base.nodeScale))).toBe(-1)
  })

  it('keeps the node scale unless the preset names it', () => {
    const current = makeTuning(defaultTuningFor(bare).forces, { ...DEFAULT_NODE_SCALE, baseMul: 2 })
    const [kept, named] = presetChoices([{ label: 'a', tuning: {} }, { label: 'b', tuning: { nodeScale: { baseMul: 0.5 } } }], bare, empty)
    expect(openTuning(presetTarget(readable(kept), current)).nodeScale.baseMul).toBe(2)
    expect(openTuning(presetTarget(readable(named), current)).nodeScale).toEqual({ ...DEFAULT_NODE_SCALE, baseMul: 0.5 })
  })
})

describe('tweenTuning', () => {
  const from = defaultTuningFor(bare)
  const to = openTuning(createTuning({ forces: { pushMultiplier: 1.4, radial: true }, nodeScale: { baseMul: 2 } }, bare))
  const at = (t: number) => openTuning(tweenTuning(from, to, t))

  it('starts at the numbers it is from and lands on the tuning it goes to', () => {
    expect(at(0).forces.pushMultiplier).toBe(from.forces.pushMultiplier)
    expect(at(0).nodeScale).toEqual(from.nodeScale)
    expect(tuningsEqual(at(1), to)).toBe(true)
  })

  it('interpolates every number', () => {
    expect(at(0.5).forces.pushMultiplier).toBeCloseTo((from.forces.pushMultiplier + 1.4) / 2)
    expect(at(0.5).nodeScale.baseMul).toBeCloseTo((from.nodeScale.baseMul + 2) / 2)
  })

  it('jumps every other part to the tuning it goes to', () => {
    expect(at(0).forces.radial).toBe(true)
    expect(at(0).forces.pair).toBe(to.forces.pair)
    expect(at(0).forces.bandY).toBe(to.forces.bandY)
  })
})
