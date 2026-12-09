// The definition *shapes* a taxonomy is expressed in.
//
// This is the library half of the registries. The shapes live here; the entries
// — which values exist, what they are called, what colour they are — live
// with the host, and reach the engine through an `Taxonomy`. That split is the
// whole point: a host declares its own values against these shapes and gets the
// full graph engine, without the library knowing a single one of its names.
//
// Each shape comes twice: the *declared* form a host writes, in which
// everything that has a sensible default is optional, and the *resolved* form
// the engine reads, in which every field is present. `createTaxonomy` turns
// the one into the other once, so the draw loop never asks "was this given?".

import type { AxisId, AxisValue, Value } from './axis'
import type { EdgeStroke, ThemedColor, ThemedHue } from './scheme'
import { hueOf, pairOf } from './scheme'

// ── Value specs ─────────────────────────────────────────────────────────────

/** A rest band on one layout axis: the range inside which a value feels no gravity. */
export interface Band {
  /** The band's low edge, in world units. */
  min: number
  /** The band's high edge, in world units. */
  max: number
}

/**
 * A value with the style fields: how a leaf of the style axis, or its
 * catch-all, is drawn, sized and physically weighted. Each field left out is
 * derived from the value's position among the leaves (top of the hierarchy
 * first):
 *
 *   - `color`: the palette's hue at that position (`PALETTE`); a declared
 *     hue takes a border of its RGB × 0.6 (`pairOf`).
 *   - `size.r`: 12; `size.iconSize`: nine tenths of the radius, rounded, at least 9.
 *   - `physics.charge`: −40 × r; `physics.coreRadius`: 4 × r.
 *   - `physics.band.y`: the value's slice of the stack, by position — the
 *     first value's band at the top of the canvas, the last at the bottom,
 *     neighbours overlapping a fifth; `physics.band.x`: 0 to 380.
 *   - `whenHidden`: `ascend`; `summaryKind`: `degree`.
 *
 * A field given overrides its default, field by field — a band's `x` may be
 * declared and its `y` left to the stack.
 */
export interface ValueSpec extends Value {
  /** The node's drawn size. */
  size?: {
    /** Circle radius in world units. Hit-test radius = r + 4. */
    r?: number
    /** Font size for the icon glyph (px). */
    iconSize?: number
  }
  /** The node's weight in the simulation. */
  physics?: {
    /**
     * Repulsion charge. Negative = repulsion. The starting point for the
     * value the user tunes at runtime via the control panel.
     */
    charge?: number
    /**
     * Core radius (charge softening, as a length). A pair of nodes softens
     * its charge by the squared average of the two endpoints' effective core
     * radii (`coreRadiusMultiplier × coreRadius`), added to d². Larger =
     * gentler, wider plateau.
     */
    coreRadius?: number
    /**
     * Rest bands, one per layout axis, inside which this value feels no
     * gravity. `y` is the hierarchy (negative = top of canvas); `x` bounds
     * the horizontal spread. The simulation seeds nodes inside their bands on
     * creation, so the structure is visible before the first tick — which
     * also makes this the seeding function, not only the gravity target.
     */
    band?: { x?: Band; y?: Band }
  }
  /**
   * What a dependency edge touching a HIDDEN node of this value does:
   * `ascend` re-points the endpoint to the node's nearest visible ancestor;
   * `splice` follows the node's own dependency edges through to the far
   * side, so caller → hidden → callee draws as caller → callee.
   */
  whenHidden?: 'ascend' | 'splice'
  /**
   * The glanceable summary in the hover box of a node of this value: `degree`,
   * its dependency degree (`→3 ←2`); `children`, the children it contains,
   * counted per style value and named by that value's abbreviation
   * (`2 Sv · 1 Pd`), above the same degree row; `none`, neither.
   */
  summaryKind?: 'children' | 'degree' | 'none'
}

/**
 * A value spec with every default filled in — what `Taxonomy.styleOf` answers.
 *
 * Reached through the taxonomy, never by key lookup from the engine — a
 * miss has to resolve to the catch-all rather than throw, because the
 * resolution happens per node per frame inside the draw loop where an
 * exception stops the canvas repainting for good.
 */
