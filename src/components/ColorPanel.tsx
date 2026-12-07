import React from 'react'
import './ColorPanel.css'
import { nextState, styleTier, withState } from '../graph/coloring'
import type { Coloring, TierRow, TierState, TierTree } from '../graph/coloring'
import type { AxisValue } from '../graph/axis'
import { TabSlot, Tabs } from './controls/Tabs'
import { useStrings } from './graph-view/strings'
import { useTaxonomy } from './graph-view/useTaxonomy'

/** What the colour panel reads and writes: what the view hands `legend`. */
export interface ColorPanelProps {
  /** As the view holds it. */
  coloring: Coloring
  /** Writes the next colouring; absent while the host holds it read-only, which disables the panel. */
  onColoringChange?: (next: Coloring) => void
  /** Each tier's value tree as drawn in the pane's theme; a ring or glow that colours by nothing is absent. */
  trees: { fill: TierTree; ring?: TierTree; glow?: TierTree }
  /** Glow the value's halo stronger, or none. */
  emphasize(value: AxisValue | null): void
}

type TierName = keyof ColorPanelProps['trees']

const TABS = [
  { id: 'fill', label: 'tabFill' },
  { id: 'ring', label: 'tabRing' },
  { id: 'glow', label: 'tabGlow' },
] as const

/**
 * The pane's colour panel: a tab per tier, each an axis picker over the
 * axis's value tree, every value's box turning its colour off, on or (on a
 * sub-group) over to its children.
 */
export function ColorPanel(props: ColorPanelProps) {
  const s = useStrings()
  const [active, setActive] = React.useState<TierName>('fill')
  // A panel that goes away under the pointer takes its emphasis with it.
  const emphasizeRef = React.useRef(props.emphasize)
  emphasizeRef.current = props.emphasize
  React.useEffect(() => () => emphasizeRef.current(null), [])
  return (
    <section className="gv-color-panel" aria-label={s.colorPanel}>
      <Tabs tabs={TABS.map(t => ({ id: t.id, label: s[t.label] }))} active={active} onSelect={setActive} />
      <div className="gv-graph-control-sections">
        {TABS.map(t => (
          <TabSlot key={t.id} active={active === t.id}>
            <TierTab name={t.id} {...props} />
          </TabSlot>
        ))}
      </div>
    </section>
  )
}

/** Each row's state that is not `on`, at any depth. */
const statesOf = (rows: readonly TierRow[]): Record<AxisValue, TierState> =>
  Object.fromEntries(rows.flatMap(r => [...(r.state === 'on' ? [] : [[r.id, r.state]]), ...Object.entries(statesOf(r.children))]))

function TierTab({ name, coloring, onColoringChange: write, trees, emphasize }: ColorPanelProps & { name: TierName }) {
  const s = useStrings()
  const taxonomy = useTaxonomy()
  const id = React.useId()
  const tree = trees[name]
  // Only Fill takes `styleTier`, as it is what an absent fill draws; Ring and Glow have no such default.
  const pick = (axis: string) => {
    const { [name]: _, ...rest } = coloring
    write!(axis ? { ...rest, [name]: name === 'fill' && axis === taxonomy.styleAxis() ? styleTier(taxonomy) : { axis } } : rest)
  }
  const toggle = (row: TierRow) => {
    // A tree the view fell back to (no fill, or one on an undeclared axis) is written as the tier it shows.
    const held = coloring[name]?.axis === tree!.axis ? coloring : { ...coloring, [name]: { axis: tree!.axis, values: statesOf(tree!.rows) } }
    write!(withState(held, name, row.id, nextState(row.state, row.children.length > 0)))
  }
  const glow = name === 'glow'
  return (
    <>
      <div className="gv-axis-row gv-color-axis">
        <label className="gv-axis-label" htmlFor={id}>{s.axis}</label>
        <select id={id} className="gv-axis-select" value={tree?.axis ?? ''} disabled={!write} onChange={e => pick(e.target.value)}>
          {name !== 'fill' && <option value="">{s.colorNone}</option>}
          {taxonomy.axes().map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </div>
      {tree && (
        <ul className="gv-color-tree" onMouseLeave={glow ? () => emphasize(null) : undefined}>
          {tree.rows.map(row => <Row key={row.id} row={row} onToggle={write && toggle} onHover={glow ? emphasize : undefined} />)}
        </ul>
      )}
    </>
  )
}

/** A value's caret, box, swatch, label and count, and its children while open. Under `decidedBy`, a sub-group on or off above it, its box rests. */
function Row({ row, onToggle, onHover, decidedBy }: {
  row: TierRow
  onToggle?: (row: TierRow) => void
  onHover?: (value: AxisValue) => void
  decidedBy?: string
}) {
  const s = useStrings()
  const [open, setOpen] = React.useState(false)
  const group = row.children.length > 0
  return (
    <li>
      <div className="gv-color-row" onMouseEnter={onHover && (() => onHover(row.id))}>
        {group
          ? <button type="button" className="gv-color-caret" aria-expanded={open} aria-label={s.colorChildren(row.label)} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
          : <span className="gv-color-caret" />}
        <label className={`gv-color-item${row.count === 0 ? ' empty' : ''}`} title={decidedBy === undefined ? undefined : s.colorDormant(decidedBy)}>
          <input
            type="checkbox"
            checked={row.state === 'on'}
            ref={el => { if (el) el.indeterminate = row.state === 'split' }}
            disabled={!onToggle || decidedBy !== undefined}
            onChange={() => onToggle!(row)}
          />
          <span className="gv-color-swatch" style={{ background: row.color, color: row.glyph }}>{row.icon}</span>
          <span className="gv-color-label">{row.label}</span>
          <span className="gv-color-count">{row.count}</span>
        </label>
      </div>
      {group && open && (
        <ul>
          {row.children.map(child => (
            <Row key={child.id} row={child} onToggle={onToggle} onHover={onHover} decidedBy={decidedBy ?? (row.state === 'split' ? undefined : row.label)} />
          ))}
        </ul>
      )}
    </li>
  )
}
