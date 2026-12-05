// One layout axis of the Gravity tab — X or Y — as a sub-tab body: which
// mapping or scalar the axis keys on, one column (X: row) per bucket carrying
// the bucket's rest band as two handles, the axis's own strength in the left
// gutter, and the band force curve beneath. Both axes are this one component:
// they are the same kind of thing, so they get the same surface.

import React from 'react'
import type { ForceParams, LayoutAxisOption, AxisTuning, BandRange, BandAxisTuning } from '../graph/simulation'
import { TOKEN_CEILING, layoutAxisKey, mappedTuning, withOverride } from '../graph/simulation'
import type { Scalar, ScalarSpan } from '../graph/scalar'
import { isScalarTuning } from '../graph/scalar'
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
const expKey = (axis: LayoutAxis): 'gravityXExp' | 'gravityYExp' => (axis === 'x' ? 'gravityXExp' : 'gravityYExp')
// Patches spelled out per axis, so the compiler checks the value against the
// field — a computed key under a cast would let a tuning land in a strength.
const tuningPatch = (axis: LayoutAxis, tuning: BandAxisTuning): Partial<ForceParams> =>
  axis === 'x' ? { bandX: tuning } : { bandY: tuning }
const strengthPatch = (axis: LayoutAxis, value: number): Partial<ForceParams> =>
  axis === 'x' ? { gravityX: value } : { gravityY: value }
const expPatch = (axis: LayoutAxis, value: number): Partial<ForceParams> =>
  axis === 'x' ? { gravityXExp: value } : { gravityYExp: value }

// ── Axis plot geometry ─────────────────────────────────────────────────────────
// Both plots draw in one frame: *across* the buckets, and *along* the axis's
// world coordinate, with along running down. Y draws the frame as it is. X
// swaps its x and y — the transpose — so its buckets are rows and a larger x
// lies further right. Rest bands render as a stripe per bucket with two
// draggable handles on top.
const AP_W = 300
const AP_H = 210
const TRANSPOSE = 'matrix(0 1 1 0 0 0)'
const W_MIN = -600
const W_MAX = 600
const W_STEP = 10
const DOT_R = 5

// Along's head is padded for the labels over Y's columns and beside X's rows.
const frameOf = (axis: LayoutAxis) => {
  const across = axis === 'y' ? AP_W : AP_H
  const along = axis === 'y' ? AP_H : AP_W
  return { a0: 8, a1: across - 8, p0: axis === 'y' ? 16 : 24, p1: along - 2 }
}
type Frame = ReturnType<typeof frameOf>
const alongOf = (f: Frame, v: number) => f.p0 + ((v - W_MIN) / (W_MAX - W_MIN)) * (f.p1 - f.p0)
const valOf = (f: Frame, p: number) => W_MIN + ((p - f.p0) / (f.p1 - f.p0)) * (W_MAX - W_MIN)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const snap = (v: number, step: number) => Math.round(v / step) * step

// A plot's svg and the frame `<g>` in it, with the pointer read in the frame.
function usePlotPointer() {
  const svgRef = React.useRef<SVGSVGElement>(null)
  const frameRef = React.useRef<SVGGElement>(null)
  const along = (e: React.PointerEvent): number => {
    const svg = svgRef.current
    const ctm = frameRef.current?.getScreenCTM()
    if (!svg || !ctm) return 0
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    return pt.matrixTransform(ctm.inverse()).y
  }
  return { svgRef, frameRef, along }
}

function PlotFrame({ axis, frameRef, children }: { axis: LayoutAxis; frameRef: React.Ref<SVGGElement>; children: React.ReactNode }) {
  return <g ref={frameRef} className="gv-gravity-band-frame" transform={axis === 'x' ? TRANSPOSE : undefined}>{children}</g>
}

