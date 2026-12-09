import React from 'react'
import { createRoot } from 'react-dom/client'
import { GraphView, createTaxonomy, themeChoiceOf } from '@jmbarzee/force-graph'
import type { Graph } from '@jmbarzee/force-graph'
import './brand.css'

const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [{
    id: 'kind',
    label: 'kind',
    values: [
      { id: 'harbour', label: 'Harbour', icon: '⚓', summaryKind: 'children',
        color: { light: { fill: '#0B4F6C', border: '#062F40' }, dark: { fill: '#5FB3D4', border: '#0B4F6C', glyph: '#062F40' } }, size: { r: 18 } },
      { id: 'berth', label: 'Berth', icon: '▬',
        color: { light: { fill: '#E4572E', border: '#9C3415' }, dark: { fill: '#F08A6C', border: '#E4572E' } } },
    ],
    filter: true,
  }],
  edgeTypes: [
    { id: 'in', sources: 'berth', targets: 'harbour', relation: 'containment' },
    { id: 'ferry', sources: 'berth', targets: 'berth', relation: 'dependency',
      stroke: { color: { light: '#9C3415', dark: '#F08A6C' } },
      // Comets in the brand's orange; this graph has no calls, so only the forward style plays.
      comets: {
        forward: { color: { light: '#E4572E', dark: '#F08A6C' }, size: 4, tail: 80 },
        reverse: { color: { light: '#0B4F6C', dark: '#5FB3D4' }, size: 3, tail: 30 },
      } },
  ],
})

const graph: Graph = {
  // Ferry crossings per hour, hours 6 to 12: the scrubber plays them as comets.
  window: { since: 6, until: 12, buckets: 6 },
  nodes: [
    { id: 'north', name: 'North Harbour', values: { kind: 'harbour' } },
    { id: 'n1', name: 'Berth 1', values: { kind: 'berth' }, parentId: 'north' },
    { id: 'n2', name: 'Berth 2', values: { kind: 'berth' }, parentId: 'north' },
    { id: 'south', name: 'South Harbour', values: { kind: 'harbour' } },
    { id: 's1', name: 'Berth 3', values: { kind: 'berth' }, parentId: 'south' },
  ],
  edges: [{ id: 'n2→s1', sourceId: 'n2', targetId: 's1', series: [1, 3, 2, 0, 4, 2] }],
}

// `?theme=dark` (or `light`) starts the pane in that theme.
const defaultTheme = themeChoiceOf(new URLSearchParams(location.search).get('theme'))

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GraphView graph={graph} taxonomy={taxonomy} className="brand" defaultTheme={defaultTheme} />
  </React.StrictMode>,
)
