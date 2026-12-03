// One layout axis of the Gravity tab — X or Y — as a sub-tab body: which
// mapping or scalar the axis keys on, one column per bucket carrying the bucket's rest
// band as two handles, the axis's own strength in the left gutter,
// and the band force curve beneath. Both axes are this one component:
// they are the same kind of thing, so they get the same surface.

import React from 'react'
import type { ForceParams, LayoutAxisOption, AxisTuning, BandRange, BandAxisTuning } from '../graph/simulation'
import { TOKEN_CEILING, layoutAxisKey, mappedTuning, withOverride } from '../graph/simulation'
import type { ScalarSpan } from '../graph/scalar'
import type { ResolvedAxis, ResolvedPhysics } from '../graph/forces'
import { bandRangeFor, isScalarAxis } from '../graph/forces'
import { useTaxonomy } from './graph-view/useTaxonomy'
import { useFill } from './graph-view/useFill'
import { useStrings } from './graph-view/strings'
import { bucketColor } from './controls/bucketColor'
import { alikeShift, rowsOf, subGroupsOn } from './controls/subGroups'
import type { Bound, SubGroup } from './controls/subGroups'
import { SubGroupToggles, useCollapsed } from './controls/SubGroupToggles'
import { Plot } from './controls/Plot'
import { NothingVisible } from './controls/NothingVisible'
import { Slider } from './controls/Slider'
import { Equation } from './controls/Equation'
import { FormulaValue } from './controls/PopContext'
import { ForceCurves, CURVE_W, CURVE_H, CURVE_SAMPLES } from './ForceMap'
import type { CurveItem } from './ForceMap'

export type LayoutAxis = 'x' | 'y'

/** A hovered bucket on one layout axis — links the axis plot to the canvas overlay. */
export interface GravityHover {
  axis: LayoutAxis
  bucket: string
}

interface AxisControlsProps {
  axis: LayoutAxis
  params: ForceParams
  resolved: ResolvedPhysics
  /** Every axis this one may key on: mappings whose bucket count fits the ceiling, and computed scalars. */
  axes: readonly LayoutAxisOption[]
  /** The buckets some visible node falls in on this axis — the only columns worth drawing. */
  present: ReadonlySet<string>
  onParamChange: (patch: Partial<ForceParams>) => void
  onRelayout: (patch: Partial<ForceParams>) => void
  hovered: GravityHover | null
  onHover: (h: GravityHover | null) => void
}

const tuningKey = (axis: LayoutAxis): 'bandX' | 'bandY' => (axis === 'x' ? 'bandX' : 'bandY')
const strengthKey = (axis: LayoutAxis): 'gravityX' | 'gravityY' => (axis === 'x' ? 'gravityX' : 'gravityY')
// Patches spelled out per axis, so the compiler checks the value against the
// field — a computed key under a cast would let a tuning land in a strength.
const tuningPatch = (axis: LayoutAxis, tuning: BandAxisTuning): Partial<ForceParams> =>
  axis === 'x' ? { bandX: tuning } : { bandY: tuning }
const strengthPatch = (axis: LayoutAxis, value: number): Partial<ForceParams> =>
  axis === 'x' ? { gravityX: value } : { gravityY: value }

// ── Axis plot geometry ─────────────────────────────────────────────────────────
// One column per bucket; the vertical is the axis's world coordinate. Rest
// bands render as a stripe per column with two draggable handles on top.
const AP_W = 300
const AP_H = 210
const AP_PAD = { top: 16, right: 8, bottom: 2, left: 8 }
const PL = AP_PAD.left
const PR = AP_W - AP_PAD.right
const PT = AP_PAD.top
const PB = AP_H - AP_PAD.bottom
const W_MIN = -600
const W_MAX = 600
const W_STEP = 10
const DOT_R = 5

