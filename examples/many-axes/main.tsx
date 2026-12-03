import React from 'react'
import { createRoot } from 'react-dom/client'
import { FilterBar, GraphView, createTaxonomy, initialFilter } from '@jmbarzee/force-graph'
import type { Graph } from '@jmbarzee/force-graph'

const AXES = ['Region', 'Team', 'Product', 'Language', 'Week']
const VALUES = 30
/** An axis's thirty values, each under `parent`'s answer for its index. */
const valuesOf = (axis: string, parent?: (v: number) => string) =>
  Array.from({ length: VALUES }, (_, v) => ({ id: `${axis} ${v + 1}`, parent: parent?.(v) }))
const WEEK_GROUPS = [1, 11, 21].map(from => ({ id: `Weeks ${from}–${from + 9}` }))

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
    // One axis wears tags, so both presentations are measured. Each declares
    // its values in order, so a value's palette slot follows its number and
    // the tiers colour a node apart. Week nests its values ten to a sub-group.
    ...AXES.map((id, k) => ({
      id,
      label: id,
      values: id === 'Week' ? [...WEEK_GROUPS, ...valuesOf(id, v => WEEK_GROUPS[Math.floor(v / 10)]!.id)] : valuesOf(id),
      filter: { emptyMeans: 'all', presentation: k === 0 ? 'tag' : 'chip' } as const,
    })),
  ],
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

function App() {
  const [shown, setShown] = React.useState(false)
  const [filter, setFilter] = React.useState(() => initialFilter(taxonomy, graph))
  return (
    <>
      <button onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'} the second bar</button>
      <div style={{ display: shown ? 'block' : 'none' }}>
        <FilterBar graph={graph} taxonomy={taxonomy} filter={filter} onFilterChange={setFilter} />
      </div>
      <GraphView
        graph={graph}
        taxonomy={taxonomy}
        defaultColoring={{ fill: { axis: 'Team', values: { 'Team 1': 'off' } }, ring: { axis: 'Product' }, glow: { axis: 'Region' } }}
        strings={{ counts: (nodes, edges) => `${nodes} Knoten, ${edges} Kanten` }}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