// A label at a frame position, upright on either axis: X's text takes the
// frame's own transpose, which cancels it, so it sits at (along, across) of
// the screen. `anchor` and `dy` read on the screen.
function FrameLabel({ axis, across, along, anchor, dy = 0, className, style, children }: {
  axis: LayoutAxis
  across: number
  along: number
  anchor: 'start' | 'middle' | 'end'
  dy?: number
  className: string
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  return axis === 'y'
    ? <text x={across} y={along} dy={dy} textAnchor={anchor} className={className} style={style}>{children}</text>
    : <text x={along} y={across} dy={dy} textAnchor={anchor} transform={TRANSPOSE} className={className} style={style}>{children}</text>
}

const headLabel = (axis: LayoutAxis) => axis === 'y' ? { anchor: 'middle', dy: 0 } as const : { anchor: 'end', dy: 4 } as const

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
  // The tuned half of a scalar axis: what a span or setting change keeps of the other.
  const scalarTuning = isScalarTuning(tuning) ? tuning : undefined
  // Closed again whenever the value changes, picked here or set from outside.
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  React.useEffect(() => setSettingsOpen(false), [current])
  const settingsId = React.useId()
  const settingsOf = isScalarAxis(table) && table.scalar.settings?.length ? table.scalar : undefined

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
        ? <>F = <FormulaValue id={`bandStrength${label}`}>strength</FormulaValue> × d<sup><FormulaValue id={`bandExp${label}`}>exp</FormulaValue></sup>, d = |p − p<sub>0</sub> − s·(p<sub>1</sub> − p<sub>0</sub>)|</>
        : <>F = <FormulaValue id={`bandStrength${label}`}>strength</FormulaValue> × d<sup><FormulaValue id={`bandExp${label}`}>exp</FormulaValue></sup></>}</Equation>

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
        {settingsOf && (
          <button type="button" className="gv-axis-settings" aria-expanded={settingsOpen} aria-controls={settingsId}
            onClick={() => setSettingsOpen(open => !open)}>{s.scalarSettings}</button>
        )}
        {ignored && <span className="gv-axis-note">{s.layoutIgnoredRadial}</span>}
        {axis === 'y' && (
          <label className={`gv-switch${params.radial ? ' on' : ''}`} title={s.gravityRadialTitle}>
            <input type="checkbox" checked={params.radial} onChange={e => onRelayout({ radial: e.target.checked })} />
            <span className="gv-switch-track"><span className="gv-switch-knob" /></span>
            <span>{s.gravityRadial}</span>
          </label>
        )}
      </div>

      {settingsOf && settingsOpen && isScalarAxis(table) && (
        <ScalarSettings id={settingsId} scalar={settingsOf} values={table.settings}
          onChange={(id, v) => onParamChange(tuningPatch(axis, { scalar: settingsOf.id, ...scalarTuning, settings: { ...scalarTuning?.settings, [id]: v } }))} />
      )}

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
          onSpan={span => onParamChange(tuningPatch(axis, { scalar: table.scalar.id, ...scalarTuning, span }))}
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