// The plot is vertical for both axes. For Y it reads as the screen does —
// a larger y is lower. For X it reads as a rotated chart: a larger x (further
// right on the canvas) is higher, so a scalar's "1 at the right" sits at the
// top of the X plot as "1 at the top" sits at the top of the Y plot.
const yForWorld = (axis: LayoutAxis, v: number) => {
  const t = (v - W_MIN) / (W_MAX - W_MIN)
  return axis === 'y' ? PT + t * (PB - PT) : PB - t * (PB - PT)
}
const valForY = (axis: LayoutAxis, y: number) => {
  const t = axis === 'y' ? (y - PT) / (PB - PT) : (PB - y) / (PB - PT)
  return W_MIN + t * (W_MAX - W_MIN)
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const snap = (v: number, step: number) => Math.round(v / step) * step

export function AxisControls({ axis, params, resolved, axes, present, onParamChange, onRelayout, hovered, onHover }: AxisControlsProps) {
  const s = useStrings()
  const taxonomy = useTaxonomy()
  const fill = useFill(taxonomy)
  const key = tuningKey(axis)
  const tuning: BandAxisTuning = params[key]
  const table = axis === 'x' ? resolved.bandX : resolved.bandY
  const strength = params[strengthKey(axis)]
  const label = axis.toUpperCase()
  const ignored = axis === 'x' && params.radial
  const current = layoutAxisKey(tuning)

  const onAxisChange = (value: string) => {
    if (value === current) return
    const chosen = axes.find(o => layoutAxisKey(o) === value)
    if (!chosen) return
    // A new axis starts from the taxonomy: the declared bands on a mapping's
    // buckets, or the declared extent as a scalar's span (nothing stored).
    onRelayout(tuningPatch(axis, chosen.kind === 'scalar'
      ? { scalar: chosen.scalar.id }
      : { mapping: chosen.mapping, overrides: new Map() }))
  }

  return (
    <div className={`gv-gravity-section-tools${strength > 0 && !ignored ? '' : ' inactive'}`}>
      {/* The equation varies by kind: outside a band, or away from the scalar's point. */}
      <Equation>{isScalarAxis(table)
        ? <>F = <FormulaValue id={`bandStrength${label}`}>strength</FormulaValue> × d<sup><FormulaValue id="bandExp">exp</FormulaValue></sup>, d = |p − p<sub>0</sub> − s·(p<sub>1</sub> − p<sub>0</sub>)|</>
        : <>F = <FormulaValue id={`bandStrength${label}`}>strength</FormulaValue> × d<sup><FormulaValue id="bandExp">exp</FormulaValue></sup></>}</Equation>

      <div className="gv-axis-row">
        <label className="gv-axis-label" htmlFor={`gravity-axis-${axis}`}>{s.axis}</label>
        <select
          id={`gravity-axis-${axis}`}
          className="gv-axis-select"
          value={current}
          title={s.layoutAxisTitle(label)}
          onChange={e => onAxisChange(e.target.value)}
        >
          {axes.map(o => o.kind === 'scalar'
            ? <option key={layoutAxisKey(o)} value={layoutAxisKey(o)} title={o.scalar.tooltip}>{s.layoutComputed(o.scalar.label)}</option>
            : <option key={layoutAxisKey(o)} value={layoutAxisKey(o)} disabled={o.mapping.buckets.length > TOKEN_CEILING}>
                {o.mapping.buckets.length > TOKEN_CEILING ? s.layoutTooMany(o.mapping.label, o.mapping.buckets.length, TOKEN_CEILING) : `${o.mapping.label} (${o.mapping.buckets.length})`}
              </option>)}
        </select>
        {ignored && <span className="gv-axis-note">{s.layoutIgnoredRadial}</span>}
      </div>

      {/* The resolved axis decides the kind; the tuning is narrowed to match, loudly. */}
      {isScalarAxis(table) ? (
        <ScalarPlot
          axis={axis}
          radial={params.radial}
          label={table.scalar.label}
          tooltip={table.scalar.tooltip}
          span={table.span}
          strength={strength}
          onStrength={v => onParamChange(strengthPatch(axis, v))}
          onSpan={span => onParamChange(tuningPatch(axis, { scalar: table.scalar.id, span }))}
        />
      ) : (
        <AxisPlot
          key={mappedTuning(tuning).mapping.axis}
          axis={axis}
          radial={params.radial}
          tuning={mappedTuning(tuning)}
          table={table}
          present={present}
          strength={strength}
          onStrength={v => onParamChange(strengthPatch(axis, v))}
          onBands={bands => onParamChange(tuningPatch(axis, bands.reduce((t, [bucket, next]) => withOverride(t, bucket, next), mappedTuning(tuning))))}
          hovered={hovered}
          onHover={onHover}
          color={bucket => bucketColor(taxonomy, fill, mappedTuning(tuning).mapping, bucket)}
        />
      )}

      <AxisCurve axis={axis} params={params} onParamChange={onParamChange} />
    </div>
  )
}

// A scalar axis as a control: a gradient from the end where a score of 0
// rests to the end where 1 rests, in place of the columns. The two ends
// are handles that move freely — past each other flips the axis. Where each
// node sits along it is the scalar's answer, not the user's.
function ScalarPlot({ axis, radial, label, tooltip, span, strength, onStrength, onSpan }: {
  axis: LayoutAxis
  radial: boolean
  label: string
  tooltip: string
  span: ScalarSpan
  strength: number
  onStrength: (v: number) => void
  onSpan: (span: ScalarSpan) => void
}) {
  const s = useStrings()
  const svgRef = React.useRef<SVGSVGElement>(null)
  const dragRef = React.useRef<keyof ScalarSpan | null>(null)
  const axisLabel = axis.toUpperCase()
  const x = (PL + PR) / 2
  const userY = (e: React.PointerEvent): number => {
    const svg = svgRef.current
    if (!svg) return 0
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return 0
    return pt.matrixTransform(ctm.inverse()).y
  }
  const handleDown = (e: React.PointerEvent, end: keyof ScalarSpan) => {
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    dragRef.current = end
  }
  const handleMove = (e: React.PointerEvent) => {
    const end = dragRef.current
    if (!end) return
    onSpan({ ...span, [end]: clamp(snap(valForY(axis, userY(e)), W_STEP), W_MIN, W_MAX) })
  }
  const handleUp = (e: React.PointerEvent) => {
    dragRef.current = null
    ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
  }
  const y0 = yForWorld(axis, span.zero)
  const y1 = yForWorld(axis, span.one)
  const gradientId = React.useId()
  const handle = (end: keyof ScalarSpan, y: number) => (
    <g key={end}>
      <text x={PL + 10} y={y + 4} textAnchor="middle" className="gv-gravity-band-label">{end === 'zero' ? '0' : '1'}</text>
      <circle cx={x} cy={y} r={DOT_R} className="gv-gravity-band-dot gv-gravity-scalar-dot"
        onPointerDown={e => handleDown(e, end)} onPointerMove={handleMove} onPointerUp={handleUp}>
        <title>{s.scalarHandle(end === 'zero' ? 0 : 1, axisLabel, span[end])}</title>
      </circle>
    </g>
  )
  return (
    <Plot
      yLabel={s.layoutStrength(axisLabel)}
      ySlider={
        <Slider
          orientation="vertical"
          min={0} max={0.25} step={0.005}
          value={strength}
          onChange={onStrength}
          title={s.scalarStrengthTitle(axisLabel)}
          ariaLabel={s.layoutStrength(axisLabel)}
          popId={`bandStrength${axisLabel}`}
        />
      }
      bottom={<div className="gv-ctl-plot-xlabel">{radial && axis === 'y' ? s.scalarRing : s.scalarPosition(axisLabel, label)}</div>}
    >
      <svg
        ref={svgRef}
        className="gv-gravity-band-svg"
        viewBox={`0 0 ${AP_W} ${AP_H}`}
        role="group"
        aria-label={s.scalarPlot(axisLabel, label)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1={y0} x2="0" y2={y1} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--gv-color-text-muted)" stopOpacity="0.15" />
            <stop offset="1" stopColor="var(--gv-color-text)" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <rect x={PL} y={PT} width={PR - PL} height={PB - PT} className="gv-gravity-band-bg" />
        <title>{tooltip}</title>
        <rect x={PL + 24} y={Math.min(y0, y1)} width={PR - PL - 48} height={Math.abs(y1 - y0)} fill={`url(#${gradientId})`} className="gv-gravity-scalar-gradient" />
        <text x={x} y={PT - 6} textAnchor="middle" className="gv-gravity-band-label">{label}</text>
        <line x1={x} y1={PT} x2={x} y2={PB} className="gv-gravity-band-track" />
        {handle('zero', y0)}
        {handle('one', y1)}
      </svg>
    </Plot>
  )
}

// One column per row: a bucket, a leaf of an expanded sub-group (its
// sub-group drawn as a faint backdrop behind its columns), or a collapsed
// sub-group whose leaves' stripes sit side by side under one stem spanning
// them all.
interface Column {
  id: string
  leaves: readonly string[]
  // The expanded sub-group this column is a leaf of.
  subGroup?: string
  // The collapsed sub-group this column is.
  collapsed?: SubGroup
}

function AxisPlot({ axis, radial, tuning, table, present, strength, onStrength, onBands, hovered, onHover, color }: {
  axis: LayoutAxis
  radial: boolean
  tuning: AxisTuning<BandRange>
  table: ResolvedAxis<BandRange>
  present: ReadonlySet<string>
  strength: number
  onStrength: (v: number) => void
  onBands: (bands: readonly (readonly [string, BandRange])[]) => void
  hovered: GravityHover | null
  onHover: (h: GravityHover | null) => void
  color: (bucket: string) => string
}) {
  const s = useStrings()
  const taxonomy = useTaxonomy()
  const svgRef = React.useRef<SVGSVGElement>(null)
  const dragRef = React.useRef<{ column: Column; edge: 'min' | 'max' } | null>(null)
  const [collapsed, toggle] = useCollapsed()
  // Only the buckets the visible set holds; the tuning keeps the rest.
  const shown = tuning.mapping.buckets.filter(b => present.has(b.id))
  const bucketOf = new Map(shown.map(b => [b.id, b]))
  const groups = subGroupsOn(taxonomy, tuning.mapping, shown.map(b => b.id))
  const columns: Column[] = rowsOf(shown.map(b => b.id), groups, collapsed).flatMap((row): Column[] =>
    row.kind === 'bucket' ? [{ id: row.id, leaves: [row.id] }]
    : row.collapsed ? [{ id: row.group.id, leaves: row.group.leaves, collapsed: row.group }]
    : row.group.leaves.map(l => ({ id: l, leaves: [l], subGroup: row.group.id })))
  const half = (PR - PL) / Math.max(1, columns.length) / 2
  const colX = (i: number) => PL + ((i + 0.5) / Math.max(1, columns.length)) * (PR - PL)
  const label = axis.toUpperCase()

  const userY = (e: React.PointerEvent): number => {
    const svg = svgRef.current
    if (!svg) return 0
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return 0
    return pt.matrixTransform(ctm.inverse()).y
  }
  const handleDown = (e: React.PointerEvent, column: Column, edge: 'min' | 'max') => {
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    dragRef.current = { column, edge }
  }
  // A column's handles span its leaves: the lowest min and the highest max.
  const spanOf = (column: Column): BandRange => {
    const ranges = column.leaves.map(l => bandRangeFor(table, l))
    return { min: Math.min(...ranges.map(r => r.min)), max: Math.max(...ranges.map(r => r.max)) }
  }
  const handleMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag) return
    const { column, edge } = drag
    const v = clamp(snap(valForY(axis, userY(e)), W_STEP), W_MIN, W_MAX)
    // Every leaf's edge shifts alike, as far as keeps each in range and no band inverted.
    const ranges = column.leaves.map(l => bandRangeFor(table, l))
    const bounds: Bound[] = ranges.map(r => edge === 'min'
      ? { value: r.min, lo: W_MIN, hi: r.max - W_STEP }
      : { value: r.max, lo: r.min + W_STEP, hi: W_MAX })
    const d = alikeShift(v - spanOf(column)[edge], bounds)
    onBands(column.leaves.map((l, i) => [l, edge === 'min'
      ? { min: ranges[i].min + d, max: ranges[i].max }
      : { min: ranges[i].min, max: ranges[i].max + d }] as const))
  }
  const handleUp = (e: React.PointerEvent) => {
    dragRef.current = null
    ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
  }
  const isHovered = (bucket: string) => hovered !== null && hovered.axis === axis && hovered.bucket === bucket
  const anyHovered = hovered !== null && hovered.axis === axis
  const backdrops = groups.flatMap(g => {
    const at = columns.flatMap((c, i) => (c.subGroup === g.id ? [i] : []))
    return at.length === 0 ? [] : [{ id: g.id, label: g.label, first: at[0], last: at[at.length - 1] }]
  })

  return (<>
    <Plot
      yLabel={s.layoutStrength(label)}
      ySlider={
        <Slider
          orientation="vertical"
          min={0} max={0.25} step={0.005}
          value={strength}
          onChange={onStrength}
          title={s.bandStrengthTitle(label)}
          ariaLabel={s.bandStrength(label)}
          popId={`bandStrength${label}`}
        />
      }
      bottom={
        // In radial, Y reads each bucket's band CENTRE as its ring (width is
        // ignored, equal centres share a ring); the label says so in the same
        // slot, so the body does not change height when the mode flips.
        <div className="gv-ctl-plot-xlabel">{radial && axis === 'y' ? s.bandRing : s.bandPosition(label)}</div>
      }
    >
      {columns.length === 0 ? <NothingVisible /> : <svg
        ref={svgRef}
        className="gv-gravity-band-svg"
        viewBox={`0 0 ${AP_W} ${AP_H}`}
        role="group"
        aria-label={s.bandPlot(label)}
      >
        <rect x={PL} y={PT} width={PR - PL} height={PB - PT} className="gv-gravity-band-bg" />
        {backdrops.map(b => (
          <g key={b.id}>
            <rect x={colX(b.first) - half} y={PT} width={colX(b.last) - colX(b.first) + 2 * half} height={PB - PT} className="gv-ctl-subgroup-backdrop" />
            <text x={(colX(b.first) + colX(b.last)) / 2} y={PT + 10} textAnchor="middle" className="gv-ctl-subgroup-label">{b.label}</text>
          </g>
        ))}
        <g className="gv-gravity-band-stripes">
          {columns.flatMap((c, i) => c.leaves.map((l, k) => {
            const band = bandRangeFor(table, l)
            const yTop = yForWorld(axis, band.min)
            const yBot = yForWorld(axis, band.max)
            const w = (half * 2) / c.leaves.length
            return (
              <rect
                key={l}
                x={colX(i) - half + k * w} y={yTop} width={w} height={Math.max(0, yBot - yTop)}
                fill={color(l)}
                className={`gv-gravity-band-stripe${anyHovered && !isHovered(l) ? ' dim' : ''}${isHovered(l) ? ' active' : ''}`}
              />
            )
          }))}
        </g>
        {columns.map((c, i) => {
          const x = colX(i)
          const span = spanOf(c)
          const yTop = yForWorld(axis, span.min)
          const yBot = yForWorld(axis, span.max)
          const col = color(c.leaves[0])
          const bucket = bucketOf.get(c.id)
          return (
            <g
              key={c.id}
              className={`gv-gravity-band-col${anyHovered && !isHovered(c.id) ? ' dim' : ''}${isHovered(c.id) ? ' active' : ''}`}
              // A collapsed sub-group stands for several buckets; hovering it links none.
              onPointerEnter={c.collapsed ? undefined : () => onHover({ axis, bucket: c.id })}
              onPointerLeave={c.collapsed ? undefined : () => { if (!dragRef.current) onHover(null) }}
            >
              <title>{c.collapsed ? s.subGroupColumn(c.collapsed.label) : bucket?.label}</title>
              <text x={x} y={PT - 6} textAnchor="middle" className="gv-gravity-band-label" style={{ fill: col }}>{c.collapsed ? c.collapsed.abbreviation : bucket?.abbreviation}</text>
              <line x1={x} y1={PT} x2={x} y2={PB} className="gv-gravity-band-track" />
              <line x1={x} y1={yTop} x2={x} y2={yBot} stroke={col} className="gv-gravity-band-stem" />
              <circle cx={x} cy={yTop} r={DOT_R} fill={col} className="gv-gravity-band-dot"
                onPointerDown={e => handleDown(e, c, 'min')} onPointerMove={handleMove} onPointerUp={handleUp} />
              <circle cx={x} cy={yBot} r={DOT_R} fill={col} className="gv-gravity-band-dot"
                onPointerDown={e => handleDown(e, c, 'max')} onPointerMove={handleMove} onPointerUp={handleUp} />
            </g>
          )
        })}
      </svg>}
    </Plot>
    <SubGroupToggles groups={groups} collapsed={collapsed} onToggle={toggle} />
  </>)
}

