# @jmbarzee/force-graph

A force-directed graph view with composable axes, as a React component.

A host declares what its graph is made of — the **axes** its nodes carry
values on, the **values** on each — through `createTaxonomy(spec)`. It builds
a `Graph` of nodes and edges carrying their values on those axes, and mounts
`GraphView`. The view lays the graph out (push and pull on the style axis,
two layout axes keyed on an axis or a computed scalar), filters it on
any declared axis, highlights it, and lets the user tune the forces — without
knowing what any node or edge means. The host's vocabulary never enters this
package. What the user sees and does is [SPEC.md](SPEC.md).

## Install

```bash
npm install @jmbarzee/force-graph
```

`react` and `react-dom` are peer dependencies (`^18 || ^19`). The package is
ESM only. Import the stylesheet once — it carries the design tokens and every
component's rules.

## Quick start

The smallest host: a taxonomy of two values and two edge types, a graph of
three nodes, the view. The block below is the whole of it; a full host is
[`examples/course-catalog/`](examples/course-catalog/).

```tsx
import { createTaxonomy, GraphView } from '@jmbarzee/force-graph'
import type { Graph, GraphNode } from '@jmbarzee/force-graph'
import '@jmbarzee/force-graph/styles.css'

const taxonomy = createTaxonomy({
  axes: [{
    id: 'kind',
    label: 'Kind',
    values: [
      { id: 'team', label: 'Team', icon: '⌂', summaryKind: 'children',
        color: { light: { fill: '#475569', border: '#1E293B' }, dark: { fill: '#94A3B8', border: '#475569' } }, size: { r: 18 } },
      { id: 'service', label: 'Service', icon: '◆',
        color: { light: { fill: '#0F766E', border: '#134E4A' }, dark: { fill: '#2DD4BF', border: '#0F766E' } } },
    ],
    filter: true,
  }],
  styleAxis: 'kind',
  edgeTypes: [
    { id: 'owns', sources: 'service', targets: 'team', relation: 'containment' },
    { id: 'calls', sources: 'service', targets: 'service', relation: 'dependency',
      stroke: { color: { light: '#0F766E', dark: '#5EEAD4' }, width: 1.5 } },
  ],
})

const nodes: GraphNode[] = [
  { id: 'payments', name: 'Payments', values: { kind: 'team' } },
  { id: 'checkout', name: 'Checkout', values: { kind: 'service' }, parentId: 'payments' },
  { id: 'ledger', name: 'Ledger', values: { kind: 'service' }, parentId: 'payments' },
]
const graph: Graph = {
  nodes,
  edges: [{ id: 'checkout→ledger', sourceId: 'checkout', targetId: 'ledger' }],
}

export function App() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <GraphView graph={graph} taxonomy={taxonomy} />
    </div>
  )
}
```

The containment edges from each service to its team are derived from
`parentId`; the edge between the services is a dependency unless it says
otherwise, and is classified as `'calls'` because that is the one declared type
between two services; the style axis is the filter bar's one axis; the filter,
the locks, the axes shown, the search, the theme, the selection and the
tuning are the view's own until the host asks for them.

## The taxonomy

`createTaxonomy(spec: TaxonomySpec): Taxonomy`. An incoherent spec — a value
declared twice, a parent cycle, an edge type between values nobody declares, a
colour no reader can parse, a band whose ends cross — is refused at
construction, loudly, every problem named by its path. To derive a variant,
build one from the spec (`createTaxonomy({ ...spec, … })`), never by
spreading the built object.