export interface ResolvedValueSpec {
  /** The value on the style axis this spec is for. */
  id: AxisValue
  /** Display name. */
  label: string
  /** One or two characters for a control token. */
  abbreviation: string
  /** Empty when the style declares none: nothing is drawn. */
  icon: string
  /** Fill and border in both themes. */
  color: ThemedColor
  /** Circle radius and icon font size. */
  size: { r: number; iconSize: number }
  /** Charge, core radius and rest bands. */
  physics: { charge: number; coreRadius: number; band: { x: Band; y: Band } }
  /** What a dependency edge touching a hidden node of this value does. */
  whenHidden: 'ascend' | 'splice'
  /** The glanceable summary for a node of this value. */
  summaryKind: 'children' | 'degree' | 'none'
}

// ── Edge types ──────────────────────────────────────────────────────────────

/**
 * Stable id for one edge type.
 *
 * A string, not a union, and that is the library's whole position on edge
 * vocabulary: it is the override key in the spring tuning and the hover-link
 * key across the spring map, curves, and canvas, so it has to be something a
 * host can extend. A host narrows it to its own union.
 */
export type EdgeTypeId = string

/** One spring. */
export interface SpringPhysics {
  /** Stiffness, k. */
  strength: number
  /** Rest length, in world units. */
  distance: number
}

/**
 * One kind of edge, as a host declares it: which values it runs between and
 * which relation it expresses, optionally which values the edge itself must
 * carry (`match`), and — optionally — how it is stroked, its spring and its
 * hover text. Which type an edge is: [the classification
 * table](https://github.com/jmbarzee-tools/force-graph#classifying-an-edge).
 * A label left out is the id; a stroke left out is the neutral
 * stroke (the containment stroke for a containment type), field by field; a
 * spring left out is the middling spring; a tooltip left out is the label.
 */
export interface EdgeType {
  /** Stable id — also the override key in the spring tuning. */
  id: EdgeTypeId
  /** Short control-panel label. Default: the id. */
  label?: string
  /**
   * The style values at the source end — one or several, or left out for
   * any declared value: the type runs between every source value and every
   * target value, in either orientation. Read off the edge's original
   * endpoint nodes when an edge is classified.
   */
  sources?: AxisValue | readonly AxisValue[]
  /** The style values at the target end, as `sources` reads them. */
  targets?: AxisValue | readonly AxisValue[]
  /** Which relation an edge of this type expresses; an edge is classified only as a type of its own relation. */
  relation: 'containment' | 'dependency'
  /**
   * Whether an edge of this type runs one way, or is a symmetric relation:
   * an undirected edge draws no arrowhead, highlights from either end, and
   * counts as `↔n` in the hover box. Default: `directed`. A containment type
   * declares none.
   */
  direction?: 'directed' | 'undirected'
  /**
   * Values the edge itself must carry on the host's edge axes to be this
   * type — how two types on one pair are told apart (a call and a signal
   * between the same two values, by the edge's `kind`). An edge lacking
   * one of these values is not this type.
   */
  match?: Readonly<Record<AxisId, AxisValue>>
  /** Declared stiffness / rest length — what the type resolves to until tuned. */
  physics?: SpringPhysics
  /** How the canvas strokes an edge of this type, in both themes; any field left out is its relation's default stroke's (`NEUTRAL_STROKE`, or `CONTAINMENT_STROKE` for a containment type). */
  stroke?: Partial<EdgeStroke>
  /** How the comets of a replay look on an edge of this type, forward and reverse; any field left out is `defaultComets`' (the type's stroke colour, the default size and tail). */
  comets?: { forward?: Partial<CometStyle>; reverse?: Partial<CometStyle> }
  /** The hover text for the type. Default: the label. */
  tooltip?: string
}

