// Axes — what a node's identity is expressed on.
//
// A node is a map of axis → value, and every feature (colour, push/pull,
// each gravity axis, each filter axis) elects exactly ONE axis to operate on. Features never sum, compose or rank
// across axes: that is what keeps the model explainable, and it is why nothing
// here offers a way to combine two axes.
//
// **Values are strings, and that is load-bearing rather than lazy.** Choices
// end up as `Set` and `Map` keys in the force kernels, and a `Set` deduplicates
// by value for a string and by *identity* for an object. A composite value —
// an object, a tuple, a freshly-built key — silently degenerates to one entry
// per node, which shifts the band stack and produces no type error and no
// crash. Anything that would be composite has to be interned to a stable string
// before it reaches this type; `internValue` is that step.

import type { FilterState } from '../filter/types'
import { passesDescriptors } from '../filter/types'
import type { ThemedColor, ThemedHue } from './scheme'
import type { ResolvedValueSpec, ValueSpec } from './shapes'
import { themedColor } from './shapes'
import type { Taxonomy } from './taxonomy'

/** A named axis of node identity, e.g. the type axis or the source-file axis. */
export type AxisId = string

/**
 * One value on an axis. A stable interned string: two nodes on the same value
 * must produce keys that are `===` equal, not merely equivalent.
 */
export type AxisValue = string

/** Where a node sits on every axis it has a value for. */
export type AxisValues = Readonly<Record<AxisId, AxisValue>>

/**
 * Fold anything into a stable value key.
 *
 * Composite choices are the trap this exists for. Passing an array or an
 * object gives a deterministic string rather than a new object each call, so a
 * `Set` of these deduplicates the way the caller expects.
 */
export function internValue(parts: string | readonly string[]): AxisValue {
  return typeof parts === 'string' ? parts : parts.join('\u0000')
}

/** One button in a filter bar. */
export interface FilterChip {
  /** Unique among the axis's chips. */
  id: string
  /** The chip's text. */
  label: string
  /** A glyph drawn before the label. */
  icon?: string
  /**
   * A key of the view's fill whose colour this chip wears, in the pane's
   * theme. Absent, a one-value chip on the axis the fill follows wears its
   * value's key, and any other chip is neutral.
   */
  tint?: string
  /**
   * Hover text, when the label alone is not enough to identify the chip.
   *
   * A chip for a path shows its last segment and needs the whole path here:
   * two paths with the same last segment are otherwise indistinguishable.
   * Omitted means "Show/Hide <label>", which is right for a chip whose label is
   * already the whole identity.
   */
  tooltip?: string
  /** Toggled as a unit — "any on" turns the whole group off. */
  values: readonly AxisValue[]
}

/**
 * How an axis names itself and its values — the part of a descriptor a control
 * surface needs, split out so the style axis (which is not a filter and has no
 * descriptor) can supply one too and share the identity-mapping builder.
 */
export interface AxisNamer {
  /** The axis named. */
  id: AxisId
  /** Human label for the axis itself, e.g. for a dropdown or a chip group. */
  label: string
  /** A value's display name. */
  labelFor(value: AxisValue): string
  /** One or two characters for a token. */
  abbreviationFor(value: AxisValue): string
}

/** What a filter change asks of the running simulation. */
export interface ReheatPolicy {
  /** Alpha to reheat to. */
  alpha: number
  /** Seed newly-revealed nodes at their nearest visible ancestor first. */
  seedRevealed: boolean
  /** Clear the initial-fit guard, so the camera refits to the new extent. */
  refit: boolean
  /** Resume ticking. */
  resume: boolean
}

/** The catch-all's id on every axis; no value may declare it. */
export const OTHER: AxisValue = '@other'

/**
 * One value on an axis, as a host declares it. Only the id is required: the
 * label defaults to the id, the abbreviation to the label's first two
 * characters.
 */
