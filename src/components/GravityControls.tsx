// Gravity-tab controls: two sub-tabs. X Axis and Y Axis are the two layout
// axes, each the same surface (`AxisControls`): a mapping, one rest band per
// bucket as two handles (or, on a scalar axis, a gradient
// with its two ends), the axis's strength, the force
// curve beneath. Y's body carries the Radial switch — the way radial mode is
// entered: Y's bands become rings about the origin and X is ignored.
// Center gravity is the unexplained baseline (active when both axes are at zero
// strength), so it has no control here.

import React from 'react'
import type { PresentSets } from './GraphControlPanel'
import './GravityControls.css'
import type { ForceParams, LayoutAxisOption } from '../graph/simulation'
import type { ResolvedPhysics } from '../graph/forces'
import { SubTabs, SubTab, SubTabBodies, SubTabBody } from './controls/SubTab'
import { AxisControls } from './AxisControls'
import { useStrings } from './graph-view/strings'
import type { GravityHover } from './AxisControls'

export type { GravityHover, LayoutAxis } from './AxisControls'

interface GravityControlProps {
  params: ForceParams
  /** The dense tables the kernels read, resolved once by the view. */
  resolved: ResolvedPhysics
  /** Every axis X or Y may key on: mappings with their bucket count, and computed scalars. */
  axes: readonly LayoutAxisOption[]
  /** The band buckets some visible node falls in, per axis — the only columns worth drawing. */
  present: Pick<PresentSets, 'bandX' | 'bandY'>
  onParamChange: (patch: Partial<ForceParams>) => void
  onRelayout: (partial: Partial<ForceParams>) => void
  hovered: GravityHover | null
  onHover: (h: GravityHover | null) => void
}

type GravitySub = 'x' | 'y'

export function GravityControls({ params, resolved, axes, onParamChange, onRelayout, hovered, onHover, present }: GravityControlProps) {
  const s = useStrings()
  const [sub, setSub] = React.useState<GravitySub>('y')
  return (
    <div className="gv-gravity-controls">
      <SubTabs label={s.tabGravity}>
        <SubTab label={s.gravityX} active={sub === 'x'} onSelect={() => setSub('x')} />
        <SubTab label={params.radial ? s.gravityRadial : s.gravityY} active={sub === 'y'} onSelect={() => setSub('y')}
          leading={
            <label className={`gv-switch${params.radial ? ' on' : ''}`} title={s.gravityRadialTitle}>
              <input type="checkbox" checked={params.radial} aria-label={s.gravityRadialTitle}
                onChange={e => onRelayout({ radial: e.target.checked })} />
              <span className="gv-switch-track"><span className="gv-switch-knob" /></span>
            </label>
          } />
      </SubTabs>

      <SubTabBodies>
        <SubTabBody active={sub === 'x'}>
          <AxisControls axis="x" params={params} resolved={resolved} axes={axes} present={present.bandX}
            onParamChange={onParamChange} onRelayout={onRelayout} hovered={hovered} onHover={onHover} />
        </SubTabBody>
        <SubTabBody active={sub === 'y'}>
          <AxisControls axis="y" params={params} resolved={resolved} axes={axes} present={present.bandY}
            onParamChange={onParamChange} onRelayout={onRelayout} hovered={hovered} onHover={onHover} />
        </SubTabBody>
      </SubTabBodies>
    </div>
  )
}
