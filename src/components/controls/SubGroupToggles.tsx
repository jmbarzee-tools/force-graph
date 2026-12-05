import React from 'react'
import { useStrings } from '../graph-view/strings'
import type { SubGroup } from './subGroups'

/** A surface's collapsed sub-groups, expanded at first, and the toggle for one. */
export function useCollapsed(): [ReadonlySet<string>, (id: string) => void] {
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) => setCollapsed(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })
  return [collapsed, toggle]
}

/** One toggle per drawn sub-group behind a visible lead, pressed while it is collapsed; nothing when there are none. */
export function SubGroupToggles({ groups, collapsed, onToggle }: {
  groups: readonly SubGroup[]
  collapsed: ReadonlySet<string>
  onToggle: (id: string) => void
}) {
  const s = useStrings()
  const leadId = React.useId()
  if (groups.length === 0) return null
  return (
    <div className="gv-ctl-subgroup-toggles" role="group" aria-labelledby={leadId}>
      <span id={leadId} className="gv-ctl-subgroup-lead">{s.subGroupToggles}</span>
      {groups.map(g => (
        <button
          key={g.id}
          type="button"
          className="gv-ctl-subgroup-toggle"
          aria-pressed={collapsed.has(g.id)}
          title={s.subGroupToggle(g.label)}
          onClick={() => onToggle(g.id)}
        >
          {g.label}
        </button>
      ))}
    </div>
  )
}
