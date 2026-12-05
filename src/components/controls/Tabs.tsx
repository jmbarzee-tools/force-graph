import React from 'react'
import './controls.css'

/** A panel's tab strip: one tab selected, its slot shown. */
export function Tabs<T extends string>({ tabs, active, onSelect }: {
  tabs: readonly { id: T; label: string }[]
  active: T
  onSelect: (id: T) => void
}) {
  return (
    <div className="gv-graph-control-tabs" role="tablist">
      {tabs.map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          className={`gv-graph-control-tab${active === t.id ? ' active' : ''}`}
          onClick={() => onSelect(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

/**
 * One tab's body. Every slot of a `gv-graph-control-sections` grid shares its
 * one cell, so the panel sizes to the largest and never resizes on a switch;
 * a hidden slot stays mounted, keeping its input state.
 */
export function TabSlot({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <div className={`gv-graph-control-section-slot${active ? ' active' : ''}`} aria-hidden={!active}>
      {children}
    </div>
  )
}