export interface Value {
  /** The value a node's `values` names on this axis. */
  id: AxisValue
  /** Display name, e.g. "Service". */
  label?: string
  /** A hue for every tier, or a fill and border per theme; absent, the tier picks (palette slot, adjacency-aware on glow). */
  color?: string | ThemedHue | ThemedColor
  /** A glyph, drawn on its chip and, on the style axis, inside its node. */
  icon?: string
  /** The sub-group this value sits under, declared on the same axis. */
  parent?: AxisValue
  /** Hover text, when the label alone does not identify the value (a file's full path under its basename). */
  tooltip?: string
  /** One or two characters for a token: a control surface has no room for a name. */
  abbreviation?: string
  /** 0..1: how far its glow halo and corridor swell. */
  weight?: number
}

/**
 * One axis of node identity: its values, which may nest under sub-groups, the
 * catch-all a node with no value lands in, and whether it filters.
 */
export interface Axis {
  /** The key a node's `values` names it by. */
  id: AxisId
  /** Its display name, for a control that names axes. */
  label: string
  /**
   * Its values, in order. A value the graph presents but this leaves out is
   * still a value, after these. Only the style axis's leaves take the style
   * fields.
   */
  values?: readonly ValueSpec[]
  /** The catch-all: a node with no value here. Default label "Other". */
  other?: Omit<ValueSpec, 'id' | 'parent' | 'ladder'>
  /** Whether the filter bar offers it, and how; `true` is `{}`. Absent, it does not filter. */
  filter?: true | AxisFilter
}

/**
 * How an axis filters. Every policy has a default that follows from
 * `emptyMeans`, because the two kinds of axis want opposite answers:
 *
 *   - an **allow-list** (`'none'`, the default): a node with no value is
 *     hidden, a focus always expands the choice, a change reseeds the
 *     revealed nodes at their ancestors, refits the camera and reheats to
 *     0.5, and the initial choice is every value;
 *   - a **narrowing** axis (`'all'`): a node with no value stays visible, a
 *     focus expands only an already-active choice (adding the first value
 *     would narrow everything to one thing — the opposite of focus), a change
 *     reheats to 0.3 in place and keeps the user's pan and zoom, and the
 *     initial choice is empty.
 */
export interface AxisFilter {
  /** What an EMPTY choice means: `none` hides everything (the chips are an allow-list), `all` shows everything (the chips narrow). */
  emptyMeans?: 'all' | 'none'
  /** How a focus widens this axis to reveal its target: `always` adds the target's value; `whenActive` only while a choice is active. */
  widens?: 'always' | 'whenActive'
  /** Whether a change on this axis keeps the user's pan and zoom, rather than refitting the camera and seeding revealed nodes at their ancestors. */
  keepCamera?: boolean
  /**
   * How the bar draws the chips. `chip` is a tinted, glyph-led button that
   * reads as a category; `tag` is a quieter, neutral label that reads as an
   * origin — a file, a source, a place — and shows an "everything included"
   * state when the choice is empty on an `emptyMeans: 'all'` axis.
   */
  presentation?: 'chip' | 'tag'
  /**
   * The values chosen when the view first opens, given the values the graph
   * presents. `initialFilter` reads it; a host that passes the
   * `defaultFilter` prop has chosen its own start, and this is not consulted.
   */
  initialChosen?(values: readonly AxisValue[]): readonly AxisValue[]
  /**
   * How the available values group into chips, a chip covering one value or
   * several. The values arrive declared first, in order, the rest as the
   * graph presents them. Absent, one chip per value, named and adorned by it.
   */
  chipsFor?(values: readonly AxisValue[]): readonly FilterChip[]
}

/** An axis's filter with every policy filled in. */
export interface ResolvedFilter {
  /** What an empty choice means. */
  readonly emptyMeans: 'all' | 'none'
  /** How a focus widens the axis. */
  readonly widens: 'always' | 'whenActive'
  /** Whether a change keeps the camera. */
  readonly keepCamera: boolean
  /** How the bar draws the chips. */
  readonly presentation: 'chip' | 'tag'
  /** The values chosen when the view first opens. */
  initialChosen(values: readonly AxisValue[]): readonly AxisValue[]
  /** The host's chips, or undefined for one per value. */
  chipsFor?(values: readonly AxisValue[]): readonly FilterChip[]
}