/** An edge type with its defaults filled in — what `Taxonomy.edgeTypes()` carries. */
export interface ResolvedEdgeType extends Omit<EdgeType, 'sources' | 'targets'> {
  /** The declared label, else the id. */
  label: string
  /** Every value the source end claims: every declared value where it is left out. */
  sources: readonly AxisValue[]
  /** Every value the target end claims, likewise. */
  targets: readonly AxisValue[]
  /** The split-colour token's two halves: each end's first value, `null` where the type leaves that end out. */
  swatch: readonly [AxisValue | null, AxisValue | null]
  /** Every (source, target) pair the type runs between: each source value with each target value, in declaration order. */
  pairs: readonly (readonly [AxisValue, AxisValue])[]
  /** The declared spring, else the middling one. */
  physics: SpringPhysics
  /** The declared stroke over its relation's default, field by field. */
  stroke: EdgeStroke
  /** The declared comet styles over the defaults, field by field. */
  comets: EdgeComets
  /** The declared tooltip, else the label. */
  tooltip: string
}

/** How one comet looks. */
export interface CometStyle {
  /** The comet's colour, per theme. */
  color: ThemedHue
  /** Its head's base radius in px, from which a bucket comet's count scales it. */
  size: number
  /** Its tail's greatest length in px. */
  tail: number
}

/** A type's comet styles, filled in. A reverse comet keeps its hollow head whatever its style. */
export interface EdgeComets {
  /** A comet running source to target. */
  forward: CometStyle
  /** A comet carrying a result back, target to source. */
  reverse: CometStyle
}

/** A comet's default head radius, in px. */
export const COMET_SIZE = 3
/** A forward comet's default greatest tail, in px; a reverse comet's is half. */
export const COMET_TAIL_PX = 60

/** The comets of an edge whose type declares none: its stroke's colour, the default size, a full tail forward and half of it back. */
export function defaultComets(stroke: EdgeStroke): EdgeComets {
  return {
    forward: { color: stroke.color, size: COMET_SIZE, tail: COMET_TAIL_PX },
    reverse: { color: stroke.color, size: COMET_SIZE, tail: COMET_TAIL_PX / 2 },
  }
}

/** The stroke a dependency type starts from, and the stroke of a dependency edge no type claims: a quiet, solid grey. */
export const NEUTRAL_STROKE: EdgeStroke = { color: { light: '#94A3B8', dark: '#64748B' }, alpha: 0.7, dash: [], width: 1.2 }
/** The stroke a containment type starts from, and the stroke of a containment edge no type claims: the same grey, faint and dashed. */
export const CONTAINMENT_STROKE: EdgeStroke = { color: { light: '#94A3B8', dark: '#64748B' }, alpha: 0.35, dash: [3, 4], width: 1 }

/** The stroke widened by a weight in `[0, 1]` (an edge's `unitWeight`), up to double; the same stroke at 0. */
export function weighted(stroke: EdgeStroke, w: number): EdgeStroke {
  return w ? { ...stroke, width: stroke.width * (1 + w) } : stroke
}

/** The share of its alpha a played edge keeps at an intensity of 0: a quiet edge stays a faint line, not a gap. */
export const PLAYED_FLOOR = 0.2

/** The stroke at an intensity in `[0, 1]`: widened by it, as `weighted`, and its alpha faded with it down to `PLAYED_FLOOR`. */
export function played(stroke: EdgeStroke, u: number): EdgeStroke {
  return { ...weighted(stroke, u), alpha: stroke.alpha * (PLAYED_FLOOR + (1 - PLAYED_FLOOR) * u) }
}

/** The values at one end of an edge type, as a list: `every` declared value where the end is left out. */
export function endpointValues(declared: AxisValue | readonly AxisValue[] | undefined, every: readonly AxisValue[]): readonly AxisValue[] {
  return declared === undefined ? every : typeof declared === 'string' ? [declared] : declared
}

/** Every (source, target) pair a type runs between: each source value with each target value, in declaration order. */
export function edgePairs(type: Pick<EdgeType, 'sources' | 'targets'>, every: readonly AxisValue[]): readonly (readonly [AxisValue, AxisValue])[] {
  const targets = endpointValues(type.targets, every)
  return endpointValues(type.sources, every).flatMap(s => targets.map(t => [s, t] as const))
}

// ── Defaults ────────────────────────────────────────────────────────────────

