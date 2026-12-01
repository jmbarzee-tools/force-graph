import React from 'react'
import { createRoot } from 'react-dom/client'
import { ColorLegend, FilterBar, GraphView, createTaxonomy, initialFilter } from '@jmbarzee/force-graph'
import type { DerivedGroups, Graph } from '@jmbarzee/force-graph'

const AXES = ['Region', 'Team', 'Product', 'Language', 'Week']
const VALUES = 30

const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [
    {
      id: 'kind',
      label: 'kind',
      values: [{
        id: 'item',
        label: 'Item',
        icon: '•',
        abbreviation: 'It',
        color: { light: { fill: '#2563EB', border: '#1E3A8A' }, dark: { fill: '#60A5FA', border: '#1D4ED8' } },
        size: { r: 8, iconSize: 9 },
      }],
    },
    // One axis wears tags, so both presentations are measured.
    ...AXES.map((id, k) => ({ id, label: id, filter: { emptyMeans: 'all', presentation: k === 0 ? 'tag' : 'chip' } as const })),
  ],
  // Thirty regions are past the push/pull ceiling; folded into three, they key the pair forces.
  pairMappings: [{
    id: 'thirds',
    label: 'Region thirds',
    axis: 'Region',
    buckets: [1, 2, 3].map(third => ({
      id: `third ${third}`,
      label: `Regions ${10 * third - 9}–${10 * third}`,
      abbreviation: `R${third}`,
      values: Array.from({ length: 10 }, (_, i) => `Region ${10 * third - 9 + i}`),
    })),
  }],
})

// Every node takes a value on every axis, so each axis presents all thirty.
const graph: Graph = {
  nodes: Array.from({ length: 120 }, (_, i) => ({
    id: `n${i}`,
    name: `Item ${i}`,
    values: Object.fromEntries([['kind', 'item'], ...AXES.map((axis, k) => [axis, `${axis} ${(i + 7 * k) % VALUES + 1}`])]),
  })),
  edges: [],
}

const BY_TEAM = { fill: { by: 'axis', axis: 'Team' } } as const

/** A group per value of `axis`. */
const groupsOn = (axis: string): DerivedGroups => ({
  keys: Array.from({ length: VALUES }, (_, v) => ({ id: `${axis} ${v + 1}`, label: `${axis} ${v + 1}` })),
  of: node => [node.values[axis]!],
})

function App() {
  const [shown, setShown] = React.useState(false)
  const [filter, setFilter] = React.useState(() => initialFilter(taxonomy, graph))
  const [axis, setAxis] = React.useState(AXES[0]!)
  const groups = React.useMemo(() => groupsOn(axis), [axis])
  return (
    <>
      <button onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'} the second bar</button>
      <div style={{ display: shown ? 'block' : 'none' }}>
        <FilterBar graph={graph} taxonomy={taxonomy} filter={filter} onFilterChange={setFilter} />
      </div>
      <GraphView
        graph={graph}
        taxonomy={taxonomy}
        coloring={BY_TEAM}
        groups={groups}
        strings={{ counts: (nodes, edges) => `${nodes} Knoten, ${edges} Kanten` }}
        legend={(channels, control) => (
          <ColorLegend channels={channels} control={control} titles={{ fill: 'Team', glow: axis }}>
            <select value={axis} onChange={e => setAxis(e.target.value)}>
              {AXES.map(a => <option key={a}>{a}</option>)}
            </select>
          </ColorLegend>
        )}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