/** A value with every name filled in — what `ResolvedAxis.value` answers. */
export interface ResolvedValue {
  /** The value. */
  readonly id: AxisValue
  /** From the host's `labels`, else declared, else the id. */
  readonly label: string
  /** Declared, else the label's first two characters. */
  readonly abbreviation: string
  /** '' for none. */
  readonly icon: string
  /** Its fill and border per theme; undefined where the tier picks. */
  readonly color: ThemedColor | undefined
  /** Its hover text, if declared. */
  readonly tooltip: string | undefined
  /** Its glow weight, if declared. */
  readonly weight: number | undefined
}

/** An axis as the taxonomy resolved it — what `Taxonomy.axis` answers. */
export interface ResolvedAxis {
  /** The key a node's `values` names it by. */
  readonly id: AxisId
  /** Its display name. */
  readonly label: string
  /** Every policy filled in; undefined when the axis does not filter. */
  readonly filter: ResolvedFilter | undefined
  /** The value a node sits on: the leaf `values[id]` names, declared or not; OTHER when it names none or a sub-group. */
  leafOf(subject: { values: AxisValues }): AxisValue
  /** Parents before children: the declared values in declaration order, then the undeclared ones the subjects present in first-encounter order, then OTHER when a subject lands in it. */
  valuesOver(subjects: Iterable<{ values: AxisValues }>): readonly AxisValue[]
  /** A value's sub-groups, nearest first; [] for a root, an undeclared value and OTHER. */
  ancestors(value: AxisValue): readonly AxisValue[]
  /** A sub-group's children in declaration order; [] for anything else. */
  children(value: AxisValue): readonly AxisValue[]
  /** Its fields, its label from `labels` first, then its own, then its id. An undeclared value has no colour, icon, tooltip or weight; on the style axis, all but a sub-group take their style colour. */
  value(value: AxisValue, labels?: AxisLabels): ResolvedValue
}

/** A filter axis with every policy filled in — what `Taxonomy.filterAxes()` carries. */
export interface ResolvedAxisDescriptor extends AxisNamer {
  /** What an empty choice means: `none` hides everything, `all` shows everything. */
  emptyMeans: 'all' | 'none'
  /** What happens to a node carrying no value on this axis while a choice is active. */
  absentMeans: 'visible' | 'hidden'
  /** How a focus widens this axis to reveal its target. */
  widens: 'always' | 'whenActive'
  /** Whether a change on this axis keeps the user's pan and zoom (a narrowing axis does; an allow-list refits). */
  keepCamera: boolean
  /** A chip's hover text; undefined for none. */
  tooltipFor(value: AxisValue): string | undefined
  /** A value's glyph, or '' for none. */
  iconFor(value: AxisValue): string
  /** The chips the available values group into. */
  chipsFor(values: readonly AxisValue[]): readonly FilterChip[]
  /** The values chosen when the view first opens, given the values the graph presents. */
  initialChosen(values: readonly AxisValue[]): readonly AxisValue[]
  /** How the bar draws the chips: a tinted `chip`, or a neutral `tag`. */
  presentation: 'chip' | 'tag'
}

/** A host's names for values, per axis, passed beside the graph as `labels`. */
export type AxisLabels = Readonly<Record<AxisId, Readonly<Record<AxisValue, string>>>>

/** `labelFor`, with every value `labels` names on `axis` called by that name. */
export function labelledBy(labels: AxisLabels | undefined, axis: AxisId, labelFor: (value: AxisValue) => string): (value: AxisValue) => string {
  const named = labels !== undefined && hasOwn(labels, axis) ? labels[axis] : undefined
  return named === undefined ? labelFor : value => (hasOwn(named, value) ? named[value] : labelFor(value))
}

