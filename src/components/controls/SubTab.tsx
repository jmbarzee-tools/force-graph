import React from 'react'
import './controls.css'

// A sub-level of tabs inside one force tab: underline tabs under the main
// strip's segments, marked by an accent underline. Bodies stack in one grid cell
// with only the active one visible, so switching never resizes the panel — the
// same trick the main tabs use.

export function SubTabs({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="gv-force-subtabs" role="tablist" aria-label={label}>{children}</div>
}

/** One sub-tab: a selectable label. */
export function SubTab({ label, active, onSelect }: {
  label: string
  active: boolean
  onSelect: () => void
}) {
  return (
    <div
      role="tab"
      aria-selected={active}
      tabIndex={0}
      className={`gv-force-subtab${active ? ' active' : ''}`}
      onClick={onSelect}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect() } }}
    >
      <span className="gv-force-subtab-label">{label}</span>
    </div>
  )
}

export function SubTabBodies({ children }: { children: React.ReactNode }) {
  return <div className="gv-force-bodies">{children}</div>
}

export function SubTabBody({ active, children }: { active: boolean; children: React.ReactNode }) {
  return <div className={`gv-force-body${active ? ' active' : ''}`} aria-hidden={!active}>{children}</div>
}
