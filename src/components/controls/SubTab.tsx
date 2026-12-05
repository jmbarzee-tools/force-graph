import React from 'react'
import './controls.css'

export function SubTabs({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="gv-force-subtabs" role="tablist" aria-label={label}>{children}</div>
}

// `leading` sits before the label, inside the tab: a control there acts on its
// own and doesn't select the tab.
export function SubTab({ label, active, onSelect, leading }: {
  label: string
  active: boolean
  onSelect: () => void
  leading?: React.ReactNode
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
      {leading && (
        <span className="gv-force-subtab-leading" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
          {leading}
        </span>
      )}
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