const relabel = new WeakMap<ResolvedAxisDescriptor, (labels: AxisLabels) => ResolvedAxisDescriptor>()

/** The axis as though resolved with `labels`: the values they name on it called by those names. */
export function labelled(axis: ResolvedAxisDescriptor | undefined, labels: AxisLabels | undefined): ResolvedAxisDescriptor | undefined {
  return axis === undefined || labels === undefined || !hasOwn(labels, axis.id) ? axis : relabel.get(axis)?.(labels) ?? axis
}

/**
 * Declared values parents before children: each root in declaration order,
 * then its subtree. A value no root reaches, through a cycle or an unknown
 * parent, is left out, as is a second declaration of one id.
 */
export function treeOrder(values: readonly Value[]): AxisValue[] {
  const under = new Map<AxisValue | undefined, AxisValue[]>()
  for (const v of values) under.set(v.parent, [...(under.get(v.parent) ?? []), v.id])
  const seen = new Set<AxisValue>()
  const walk = (parent: AxisValue | undefined): AxisValue[] =>
    (under.get(parent) ?? []).flatMap(v => (seen.has(v) ? [] : (seen.add(v), [v, ...walk(v)])))
  return walk(undefined)
}

/**
 * A declared axis indexed: its tree, its catch-all and its filter's
 * policies. `styleOf` is given on the style axis alone, and answers each
 * value's colour and the catch-all's names.
 */
export function resolveAxis(axis: Axis, styleOf?: (value: AxisValue) => ResolvedValueSpec): ResolvedAxis {
  const values = axis.values ?? []
  const declared = new Map<AxisValue, Omit<Value, 'id'>>(values.map(v => [v.id, v]))
  declared.set(OTHER, styleOf?.(OTHER) ?? { ...axis.other, label: axis.other?.label ?? 'Other' })
  const parentOf = new Map(values.flatMap(v => (v.parent === undefined ? [] : [[v.id, v.parent] as const])))
  const childrenOf = new Map<AxisValue, AxisValue[]>()
  for (const [child, parent] of parentOf) childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child])
  const order = treeOrder(values)
  const leafOf = (subject: { values: AxisValues }): AxisValue => {
    const v = subject.values[axis.id]
    return v === undefined || childrenOf.has(v) ? OTHER : v
  }
  const f = axis.filter === true ? {} : axis.filter
  const allow = f?.emptyMeans !== 'all'
  return {
    id: axis.id,
    label: axis.label,
    filter: f && {
      emptyMeans: allow ? 'none' : 'all',
      widens: f.widens ?? (allow ? 'always' : 'whenActive'),
      keepCamera: f.keepCamera ?? !allow,
      presentation: f.presentation ?? 'chip',
      initialChosen: f.initialChosen ?? (values => (allow ? values : [])),
      chipsFor: f.chipsFor,
    },
    leafOf,
    valuesOver: subjects => {
      const present = new Set<AxisValue>()
      for (const s of subjects) present.add(leafOf(s))
      return [...order, ...[...present].filter(v => !declared.has(v)), ...(present.has(OTHER) ? [OTHER] : [])]
    },
    ancestors: value => {
      const up: AxisValue[] = []
      for (let p = parentOf.get(value); p !== undefined; p = parentOf.get(p)) up.push(p)
      return up
    },
    children: value => childrenOf.get(value) ?? [],
    value: (value, labels) => {
      const d = declared.get(value)
      const label = labelledBy(labels, axis.id, v => d?.label ?? v)(value)
      return {
        id: value,
        label,
        abbreviation: d?.abbreviation ?? label.slice(0, 2),
        icon: d?.icon ?? '',
        color: styleOf && !childrenOf.has(value) ? styleOf(value).color : d?.color === undefined ? undefined : themedColor(d.color, 0),
        tooltip: d?.tooltip,
        weight: d?.weight,
      }
    },
  }
}