// A scalar's settings: a plain slider per setting, each with its one-line description.
function ScalarSettings({ id, scalar, values, onChange }: {
  id: string
  scalar: Scalar
  values: Readonly<Record<string, number>>
  onChange: (setting: string, value: number) => void
}) {
  const s = useStrings()
  const titleId = React.useId()
  return (
    <div id={id} className="gv-scalar-settings" role="group" aria-labelledby={titleId}>
      <span id={titleId} className="gv-axis-label">{s.scalarSettingsTitle(scalar.label ?? scalar.id)}</span>
      {scalar.settings!.map(st => (
        <div key={st.id} className="gv-scalar-setting">
          <span className="gv-axis-label">{st.label ?? st.id}</span>
          <Slider min={st.min} max={st.max} step={st.step} value={values[st.id]} onChange={v => onChange(st.id, v)}
            ariaLabel={st.label ?? st.id} title={st.description} />
          <span className="gv-axis-note">{st.description}</span>
        </div>
      ))}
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
  const { svgRef, frameRef, along } = usePlotPointer()
  const dragRef = React.useRef<keyof ScalarSpan | null>(null)
  const axisLabel = axis.toUpperCase()
  const f = frameOf(axis)
  const x = (f.a0 + f.a1) / 2
  const handleDown = (e: React.PointerEvent, end: keyof ScalarSpan) => {
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    dragRef.current = end
  }
  const handleMove = (e: React.PointerEvent) => {
    const end = dragRef.current
    if (!end) return
    onSpan({ ...span, [end]: clamp(snap(valOf(f, along(e)), W_STEP), W_MIN, W_MAX) })
  }
  const handleUp = (e: React.PointerEvent) => {
    dragRef.current = null
    ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
  }
  const y0 = alongOf(f, span.zero)
  const y1 = alongOf(f, span.one)
  const gradientId = React.useId()
  const handle = (end: keyof ScalarSpan, y: number) => (
    <g key={end}>
      <FrameLabel axis={axis} across={f.a0 + 10} along={y} anchor="middle" dy={4} className="gv-gravity-band-label">{end === 'zero' ? '0' : '1'}</FrameLabel>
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
        className={`gv-gravity-band-svg gv-gravity-band-${axis}`}
        viewBox={`0 0 ${AP_W} ${AP_H}`}
        role="group"
        aria-label={s.scalarPlot(axisLabel, label)}
      >
        <PlotFrame axis={axis} frameRef={frameRef}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1={y0} x2="0" y2={y1} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="var(--gv-color-text-muted)" stopOpacity="0.15" />
              <stop offset="1" stopColor="var(--gv-color-text)" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <rect x={f.a0} y={f.p0} width={f.a1 - f.a0} height={f.p1 - f.p0} className="gv-gravity-band-bg" />
          <title>{tooltip}</title>
          <rect x={f.a0 + 24} y={Math.min(y0, y1)} width={f.a1 - f.a0 - 48} height={Math.abs(y1 - y0)} fill={`url(#${gradientId})`} className="gv-gravity-scalar-gradient" />
          {/* X names the scalar in the bottom strip, opposite the handle labels. */}
          {axis === 'y'
            ? <FrameLabel axis={axis} across={x} along={f.p0 - 6} {...headLabel(axis)} className="gv-gravity-band-label">{label}</FrameLabel>
            : <FrameLabel axis={axis} across={f.a1 - 10} along={(f.p0 + f.p1) / 2} anchor="middle" dy={4} className="gv-gravity-band-label">{label}</FrameLabel>}
          <line x1={x} y1={f.p0} x2={x} y2={f.p1} className="gv-gravity-band-track" />
          {handle('zero', y0)}
          {handle('one', y1)}
        </PlotFrame>
      </svg>
    </Plot>
  )
}

// One column (X: row) per row of the sub-group tree: a bucket, a leaf of an
// expanded sub-group (its sub-group drawn as a faint backdrop behind its
// columns), or a collapsed sub-group whose leaves' stripes sit side by side
// under one stem spanning them all.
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
  const { svgRef, frameRef, along } = usePlotPointer()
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
  const f = frameOf(axis)
  const pitch = (f.a1 - f.a0) / Math.max(1, columns.length)
  const half = pitch / 2
  const colX = (i: number) => f.a0 + (i + 0.5) * pitch
  const dotR = Math.min(DOT_R, half)
  const label = axis.toUpperCase()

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
    const v = clamp(snap(valOf(f, along(e)), W_STEP), W_MIN, W_MAX)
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
        className={`gv-gravity-band-svg gv-gravity-band-${axis}`}
        viewBox={`0 0 ${AP_W} ${AP_H}`}
        role="group"
        aria-label={s.bandPlot(label)}
      >
        <PlotFrame axis={axis} frameRef={frameRef}>
          <rect x={f.a0} y={f.p0} width={f.a1 - f.a0} height={f.p1 - f.p0} className="gv-gravity-band-bg" />
          {backdrops.map(b => (
            <g key={b.id}>
              <rect x={colX(b.first) - half} y={f.p0} width={colX(b.last) - colX(b.first) + 2 * half} height={f.p1 - f.p0} className="gv-ctl-subgroup-backdrop" />
              <FrameLabel axis={axis} across={(colX(b.first) + colX(b.last)) / 2} along={f.p0 + (axis === 'y' ? 10 : 4)}
                anchor={axis === 'y' ? 'middle' : 'start'} dy={axis === 'y' ? 0 : 4} className="gv-ctl-subgroup-label">{b.label}</FrameLabel>
            </g>
          ))}
          <g className="gv-gravity-band-stripes">
            {columns.flatMap((c, i) => c.leaves.map((l, k) => {
              const band = bandRangeFor(table, l)
              const yTop = alongOf(f, band.min)
              const yBot = alongOf(f, band.max)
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
            const yTop = alongOf(f, span.min)
            const yBot = alongOf(f, span.max)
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
                <FrameLabel axis={axis} across={x} along={f.p0 - 6} {...headLabel(axis)} className="gv-gravity-band-label" style={{ fill: col }}>{c.collapsed ? c.collapsed.abbreviation : bucket?.abbreviation}</FrameLabel>
                <line x1={x} y1={f.p0} x2={x} y2={f.p1} className="gv-gravity-band-track" />
                <line x1={x} y1={yTop} x2={x} y2={yBot} stroke={col} className="gv-gravity-band-stem" />
                <circle cx={x} cy={yTop} r={dotR} fill={col} className="gv-gravity-band-dot"
                  onPointerDown={e => handleDown(e, c, 'min')} onPointerMove={handleMove} onPointerUp={handleUp} />
                <circle cx={x} cy={yBot} r={dotR} fill={col} className="gv-gravity-band-dot"
                  onPointerDown={e => handleDown(e, c, 'max')} onPointerMove={handleMove} onPointerUp={handleUp} />
              </g>
            )
          })}
        </PlotFrame>
      </svg>}
    </Plot>
    <SubGroupToggles groups={groups} collapsed={collapsed} onToggle={toggle} />
  </>)
}

// The band force-response curve for this axis — how the pull grows with
// distance outside the rest band — with this axis's falloff exponent beneath.
const CURVE_TOP_PAD = 4
function AxisCurve({ axis, params, onParamChange }: {
  axis: LayoutAxis
  params: ForceParams
  onParamChange: (patch: Partial<ForceParams>) => void
}) {
  const s = useStrings()
  const exp = params[expKey(axis)]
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
        onChange: v => onParamChange(expPatch(axis, v)),
        title: s.bandExpTitle,
        popId: `bandExp${axis.toUpperCase()}`,
      }}
    />
  )
}
