// One execution of an invented order service: a storefront client places an
// order, and an `order` workflow runs it. The clock is seconds since the
// client's request.

import { createTaxonomy } from '@jmbarzee/force-graph'
import type { Call, EdgeStroke, EdgeType, Graph, GraphEdge, GraphNode, NodeSpan, ThemedHue } from '@jmbarzee/force-graph'

type Kind = 'client' | 'workflow' | 'activity' | 'nexus'
type Link = 'start' | 'signal' | 'activity' | 'child' | 'nexus'

const hue = (light: string, dark: string) => ({ light, dark })
const fill = (light: string, dark: string) => ({ light: { fill: light, border: light }, dark: { fill: dark, border: dark } })

/** An edge type told apart by the edge's own `link`, stroked in its own colour, its calls brighter and its results darker. */
const linkType = (id: Link, label: string, sources: Kind, targets: Kind, stroke: Omit<EdgeStroke, 'alpha'>, forward: ThemedHue, reverse: ThemedHue): EdgeType => ({
  id,
  label,
  sources,
  targets,
  relation: 'dependency',
  match: { link: id },
  stroke: { ...stroke, alpha: 0.85 },
  comets: { forward: { color: forward, size: 4 }, reverse: { color: reverse, size: 4 } },
  physics: { strength: 0.5, distance: 500 },
})

/** Each node pushes the others well apart, so the calls around `order` read one by one. */
const SPREAD = { charge: -1500 }

export const taxonomy = createTaxonomy({
  styleAxis: 'kind',
  axes: [{
    id: 'kind',
    label: 'Kind',
    values: [
      { id: 'client', label: 'Client', icon: '◉', color: fill('#475569', '#94A3B8'), size: { r: 13 }, physics: SPREAD },
      { id: 'workflow', label: 'Workflow', icon: '◆', color: fill('#4F46E5', '#818CF8'), size: { r: 12 }, physics: SPREAD },
      { id: 'activity', label: 'Activity', icon: '●', color: fill('#0F766E', '#2DD4BF'), size: { r: 9 }, physics: SPREAD },
      { id: 'nexus', label: 'Nexus endpoint', icon: '⬡', tooltip: 'A Nexus endpoint, in another namespace', color: fill('#C2410C', '#FB923C'), size: { r: 11 }, physics: SPREAD },
    ],
  }],
  edgeTypes: [
    linkType('start', 'Start', 'client', 'workflow', { color: hue('#15803D', '#4ADE80'), dash: [], width: 2.2 }, hue('#22C55E', '#BBF7D0'), hue('#14532D', '#86EFAC')),
    linkType('signal', 'Signal', 'client', 'workflow', { color: hue('#B45309', '#FBBF24'), dash: [2, 4], width: 2 }, hue('#F59E0B', '#FEF3C7'), hue('#78350F', '#FCD34D')),
    linkType('activity', 'Activity', 'workflow', 'activity', { color: hue('#2563EB', '#60A5FA'), dash: [], width: 1.4 }, hue('#3B82F6', '#DBEAFE'), hue('#1E3A8A', '#93C5FD')),
    linkType('child', 'Child', 'workflow', 'workflow', { color: hue('#7C3AED', '#C4B5FD'), dash: [8, 4], width: 2 }, hue('#A855F7', '#F3E8FF'), hue('#581C87', '#D8B4FE')),
    linkType('nexus', 'Nexus', 'workflow', 'nexus', { color: hue('#C2410C', '#FB923C'), dash: [10, 3, 2, 3], width: 2 }, hue('#F97316', '#FFEDD5'), hue('#7C2D12', '#FDBA74')),
  ],
})

const node = (id: string, kind: Kind, span?: NodeSpan): GraphNode => ({ id, name: id, values: { kind }, span })

const nodes: GraphNode[] = [
  node('client', 'client'),
  node('order', 'workflow', { from: 0, until: 560 }),
  node('payment', 'workflow', { from: 44, until: 56 }),
  node('shipping', 'workflow', { from: 380, until: 430 }),
  node('reserve-stock', 'activity'),
  node('charge-card', 'activity'),
  node('send-receipt', 'activity'),
  node('book-courier', 'activity'),
  node('refund', 'activity'),
  node('restock', 'activity'),
  node('fraud-check', 'nexus'),
]

