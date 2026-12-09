# force-graph — the view

What the pane shows and how it behaves for the person using it. The
[README](README.md) is the host's contract and names every prop and hook used
here; [DESIGN](DESIGN.md) holds the invariants and why. Examples are the
[course catalog](examples/course-catalog/).

The filter is the source of truth: search, hover, halos and glow work on what
is visible and never reveal a hidden node; a focus that must reveal one widens
the filter visibly.

## Layout

The layout is a force simulation: each tick the forces move the visible nodes,
the energy (alpha) cools, and ticking pauses below a threshold.

| Force | Acts on | Behaviour |
|---|---|---|
| Push | every pair of visible nodes | `F = charge / (d² + r²)^exp`, a charge and a core radius `r` per value of the style axis |
| Pull | every sprung edge | `F = α × stiffness × Δ^exp / d`, `Δ = d − length` (signed), a stiffness and a rest length per spring category; `glowCohesion` multiplies the stiffness of an edge whose ends share a glow value |
| Band | every node, on X and on Y | none inside its rest band; outside it, `strength × dᵉˣᵖ` back toward it |
| Center | every node | a pull to the origin, only while no band axis acts |

- **Push and pull key on the style axis**, one bucket per value, each
  starting from its value's declared physics. The spring categories are the
  declared edge types, and one untyped category per relation for an edge no
  type claims. Every edge drawn is sprung: a graduated edge acts on the pair
  it is drawn between, with the spring of the edge it stands for.
- **Two layout axes**, X and Y, each keyed on a node axis — every bucket rests
  in a band — or on a computed scalar, read across a span from where 0 rests to
  where 1 rests (built in: reach, degree, depth; the catalog adds credits and
  level). A strength of zero turns an axis off; a node with no value on it
  rests at its centre. So does a node whose scalar answer is refused (not
  finite, or outside [0, 1] once normalized), or every node when the scalar
  throws; the pane's diagnostics name each, never a throw to the host. A
  filter change moves no band.
- **Radial**, a switch in Y's body: Y's buckets become rings about the origin, the
  lowest innermost; X is ignored. Charge spreads a ring's nodes; nothing acts on angle.