/**
 * A filtering axis as the filter reads it: its policies, `absentMeans` from
 * `emptyMeans`, its names from `labels` then its values, and its chips in its
 * declared order, the rest after them as the graph presents them.
 */
export function resolveDescriptor(axis: ResolvedAxis, filter: ResolvedFilter, labels?: AxisLabels): ResolvedAxisDescriptor {
  const named = (v: AxisValue) => axis.value(v, labels)
  const order = new Set(axis.valuesOver([]))
  const chipsFor = filter.chipsFor ?? (values => values.map(v => {
    const { label, icon, tooltip } = named(v)
    return { id: v, label, icon: icon || undefined, tooltip, values: [v] }
  }))
  const resolved: ResolvedAxisDescriptor = {
    ...filter,
    id: axis.id,
    label: axis.label,
    absentMeans: filter.emptyMeans === 'none' ? 'hidden' : 'visible',
    labelFor: v => named(v).label,
    abbreviationFor: v => named(v).abbreviation,
    tooltipFor: v => named(v).tooltip,
    iconFor: v => named(v).icon,
    chipsFor: values => {
      const present = new Set(values)
      return chipsFor([...[...order].filter(v => present.has(v)), ...values.filter(v => !order.has(v))])
    },
  }
  relabel.set(resolved, next => resolveDescriptor(axis, filter, next))
  return resolved
}

/** Where a node sits on one axis, or undefined when it carries no value there. */
export function valueOf(
  values: AxisValues,
  axis: AxisId,
): AxisValue | undefined {
  return values[axis]
}

// ── Axis mappings ───────────────────────────────────────────────────────────

/** One bucket of a mapping: a named group of source values. */
export interface MappingBucket {
  /** Unique within its mapping. */
  id: string
  /** Display name — a tooltip, a column header. */
  label: string
  /**
   * One or two characters for a token. Required rather than derived: a control
   * surface has no room for a name, and truncating one is a guess the host can
   * answer better.
   */
  abbreviation: string
  /** The source values the bucket groups. */
  values: readonly AxisValue[]
}

/**
 * A function from an axis's values to an equal-or-smaller set.
 *
 * The point is to bound a control surface. Push/pull renders one draggable
 * token per mapped pair, so an axis with fifty values has no usable control
 * surface until something collapses it — and a mapping is that something. The
 * existing example is three separate kinds folded into one filter chip.
 */
export interface AxisMapping {
  /** Unique among mappings. */
  id: string
  /** Display name. */
  label: string
  /** The axis whose values are mapped. */
  axis: AxisId
  /** The buckets, in order; no value sits in two. */
  buckets: readonly MappingBucket[]
  /** The bucket a value belongs to, or undefined if the mapping omits it. */
  bucketFor(value: AxisValue | undefined): MappingBucket | undefined
  /** Set on a host's mapping, from `TaxonomySpec.pairMappings`; absent on the view's own, built from an axis's values. */
  readonly declared?: true
}

/**
 * The one spelling of a mapping for a control's option value and for "is this
 * the one in use": a host's by its id, the view's by its axis — one per axis —
 * so no host id can collide with an axis.
 */
export function mappingKey(mapping: AxisMapping): string {
  return mapping.declared ? `declared:${mapping.id}` : `axis:${mapping.axis}`
}

/** What `createAxisMapping` is given, before the buckets are checked for overlap. */
export interface AxisMappingSpec {
  /** Unique among mappings. */
  id: string
  /** Display name. */
  label: string
  /** The axis whose values are mapped. */
  axis: AxisId
  /** The buckets, in order. */
  buckets: readonly MappingBucket[]
}

/**
 * Build a mapping, refusing to build an incoherent one.
 *
 * **Buckets must not intersect.** A value in two buckets has no answer to "which
 * token tunes this node", and the failure would otherwise surface as a layout
 * that depends on bucket declaration order — the kind of bug that is found
 * months later by someone reordering a list for readability. So it throws here,
 * loudly, at construction, rather than resolving arbitrarily per lookup.
 */
