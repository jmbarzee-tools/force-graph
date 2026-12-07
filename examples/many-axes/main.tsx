import React from 'react'
import { createRoot } from 'react-dom/client'
import { FilterBar, GraphView, createTaxonomy, initialFilter } from '@jmbarzee/force-graph'
import type { Graph, GraphEdge, GraphNode } from '@jmbarzee/force-graph'

// A company's service map: which services call which, and what they store
// in. Each service is owned by a team, serves a product, is written in a
// language, runs in a region and was last deployed in some week; a datastore
// has no language. Team, Product and Language fit the layout's ceiling of 24
// columns; Region and Last deployed, thirty values each, go past it.
const TEAMS = ['Atlas', 'Beacon', 'Cobalt', 'Delta', 'Ember', 'Fjord', 'Granite', 'Harbor', 'Indigo',
  'Juniper', 'Kestrel', 'Lumen', 'Meridian', 'Nimbus', 'Onyx', 'Pioneer', 'Quartz', 'Summit']
const PRODUCTS = ['Checkout', 'Search', 'Catalog', 'Accounts', 'Payments', 'Messaging',
  'Analytics', 'Shipping', 'Reviews', 'Recommendations', 'Notifications', 'Media']
const LANGUAGES = ['Go', 'TypeScript', 'Java', 'Python', 'Rust', 'Kotlin', 'Ruby', 'C#']
const REGIONS = ['us', 'eu', 'ap', 'sa', 'ca', 'me'].flatMap(area =>
  ['east-1', 'east-2', 'west-1', 'west-2', 'central-1'].map(zone => `${area}-${zone}`))
const WEEKS = 30
const QUARTERS = [{ id: 'Q1', from: 1, to: 13 }, { id: 'Q2', from: 14, to: 26 }, { id: 'Q3', from: 27, to: WEEKS }]
const ROLES = ['api', 'worker', 'gateway', 'indexer', 'scheduler', 'sync', 'ingest', 'cache-warmer', 'exporter']
const STORES = ['postgres', 'redis', 'kafka', 'elastic', 's3']

const colour = (light: string, dark: string) => ({ light: { fill: light, border: light }, dark: { fill: dark, border: dark } })

const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [
    {
      id: 'kind',
      label: 'Kind',
      values: [
        { id: 'service', label: 'Service', icon: '◆', abbreviation: 'Sv', color: colour('#2563EB', '#60A5FA'), size: { r: 9 } },
        { id: 'store', label: 'Datastore', icon: '■', abbreviation: 'Ds', color: colour('#475569', '#94A3B8'), size: { r: 11 } },
      ],
      filter: true,
    },
    // Region wears tags and the rest chips, so both presentations are measured.
    { id: 'Region', label: 'Region', values: REGIONS.map(id => ({ id })), filter: { emptyMeans: 'all', presentation: 'tag' } as const },
    { id: 'Team', label: 'Team', values: TEAMS.map(id => ({ id })), filter: { emptyMeans: 'all', presentation: 'chip' } as const },
    { id: 'Product', label: 'Product', values: PRODUCTS.map(id => ({ id })), filter: { emptyMeans: 'all', presentation: 'chip' } as const },
    { id: 'Language', label: 'Language', values: LANGUAGES.map(id => ({ id })), filter: { emptyMeans: 'all', presentation: 'chip' } as const },
    {
      // Weeks nest under their quarter: each quarter a chip of its own and a
      // row in the colour panel.
      id: 'Deployed',
      label: 'Last deployed',
      values: [
        ...QUARTERS.map(q => ({ id: q.id })),
        ...Array.from({ length: WEEKS }, (_, w) => ({ id: `Week ${w + 1}`, parent: QUARTERS.find(q => w + 1 <= q.to)!.id })),
      ],
      filter: { emptyMeans: 'all', presentation: 'chip' } as const,
    },
  ],
  edgeTypes: [
    { id: 'calls', label: 'Calls', sources: 'service', targets: 'service', relation: 'dependency' },
    { id: 'stores', label: 'Stores in', sources: 'service', targets: 'store', relation: 'dependency' },
  ],
})

// A fixed seed, so the map is the same on every load.
let seed = 7
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!

function serviceMap(): Graph {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const services: GraphNode[] = []
  const stores = new Map<string, GraphNode[]>()
  PRODUCTS.forEach((product, p) => {
    // Each product has its own team, mostly; a few teams own two.
    const team = TEAMS[(p * 5) % TEAMS.length]!
    const home = REGIONS[(p * 7) % REGIONS.length]!
    const own = STORES.filter(() => rand() < 0.35).slice(0, 2)
    if (own.length === 0) own.push(pick(STORES))
    stores.set(product, own.map(kind => {
      const node = { id: `${product}/${kind}`, name: `${product.toLowerCase()}-${kind}`, values: { kind: 'store', Region: home, Team: team, Product: product, Deployed: `Week ${1 + Math.floor(rand() * WEEKS)}` } }
      nodes.push(node)
      return node
    }))
    const count = 6 + Math.floor(rand() * 4)
    for (const role of ROLES.slice(0, count)) {
      const node = {
        id: `${product}/${role}`,
        name: `${product.toLowerCase()}-${role}`,
        values: {
          kind: 'service',
          Region: rand() < 0.4 ? home : pick(REGIONS),
          Team: rand() < 0.8 ? team : pick(TEAMS),
          Product: product,
          Language: rand() < 0.6 ? LANGUAGES[p % LANGUAGES.length]! : pick(LANGUAGES),
          Deployed: `Week ${1 + Math.floor(rand() * WEEKS)}`,
        },
      }
      nodes.push(node)
      services.push(node)
    }
  })
  const edge = (from: GraphNode, to: GraphNode) => {
    const id = `${from.id}->${to.id}`
    if (from !== to && !edges.some(e => e.id === id)) edges.push({ id, sourceId: from.id, targetId: to.id })
  }
  for (const s of services) {
    const product = s.values!.Product as string
    const siblings = services.filter(o => o.values!.Product === product)
    // Calls stay mostly inside the product; one in four reaches across.
    for (let n = 1 + Math.floor(rand() * 2); n > 0; n--) edge(s, rand() < 0.75 ? pick(siblings) : pick(services))
    if (rand() < 0.6) edge(s, pick(stores.get(product)!))
  }
  return { nodes, edges }
}

const graph = serviceMap()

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
        defaultColoring={{ fill: { axis: 'Team' }, ring: { axis: 'Language' }, glow: { axis: 'Product' } }}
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
