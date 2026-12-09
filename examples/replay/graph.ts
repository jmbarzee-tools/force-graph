// One execution of an invented order service: a storefront client places an
// order, and an `order` workflow runs it. The clock is seconds since the
// client's request.

import { createTaxonomy } from '@jmbarzee/force-graph'
import type { Call, EdgeStroke, EdgeType, Graph, GraphEdge, GraphNode, NodeSpan, ThemedHue } from '@jmbarzee/force-graph'

type Kind = 'client' | 'workflow' | 'activity' | 'nexus'
type Link = 'start' | 'signal' | 'activity' | 'child' | 'nexus'

const hue = (light: string, dark: string) => ({ light, dark })
const fill = (light: string, dark: string) => ({ light: { fill: light, border: light }, dark: { fill: dark, border: dark } })

/** An edge type told apart by the edge's own `link`, stroked and sending comets in its own colours. */
const linkType = (id: Link, label: string, sources: Kind, targets: Kind, stroke: Omit<EdgeStroke, 'alpha'>, reverse: ThemedHue): EdgeType => ({
  id,
  label,
  sources,
  targets,
  relation: 'dependency',
  match: { link: id },
  stroke: { ...stroke, alpha: 0.85 },
  comets: { forward: { color: stroke.color, size: 4 }, reverse: { color: reverse, size: 4 } },
  physics: { strength: 0.5, distance: 500 },
})

/** Each node pushes the others well apart, so the calls around `order` read one by one. */
const SPREAD = { charge: -900 }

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
    linkType('start', 'Start', 'client', 'workflow', { color: hue('#15803D', '#4ADE80'), dash: [], width: 2.2 }, hue('#166534', '#BBF7D0')),
    linkType('signal', 'Signal', 'client', 'workflow', { color: hue('#B45309', '#FBBF24'), dash: [2, 4], width: 2 }, hue('#78350F', '#FDE68A')),
    linkType('activity', 'Activity', 'workflow', 'activity', { color: hue('#2563EB', '#60A5FA'), dash: [], width: 1.4 }, hue('#0891B2', '#67E8F9')),
    linkType('child', 'Child', 'workflow', 'workflow', { color: hue('#7C3AED', '#C4B5FD'), dash: [8, 4], width: 2 }, hue('#C026D3', '#F0ABFC')),
    linkType('nexus', 'Nexus', 'workflow', 'nexus', { color: hue('#C2410C', '#FB923C'), dash: [10, 3, 2, 3], width: 2 }, hue('#9F1239', '#FDA4AF')),
  ],
})

const node = (id: string, kind: Kind, span?: NodeSpan): GraphNode => ({ id, name: id, values: { kind }, span })

const nodes: GraphNode[] = [
  node('client', 'client'),
  node('order', 'workflow', { from: 0, until: 560 }),
  node('payment', 'workflow'),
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
  // The card is charged on the third attempt.
  { id: 'charge-card', edgeId: 'order->charge-card', calledAt: 20, startedAt: 20, endedAt: 24, attempt: 1, outcome: 'failed' },
  { id: 'charge-card', edgeId: 'order->charge-card', calledAt: 26, startedAt: 26, endedAt: 34, attempt: 2, outcome: 'timedOut' },
  { id: 'charge-card', edgeId: 'order->charge-card', calledAt: 36, startedAt: 36, endedAt: 40, attempt: 3 },
  // The payment child workflow settles it.
  { id: 'payment', edgeId: 'order->payment', calledAt: 44, startedAt: 44, endedAt: 56 },
  // A durable timer: five quiet minutes, skipped.
  // Shipping starts late; its first booking is cancelled, and the second
  // returns after shipping has ended.
  { id: 'shipping', edgeId: 'order->shipping', calledAt: 380, startedAt: 380, endedAt: 430 },
  { id: 'book-courier-1', edgeId: 'shipping->book-courier', calledAt: 384, startedAt: 384, endedAt: 392, outcome: 'cancelled' },
  { id: 'book-courier-2', edgeId: 'shipping->book-courier', calledAt: 396, startedAt: 400, endedAt: 450 },
  // The client signals shipping, which has already ended.
  { id: 'change-address', edgeId: 'client->shipping', calledAt: 460 },
  // The receipt is scheduled, but no worker ever starts it.
  { id: 'send-receipt', edgeId: 'order->send-receipt', calledAt: 470, endedAt: 530, outcome: 'timedOut' },
]

/** How many times the run crossed each edge. */
const crossings = new Map<string, number>()
for (const c of calls) crossings.set(c.edgeId, (crossings.get(c.edgeId) ?? 0) + 1)

const edges: GraphEdge[] = links.map(([sourceId, targetId, link]) => {
  const id = `${sourceId}->${targetId}`
  const n = crossings.get(id)
  return { id, sourceId, targetId, values: { link }, label: n ? `×${n}` : undefined }
})

export const graph: Graph = { nodes, edges, window: { since: 0, until: 600, buckets: 60 }, calls }

/** What the run never touched: edges no call crossed, and nodes only those edges reach. */
export const untouchedEdges = new Set(edges.filter(e => !crossings.has(e.id)).map(e => e.id))
const touched = new Set(edges.filter(e => crossings.has(e.id)).flatMap(e => [e.sourceId, e.targetId]))
export const untouchedNodes = new Set(nodes.filter(n => !touched.has(n.id)).map(n => n.id))