export function createAxisMapping(spec: AxisMappingSpec): AxisMapping {
  const owner = new Map<AxisValue, string>()
  const collisions: string[] = []
  const ids = new Set<string>()
  for (const bucket of spec.buckets) {
    // Two buckets with one id are one override key for two sets of values, and
    // an empty bucket is a token that tunes nothing; both are refused here
    // rather than resolved arbitrarily per lookup.
    if (ids.has(bucket.id)) collisions.push(`bucket id ${JSON.stringify(bucket.id)} is declared twice`)
    ids.add(bucket.id)
    if (bucket.values.length === 0) collisions.push(`bucket ${JSON.stringify(bucket.id)} has no values`)
    for (const value of bucket.values) {
      const existing = owner.get(value)
      if (existing !== undefined && existing !== bucket.id) {
        collisions.push(`${JSON.stringify(value)} is in both ${existing} and ${bucket.id}`)
      } else {
        owner.set(value, bucket.id)
      }
    }
  }
  if (collisions.length > 0) {
    throw new Error(
      `axis mapping ${JSON.stringify(spec.id)} is incoherent: ` +
      collisions.join('; ') +
      '. A value in two buckets has no defined answer for which one tunes it.',
    )
  }

  const byValue = new Map<AxisValue, MappingBucket>()
  for (const bucket of spec.buckets) {
    for (const value of bucket.values) byValue.set(value, bucket)
  }
  return {
    id: spec.id,
    label: spec.label,
    axis: spec.axis,
    buckets: spec.buckets,
    bucketFor: value => (value === undefined ? undefined : byValue.get(value)),
  }
}

/**
 * The identity mapping for an axis — one bucket per value.
 *
 * Useful as the default for an axis that is already small enough to control
 * directly, so a consumer never has to special-case "no mapping".
 */
export function identityMapping(
  axis: AxisNamer,
  values: readonly AxisValue[],
): AxisMapping {
  // A namer answers per value and cannot see its neighbours, so two values may
  // abbreviate alike (two files whose names share a prefix). A token label that
  // is not unique within its own mapping is useless, so duplicates are numbered
  // here, where the whole set is visible.
  const seen = new Map<string, number>()
  return createAxisMapping({
    id: `${axis.id}:identity`,
    label: axis.label,
    axis: axis.id,
    buckets: values.map(value => {
      const base = axis.abbreviationFor(value)
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      return {
        id: value,
        label: axis.labelFor(value),
        abbreviation: n === 1 ? base : `${base}${n}`,
        values: [value],
      }
    }),
  })
}

/**
 * True when every bucket is one value named after itself — the shape under
 * which bucket ids ARE the axis's values, so a rule written over values applies
 * to buckets unchanged. Structural, not a flag: a flag would be a second fact
 * about the buckets with nothing holding it to the first.
 */
export function isIdentityMapping(mapping: AxisMapping): boolean {
  return mapping.buckets.every(b => b.values.length === 1 && b.values[0] === b.id)
}

/**
 * The distinct values a set of subjects carries on one axis, in first-encounter
 * order. The domain of an axis is whatever the graph presents on it — the
 * engine declares no value vocabulary of its own — so this is how a control
 * surface or a filter learns what an axis can take.
 */
export function valuesOn(
  subjects: Iterable<{ values: AxisValues }>,
  axis: AxisId,
): AxisValue[] {
  const seen = new Set<AxisValue>()
  for (const s of subjects) {
    const v = s.values[axis]
    if (v !== undefined) seen.add(v)
  }
  return [...seen]
}

/**
 * How many entities carry each value on each of the given axes — the chip
 * badges' numbers when a host does not supply its own reading. The copies of
 * one entity (`copyKey`) count once; a subject with neither key nor id counts
 * as itself. An axis no subject has a value on gets an empty map, never a
 * missing one. Given `facets`, a subject counts on an axis only when the
 * filter's choices on the other axes pass it.
 */