- **Seeding.** A node starts inside its bands, low in its Y band and at its
  parent's X (in radial, on its ring near its parent's angle). A node with a
  kept position (`defaultPositions`, or the last graph's layout) starts there.
  A changed graph keeps the camera and the tuning. A first layout with every
  node's position given starts cool, at the threshold: a reload of what
  `onSettled` kept holds still.
- **Reheat.** A changed graph, a filter change, a force edit, a changed
  `glowCohesion`, a new glow while `glowCohesion` is not 1, and a dragged
  node each re-energise the layout, whatever positions it kept; there is no
  Reheat button. A node scaling edit only redraws.

## Which nodes are visible

A node is visible when it passes every filter axis shown, each by its own
`emptyMeans` and by the node's leaf there: a node with no value, or one
naming a sub-group, sits in the catch-all, which a choice shows or hides
like any other value. In the catalog, Show is an allow-list (no chip
on shows nothing) and Campus narrows (no chip on shows every campus;
faculties and departments carry no campus, so choosing a campus hides them
until "No campus" is on).

Edges follow the visible set ([README § Collapse rules](README.md#collapse-rules)):
a dependency edge with a hidden end graduates, and a containment edge skips
hidden tiers, attaching a visible child to its nearest visible ancestor —
with departments hidden, courses cluster round their faculty. A hidden
child's containment edge is dropped.

A filter that hides every node of a graph that has some says so, centred in
the canvas below the overlay: "No nodes match the filter." An empty graph
draws no line; it is the host's to explain.

## Revealing a bucket

Revealing a bucket opens its containers: each revealed node starts at its
nearest visible ancestor, snapped onto the edge of its own band (in radial, on
its own ring at the ancestor's angle), and the layout spreads it from there —
showing labs while courses are visible, each lab emerges from its course.
An axis that refits (`keepCamera` off, an allow-list's default) seeds this
way; one that keeps the camera reheats in place. The fades and force ramps
that would animate a reveal or a hide are
[#8](https://github.com/jmbarzee-tools/force-graph/issues/8).

## Viewport

| Input | Action |
|---|---|
| Scroll or pinch | Zoom about the pointer, 0.1× to 40×; the page behind never scrolls |
| Drag the background | Pan |
| Ctrl/Meta+drag the background | Lasso: add every node whose centre it encloses to the selection |
| Drag a node | Move it, held in place until release; the layout reheats around it |
| Click a node / the background | Select it alone / clear the selection |
| Ctrl/Meta+click a node | Add it to the selection, or remove it |
| Double-click a node | Frame it and its neighbors (`chrome.activateZoom`), and `onNodeActivate` |
| Double-click the background | Frame the visible set |

**Fit** (the button, `fit()`) frames every visible node. A layout that
follows a drawing of no node — the first, or a graph after an empty one — is
framed from its first drawn tick until it settles, or, if the pane or the
drawing holds it up past the settle, once when they allow; so is a
refitting filter change. A pan,
zoom, drag or newer frame lets go at once. Any other new graph keeps the
viewport, and a frame still holding carries on over the nodes it names that
the new graph draws.
Every frame lands in what the pane's chrome leaves clear, or, on an axis
where too little is left, across the whole pane.
Resizing the pane keeps
the world point at its centre fixed.

## The pane's chrome

The filter bar floats over the top of the canvas, which fills the pane behind
it: translucent, blurred and capped in height, its controls alone taking the
pointer, so zoomed content bleeds visibly under it. The bar is one row of chips
per axis shown, each with its lock and a `×` on hover that removes it; a `+`
adds a declared axis not shown; then the search. A sub-group is a box around
its name and its children's chips; the name turns them together, and the box
reads mixed while only some are on; a chip with a fill colour draws its icon on
a disc of that fill, in its glyph colour; Alt-click on a chip, or Alt+Enter or
Alt+Space focused on it, keeps only its values, and again brings every value
back; the catch-all's chip, "Other (n)", comes last. The host's
`findings` fill a slot at its bottom, and the bar can flash on a host's
refresh. The colour panel, or a host's `legend` in its place, anchors under
it at `--gv-toolbar-height`, at the left. The panel ends above the pane's foot: a
tab per tier, Fill, Ring and Glow, styled as the control panel's, each an axis
picker over a value tree that scrolls. A row is a caret on a sub-group, which
only shows or hides its children, collapsed at first, and an empty space on
a leaf; then a box, the value's swatch in its colour on the tier, carrying its icon in the glyph
colour, its label,
and its count of visible nodes, muted at 0. A leaf's box is on or off; a
sub-group's runs on, off, split (mixed), and under a sub-group on or off a
child's box rests. Off draws a value's nodes neutral and keeps them shown.

An axis whose chips overflow its row shows the row and a count of the rest;
the count opens it and **Less** closes it. Every axis starts closed, and which
are open is not remembered. A change to an axis's chosen values from outside the
bar — a focus, a view switch, the host — opens it, so the chips that turned on
are in view when they flash; so does the keyboard reaching a chip past the row.
A click in the bar leaves its axis as the user has it, and a re-seed — the pane
following new values on the axis as the host's graph arrives or changes —
leaves it as it is.

At the bottom, out of the bar's way:

- **bottom left** — `N nodes, M edges`, the visible and graduated set, moved
  aside while the shortcuts panel is open;
- **bottom centre** — Fit; the theme button, cycling Auto → Light → Dark
  ([README § Theming](README.md#theming) says how Auto resolves); Play / Pause;
  and the frame rate while the simulation runs;
- **bottom right** — the control panel.

Above the bottom centre sits the playback bar: the scrubber, then the host's
`playbackControls` in the bar's own type and spacing. The bar shows for a
valid `window` or for `playbackControls`; `chrome.scrubber: false` drops the
scrubber and keeps the bar, hugging the controls, while the host has content
in it. The bar grows to fit `playbackControls` beside the scrubber, and in a
narrow pane they wrap below it, so the seek track keeps a usable width (160 px
where the pane has room, less only when even a bare scrubber cannot fit). With
neither, no bar shows. A host's buttons in the bar take its button
look, which the host's own styles override.

`chrome` turns each part off. Every word the pane and its bar render is one
of `strings`, over the English `DEFAULT_STRINGS`; the control panel's
equations are notation, and stay.

## The control panel

Collapsed by default behind **Controls**, in a header that also holds the
**Presets** picker. The panel is as wide collapsed as open; in a pane
under 880px wide the collapsed panel shrinks to its header, clear of the bottom
buttons. Three tabs — **Push/Pull**, **Gravity**, **Misc** — a segmented
control, one shown at a time, in a body sized to the tallest so switching never
resizes the panel. A force tab shows its underlined sub-tabs, then its equation
in a card, then the controls for every term in it; hovering a symbol in the
equation lights the global slider it names. Every control is live.

**Presets** sit at the header's right, a dropdown styled as the axis dropdowns:
the library's `TUNING_PRESETS` (Balanced, Tight clusters, Spread out, Free
form, Rings), or a host's own through `presets` — beside them, in place of
them, or `[]` for no row. Choosing one carries every control to its values
over 400 ms, ease-out (at once under `prefers-reduced-motion`), the axes
and switches on the first frame; any other edit stops it. What a preset
leaves out returns to its default, except the node scale, kept unless it
names one. The dropdown shows the preset the tuning is, else `custom`. A
preset naming an axis or scalar the taxonomy lacks is listed disabled with
why, as an axis past the ceiling is, and said once on the console. A
preset naming a push axis is listed, the axis ignored with its overrides and
reported as `tuning-field-ignored`.

**A control offers what the visible set holds**: a push token per bucket a
visible node falls in, a pull token per spring category a sprung edge falls in,
a column per bucket on each layout axis. Hiding a chip removes its tokens and
keeps their tuning for when they return. A push or pull map, or a layout axis's
band plot, that the visible set leaves empty gives way to one line, "Nothing
visible on this axis — turn a chip on.", and a push or pull map's curves to
their `exp` slider; the equation and every slider stay. The axis dropdowns
alone measure the whole graph, so an axis's availability never flips with a
filter.

**The token ceiling is 24** columns. A layout axis dropdown shows an axis's
column count beside its name; an axis past the ceiling is listed disabled
with the count that disqualifies it. Switching axes starts from the declared
or typical physics on the new buckets. The layout axis dropdowns list the
style axis, then every declared axis, then the rest, each bucketed by the
leaves its nodes carry, declared leaves first in tree order. When the graph
changes, an axis bucketed by observed values is rebuilt and keeps the tuning
of the values that survive; an axis that vanishes or outgrows the ceiling
returns to the style axis, said once on the console. Push and pull keep the
tuning of the style values a new taxonomy keeps.

### Push/Pull

Each sub-tab is its equation, a 2D map and a curve:

- **Push map** — y is charge magnitude (0 to 1000), x is core radius (0 to
  100). One solid token per style value; dragging it sets both values. Tokens
  that coincide fan out on a small ring; a drag still writes the token's own
  value. The `push` and `coreRadiusMultiplier` sliders run along the axes they
  scale. Two or more shown leaves of one sub-group are joined by a faint line
  in tree order; its toggle under the map, after *Tune as one* and named by
  its label, collapses them to one ringed token at their centroid, named by
  its abbreviation, which moves every shown leaf alike, as far as all stay in
  range, and links no hover.
- **Push curve** — each value's falloff against distance, its core radius
  marked; the `exp` slider (0.5 to 1.0, default 0.7) beneath.
- **Pull map** — x is rest length, y is stiffness. One token per spring
  category some edge falls in, split into its two ends' colours, its outline
  dashed for containment and solid for dependency. The stiffness and length
  sliders run along the axes they scale.
- **Pull curve** — each spring's response around its rest length; the `exp`
  slider beneath.

A push or pull token, and a column on the style axis, wears its value's
`--gv-style-*` colour, which never follows the fill; the untyped spring
category is one neutral tone. A column on another axis the fill follows wears
its key's colour, or one neutral tone where its value has none; a column on
any other axis is one neutral tone. Hovering a token
brightens its curve and dims the rest, and the reverse.

### Gravity

Sub-tabs **X Axis** and **Y Axis**. Each force is off at a strength of 0, with no switch of its
own. Y's body carries the **Radial** switch beside its axis dropdown; it never
changes which body shows.

- **X Axis / Y Axis** — `F = strength × dᵉˣᵖ`, an axis dropdown (a node axis
  within the ceiling, or a scalar), a plot with one column per leaf the nodes
  carry (columns on Y, rows on X), declared leaves first in tree order, its
  rest band drawn as a stripe with two drag handles, the axis's strength
  slider, its response curve (normalised to the stronger axis) and its own `exp`
  slider (in radial, Y's shapes the ring pull). On a scalar axis the plot is a
  gradient whose two ends are the handles, and dragging them past each other
  flips the axis; until the user drags, the span follows the taxonomy. A
  scalar that declares settings (reach: *contrast*, its power) shows a
  **Settings** button after the dropdown. It opens, between the row and the
  plot, a slider per setting with a one-line description; the values are the
  axis's, saved in the tuning, and picking another value resets them and
  closes the section. 1 sits at the top of the Y plot and the right of the X
  plot. On any declared axis, two or more shown leaves of one sub-group stand
  side by side (stacked on X) on a faint backdrop under its label; its toggle
  under the plot, after *Tune as one*, collapses them to one column (on X, row)
  of their stripes, whose handles shift every min, or every max, alike, as far
  as none leaves the plot or inverts its band, and which links no hover. Each
  plot collapses on its own, and a collapse is never saved.

A body whose force does nothing — zero strength, X in radial — stays shown,
dimmed. Center gravity has no control.

### Misc

Each section is its equation, a curve and its sliders; as on a force tab,
hovering a symbol lights the slider it names.

- **Dynamics** — `friction` (velocity damping per tick), `cooling` (energy
  lost per tick), `threshold` (the energy below which ticking pauses). The
  curve plots α against ticks, from 1 down to `threshold`, marking the tick
  the simulation stops at.
- **Node scaling** — on-screen size is `r × size × clamp(zoom, shrink floor,
  grow cap)`, defaults 0.6, 0.4 and 1.65; lowering the grow cap makes nodes
  shrink sooner as the user zooms out. The curve plots that scale against
  zoom: flat below the shrink floor and above the grow cap.

## Force-field visualisation

While a control is hovered the canvas draws what it governs, between the edges
and the nodes, and drops it when the pointer leaves. There is no toggle.

| Hovered | Canvas |
|---|---|
| Push | Charge rings round every visible node, outlines only, in its style colour, where its force falls below fixed thresholds; a threshold a charge cannot reach draws no ring |
| a push token | That bucket's rings, the rest faded |
| Pull | Every edge coloured by tension: `--gv-tension-rest` near rest length, `--gv-tension-stretch` stretched, `--gv-tension-compress` compressed |
| a pull token | That category's edges only, in a tension-coloured casing under their own stroke |
| Gravity | While an axis acts, a stripe per band some node of the whole graph falls in, median-centred like the force (in radial, a ring per Y band); a scalar axis draws one gradient stripe, and a scalar Y in radial draws nothing |
| an axis-plot bucket | That bucket's stripe or ring, the rest faded; a bucket no visible node falls in dims nothing |
| Misc | Nothing |

## Search

A query matches, case-insensitively, the text `searchText` gives — the name
by default. Matching visible nodes stay at full opacity and the rest dim to
20%. A match a filter hides badges the chip hiding it, on the first axis shown that it fails, and the
search control carries the total (`+N`). The dropdown lists the visible
matches; picking one centres on it and selects it alone.

## Hover and selection

The active nodes — the hovered one, else every selected one — highlight the
union of their transitive chains over visible dependency edges, graduated ones included:
downstream by default, upstream while Shift is held. Containment is never
walked. The chain stays at full opacity, its edges and arrowheads reinforced;
everything else dims to 20% (50% while anything glows). `highlight` may widen or
replace the walk — a catalog department highlights the courses and labs it
contains and what they require.

A host's `dimmedNodes`/`dimmedEdges` dim to the same alpha, and neither the highlight nor the search lifts them, and a dimmed node stays hoverable and selectable.

The hover box, beside the node, holds:

1. the value's icon and the name;
2. the node's value on each axis, by label, in the taxonomy's axis order
   and joined by ` · `, leaving out the catch-all and the axis whose
   value the box already names beside the fill's swatch (`chrome.axisValues`;
   on by default);
3. the context line (`contextLine`; default the parent's name);
4. for a `children` value, its visible children counted per style value in
   the taxonomy's order (`1 Dp · 4 Co`);
5. the node's badges;
6. `copy N of M`, when more than one copy of it is visible;
7. its visible dependency degree (`→3 ←2`), when it has any and its
   `summaryKind` is not `none`;
8. `dependencies` or `dependents`, the walk's direction;
9. the host's `nodeAction` button.

The box stays open while the pointer travels onto it and over it, so its
button can be clicked.

With no node under the pointer, the drawn edge nearest it within 4 px,
containment included, is hovered: drawn last, at full opacity over any dim,
2 px wider, in its own colour and dash. Its box, where the pointer met the edge,
holds the original's ends (`source → target`, `↔` for an undirected type),
its type's tooltip, and the lines `edgeContextLine` answers. A hovered node
wins over an edge, through its grace period too.

Every selected node wears a ring. A graph that no longer holds some of the
view's own selection drops them.

## Copies

When a hovered or selected node has sister copies — nodes sharing its
`copyKey` — every visible one wears a halo in its own colour. A sister is not
added to the highlight: one off the chain dims with the rest, and the halo
marks it.
Hovering one listing of a cross-listed course (Biochemistry, CHEM 310 and
BIOL 310) halos every listing.

## Glow

The glow tier's axis glows behind everything else on the canvas, one glow per
value a node wears. Its members are the nodes whose walk down the tier stops
at it: an on sub-group holds its whole subtree, and a split one hands each
node to a child. An off value glows nothing, nor does an uncoloured
catch-all; with no glow tier, nothing glows. Each visible member gets a radial
halo in its value's colour that fuses with its neighbors' into one blob; an
edge glows when both ends wear one value. A value without a `color` takes a
small cycling palette's slot, settled in the axis's value order over the whole
graph: its own place, or the next slot no earlier undeclared value whose nodes
neighbour its own holds — so touching values differ in hue while the palette
has a slot free, and a filter recolours none. A value's `weight` (0..1) swells
its halo and corridor, up to double; hue and brightness stay. A focused value
— the one a hovered Glow row names, or the one holding a hovered or selected
node — brightens and swells. In the catalog the glow opens on the programme
axis.

## Appearance

- **Nodes.** A disc of the value's `size.r` in its fill and border for the
  resolved theme, its icon inside in the fill's `glyph` colour (white where it
  sets none) and its name below, in
  `--gv-color-graph-label`, semibold and slightly translucent. Names over 15
  characters show 12 and an ellipsis. Badges sit above the node. A `stack`
  node draws two fading copies of its body up and to its right, behind
  every edge. Nothing hovers or rings them. Its rings
  stack outward, 2 px apart, an absent one leaving no gap: the
  `coloring.ring` key's colour, dashed for a `dashed` node and in its fill
  when keyless; the copy halo; the selection; the focus. Size follows Node
  scaling.
- **Labels by density.** Below a zoom of 0.25 labels and icons hide, except
  the hovered and selected nodes'. Above it, a label is drawn only where it
  overlaps no label already placed and no node body, greedily in node order,
  so a settled layout does not flicker; the hovered and selected nodes always
  win.
- **Detail by zoom.** A node's rings draw at every zoom, and it stays
  hoverable and clickable at every zoom.
- **Edges.** Stroked by their resolved type (`EdgeType.stroke`), widened by
  `weight`, up to double — a graduated edge keeps the type and weight of the
  edge it stands for. Dependency edges carry an
  8 px arrowhead toward the dependency, at every zoom; containment is
  undirected. Parallel edges between one pair draw in lanes 7 px apart, 14 when any of them has traffic both ways (see Playback). A `markedEdges`
  edge gets a dashed band in the label ink behind its own stroke, so it keeps
  its type's colour and dash. A `label` draws as a chip at the edge's middle,
  from a scale of 0.6, staggered along the line on labelled parallel edges;
  it dims with its edge and draws under the comets. A comet is styled by its
  edge's resolved type (`EdgeType.comets`, forward and reverse: `color`,
  `size` as the head's base radius, `tail` as its greatest length), each field
  left out taking the type's stroke colour, 3 px and 60 px; an untyped edge
  takes those. A waiting call's mark takes the forward comet's colour. A `size` or `tail` not finite and
  positive is refused.

## Playback

The playhead never hides or restyles a node or an edge: the graph shows as
the filter says, and playback draws over it. A seek never rebuilds or
reheats the layout. A node's `span` is the stretch of the playback clock it
exists over, `from` to `until` both included; with no `until` it never ends.
Outside it the node is absent, which decides only where a call lands on
nothing (Outcomes, below). An invalid span is
`node-span-invalid`, and the node exists at every clock value.

- **Calls.** Calls play on the graph's `window`; with none, nothing plays.
  A call's comet leaves the caller as the playhead passes `calledAt`, and a
  reverse comet leaves the callee as it passes `endedAt`; each crosses in
  the fixed time every comet takes. Waiting and busy are states of the
  playhead, so a seek lands on them: from `calledAt` until `startedAt` (or,
  never started, until `endedAt`, or for good) the call's comet waits
  against the callee's rim, pulsing; from `startedAt` until `endedAt` the
  callee wears an open ring, three quarters round, in the label ink,
  pulsing. A call
  with no `endedAt` is never busy: a host that wants it busy to the window's
  end gives `endedAt` as the window's `until`. Equal clock values are
  simultaneous. A seek sends the comets of the last two times it passes;
  from the whole window or moving back, only those at the playhead.
- **Pause.** What playback draws runs on its own clock in real
  milliseconds: always where the pane shows no scrubber, and while the
  scrubber plays. A pause stops it at once, so every piece holds exactly
  where it is, a comet mid-edge included. A move of the playhead while not
  playing, a seek, a host's own step or play reaching the window's end,
  runs it on until every comet crossing has landed, then holds. A comet
  crosses in 0.8 s of it and leaves its edge an afterglow that fades over
  0.6 s once it lands; a waiting comet and a busy ring pulse on it. While
  the clock holds, every piece stays where it is, an afterglow or a
  shatter partway through its fade, and hover and click reach each. A
  seek, any move of the playhead but play's, starting play over from the
  whole window or the end among them, first clears every comet, afterglow,
  shatter and ripple. A move to `null`, the whole window, clears the
  layer, scrubber or not.
- **Two-way edges.** An edge has traffic both ways when any of its calls
  has an `endedAt`. On such an edge a forward comet and a waiting call run
  3 px to the right of the edge's direction and a reverse comet 3 px to its
  left, measured from the edge's own line, parallel-edge offset included. A
  reverse comet has a hollow head, a ring, and a tail half as long.
- **Which edges.** A call's `edgeId` names one of the host's edges; a
  derived containment edge takes no calls. A call plays on its edge while
  the edge is drawn as given: not where a filter or a collapse hides an
  end. It runs on containment and undirected edges too, since a call has
  its own direction. An edge with any call sends comets for its calls
  alone, never for its `series`; a graduated edge whose origin has calls
  sends neither.
- **Outcomes.** A call that ends badly bursts where it went wrong, then
  fades over 2 s of the layer's clock and leaves nothing. A call's
  `failed`, `timedOut` or `cancelled` shatters at its callee as the
  playhead passes its end: `endedAt`, else `startedAt`, else `calledAt`. A
  call lands on nothing at its callee when the callee is absent at `calledAt`: it
  ripples there at `calledAt`, whatever the host gave, and never waits,
  keeps the callee busy, or sends a result back. Its result lands on
  nothing at its caller when the caller, present at `calledAt`, is absent
  at `endedAt`: the host's `outcome`, if any, shatters at the callee as
  above, and it ripples at the caller at `endedAt`. Each sits where its
  edge meets the node's rim, or where the bodies meet on the line between
  the centres, drawn over the node, and starts as the comet carrying its
  call there lands, or at once where none does. Bursts at one end of one
  edge that start together fan out along the rim's tangent, a burst's
  width apart and centred on the edge's line, in the order their calls
  end, then by attempt, so hover and click reach each. A shatter
  draws in `--gv-diagnostic-error`: a flash, and shards ringing the
  outcome's glyph that fly out, turning, as it fades. A ripple draws in
  `--gv-diagnostic-warning`: a flash, and three rings spreading from the
  glyph. The glyph tells the outcomes apart: `failed` a cross, `timedOut`
  an hourglass, `cancelled` a bar, `unreceived` a slashed circle. Its
  first frame is the most legible, the flash whole and the shards just
  breaking, so one the layer holds as its comet lands reads at once. A
  seek clears them and sends those of the last two times it passes; at
  `null`, the whole window, none shows.
- **Pointer.** A waiting call's comet and a shatter or ripple are hit before the nodes,
  so they stay reachable at any zoom; a crossing comet after the nodes; all
  before any edge. Hover and click hand the host the call's record, and
  hovering a shatter or ripple names its outcome in a tooltip that follows it.
  Hover is tested again on each drawn frame, so it ends when its comet
  lands, its call ends, or a seek or filter takes it away.
- **Skipping.** A stretch is quiet while nothing the filter shows is in
  flight: no comet still crossing, no call waiting, no callee busy. It
  lasts until the next event: a call time, the start of a bucket any series
  counts in; with none, the window's end.
  During play only, a quiet stretch longer than a second at the clock's
  speed passes in about half a second of real time, whatever its length,
  and play is back at the clock's speed a quarter-second (at that speed)
  before the event. A seek never skips. While play skips, the scrubber
  shows a fast-forward glyph and "Skipping a quiet stretch" in a polite
  live region, and its time keeps moving.
- **Reduced motion.** No comet crosses, so no afterglow shows; a waiting
  call and a busy ring sit still. A shatter is a still flash and its
  glyph, a ripple a still flash, ring and glyph, each fading by opacity
  alone.
  Skipping still runs: it paces time and moves nothing.

## Linked views

A host with a second view links them through `useLinkedViews`
([README § Two views sharing a bar](README.md#two-views-sharing-a-bar)).

- **The search query** is shared by every view.
- **A switch reconciles.** A manual switch adopts the source view's chosen
  values on every axis the destination shows, except where the destination
  is locked. A focus widens the destination only as far as its target needs,
  by its leaf on each axis and each axis's `widens`, and overrides a lock
  for that switch alone; the bar flashes the overridden lock and the chips
  that turned on.
  There is no switch that copies one view's filter onto another past its
  locks.
- **`/`** opens the search of the bar on screen, unless focus is in a field
  the key types into.
- **A lock** holds one view's axis against manual switches. Unlocking resumes
  adoption from the next switch.
- **Focus into the graph** is `focusNode`
  ([README § The view](README.md#the-view)). Its frame of the node and its
  neighbors holds as the first layout's does; when a settled layout, a pan,
  zoom or drag lets it go, a ring round the node fades over 600 ms, and a
  newer frame lets it go without one.

## Keyboard

Where the keys listen is the `keyboard` prop. A key with a modifier (Ctrl,
Meta, Alt) is never the pane's, nor is a key typed into an input; a button
keeps its own keys, Escape aside.

| Key | Action |
|---|---|
| Tab / Shift+Tab | Move the focus ring to the next or previous visible node, while the pane itself has focus; past the last or before the first, leave the pane, which keeps the focus until a Tab comes back in at that end and starts over |
| Enter | Select the focused node alone |
| Escape | Close the shortcuts panel, else the search, else clear the selection, else give the pane's focus back |
| Arrows | Pan |
| `+` / `-` | Zoom about the centre |
| `F` | Fit |
| `/` | Open the search and focus it, while `chrome.search` offers it |
| Space | Play / Pause |
| `?` | Toggle the shortcuts panel, which also lists Shift+hover, Ctrl/Meta+click and the lasso, while `chrome.shortcuts` offers it |
| Shift (held) | Reverse the walk ([§ Hover and selection](#hover-and-selection)) |

Nodes are not DOM elements: the pane keeps a virtual focus over the canvas.
The root is focusable unless `keyboard` is `none`, a region named `Graph`
with its node and edge counts. The focus walks the visible nodes
depth-first by containment, each under its nearest visible ancestor,
siblings by name. It is held by id: a filter or a reload that stops drawing
the node moves it to its nearest drawn ancestor, else clears it. A polite
status region announces the focused node's name, its style value's label and
its context line, and the hover box follows the focus while the pane holds
it, as it follows the pointer.