/**
 * The frame the default rest bands are laid in, in world units: the
 * hierarchy axis runs from `top` (the first declared value) to `bottom` (the
 * last), and every value spreads across `x`. A host that declares a band of
 * its own writes it in these units.
 */
export const BAND_FRAME = { top: -300, bottom: 400, x: { min: 0, max: 380 } as Band } as const
const DEFAULT_RADIUS = 12
/** The spring a type starts from when it declares none. */
export const MIDDLING_SPRING: SpringPhysics = { strength: 0.5, distance: 120 }

/**
 * The rest band on the hierarchy axis for the value at position `i` of `n`:
 * centres spread evenly down the stack, each band wide enough to overlap its
 * neighbours by a fifth, so the structure reads as tiers without a gap a node
 * could never rest in. One value alone takes the whole stack.
 */
export function stackBand(i: number, n: number): Band {
  if (n <= 1) return { min: BAND_FRAME.top, max: BAND_FRAME.bottom }
  const gap = (BAND_FRAME.bottom - BAND_FRAME.top) / (n - 1)
  const centre = BAND_FRAME.top + gap * i
  const half = gap * 0.6
  return { min: Math.round(centre - half), max: Math.round(centre + half) }
}

/** A declared colour as a fill and border per theme: a hue's border is `pairOf`'s; absent, the palette's at `slot`. */
export function themedColor(color: string | ThemedHue | ThemedColor | undefined, slot: number): ThemedColor {
  return color === undefined || typeof color === 'string' || typeof color.light === 'string'
    ? pairOf(hueOf(color as string | ThemedHue | undefined, slot))
    : color as ThemedColor
}

/**
 * A declared value spec with every default filled in, given its position in the
 * declaration order. Pure: the same inputs give the same object, so the
 * taxonomy resolves each value once and hands out that one object.
 */
export function resolveValueSpec(spec: ValueSpec, i: number, n: number): ResolvedValueSpec {
  const r = spec.size?.r ?? DEFAULT_RADIUS
  const label = spec.label ?? spec.id
  return {
    ...spec,
    label,
    color: themedColor(spec.color, i),
    abbreviation: spec.abbreviation ?? label.slice(0, 2),
    icon: spec.icon ?? '',
    size: { r, iconSize: spec.size?.iconSize ?? Math.max(9, Math.round(r * 0.9)) },
    physics: {
      charge: spec.physics?.charge ?? -40 * r,
      coreRadius: spec.physics?.coreRadius ?? 4 * r,
      band: {
        x: spec.physics?.band?.x ?? { ...BAND_FRAME.x },
        y: spec.physics?.band?.y ?? stackBand(i, n),
      },
    },
    whenHidden: spec.whenHidden ?? 'ascend',
    summaryKind: spec.summaryKind ?? 'degree',
  }
}

/**
 * A declared edge type with its defaults filled in, given `every` declared
 * value: the id as label, every value at each end, the swatch, every pair,
 * the middling spring, its relation's stroke field by field, the label as
 * tooltip. The taxonomy has refused an end that lists no value before this
 * runs.
 */
export function resolveEdgeType(type: EdgeType, every: readonly AxisValue[]): ResolvedEdgeType {
  const start = type.relation === 'containment' ? CONTAINMENT_STROKE : NEUTRAL_STROKE
  const label = type.label ?? type.id
  const sources = endpointValues(type.sources, every)
  const targets = endpointValues(type.targets, every)
  const stroke: EdgeStroke = { ...start, ...type.stroke, color: { ...start.color, ...type.stroke?.color } }
  const comets = defaultComets(stroke)
  return {
    ...type,
    label,
    sources,
    targets,
    swatch: [type.sources === undefined ? null : sources[0]!, type.targets === undefined ? null : targets[0]!],
    pairs: edgePairs(type, every),
    physics: type.physics ?? { ...MIDDLING_SPRING },
    stroke,
    comets: {
      forward: { ...comets.forward, ...type.comets?.forward, color: { ...comets.forward.color, ...type.comets?.forward?.color } },
      reverse: { ...comets.reverse, ...type.comets?.reverse, color: { ...comets.reverse.color, ...type.comets?.reverse?.color } },
    },
    tooltip: type.tooltip ?? label,
  }
}