export function countsOn(
  subjects: Iterable<{ values: AxisValues; id?: string; copyKey?: string }>,
  axes: readonly AxisId[],
  facets?: { filter: FilterState; taxonomy: Pick<Taxonomy, 'axisFor'> },
): ReadonlyMap<AxisId, ReadonlyMap<AxisValue, number>> {
  const counted = new Map<AxisId, Map<AxisValue, Set<string>>>(axes.map(d => [d, new Map()]))
  const out = new Map<AxisId, Map<AxisValue, number>>(axes.map(d => [d, new Map()]))
  const descriptors = facets ? axes.flatMap(id => facets.taxonomy.axisFor(id) ?? []) : []
  let anonymous = 0
  for (const s of subjects) {
    const key = s.copyKey ?? s.id ?? `\u0000${anonymous++}`
    const failing = descriptors.filter(x => !passesDescriptors(facets!.filter, [x], axis => s.values[axis])).map(x => x.id)
    for (const d of axes) {
      const v = s.values[d]
      if (v === undefined || failing.some(f => f !== d)) continue
      const keys = counted.get(d)!
      let seen = keys.get(v)
      if (!seen) { seen = new Set(); keys.set(v, seen) }
      if (seen.has(key)) continue
      seen.add(key)
      const m = out.get(d)!
      m.set(v, (m.get(v) ?? 0) + 1)
    }
  }
  return out
}

/**
 * Does this table declare `key` itself, rather than inheriting it?
 *
 * Every keyed lookup on an axis value must go through this. Values are
 * host-supplied strings, so a plain `table[key]` read walks the prototype chain
 * and a value named `constructor`, `toString` or `__proto__` resolves to an
 * inherited member. That member is not `undefined`, which means every
 * `?? default` and `!== undefined` guard downstream silently accepts it.
 *
 * Spelled with `Object.prototype.hasOwnProperty.call` rather than the tidier
 * `Object.hasOwn` so it needs no lib bump, and called on the prototype rather
 * than the table so a table that itself declares a key named `hasOwnProperty`
 * cannot shadow the check.
 */
export function hasOwn(table: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(table, key)
}

/**
 * What a change on one axis asks of the simulation, from its two declared
 * policies: an allow-list reheats harder; an axis that keeps the camera
 * neither seeds revealed nodes at their ancestors nor refits.
 */
export function reheatOf(axis: Pick<ResolvedAxisDescriptor, 'emptyMeans' | 'keepCamera'>): ReheatPolicy {
  return { alpha: axis.emptyMeans === 'none' ? 0.5 : 0.3, seedRevealed: !axis.keepCamera, refit: !axis.keepCamera, resume: true }
}

/** What a filter change asks of the running simulation, folded across axes. */
export interface ReheatPlan extends ReheatPolicy {
  /** The axes that actually changed — empty means "do nothing". */
  changed: readonly AxisId[]
}

/**
 * Fold the per-axis reheat policies of every axis that changed. Several axes
 * can move at once (a view switch does exactly that), so the policies combine
 * rather than the last one winning: the strongest reheat, and any axis that
 * wants seeding, refitting or resuming gets it.
 */
export function foldReheatPolicy(
  changedAxes: readonly ResolvedAxisDescriptor[],
): ReheatPlan {
  let alpha = 0, seedRevealed = false, refit = false, resume = false
  for (const axis of changedAxes) {
    const policy = reheatOf(axis)
    alpha = Math.max(alpha, policy.alpha)
    seedRevealed = seedRevealed || policy.seedRevealed
    refit = refit || policy.refit
    resume = resume || policy.resume
  }
  return { alpha, seedRevealed, refit, resume, changed: changedAxes.map(d => d.id) }
}

/**
 * The structural meaning of an edge — the one fact about an edge the engine
 * reads for itself (graduation, highlighting and spring resolution branch on
 * it). It is a field of the edge, not an axis: every axis, on nodes and on
 * edges, is the host's own.
 */
export type Relation = 'containment' | 'dependency'
