// The translation step: a catalog in, a `Graph` out. One node per faculty,
// department, course listing and lab; a cross-listed course becomes one node
// per listing, sharing a `copyKey` and joined by `cross-listed` edges. A course
// and its labs have one home programme: the first, in the catalog's order, that
// lists any of their codes.

import type { Graph, GraphEdge, GraphNode, TimeWindow } from '@jmbarzee/force-graph'
import type { Catalog, Requirement } from './data'
import { CAMPUS, ENTITY, LINK, PROGRAMME, TERM as TERM_AXIS } from './taxonomy'

const subjectOf = (code: string) => code.split(' ')[0]
/** "MATH 210" → 2; "CHEM 101L" → 1. */
const levelOf = (code: string) => Number(code.split(' ')[1]?.[0] ?? 0)
/** The home programme, the first that lists any of `codes`, as a node's values; none when none does. */
const programmeOf = (catalog: Catalog, codes: readonly string[]): Record<string, string> => {
  const programme = catalog.programmes.find(p => p.courses.some(code => codes.includes(code)))
  return programme ? { [PROGRAMME]: programme.id } : {}
}

/** A twelve-week term, a bucket a day. */
const DAYS = 84
const TERM: TimeWindow = { since: Date.UTC(2026, 0, 5), until: Date.UTC(2026, 2, 30), buckets: DAYS }
/** A requirement at least this heavy, against the heaviest, carries its lookup total as a label. */
const HEAVY = 0.75
/** A small, stable hash of a string, so each requirement keeps its own days on every load. */
const hashOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
/**
 * When students look a requirement up, by day of the term: once while they
 * register in the first week, in three study bursts of a few days that come
 * later in the term the higher the course's level, and once before its exam
 * in the last fortnight. Every requirement's days are its own, and every
 * requirement totals the same 20 lookups, scaled by its target's credits.
 */
const lookups = (id: string, level: number, credits: number) => {
  const h = hashOf(id)
  const days = new Array<number>(DAYS).fill(0)
  const add = (day: number, n: number) => { days[Math.min(DAYS - 1, Math.max(0, day))]! += n * credits }
  add(h % 5, 2)
  for (let k = 0; k < 3; k++) {
    const centre = 7 * (1 + level + 2 * k) + ((h >>> (4 * k)) % 7)
    add(centre - 1, 1); add(centre, 3); add(centre + 1, 1)
  }
  add(DAYS - 14 + ((h >>> 12) % 12), 3)
  return days
}

export function buildGraph(catalog: Catalog): Graph {
  const nodes: GraphNode[] = []
  /** Ids added so far, for the department lookup below. */
  const ids = new Set<string>()
  const edges: GraphEdge[] = []
  /** Catalog code → node id, so requirements can resolve. */
  const byCode = new Map<string, string>()
  /** Catalog code → credits, which weight the requirements on it. */
  const credits = new Map<string, number>()

  // Containment is `parentId` and nothing else: the library derives the
  // containment edge from it, so only dependencies are listed as edges — and
  // a dependency is the relation an edge has when it says none.
  const add = (node: GraphNode) => { nodes.push(node); ids.add(node.id) }
  const depends = (from: string, req: Requirement) => {
    const to = byCode.get(req.code)
    if (!to) return // reported as a finding by the host shell
    const weighs = credits.get(req.code)!
    const id = `${req.kind}:${from}->${to}`
    const series = lookups(id, levelOf(req.code), weighs)
    edges.push({
      id,
      sourceId: from,
      targetId: to,
      values: { [LINK]: req.kind },
      weight: weighs / heaviest,
      series,
      // The heaviest requirements say how many lookups the term saw.
      label: weighs / heaviest >= HEAVY ? String(series.reduce((a, b) => a + b, 0)) : undefined,
    })
  }

  for (const f of catalog.faculties) {
    add({
      id: `faculty:${f.id}`,
      name: f.name,
      copyKey: `faculty:${f.id}`,
      values: { [ENTITY]: 'faculty' },
      payload: { dean: f.dean },
    })
  }
  for (const d of catalog.departments) {
    add({
      id: `dept:${d.subject}`,
      name: d.name,
      copyKey: `dept:${d.subject}`,
      parentId: `faculty:${d.faculty}`,
      values: { [ENTITY]: 'department' },
      payload: { code: d.subject },
    })
  }
  for (const c of catalog.courses) {
    for (const code of c.listings) {
      const dept = ids.has(`dept:${subjectOf(code)}`) ? `dept:${subjectOf(code)}` : undefined
      byCode.set(code, `course:${code}`)
      credits.set(code, c.credits)
      add({
        id: `course:${code}`,
        name: c.title,
        copyKey: `course:${c.id}`,
        parentId: dept,
        values: { [ENTITY]: 'course', [CAMPUS]: c.campus, [TERM_AXIS]: c.term, ...programmeOf(catalog, c.listings) },
        payload: {
          code,
          credits: c.credits,
          level: levelOf(code),
          courseId: c.id,
        },
        // A listing under a subject no department owns is set apart: the ring.
        ring: dept === undefined ? 'dashed' : undefined,
        stack: (c.sections ?? 1) > 1,
      })
    }
    // Labs belong to the course, not to a listing: they sit under the first.
    for (const lab of c.labs ?? []) {
      byCode.set(lab.code, `lab:${lab.code}`)
      credits.set(lab.code, lab.credits)
      add({
        id: `lab:${lab.code}`,
        name: lab.title,
        copyKey: `lab:${lab.code}`,
        parentId: `course:${c.listings[0]}`,
        values: { [ENTITY]: 'lab', [CAMPUS]: c.campus, [TERM_AXIS]: c.term, ...programmeOf(catalog, [...c.listings, lab.code]) },
        payload: {
          code: lab.code,
          credits: lab.credits,
          level: levelOf(lab.code),
        },
        stack: (lab.sections ?? 1) > 1,
      })
    }
  }
  // Links last, once every code has a node.
  const heaviest = Math.max(...credits.values())
  for (const c of catalog.courses) {
    const [first, ...others] = c.listings.map(code => `course:${code}`)
    for (const to of others) edges.push({ id: `cross-listed:${first}->${to}`, sourceId: first!, targetId: to, values: { [LINK]: 'cross-listed' } })
    for (const code of c.listings) for (const req of c.requires ?? []) depends(`course:${code}`, req)
    for (const lab of c.labs ?? []) for (const req of lab.requires ?? []) depends(`lab:${lab.code}`, req)
  }

  return { nodes, edges, window: TERM }
}