- **Axes.** `axes` declares every axis, each an `Axis`: an `id`, a `label`,
  and optionally its `values`, its catch-all `other` and its `filter`. A
  `Value` needs only its `id`; it may give a `label` (default the id), an
  `abbreviation` (default the label's first two characters), an `icon`, a
  `tooltip`, a `color` (one colour, a hue per theme `{ light, dark }`, or a
  fill and border per theme, whose pair may add a `glyph`, the colour its
  icon is drawn in on that fill; a bare or per-theme hue gets white; hex,
  `rgb()` or `hsl()`),
  a `weight` in 0..1,
  and a `parent`: the sub-group on the same axis it sits under. A node sits
  on the leaf its `values[axis]` names, declared or not; one naming nothing,
  or a sub-group, lands in the catch-all, `OTHER` (`'@other'`), labelled by
  `other` (default "Other"). `Taxonomy.axis(id)` answers `leafOf`,
  `valuesOver`, `ancestors`, `children` and `value`.
- **The style axis.** `styleAxis` names the axis every node is styled on.
  Its leaves, in tree order, top of the hierarchy first, are the style
  values, and only they and its `other` take the style fields of a
  `ValueSpec`; everything has a default, and a value that restates one says
  nothing:

  | field | default |
  |---|---|
  | `color` | the palette's hue at the value's position; a hue's border is its RGB × 0.6 |
  | `size.r` / `size.iconSize` | 12 / nine tenths of `r`, rounded, at least 9 |
  | `physics.charge` / `physics.coreRadius` | −40 r / 4 r |
  | `physics.band.y` | the value's slice of the stack, by its position among the leaves |
  | `physics.band.x` | 0 to 380 (`BAND_FRAME.x`) |
  | `whenHidden` | `'ascend'`: a dependency edge touching a hidden node re-points to its nearest visible ancestor; `'splice'` follows the node's own edges through |
  | `summaryKind` | `'degree'` (`→3 ←2` in the hover box); `'children'` counts what the node contains, above the degree; `'none'` shows neither |

  Its `other` draws a value it does not declare and a node with none
  (default a grey disc with a question mark); its `label` names it in the
  controls.
- **Edge types.** Each `EdgeType` has an `id`, the `sources` and
  `targets` it runs between — a style value, several (the type runs
  between every source value and every target value), or left out for any
  declared value — its `relation` (`'containment'` or `'dependency'`), and
  optionally a `match`, values the edge itself must carry on the host's edge
  axes (a call and a signal between two services, by the edge's `kind`);
  `direction` defaults to `'directed'`, and `'undirected'` marks a
  symmetric relation: no arrowhead, a highlight from either end, and its
  own `↔n` in the hover box (a containment type is refused one);
  `label` defaults to the id, `stroke` (colour per theme, alpha, dash, width)
  field by field to the relation's stroke (`NEUTRAL_STROKE`, a quiet solid
  grey; `CONTAINMENT_STROKE`, the same grey faint and dashed, for a
  containment type), `physics` (a spring's strength and rest length) to a
  middling spring, `tooltip` to the label. Resolved, in `Taxonomy.edgeTypes()`,
  a type carries `sources` and `targets`, every value each end claims (every
  declared value for an end left out), and `swatch`, the two halves of its
  spring-control token: each end's first value, `null` for an end left out,
  drawn as a neutral "any". Which type an edge is:
  [Classifying an edge](#classifying-an-edge).
- **Filter axes.** An axis filters only when it says `filter`: `true`, or
  an `AxisFilter` saying what choosing nothing means, `emptyMeans`: `'none'`
  (the default; an allow-list: nothing chosen shows nothing) or `'all'` (a
  narrowing axis: nothing chosen shows everything). A node is judged by its
  leaf, so the catch-all is a value like any other: a choice that leaves it
  out hides the nodes with no value there, or naming a sub-group. The
  policies follow — how a focus widens it (`widens`: `'always'`, or
  `'whenActive'` — only while a value is chosen), whether a change keeps the
  camera (`keepCamera`: a narrowing axis does, an allow-list refits) — and
  may be overridden. The bar offers a chip per leaf the data presents and
  per sub-group above one, the declared values first, in tree order, the
  rest in first-encounter order, the catch-all last, each named, adorned and
  titled by its value. A sub-group's chip is a box around its name and its
  children's chips; the name turns its leaves off while any is on, else on,
  and the box reads mixed while only some are. Alt-click (Alt+Enter or
  Alt+Space on a focused chip) keeps only that chip's leaves, as an
  inclusion, and on a chip already alone brings every value back. A chip on
  the axis the fill follows wears the key of its value or its nearest
  sub-group that has one.
  `initialChosen(leaves)` is what the first open chooses (default every leaf
  on an allow-list, the catch-all's among them, none on a narrowing axis),
  `presentation` is `'chip'` or `'tag'`.
- **Scalars and hooks.** `scalars` adds computed scalars (`id`, `label` and
  `tooltip` — defaults the id and the label — and `compute(graph, settings)`
  answering a number per node; `settings` lists the sliders its Settings button
  opens, each a `ScalarSetting` (`id`, `label`, `description`, `min`, `max`,
  `step`, `default`), and `compute` is handed every one's value; `normalize` maps
  the answers onto [0, 1]: `'max'` divides by the largest and refuses a
  negative, `'range'` puts the smallest at 0 and the largest at 1, `'none'`
  trusts them) to the built-in
  reach (topological order, with a *contrast* setting), degree and depth. `contextLine(node, parent)` is the hover box's
  line or lines under the name, text or elements (default the parent's
  name), and `edgeContextLine(edge, source, target)` an edge's (default
  none); `searchText(node)` is
  what the search matches on (default the name); `highlight(active, base,
  graph, direction)` may widen or replace the transitive walk; `collapse(kept,
  candidate)` picks which of two graduated edges on one visible pair survives.
  Every hook is handed the host's own node objects, never the view's copies,
  so a host may key them by identity.

### Classifying an edge

An edge is classified once, on the style values of its original endpoints,
and keeps its type when graduation re-points it (see Collapse rules). Each
step narrows the types the one before it left:

| Step | Leaves |
|---|---|
| relation | the types of the edge's relation |
| pair | those running between its endpoints' values, either way round, whose `match` (if any) the edge's `values` satisfy |
| ends named | those naming both ends, else one, else neither |
| `match` | those declaring a `match`, else those declaring none |
| orientation | those declared in the edge's direction, else the reverse |
| declaration order | the first declared |
| `classifyEdge(edge, src, tgt, declared)` | its answer: an id replaces `declared`, `null` leaves the edge untyped, undefined keeps `declared` |

Two types on one pair naming as many ends, in the same orientation, with the
same `match`, are refused at construction unless the host gives
`classifyEdge`. An untyped edge draws in its relation's stroke, springs
with the middling spring, tuned on its relation's "untyped" token in the
spring map, and `validateGraph` says so.

## The graph

`Graph` is `nodes` (an array, in layout order; the view indexes it, and
`nodesById` does the same for a host) and `edges`. Both carry `values`, a map
from axis to value (a string; `internValue` folds a composite into one), and
an opaque `payload` the view never reads (`payloadString` and `payloadNumber`
read it for you). Ids are opaque: the engine compares them and never parses
one.

- **Containment is a tree.** A node's `parentId` names its container; the view
  derives the containment edge from it. `validateGraph` names a cycle of
  parents (`parent-cycle`), and the view clears the parent of its first node
  in graph order. An entity that sits in two containers is two nodes sharing
  a `copyKey`: the library indexes the copies (`copyGroups`, by `copyKeyOf`),
  draws their halo and counts them in the hover box. A host may list
  containment edges of its own between any two nodes.
- **An edge's `relation`** is `'containment'` or `'dependency'` (the default;
  `isContainment(edge)` reads it). A containment edge from a node to its
  `parentId` is derived; one a host lists itself, to any node, is drawn in
  the containment stroke and sprung as its type says, but never walked as
  the parent, and
  `validateGraph` names one that contradicts `parentId`. A host adds axes of
  its own to edges and nodes alike through `values`; any axis the nodes
  carry can be laid out on.
- **Adornments.** A node may carry `badges` (short texts drawn as chips above
  it), a `ring` (`'dashed'`, for a node set apart) and `stack` (`true`, for a
  node standing for many members: two fading copies drawn behind it, a mark
  and never a count, which neither hover nor rings see). An edge may carry a
  `weight`, 0..1, which widens its stroke up to double; the spring does not
  read it, and a `label`, a short text such as a crossing count, drawn on a
  chip at its middle from a mid zoom. Changing only labels keeps the layout
  running. A label that is not a string is
  `'edge-label-invalid'`, a warning. A node's `span`, `{ from, until? }` on the
  playback clock, says when it exists (see Playback).
- **Playback.** Playback runs on a clock: a monotonic number in the host's
  own units (a day, a step, a sequence row, a millisecond), where equal
  values are simultaneous. A graph may declare a `window`, a `TimeWindow` of
  `{ since, until, buckets }` on that clock, and an edge a `series`, one
  count per bucket. `playhead`, `defaultPlayhead` and `onPlayheadChange`
  carry a clock value in `[since, until]`, clamped; a host wanting dates
  writes them with `playheadLabel`. At the view's `playhead`, an edge with a series
  strokes its count there over the heaviest bucket in
  the whole graph, widened by it as by a weight and faded with it, to a
  fifth of its alpha at a count of 0; at `null`, the whole window, every
  edge strokes its `weight`. The library derives neither from the other: a
  `weight` that reads the whole window is the edge's series total over the
  heaviest edge's total. A node with a `span` exists from `from` to `until`,
  both included; no `until` never ends. At a playhead outside it the node and
  its edges are not drawn and cannot be hovered, clicked, selected or
  focused, while the simulation keeps it, so a seek never rebuilds or
  reheats the layout; at `null` every node shows. A selected node that
  disappears stays selected, undrawn; keyboard focus on one moves to its
  nearest drawn container, and a focus request for it reports `shown: false`.
  Search, the colour panel and the controls count what the filter shows,
  whatever the playhead. An invalid span is
  `'node-span-invalid'`, a warning, and never hides. Each bucket start the playhead passes moving
  forward sends a comet down every directed dependency edge counting more
  than 0 there, sized and lit by that count. A comet crosses its edge in
  0.8 s of real time, whatever the edge's length or the playback's pace, so
  comets that leave together arrive together, and one a pause catches
  finishes its crossing. An edge carries at most three at once, and a seek
  sends the last two buckets it passed. A graph with a `window` may also
  give `calls`, one `Call` per attempt: `{ id, edgeId, calledAt,
  startedAt?, endedAt?, attempt?, outcome? }`, its times on the clock;
  without a window, nothing plays them. As the playhead passes
  `calledAt` a comet leaves the caller, the edge's source; until `startedAt`
  it waits, pulsing, against the callee's rim (`startedAt` equal to
  `calledAt`, no wait; absent, the call never started and waits until
  `endedAt`, or for good); from `startedAt` to `endedAt` the callee wears an
  open ring, busy (a call with no `endedAt` never is: give the window's
  `until` for one busy to the end); and as the playhead passes `endedAt` a
  comet carries the result back. A retry is another record with the same `id` and a higher
  `attempt`; `outcome`, a `CallOutcome`, says why a call ended other than by
  returning. An edge with any call takes its comets from its calls alone. A
  call plays only on an edge drawn as given, containment and undirected
  ones included, since a call has its own direction: not where a filter, a
  collapse or a span hides an end, nor on a graduated edge, which sends no
  bucket comets either while its origin has calls. A comet of a call,
  crossing or waiting, hands its record to `onCallHover` and `onCallClick`. Changing
  only `calls` keeps the layout running. Under `prefers-reduced-motion` no
  comet is sent, a waiting call sits still, and the stroke alone plays.
  The pane's scrubber seeks,
  plays from the playhead to the window's end at `playbackSpeed` clock units
  per real second (default: the window's span over 10 s), and resets to the
  whole window. It shows the playhead, or the whole window's bounds, through
  `playheadLabel(at)`; absent, the number. A host's own controls go in the
  same bar, beside the scrubber, as `playbackControls`
  ([SPEC § The pane's chrome](SPEC.md#the-panes-chrome) says when the bar shows).
- **Identity.** Keep one `graph` object until something in it changes: a new
  object equal to the last rebuilds the layout for nothing, and the view says
  so once. The same for the taxonomy — build it once, outside render; the
  view warns when its identity churns. The filter, locks, axes and the
  colourings are compared by content, so a host may rebuild those each
  render. A changed
  graph keeps the positions of the nodes it still has.
- **Validation.** `validateGraph(graph, taxonomy)` names every defect — a
  dangling endpoint, an unknown relation, a type the rule returns that the
  table lacks, a duplicate node or edge id, a parent not in the graph, a
  weight outside 0..1 or not finite (`'edge-weight-invalid'`, a warning: the
  view clamps it, and draws one not finite as no weight), a containment edge
  derived from `parentId` that no type claims (`'containment-untyped'`), a
  window with `since` not before `until`, a bound not finite or `buckets` not
  a positive whole number (`'window-invalid'`, a warning: every series is
  ignored and no scrubber shows), a series with no valid window, a length
  other than `buckets` or a count not finite and at least 0
  (`'edge-series-invalid'`, a warning: that edge draws as having none), a
  call on an edge the graph lacks (`'call-edge-unknown'`) or with times not
  finite or out of order (`'call-times-invalid'`), each a warning, the call
  skipped. The view runs it, lists the diagnostics under the bar, hands them to
  `onDiagnostics` and draws what remains — adding warnings of its own:
  `'coloring-axis-unknown'`, once per colouring tier on an axis the taxonomy
  does not declare, which draws as though absent; `'filter-entry-ignored'`,
  once per entry of the filter that names no axis the taxonomy filters on,
  which hides nothing; `'scalar-answer-refused'`, once per node a layout
  scalar answers not finite or outside [0, 1] once normalized, which rests
  at the axis's centre; `'scalar-compute-threw'`, once per layout scalar
  whose `compute` throws, which rests every node there;
  `'selected-node-missing'`, once per id of `selectedIds` the graph does not
  hold, or of `defaultSelectedIds` the first graph does not, which is not
  selected; and `'tuning-field-ignored'`, once per clause of the
  tuning or a preset the reader ignores; and `'playback-speed-invalid'`
  for a `playbackSpeed` not finite and above 0, which plays at the default.
  A host that wants to refuse a
  bad graph calls it first.

## The view

`GraphView` needs the `graph`, a taxonomy (the `taxonomy` prop, or a
`TaxonomyContext.Provider` above; `useTaxonomy()` reads it in a host's own
component inside the pane), and a parent with a height: a flex column (the
pane takes the remaining space) or a block with a height (the pane fills it).
A parent with no height gives the pane none, and the pane says so once on
the console. Everything else is optional.

- **State.** The filter, the locks, the axes shown, the search control
  (`{ query, active }`), the theme choice, the selection, the tuning and the
  `playhead` each follow the React convention: pass the value and its
  callback to control it, neither to let the view keep it, the callback alone
  to be told; and each has a `default*` prop for where the view's own starts
  (`defaultFilter`, `defaultLocks`, `defaultAxes`, `defaultSearch`,
  `defaultTheme`, `defaultSelectedIds`, `defaultTuning`, `defaultPlayhead`),
  read once. A controlled value is the host's: the view never rewrites it,
  and warns once if the prop flips between defined and undefined.
  `initialFilter(taxonomy, graph)` is the filter the view starts from.
  `reseedFilter(filter, taxonomy, graph, touched)` is what the view does to
  its own filter when the graph changes — every axis the user has not
  touched takes the new graph's opening choice — for a host that controls
  the filter to call from its own data effect; `onFilterChange(next,
  touched, focus?)` names the axes the user changed in each write, so the
  host can keep that set, and a focus's widening names the request it
  answers. A host that writes
  only one axis need not control the filter: the handle's `updateFilter`
  writes it, and the view keeps re-seeding the rest.
- **Save and restore.** An axis's chosen values are a set, "only these", or
  `{ except }`, "all but these". An allow-list opens as an exclusion and the
  bar keeps an axis's kind, so a value the data gains after a chip was turned
  off shows; a set the host writes stays exactly its values. `filterToJSON`
  / `filterFromJSON` and `locksToJSON` / `locksFromJSON` carry a filter and
  its locks to a URL or a store and back, and a restored filter is the
  user's on every axis where it differs from the opening one. The catch-all
  is saved as `'@other'`, like any leaf. An `'@groups'` entry saved before
  the group filter retired loads as written, hides nothing, and is reported
  as `'filter-entry-ignored'`:

  ```tsx
  localStorage.setItem('filter', JSON.stringify(filterToJSON(filter)))
  // { "team": { "except": ["ops"] }, "region": ["north", "@other"] }
  const saved = filterFromJSON(JSON.parse(localStorage.getItem('filter') ?? 'null'))
  <GraphView graph={graph} taxonomy={taxonomy} defaultFilter={saved} />
  ```
- **Labels.** `labels` names values per axis, beside the graph, for names
  that arrive with the data: a chip, a control's bucket (and, off the style
  axis, its abbreviation), a value in the colour panel and the hover box,
  and a search result's style read a value's label
  from `labels`, then from the value's own `label`, then the value. The
  value stays the filter's key, the chip's identity and what `filterToJSON`
  writes, so two values sharing a name stay two chips. Keep one object until
  a name changes.

  ```tsx
  const labels = { login: { ada: 'Ada Lovelace', gh: 'Grace Hopper' } }
  <GraphView graph={graph} labels={labels} />
  ```
- **Selection and focus.** `selectedIds` controls the selection, a set
  compared by value, the empty set none: while it is defined the view shows
  it and nothing else, `onSelectionChange` reports the selections the user
  makes (never one the host made), and the host answers by setting the prop,
  or not. Absent, the view keeps the selection and still reports. An id
  the graph does not hold is not selected, and is reported as
  `'selected-node-missing'`. A click
  selects a node alone, Ctrl/Meta+click adds or removes one, and a
  Ctrl/Meta+drag from the background lassoes. `focus={{ id, key }}` reveals,
  frames and selects a node — the declarative form of the handle's
  `focusNode`, for a pane that mounts lazily or whose data arrives late. It
  is compared by value, so a new `id` or `key` is a new request; it waits
  until its node is in the graph, and, when the filter must widen, until
  the filter the host passes back shows the node; and
  `onFocusResult(request, shown)` says whether it did. Null, or a newer
  request, withdraws a waiting one unreported.
  `useFocusRequest()` gives a host the request and a `requestFocus(id)` that
  makes each ask new.
- **Tuning.** `tuning` is the forces and the node scale as the user set
  them: the style values and edge types they changed on push and pull, the
  two layout axes (an axis's bands, or a computed scalar's span and settings), the
  multipliers, gravities and dynamics. `onTuningChange` hears every change —
  the control panel's and the view's own retune for a new graph or taxonomy
  (a tuning on an axis the graph no longer carries returns to the style
  axis). The `Tuning` itself is opaque: keep it and hand it back.
  `createTuning(json, taxonomy)` is how a host writes one: the JSON form
  (`TuningJSON`) fills whatever it leaves out from the taxonomy's defaults,
  so `createTuning({}, taxonomy)` is the default tuning, and
  `defaultTuning={createTuning({ forces: { bandY: { scalar: 'credits' } } },
  taxonomy)}` opens the view laid out on a scalar. It throws on a mistake
  and names its path (`forces.bandY.scalar: no scalar "credit"`). A
  `forces.pair.axis` or `forces.pair.mapping` an older tuning names is
  ignored with its overrides, unless it names the style axis, and reported
  as `'tuning-field-ignored'`, as is a `forces.gravityTopological` above 0
  (topological gravity is retired: key an axis on reach and raise its
  contrast); a 0 and `gravityTopologicalExp` load silently. A
  `forces.gravityBandExp` from an older tuning loads onto both `gravityXExp`
  and `gravityYExp`; either one named wins on its axis. A setting the scalar
  does not declare throws (`forces.bandY.settings.contras: no setting
  "contras" on scalar "reach"`).
  `tuningToJSON(tuning)` carries a tuning to a store and
  `tuningFromJSON(json, taxonomy)` back, answering undefined, never a throw,
  for stored data that is not its shape.
  `presets` names the tunings the control panel offers as a `TuningPreset`,
  `{ label, tuning }` with `tuning` a `TuningJSON`: `TUNING_PRESETS` by
  default, `[...TUNING_PRESETS, mine]` beside them, `[mine]` in place of
  them, `[]` for no row.
- **Colouring.** `coloring` is a `Coloring`, `{ fill?, ring?, glow? }`,
  each tier a `TierColoring`, `{ axis, values? }`: the axis whose values
  colour it, and each value's `TierState`, `'on'` (its nodes take its
  colour), `'off'` (they draw neutral and stay visible) or `'split'` (on a
  sub-group, each child decides by its own state); a value it does not list
  is on. A value's colour is the `color` its `Value` declares, else a palette
  slot over the whole graph, so neither a filter nor a state recolours
  another; the glow sets values whose nodes neighbour apart, and a value's
  `weight` swells its glow, up to double. The catch-all wears `other.color`,
  else draws neutral. No fill: the style colours. No ring or glow: none. The
  chips, the control rows that bucket the fill's axis, the band overlay and
  the hover box (the node's value beside its swatch) follow the canvas;
  icon, size and physics stay on the style axis, and a new colouring
  repaints without relaying the layout, except a new glow while
  `glowCohesion` is not 1, which warms it. `coloring` is controlled while
  defined, else the view keeps `defaultColoring`, as the filter does. A
  colouring is plain data: `JSON.stringify` writes it and `coloringFromJSON`
  reads it back, undefined for any other shape. A tier on an axis the
  taxonomy does not declare (`coloring-axis-unknown`) is a diagnostic, and
  draws as though absent. A node's `ring: 'dashed'` dashes its ring, in its
  fill when it has none. A node's rings stack outward in one order, an
  absent one leaving no gap: the ring, the copy halo, the selection, the
  focus.

  The colour panel, top-left under the bar, writes the colouring through
  `onColoringChange`: a tab per tier, Fill, Ring and Glow, each an axis
  picker (Ring's and Glow's with None) over the axis's values as a tree.
  Each value shows its colour on the tier, its label, and how many visible
  nodes sit on it or under it; a sub-group's caret shows its children. A
  value's box turns its colour off, its nodes drawn neutral and still shown,
  or on; a sub-group's runs on, off and split, where its children decide,
  and their boxes rest until it is split. Hovering a Glow row glows its value
  stronger. With `coloring` and no `onColoringChange`, the panel is
  read-only.

  ```tsx
  <GraphView graph={graph} taxonomy={taxonomy} coloring={{ fill: { axis: 'team', values: { infra: 'off' } }, glow: { axis: 'site' }, ring: { axis: 'tier' } }} />
  ```

  A glow that came from `groups` comes from an axis: the keys become its
  values, each node names its one value, and the glow reads the axis.

  ```tsx
  // was: groups={{ keys: programmes.map(p => ({ id: p.id, label: p.name, weight: p.weight })), of: n => n.payload.programmes }}
  const spec: TaxonomySpec = { styleAxis: 'kind', axes: [...axes, { id: 'programme', label: 'Programme', values: programmes.map(p => ({ id: p.id, label: p.name, weight: p.weight })) }] }
  const node: GraphNode = { id: 'math-101', name: 'Calculus I', values: { kind: 'course', programme: 'bsc-cs' } }
  <GraphView graph={graph} taxonomy={createTaxonomy(spec)} coloring={{ glow: { axis: 'programme' } }} />
  ```

  A listed group's node ids each name its value. A node that was in two
  groups names one, or a sub-group's leaf where the groups nest.
- **Inputs.** `counts` (chip badges; the graph's entity counts unless given,
  the copies of one `copyKey` once; `'faceted'` counts each axis under the
  other axes' chosen values),
  `findings` under the bar, `glowCohesion` (a multiplier, default 1, on the
  stiffness of every edge whose ends share a glow value, so its nodes drift
  together), `legend` for the host's colour panel in place of the view's
  (anchor it under `--gv-toolbar-height`; a frame keeps clear of it),
  handed the `ColorPanelProps` the view's `ColorPanel` takes: the
  `coloring`, `onColoringChange` (absent while read-only), `trees` — each
  tier's `TierTree`, `{ axis, rows }`, `fill` always, `ring` and `glow`
  while they colour, each row a `TierRow`, `{ id, label, color, count,
  state, children }`, its colour in the pane's theme — and
  `emphasize(value | null)`,
  `markedEdges` (edge ids drawn with a dashed band behind their stroke, a
  graduated edge when the edge it stands for is), `dimmedNodes` and
  `dimmedEdges` (node and edge ids drawn at the alpha the highlight and
  the search dim to, a graduated edge when the edge it stands for is; a
  dimmed node keeps its place, its edges, and its hover, selection and
  search, and its edges dim only when `dimmedEdges` names them), a `nodeAction`
  for the hover box (`{ label, onSelect }`, or a function of the node
  answering one or null), `chrome` to turn parts of
  the pane off — `controls` (the control panel), `coloring` (the colour
  panel), `themeToggle` (the theme
  button), `search`, `locks` (the lock toggles; off until the host controls
  `locks` with `onLocksChange`), `transport` (the Fit / Play / count
  cluster), `diagnostics`,
  `shortcuts`, `directionLine` and `axisValues` (the hover box's lines),
  `activateZoom` (the double-click zoom) and `scrubber` (shown only for a
  valid `window`) —
  `strings` for the host's own words (every string the pane and its bar
  render, titles and `aria-label`s included, over the English
  `DEFAULT_STRINGS`; `FilterBar` takes it too),
  `systemTheme` (what `'system'` means, for a host that knows its own
  theme), `className`, `style`, and `defaultPositions` (kept positions,
  read whenever the simulation is built; a node the live layout already
  holds keeps its place; one covering every node opens at rest, unsettled:
  hand back what `onSettled` kept, or call `setPositions` to settle from
  rough positions).
- **The handle.** Through a ref, `focusNode(id)` reveals, frames and selects
  a node in one call — it widens the filter on each axis shown, by the
  node's leaf there, flashes a lock it overrides, frames the node with its
  neighbors until the layout settles, then flashes the node — and answers
  at once whether a filter can show the node; a widening frames and selects
  once the filter shows it;
  `select(id | null)` selects a node alone, or clears the selection; `fit()`
  frames the visible set; `getPositions()` and `setPositions()` carry a
  layout out and back in, as `onSettled` and `defaultPositions` do across a
  reload;
  `updateFilter(fn)` rewrites the filter, the axes `fn` changes counting as
  the user's.
- **What to know.** The view's own filter re-seeds on a graph change for
  every axis the user has not touched — a controlled filter never does.
  Removing an axis in the
  bar resets its chosen values to "match everything" and fires `onFilterChange`
  before `onAxesChange`; an axis the taxonomy does not declare renders as a
  header with its remove control and filters nothing. Derived containment
  edges are `in:<id>` (numbered on a collision), not the host's objects, and
  reach `highlight`, `collapse` and `onEdgeHover`.
  An error diagnostic drops the edge, or the later node of a duplicated id,
  or clears the `parentId`, it names. The pane's theme observer watches every
  `data-theme` in the document unless `systemTheme` is given.
- **Keyboard.** `keyboard` scopes the shortcuts: `'pane'` (the default — the
  root handles the keys that reach it, so a page keeps Tab and Space for its
  own controls), `'global'` (the window — a page that is the pane, or a tab
  shell's active tab) or `'none'` (a hidden tab). The root is focusable under
  `'pane'` and `'global'` alike. The keys are
  [SPEC § Keyboard](SPEC.md#keyboard).

## Lifecycle

When each output fires. Every node handed out is the host's own object.

| Output | Fires | On mount |
|---|---|---|
| `onSelectionChange(nodes)` | a selection the user makes — a click, a lasso, Enter, Escape, a search pick, a focus landing, the handle — in the order selected; with the view keeping the selection, also when selected nodes leave the graph; never for `selectedIds` | when `defaultSelectedIds` names a node the graph lacks, or a `focus` given at mount lands |
| `onFocusResult(request, shown)` | once per `focus` request: when it lands, or at once when no filter can show its node; never for one withdrawn | for a `focus` given at mount |
| `onFilterChange(next, touched, focus?)` | the bar, `updateFilter`, a focus's widening, and the view's own re-seed on a new graph | when a `focus` given at mount must widen |
| `onLocksChange(next)` | a lock toggled | no |
| `onAxesChange(next)` | an axis added or removed in the bar | no |
| `onColoringChange(next)` | the colour panel | no |
| `onSearchChange(next)` | the search opened, typed in or closed | no |
| `onThemeChange(next)` | the theme button | no |
| `onThemeResolved(theme)` | the resolved theme changing — for the host's own chrome; a host that writes it as an ancestor's `data-theme` passes `systemTheme` too, so `'system'` follows the host and not the pane's echo | yes |
| `onTuningChange(next)` | the control panel, a preset, and the view's retune for a new graph or taxonomy | when the tuning it opens with does not fit the first graph, so the host learns the tuning in effect |
| `onPlayheadChange(next)` | the scrubber's seek, play and reset | no |
| `onDiagnostics(diagnostics)` | the defects recomputed — a new graph, taxonomy, colouring, forces' tuning, `presets`, `selectedIds` or `playbackSpeed` — an empty list included | yes |
| `onHover(node \| null)` | the pointer reaching a node; null 150 ms after it leaves, so a tooltip can be reached | no |
| `onEdgeHover(edge \| null)` | the pointer on an edge while on no node, a graduated edge handed as the host's edge it stands for; null 150 ms after | no |
| `onCallHover(call \| null)` | the pointer on a call's comet, crossing or waiting, while on no node; null when it leaves | no |
| `onCallClick(call)` | a click on a call's comet | no |
| `onNodeActivate(node)` | a double-click on a node | no |
| `onSettled(positions)` | the simulation coming to rest on its own, not on a pause | once the opening layout rests: the first frame, when `defaultPositions` covers every node |

| Handle method | Fires |
|---|---|
| `focusNode(id)` | `onFilterChange` when it widens, then `onSelectionChange` once the node shows; its answer, not `onFocusResult`, says whether it can |
| `select(id \| null)` | `onSelectionChange` when the selection changes |
| `fit()`, `getPositions()` | nothing |
| `setPositions(positions)` | `onSettled` once the layout rests again |
| `updateFilter(fn)` | `onFilterChange` when `fn` changes the filter |

## Two views sharing a bar

A host with a second view gives both views one state through `useLinkedViews`
and renders `FilterBar` in the view that is not a `GraphView`. The hook owns
each view's filter, locks and axes, the view shown and the search they share,
hands each view its props, reconciles on a switch, records the locks a focus
overrode so the bar flashes them, and asks the graph view to frame a node
a focus names:

```tsx
import React from 'react'
import { FilterBar, GraphView, passesChosen, useLinkedViews } from '@jmbarzee/force-graph'
import type { Graph, Taxonomy } from '@jmbarzee/force-graph'

export function TwoViews({ taxonomy, graph }: { taxonomy: Taxonomy; graph: Graph }) {
  const linked = useLinkedViews({ taxonomy, views: ['list', 'graph'], graph: { list: graph, graph } })
  const list = linked.of('list')
  const shown = graph.nodes.filter(node => passesChosen({ filter: list.filter, taxonomy, axes: list.axes, node }))
  // `linked.focus` switches to the view, widens its filter to show the node
  // and, for the graph view, asks it to frame and select the node.
  return linked.active === 'graph'
    ? <GraphView graph={graph} taxonomy={taxonomy} {...linked.of('graph')} nodeAction={{ label: 'Show in list', onSelect: node => linked.focus('list', node) }} />
    : (
      <div>
        <FilterBar taxonomy={taxonomy} graph={graph} {...list} records={graph.nodes} matches={(n, query) => n.name.includes(query)} />
        <ul>{shown.map(n => <li key={n.id} onDoubleClick={() => linked.focus('graph', n)}>{n.name}</li>)}</ul>
      </div>
    )
}
```

`linked.of(view)` is the view's `filter`, `locks`, `axes`, their callbacks,
`overriddenLocks`, the shared `search` with its callback, the `labels` the hook
was given, and the `focus` the
last `linked.focus` asked of it with `onFocusResult` (a `FilterBar` ignores
those two); it throws for a view the hook was not given (`views` is read
once). `linked.active` is the view shown.
`linked.switchTo(to, transition?)` switches from the active view and makes
`to` active, reconciling as [SPEC § Linked views](SPEC.md#linked-views) says
(a manual switch is the default). `linked.focus(view, target)` is the focus
switch and the request in one, for a node or a `FocusTarget` — the values a
record of the host's names, which `matchesFocus(record, target)` finds.
`linked.updateFilter(view, fn)` rewrites one view's filter and
`linked.updateFilters(fn)` every view's (a stale value pruned when the data
changes — `reseedFilter` is the rule the hook itself applies to a view when
its `graph` changes, on the axes the user has not touched); `linked.state`,
`linked.active` and `linked.search` are everything,
for a host that persists them. The bar carries its own theme and scheme
(`theme`, default `'system'`; `systemTheme` says what that means), so it needs
no wrapper; give it the `graph` (or the `available` leaves per axis —
`valuesOn(records, axis)` reads the raw values off any subjects carrying
`values`; a host maps a value naming a sub-group, and a missing one, to
`OTHER`, and lists `OTHER` to offer the catch-all's chip) and, if the
host reads its own data, the `counts` (or `'faceted'`, with the `graph`).
Given every record the view holds as `records` and `matches(record, query)`,
the bar badges each chip with the search matches it hides and the search with
their "+N"; a host whose visible set is not `passesChosen`'s passes its
`hiddenMatchesOf` result as `hiddenMatches` instead. A shown bar binds `/` to
its search while focus is not in an editable field; a host that binds its own
passes `searchInputRef`. The lock toggles appear only when `locks` is
controlled with its callback — `useLinkedViews` does — or `chrome.locks` asks.
The bar tracks the values that just turned on for its chip flash
(`RecentlyChanged`, a set per axis); a host with its own rule passes
`recentlyChanged`. `refreshFlash` flashes the bar each time the host bumps
it.

What the pane computes for its own bar is exported for the second view:
`passesChosen({ filter, taxonomy, axes, node })` decides visibility on the
axes the view shows (`valueOn(node, axis)` for a record that carries its
values under other names), `countsOn(nodes, axes, { taxonomy, filter })`
the badges, each node on its leaf (without `filter`, unfaceted; without the
third argument, on its raw value),
`hiddenMatchesOf({ nodes, filter, taxonomy, axes, visibleIds, matches })` the
search's hidden-match badges. `reconcileFilter({ destination, source, locks,
transition, taxonomy, axes })` is the switch the hook makes; `axes` are ids.
`chosenOn`, `withChosen`, `withLock` and `filterStatesEqual` are the filter
operations the bar itself uses;
`toggleValue` flips one value for a host's own control. A focus into the graph
is `focusNode(id)` or the `focus` prop.

## Theming

The pane resolves its theme from its own choice (Auto / Light / Dark) or, for
`'system'`, from `systemTheme` when the host gives it, else the nearest
ancestor's `data-theme` and then the OS — `useHostTheme(ref)` is that same
read, for a host's own chrome, and `themeChoiceOf(value)` reads a stored
choice back (`'system'` for anything else). A server render knows neither
ancestors nor OS, so a server-rendered pane paints light until it hydrates; a
host that wants no flash resolves the theme on the server (a cookie, say) and
passes `systemTheme`.

The pane and the bar mark the theme they resolved as `data-gv-theme` on their
own roots, and declare their tokens there, not on `:root`; the bar inside a
pane takes the pane's. Every rule in the
stylesheet sits in `@layer gv`, so a host's unlayered rule wins whatever its
specificity: a host restyles the pane by redeclaring a token on its root,
through the `className` it passes or an ancestor, and in one theme only by
naming its `data-gv-theme`:

```css
.my-pane { --gv-accent: #0f766e; }                          /* className="my-pane": both themes */
.host [data-gv-theme="dark"] { --gv-color-surface: #111; }  /* an ancestor: dark only */
```

| Token | Role | Light | Dark |
|---|---|---|---|
| `--gv-color-surface` | Panels, the bar, tooltips | `#ffffff` | `#252526` |
| `--gv-color-bg` | Canvas background | `#f8fafc` | `#1e1e1e` |
| `--gv-color-text` | Text | `#1e293b` | `#d4d4d4` |
| `--gv-color-text-muted` | Muted text | `#64748b` | `#9ca3af` |
| `--gv-color-border` | Borders | `#e2e8f0` | `#3c3c3c` |
| `--gv-accent` | Accent | `#8B7EC8` | `#A89BD8` |
| `--gv-focus-ring-color` | Focus ring | `#4A90D9` | `#6CB0F0` |
| `--gv-selection-ring-color` | Selected node's ring | `#ffffff` | `#ffffff` |
| `--gv-color-graph-label` | Node labels | `#334155` | `#cbd5e1` |
| `--gv-badge-fill` | Node badge fill | `#7C3AED` | `#7C3AED` |
| `--gv-badge-text` | Node badge text | `#ffffff` | `#ffffff` |
| `--gv-on-accent` | On the accent: the switch's knob | `#ffffff` | `#ffffff` |
| `--gv-color-attention` | An overridden lock, a search's hidden matches | `#F59E0B` | `#F59E0B` |
| `--gv-panel-shadow` | Panels' shadow | `0 2px 8px rgba(0, 0, 0, 0.1)` | `0 2px 8px rgba(0, 0, 0, 0.4)` |
| `--gv-bar-shadow` | The bar's shadow | `0 1px 4px rgba(0, 0, 0, 0.06)` | `0 1px 4px rgba(0, 0, 0, 0.3)` |
| `--gv-font-sans` | Sans font | `inherit` | `inherit` |
| `--gv-font-mono` | Mono font | `inherit` | `inherit` |
| `--gv-radius` | Corner radius | `6px` | `6px` |

Every colour the stylesheet draws is a token: `make check` refuses a hex,
`rgb()` or `hsl()` literal in it outside `tokens.css`. A brand applied to both
themes in a host's own CSS is [`examples/branded/`](examples/branded/).

The typed path produces the same variables: `createTheme({ light, dark })`
takes, per theme, the tokens to override, each by its role — the token
without `--gv-`, camel-cased (`--gv-focus-ring-color` → `focusRingColor`) —
and refuses an unknown role at compile time. `GraphView` and `FilterBar` take
its result as `tokens` and carry the resolved theme's inline on their roots,
where they win over a host's CSS override of the same token:

```tsx
const tokens = createTheme({ light: { accent: '#0f766e' }, dark: { colorSurface: '#111' } })
<GraphView graph={graph} tokens={tokens} />
```

A host's own chrome takes the same scope from `useScheme(taxonomy, { choice?,
systemTheme?, tokens?, view? })`: its `theme`, and `scopeProps` — `data-gv-theme`
and a `style` with the scheme's colours and `tokens` — to spread on the
chrome's root, which then reads the tokens above. Given as `view` the
`coloring` and `graph` the pane takes, the style carries the fill's keys too,
under the names the pane gives them. `system` resolves from
`systemTheme`, else `<html>`'s `data-theme`, else the OS, in a layout effect,
so a dark host's chrome never paints light:

```tsx
const { scopeProps } = useScheme(taxonomy, { choice, tokens, view: { coloring, graph } })
<aside {...scopeProps}>…</aside>
```

Every class is `gv-*`. Each style value's fill and border are published on
the pane under the name `taxonomy.colorVar(value)` answers — `--gv-node-` and
the value id in kebab case (a value id such as `teachingLab` →
`--gv-node-teaching-lab`), or a numbered name when the id kebab-cases to
nothing or to another value's — and `-border` for the border. Inside the
pane the fill's keys publish as `--gv-node-` and the key in kebab case,
numbered where two keys kebab-case alike (`c`, `c-2`) or one kebab-cases to
nothing, a key's colour winning over a style value it shares a name with.
Each style value's fill is published again under `--gv-style-` and the same
suffix, which no fill overwrites: the control panel's tokens wear it, so the
style colours never follow the fill. A
host's own chrome beside the pane reads both through `useScheme`, or
`schemeStylesheet(taxonomy, darkSelector?, view?)` mounted once (its dark
block under `[data-theme="dark"]`, or the host's own selector); without
`view`, the values' alone. Default
rest bands are laid in `BAND_FRAME` (world units: the hierarchy axis from
−300 to 400, x from 0 to 380); a band a host declares is read in the same
units.

## Collapse rules

A dependency edge whose end is hidden is **graduated**: re-pointed to the
nearest visible ancestor (`'ascend'`) or followed through the hidden node's own
edges (`'splice'`). Two graduated edges landing on one visible pair collapse to
one, the host's `collapse` hook choosing which original it stands for; an
original edge between two visible nodes stands for every projection landing
on its pair; two original edges between visible nodes never collapse, and
draw in lanes.

## Limits

The charge force is O(n²) over the visible nodes: a few hundred draw
smoothly, a few thousand do not (Barnes-Hut,
[#30](https://github.com/jmbarzee-tools/force-graph/issues/30)). The layout
controls bound their tokens by a ceiling
([SPEC § The control panel](SPEC.md#the-control-panel)).
What is not built is filed as an issue: animated reveals
([#8](https://github.com/jmbarzee-tools/force-graph/issues/8)).

`src/index.ts` names the whole surface.