const links: [string, string, Link][] = [
  ['client', 'order', 'start'],
  ['client', 'shipping', 'signal'],
  ['order', 'reserve-stock', 'activity'],
  ['order', 'fraud-check', 'nexus'],
  ['order', 'charge-card', 'activity'],
  ['order', 'payment', 'child'],
  ['order', 'send-receipt', 'activity'],
  ['order', 'shipping', 'child'],
  ['order', 'refund', 'activity'],
  ['order', 'restock', 'activity'],
  ['shipping', 'book-courier', 'activity'],
]

const calls: Call[] = [
  // The client starts the order: one way, nothing returns.
  { id: 'start-order', edgeId: 'client->order', calledAt: 0, startedAt: 0 },
  // Stock is reserved, after a short wait for a worker.
  { id: 'reserve-stock', edgeId: 'order->reserve-stock', calledAt: 2, startedAt: 5, endedAt: 9 },
  // Another namespace checks for fraud, through Nexus.
  { id: 'fraud-check', edgeId: 'order->fraud-check', calledAt: 11, startedAt: 11, endedAt: 18 },
  // The client signals a new address to shipping, which has not started yet.
  { id: 'change-address', edgeId: 'client->shipping', calledAt: 14 },
  // The card is charged on the third attempt.
  { id: 'charge-card', edgeId: 'order->charge-card', calledAt: 20, startedAt: 20, endedAt: 24, attempt: 1, outcome: 'failed' },
  { id: 'charge-card', edgeId: 'order->charge-card', calledAt: 26, startedAt: 26, endedAt: 34, attempt: 2, outcome: 'timedOut' },
  { id: 'charge-card', edgeId: 'order->charge-card', calledAt: 36, startedAt: 36, endedAt: 40, attempt: 3 },
  // The payment child workflow settles it.
  { id: 'payment', edgeId: 'order->payment', calledAt: 44, startedAt: 44, endedAt: 56 },
  // After a durable timer's five quiet minutes, shipping starts; its first
  // booking is cancelled, and the second returns after shipping has ended.
  { id: 'shipping', edgeId: 'order->shipping', calledAt: 380, startedAt: 380, endedAt: 430 },
  { id: 'book-courier-1', edgeId: 'shipping->book-courier', calledAt: 384, startedAt: 384, endedAt: 392, outcome: 'cancelled' },
  { id: 'book-courier-2', edgeId: 'shipping->book-courier', calledAt: 396, startedAt: 400, endedAt: 450 },
  // The receipt is scheduled, but no worker ever starts it.
  { id: 'send-receipt', edgeId: 'order->send-receipt', calledAt: 470, endedAt: 530, outcome: 'timedOut' },
]

/** How many calls each edge carried. */
const callCounts = new Map<string, number>()
for (const c of calls) callCounts.set(c.edgeId, (callCounts.get(c.edgeId) ?? 0) + 1)

const edges: GraphEdge[] = links.map(([sourceId, targetId, link]) => {
  const id = `${sourceId}->${targetId}`
  const n = callCounts.get(id)
  return { id, sourceId, targetId, values: { link }, label: n ? `×${n}` : undefined }
})

// Each kind starts in its own row, along it from a fixed seed, so the layout
// settles the same on every load.
const ROW: Record<Kind, number> = { client: -250, workflow: -50, activity: 200, nexus: 200 }
let seed = 7
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
export const startPositions = new Map(nodes.map(n => [n.id, { x: (rand() - 0.5) * 600, y: ROW[n.values.kind as Kind] }]))

export const graph: Graph ={ nodes, edges, window: { since: 0, until: 600, buckets: 60 }, calls }

/** What the run never touched: edges that carried no call, and nodes only those edges reach. */
export const untouchedEdges = new Set(edges.filter(e => !callCounts.has(e.id)).map(e => e.id))
const touched = new Set(edges.filter(e => callCounts.has(e.id)).flatMap(e => [e.sourceId, e.targetId]))
export const untouchedNodes = new Set(nodes.filter(n => !touched.has(n.id)).map(n => n.id))
