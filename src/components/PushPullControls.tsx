// The Push/Pull tab: Push and Pull as sub-tabs — styled like Gravity's
// Band/Topological, without the switches, since neither force has an off.
// Each body is its equation, its 2D map, and its force-curve read-out.

import React from 'react'
import type { PresentSets } from './GraphControlPanel'
import type { ForceParams } from '../graph/simulation'
import type { ResolvedPhysics } from '../graph/forces'
import { ChargeMap, ChargeCurves } from './ChargeControls'
import { SpringMap, SpringCurves } from './SpringControls'
import { EquationSection } from './controls/EquationSection'
import { SubTabs, SubTab, SubTabBodies, SubTabBody } from './controls/SubTab'
import { FormulaValue } from './controls/PopContext'
import { useStrings } from './graph-view/strings'
import type { ForceSection } from './GraphControlPanel'

type PairForce = 'push' | 'pull'

interface PushPullProps {
  params: ForceParams
  resolved: ResolvedPhysics
  /** What the visible set holds: push buckets and spring categories worth a token. */
  present: Pick<PresentSets, 'push' | 'springs'>
  onParamChange: (patch: Partial<ForceParams>) => void
  onActiveSection: (section: ForceSection) => void
  hoveredPushBucket: string | null
  onHoverPushBucket: (b: string | null) => void
  hoveredEdge: string | null
  onHoverEdge: (key: string | null) => void
}

const PUSH_EQUATION = (
  <span className="gv-eq-line">
    F =
    <span className="gv-eq-frac">
      <span className="gv-eq-num"><FormulaValue id="pushMultiplier">charge</FormulaValue></span>
      <span className="gv-eq-den">(d² + <FormulaValue id="coreRadiusMultiplier">r</FormulaValue>²)<sup><FormulaValue id="chargeExponent">exp</FormulaValue></sup></span>
    </span>
  </span>
)

const PULL_EQUATION = (
  <span className="gv-eq-line">
    F = <FormulaValue id="pullMultiplier">stiffness</FormulaValue> ×
    <span className="gv-eq-frac">
      <span className="gv-eq-num">(d − <FormulaValue id="distanceMultiplier">length</FormulaValue>)<sup><FormulaValue id="linkExponent">exp</FormulaValue></sup></span>
      <span className="gv-eq-den">d</span>
    </span>
  </span>
)

export function PushPullControls({
  params, resolved, present, onParamChange, onActiveSection,
  hoveredPushBucket, onHoverPushBucket, hoveredEdge, onHoverEdge,
}: PushPullProps) {
  const s = useStrings()
  const [sub, setSub] = React.useState<PairForce>('push')
  return (
    <div className="gv-pushpull-controls">
      <SubTabs label={s.pairForce}>
        <SubTab label={s.push} active={sub === 'push'} onSelect={() => setSub('push')} />
        <SubTab label={s.pull} active={sub === 'pull'} onSelect={() => setSub('pull')} />
      </SubTabs>

      <SubTabBodies>
        <SubTabBody active={sub === 'push'}>
          <EquationSection subtitle="" equation={PUSH_EQUATION} onHover={h => onActiveSection(h ? 'push' : null)}>
            <ChargeMap params={params} resolved={resolved} present={present.push} onParamChange={onParamChange}
              hoveredBucket={hoveredPushBucket} onHoverBucket={onHoverPushBucket} />
            <ChargeCurves params={params} resolved={resolved} present={present.push} onParamChange={onParamChange}
              hoveredBucket={hoveredPushBucket} onHoverBucket={onHoverPushBucket} />
          </EquationSection>
        </SubTabBody>
        <SubTabBody active={sub === 'pull'}>
          <EquationSection subtitle="" equation={PULL_EQUATION} onHover={h => onActiveSection(h ? 'pull' : null)}>
            <SpringMap params={params} resolved={resolved} present={present.springs} onParamChange={onParamChange}
              hoveredEdge={hoveredEdge} onHoverEdge={onHoverEdge} />
            <SpringCurves params={params} resolved={resolved} present={present.springs} onParamChange={onParamChange}
              hoveredEdge={hoveredEdge} onHoverEdge={onHoverEdge} />
          </EquationSection>
        </SubTabBody>
      </SubTabBodies>
    </div>
  )
}
