// The catalog's taxonomy: what its nodes and edges are, how they look and
// weigh, how they filter. Everything the view knows about the domain comes
// through `taxonomy` below.

import { createTaxonomy, isContainment, payloadNumber, payloadString } from '@jmbarzee/force-graph'
import type {
  Axis, Coloring, EdgeType, GraphNode, Highlight, HighlightGraph,
  ValueSpec, TaxonomySpec, ReadableGraph, Scalar,
} from '@jmbarzee/force-graph'
import { catalog } from './data'

/** Node axes. `entity` is both the style axis and the allow-list filter. */
export const ENTITY = 'entity'
export const CAMPUS = 'campus'
/** The term a course or lab is taught in: what the ring follows. */
export const TERM = 'term'
/** The degree programme a course or lab counts towards, under its faculty: what the glow follows. */
export const PROGRAMME = 'programme'
/** This host's edge axis: which kind of link a dependency edge is. */
export const LINK = 'link'

export type Entity = 'faculty' | 'department' | 'course' | 'lab'

// The values, top of the hierarchy first, under two sub-groups. A value
// declares what it is called, how it looks and how big it is; the rest is the
// library's — the charge and rest band follow from the radius and the
// position in this list. Only faculties and departments summarise what they
// contain; the others show their dependency degree, which is the default.
export const VALUES: readonly ValueSpec[] = [
  { id: 'organisation', label: 'Organisation' },
  {
    id: 'faculty',
    label: 'Faculty',
    icon: '⌂',
    abbreviation: 'Fa',
    color: { light: { fill: '#334155', border: '#0F172A' }, dark: { fill: '#94A3B8', border: '#475569' } },
    size: { r: 22, iconSize: 18 },
    summaryKind: 'children',
    parent: 'organisation',
  },
  {
    id: 'department',
    label: 'Department',
    icon: '▦',
    abbreviation: 'Dp',
    color: { light: { fill: '#0F766E', border: '#134E4A' }, dark: { fill: '#2DD4BF', border: '#0F766E' } },
    size: { r: 16, iconSize: 14 },
    summaryKind: 'children',
    parent: 'organisation',
  },
  { id: 'teaching', label: 'Teaching' },
  {
    id: 'course',
    label: 'Course',
    icon: '✎',
    abbreviation: 'Co',
    color: { light: { fill: '#B45309', border: '#78350F' }, dark: { fill: '#F59E0B', border: '#B45309' } },
    size: { r: 10, iconSize: 11 },
    parent: 'teaching',
  },
  {
    id: 'lab',
    label: 'Lab',
    icon: '⚗',
    abbreviation: 'Lb',
    color: { light: { fill: '#BE185D', border: '#831843' }, dark: { fill: '#F472B6', border: '#BE185D' } },
    size: { r: 7, iconSize: 9 },
    parent: 'teaching',
  },
]

const styleOf = (id: Entity): ValueSpec => VALUES.find(v => v.id === id)!

// ── Edges ───────────────────────────────────────────────────────────────────

// A containment type is classified by its pair alone — a child's tier and its
// container's — so the library derives which one a containment edge is. It
// leaves its stroke out, which is the library's containment stroke.
const contains = (id: string, label: string, child: Entity, parent: Entity, strength: number, distance: number): EdgeType => ({
  id,
  label,
  sources: child,
  targets: parent,
  relation: 'containment',
  physics: { strength, distance },
  tooltip: `${styleOf(child).label} in ${styleOf(parent).label}`,
})

export const EDGE_TYPES: readonly EdgeType[] = [
  contains('deptInFaculty', 'Dp→Fa', 'department', 'faculty', 0.35, 520),
  contains('courseInDept', 'Co→Dp', 'course', 'department', 0.5, 200),
  contains('labInCourse', 'Lb→Co', 'lab', 'course', 0.9, 60),
  {
    // No `match`: the requirement that is neither of the two below. A lab can
    // require a course or another lab, so each end is a course or a lab.
    id: 'prerequisite',
    label: 'Pre',
    sources: ['course', 'lab'],
    targets: ['course', 'lab'],
    relation: 'dependency',
    physics: { strength: 0.6, distance: 260 },
    tooltip: 'Must be passed first',
    stroke: {
      color: { light: '#B45309', dark: '#FBBF24' },
      alpha: 0.8,
      dash: [],
      width: 1.6,
    },
  },
  {
    // Same endpoints as a prerequisite; only the edge's own `link` tells them apart.
    id: 'corequisite',
    label: 'Co-req',
    sources: ['course', 'lab'],
    targets: ['course', 'lab'],
    relation: 'dependency',
    match: { [LINK]: 'corequisite' },
    direction: 'undirected',
    physics: { strength: 1.2, distance: 120 },
    tooltip: 'Taken in the same term',
    stroke: {
      color: { light: '#7C3AED', dark: '#C4B5FD' },
      alpha: 0.85,
      dash: [6, 3],
      width: 1.6,
    },
  },
  {
    id: 'recommended',
    label: 'Rec',
    sources: ['course', 'lab'],
    targets: ['course', 'lab'],
    relation: 'dependency',
    match: { [LINK]: 'recommended' },
    physics: { strength: 0.2, distance: 420 },
    tooltip: 'Recommended background',
    stroke: {
      color: { light: '#64748B', dark: '#94A3B8' },
      alpha: 0.5,
      dash: [1, 4],
      width: 1.2,
    },
  },
  {
    id: 'cross-listed',
    label: 'X-list',
    sources: 'course',
    targets: 'course',
    relation: 'dependency',
    match: { [LINK]: 'cross-listed' },
    direction: 'undirected',
    // Both listings carry the same requirements, which pull them together.
    // This stiff spring holds them apart, and is shorter than two prerequisites
    // end to end, so what they share sits off the line between them.
    physics: { strength: 1.2, distance: 420 },
    tooltip: 'The same course, listed under another code',
    stroke: {
      color: { light: '#0369A1', dark: '#38BDF8' },
      alpha: 0.95,
      dash: [10, 4, 2, 4],
      width: 3,
    },
  },
]