// The band force-response curve for this axis — how the pull grows with
// distance outside the rest band — with the (shared) falloff exponent beneath.
const CURVE_TOP_PAD = 4
function AxisCurve({ axis, params, onParamChange }: {
  axis: LayoutAxis
  params: ForceParams
  onParamChange: (patch: Partial<ForceParams>) => void
}) {
  const s = useStrings()
  const exp = params.gravityBandExp
  const strength = params[strengthKey(axis)]
  const scale = Math.max(params.gravityX, params.gravityY, 1e-6)
  const points = Array.from({ length: CURVE_SAMPLES + 1 }, (_, i) => {
    const d = i / CURVE_SAMPLES
    const f = (strength / scale) * Math.pow(d, exp) // normalized to the stronger axis
    const px = d * CURVE_W
    const py = CURVE_H - CURVE_TOP_PAD - f * (CURVE_H - 2 * CURVE_TOP_PAD)
    return `${px.toFixed(1)},${py.toFixed(1)}`
  }).join(' ')
  const curves: CurveItem[] = [{ id: axis, points, color: 'var(--gv-color-text)', label: axis.toUpperCase() }]
  return (
    <ForceCurves
      curves={curves}
      xMax={1}
      hoveredId={null}
      onHover={() => {}}
      ariaLabel={s.bandCurve(axis.toUpperCase())}
      exp={{
        value: exp, min: 0.5, max: 3, step: 0.1,
        onChange: v => onParamChange({ gravityBandExp: v }),
        title: s.bandExpTitle,
        popId: 'bandExp',
      }}
    />
  )
}