// ── Axes ────────────────────────────────────────────────────────────────────

/** A faculty's or programme's hue, by id: apart from each other. */
const PROGRAMME_HUES: Record<string, { light: string; dark: string }> = {
  sci: { light: '#A21CAF', dark: '#E879F9' },
  arts: { light: '#0891B2', dark: '#22D3EE' },
  eng: { light: '#A16207', dark: '#FACC15' },
  'bsc-cs': { light: '#1D4ED8', dark: '#60A5FA' },
  'ba-ling': { light: '#6D28D9', dark: '#A78BFA' },
  'bsc-biochem': { light: '#15803D', dark: '#4ADE80' },
  'ba-phil': { light: '#B91C1C', dark: '#F87171' },
}

const AXES: readonly Axis[] = [
  {
    id: ENTITY,
    label: 'Entity',
    values: VALUES,
    // An allow-list, the default: nothing chosen shows nothing.
    filter: {
      initialChosen: () => ['faculty', 'department', 'course'],
    },
  },
  {
    id: CAMPUS,
    label: 'Campus',
    // Nothing chosen shows every campus. Faculties and departments have none,
    // so they sit in the catch-all: choosing a campus hides them until "No
    // campus" is on too. A narrowing axis, so the policies and the one chip
    // per campus are the defaults.
    other: { label: 'No campus' },
    filter: { emptyMeans: 'all' },
  },
  { id: TERM, label: 'Term', values: [{ id: 'Autumn' }, { id: 'Spring' }, { id: 'Summer' }] },
  // Each faculty a sub-group, the programmes it awards under it. Each wears a
  // hue of its own: the palette's slots may repeat across clusters no edge joins.
  {
    id: PROGRAMME,
    label: 'Programme',
    values: [
      ...catalog.faculties.map(f => ({ id: f.id, label: f.name, color: PROGRAMME_HUES[f.id] })),
      ...catalog.programmes.map(p => ({ id: p.id, label: p.name, parent: p.faculty, color: PROGRAMME_HUES[p.id] })),
    ],
  },
]

// ── Scalars, hover line, highlight ──────────────────────────────────────────


// A scalar answers the payload's raw number and the frame maps it onto [0, 1]:
// by the largest (the default), so the heaviest course sits at 1, or by the
// range, so the lowest level sits at 0.
function scalarOf(id: string, label: string, tooltip: string, key: string, normalize?: Scalar['normalize']): Scalar {
  return {
    id,
    label,
    tooltip,
    normalize,
    compute(graph: ReadableGraph) {
      const raw = new Map<string, number>()
      for (const n of graph.nodes) {
        const v = payloadNumber(n, key)
        if (v !== undefined) raw.set(n.id, v)
      }
      return raw
    },
  }
}

const SCALARS: readonly Scalar[] = [
  scalarOf('credits', 'Credits', 'Credit weight, as a share of the heaviest course', 'credits'),
  scalarOf('level', 'Level', 'Course level (1xx … 3xx), lowest at 0', 'level', 'range'),
]

function contextLine(node: GraphNode, parent: GraphNode | undefined): string | undefined {
  const code = payloadString(node, 'code')
  const credits = payloadNumber(node, 'credits')
  switch (node.values[ENTITY]) {
    case 'faculty': return payloadString(node, 'dean')
    case 'department': return [code, parent?.name].filter(Boolean).join(' · ')
    default: return [code, credits !== undefined ? `${credits} cr` : undefined, node.values[TERM]].filter(Boolean).join(' · ')
  }
}

/**
 * A department's highlight is its own teaching: the courses and labs it
 * contains, and whatever those depend on outside it. Everything else keeps
 * the library's walk.
 */
function highlight(active: GraphNode, base: Highlight, graph: HighlightGraph): Highlight {
  if (active.values[ENTITY] !== 'department') return base
  const nodes = new Set(base.nodes)
  for (const n of graph.visibleNodes) {
    if (n.parentId === active.id) nodes.add(n.id)
    else if (n.parentId && graph.getNode(n.parentId)?.parentId === active.id) nodes.add(n.id)
  }
  const members = new Set(nodes)
  for (const e of graph.visibleEdges) {
    if (!isContainment(e) && members.has(e.sourceId)) nodes.add(e.targetId)
  }
  return { nodes }
}

export const spec: TaxonomySpec = {
  axes: AXES,
  styleAxis: ENTITY,
  edgeTypes: EDGE_TYPES,
  scalars: SCALARS,
  contextLine,
  highlight,
}

export const taxonomy = createTaxonomy(spec)

/** Glowing by programme, each faculty split into the programmes it awards, and ringed by term. */
export const DEFAULT_COLORING: Coloring = {
  glow: { axis: PROGRAMME, values: Object.fromEntries(catalog.faculties.map(f => [f.id, 'split'])) },
  ring: { axis: TERM },
}
