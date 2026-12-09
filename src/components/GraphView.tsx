// Graph View: a force-directed graph, filtered, highlighted and tuned.
// Wires together validation, simulation, viewport, rendering and interaction.

import React from 'react'
import './GraphView.css'
import { bucketsPassed, COMET_MS, departures, inFlight } from '../graph/comets'
import type { Comet } from '../graph/comets'
import { edgeOffsetsOf } from './graph-view/edgeOffsets'
import { busyAt, callKey, crossings, playableCalls, twoWayEdges, waitingAt } from '../graph/calls'
import { endMarksOf, landingOf, marksAt } from '../graph/outcomes'
import type { EndMark } from '../graph/outcomes'
import { bucketAt, intensityAt, nodesById, isContainment, peakOf, presentAt, seriesOf, spanOf, unitWeight, windowOf, withContainmentEdges } from '../graph/model'
import { quietUntil } from '../graph/quiet'
import type { Call, CallOutcome, Graph, GraphEdge, GraphNode } from '../graph/model'
import type { FilterState, AxisLocks } from '../filter/types'
import { axesOf, changedAxes, filterAxesOf, initialFilter, filterStatesEqual, hiddenMatchesOf, listEqual, locksEqual, passesAxes, reseedFilter, setsEqual } from '../filter/types'
import { reconcileFilter } from '../filter/reconcile'
import { NO_OVERRIDES } from '../filter/linked'
import type { LinkedViewState } from '../filter/linked'
import type { ForceParams, SimNode, Simulation } from '../graph/simulation'
import { bandOverlay, resolvePhysics } from '../graph/forces'
import { OTHER, countsOn, leavesOn } from '../graph/axis'
import type { AxisId, AxisLabels, AxisValue } from '../graph/axis'
import { fillOf, glowOf, ringOf, styleTier, tierTree, tiersEqual } from '../graph/coloring'
import type { Coloring, TierColoring } from '../graph/coloring'
import { ColorPanel } from './ColorPanel'
import type { ColorPanelProps } from './ColorPanel'
import { FillContext, useFill } from './graph-view/useFill'
import type { PresentSets } from './graph-view/present'
import { presentSetsOf, sprungOriginsOf } from './graph-view/present'
import type { EdgeStroke, Theme } from '../graph/scheme'
import { scopeStyle } from '../styles/tokens'
import type { ThemeTokens } from '../styles/tokens'
import { useResolvedTheme, THEME_CHOICES } from './graph-view/useTheme'
import type { ThemeChoice } from './graph-view/useTheme'
import { axisOptions, labelledParams, layoutAxisOptions, styleLabelFor } from '../graph/simulation'
import { copyGroups, copyKeyOf } from '../graph/model'
import type { NodeScaleParams } from '../graph/node-scale'
import { CONTAINMENT_STROKE, NEUTRAL_STROKE, defaultComets, played, weighted } from '../graph/shapes'
import { defaultTuningFor, tuningsEqual, makeTuning, openTuning } from '../graph/tuning-internal'
import type { Tuning } from '../graph/tuning'
import { TUNING_PRESETS, ignoredDiagnostics } from '../graph/presets'
import type { TuningPreset } from '../graph/presets'
import { usePresets } from './graph-view/usePresets'
import { TaxonomyContext, useTaxonomy } from './graph-view/useTaxonomy'
import type { ContextLine, Taxonomy } from '../graph/taxonomy'
import type { EdgeComets, EdgeTypeId } from '../graph/shapes'
import { engineOf } from '../graph/taxonomy'
import { worldToScreen } from '../graph/viewport'
import type { Viewport } from '../graph/viewport'
import { zoomAt } from '../graph/viewport'
import { GraphCanvas } from './GraphCanvas'
import type { CallHit, EdgeHover, MarkHit } from './GraphCanvas'
import { CanvasErrorBoundary } from './CanvasErrorBoundary'
import { StringsContext, stringsOf, useStrings } from './graph-view/strings'
import type { GraphViewStrings } from './graph-view/strings'
import { GraphControlPanel } from './GraphControlPanel'
import { Scrubber } from './Scrubber'
import { activeGlowsOf, boostGlowsFor, cohesionOf } from '../graph/glow'
import { FilterBar } from './FilterBar'
import type { SearchState } from './FilterBar'
export type { SearchState } from './FilterBar'
import { useRecentlyChanged } from './graph-view/useRecentlyChanged'
import { useViewport } from './graph-view/useViewport'
import { useHighlight } from './graph-view/useHighlight'
import { useSimulation } from './graph-view/useSimulation'
import { useVisibleGraph } from './graph-view/useVisibleGraph'
import { neighborhoodOf, visibleEdgesIn } from './graph-view/visibleGraph'
import { edgeLabelsOf } from './graph-view/edgeLabels'
import { useSimulationLoop } from './graph-view/useSimulationLoop'
import { useControllable, useControlledWarning, useLatest, useStable } from './graph-view/useControllable'
import { namesNode, sameFocusRequest } from './graph-view/focus'
import { tabOrder } from './graph-view/tabOrder'
import type { FocusRequest } from './graph-view/focus'
export type { FocusRequest } from './graph-view/focus'
import { useIsomorphicLayoutEffect } from './graph-view/useIsomorphicLayoutEffect'
import { useHoverGrace } from './graph-view/useHoverGrace'
import { reducedMotion } from './graph-view/motion'
import { coloringDiagnostics, filterDiagnostics, validateGraph, dropInvalid } from '../graph/validate'
import type { GraphDiagnostic } from '../graph/validate'

/** A node's position in the layout, in world units. */
export interface Position {
  /** Rightward. */
  x: number
  /** Downward. */
  y: number
}

/** The host's action for a node, offered in the hover box. */
export interface NodeAction {
  /** The button's text. */
  label: string
  /** Called with the host's node when the user picks the action. */
  onSelect: (node: GraphNode) => void
}

/** Which parts of the pane's own chrome are offered; every part is on by default. */
export interface GraphViewChrome {
  /** The search control in the bar. */
  search?: boolean
  /** The lock toggle on each axis. Default: only when the host controls `locks` with `onLocksChange` — a one-view host has nothing to lock against, and a value without its callback is read-only. */
  locks?: boolean
  /** The Fit / Play cluster and the node count. */
  transport?: boolean
  /** The pane's own list of the graph's defects under the bar. */
  diagnostics?: boolean
  /** The shortcuts panel and the `?` key that opens it. */
  shortcuts?: boolean
  /** The control panel (the forces, the node scale). */
  controls?: boolean
  /** The colour panel. */
  coloring?: boolean
  /** The Auto / Light / Dark button, whatever `transport` says. */
  themeToggle?: boolean
  /** The "dependencies / dependents" line in the hover box. */
  directionLine?: boolean
  /** The hover box's line of the node's value on each axis, less the catch-all and any axis the fill row names. */
  axisValues?: boolean
  /** Centre and zoom to a node's neighbours on double-click. */
  activateZoom?: boolean
  /** The scrubber that plays the graph's `window` back, shown only when the graph declares a valid one. */
  scrubber?: boolean
}

/**
 * What a host may ask of a mounted view. `focusNode` is the whole focus
 * recipe in one call: widen the filter just enough on the axes shown
 * (overriding a lock, which flashes), frame the node with its neighbors until
 * the layout settles, select it, and flash it. While the pane shows its error
 * fallback, the ref is `null`.
 */
export interface GraphViewHandle {
  /** Reveal, frame and select a node by id. False when the id is not in the graph or the filter cannot be widened to show it; a widening frames and selects once the filter shows the node. */
  focusNode(id: string): boolean
  /** Select a node, or clear the selection with null. An id the graph does not hold is ignored. */
  select(id: string | null): void
  /** Frame the visible nodes. */
  fit(): void
  /** Every node's position, by id — a layout the host may keep and hand back as `defaultPositions`. */
  getPositions(): Map<string, Position>
  /** Move nodes to the given positions — all but one the user is dragging, which stays under the pointer — and let the layout settle around them. */
  setPositions(positions: ReadonlyMap<string, Position>): void
  /** Rewrite the filter from its current value: the axes `fn` changes count as the user's, a later graph re-seeds the rest, and `onFilterChange` reports the write. */
  updateFilter(fn: (filter: FilterState) => FilterState): void
}

/**
 * The view's inputs. Only `graph` is required, with a taxonomy from either the
 * `taxonomy` prop or an `TaxonomyContext.Provider` above. Every piece of state
 * follows the React convention: pass the value and its callback to control it,
 * or neither and the view keeps it; a callback alone still reports changes.
 */
export interface GraphViewProps {
  /** The graph, built by the host from whatever it reads. Keep one object until its nodes or edges change. */
  graph: Graph
  /** The taxonomy, when not supplied through `TaxonomyContext`. */
  taxonomy?: Taxonomy
  /** Names for values, per axis, ahead of the taxonomy's, on the chips, the controls and the search results. Keep one object until a name changes. */
  labels?: AxisLabels
  /**
   * Where the pane's shortcuts listen. `pane` (the default): the root is
   * focusable and handles the keys that reach it, so a host page keeps Tab
   * and Space for its own controls. `global`: the window — for a host whose
   * whole page is this pane, or a tab shell's active tab. `none`: no
   * shortcuts — a tab shell's hidden tab.
   */
  keyboard?: 'pane' | 'global' | 'none'
  /** Where nodes start, by id — a layout the host kept (`getPositions`). Read whenever the simulation is built; a node the live layout already holds keeps its place. One covering every node opens at rest, unsettled: hand back what `onSettled` kept, or call `setPositions` to settle from rough positions. */
  defaultPositions?: ReadonlyMap<string, Position>
  /** Chip badge counts per axis and value — the host's reading of its own data. Absent, the graph's entity counts (the copies of one `copyKey` once); `faceted`, those counts under the other axes' choices. */
  counts?: ReadonlyMap<AxisId, ReadonlyMap<AxisValue, number>> | 'faceted'
  /** The host's findings bars, rendered under the filter chips. */
  findings?: React.ReactNode
  /** A multiplier on the stiffness of every edge whose two ends share a glow value, so its nodes drift together. Default 1, off. */
  glowCohesion?: number
  /** The host's colour panel in place of the view's, rendered inside the pane — which sets `--gv-toolbar-height` on its root so a panel can anchor under the bar, and frames clear of it — and handed what the view's takes. */
  legend?: (panel: ColorPanelProps) => React.ReactNode
  /** Where each tier's colours come from. Controlled while defined; absent, the view keeps `defaultColoring`, else `{}`. */
  coloring?: Coloring
  /** Every change to the colouring. */
  onColoringChange?: (next: Coloring) => void
  /** Where the view's own colouring starts when the host does not control it. Read once. */
  defaultColoring?: Coloring
  /** Edges to mark, by id, with a dashed band behind their stroke; a graduated edge is marked when the edge it stands for is. */
  markedEdges?: ReadonlySet<string>
  /** Nodes to draw at the dim alpha, by id. */
  dimmedNodes?: ReadonlySet<string>
  /** Edges to draw at the dim alpha, by id; a graduated edge is dimmed when the edge it stands for is. */
  dimmedEdges?: ReadonlySet<string>
  /** The host's action for a node, offered in the hover box: one for every node, or the host's answer per node (null for none). */
  nodeAction?: NodeAction | ((node: GraphNode) => NodeAction | null)
  /** Which parts of the pane's chrome are offered. Default: everything, the lock toggles only when `locks` is controlled with its callback. */
  chrome?: GraphViewChrome
  /** The pane's and its bar's words, over `DEFAULT_STRINGS`. */
  strings?: Partial<GraphViewStrings>
  /**
   * The selected nodes, when the host controls the selection: the view shows
   * these and nothing else while it is defined, the empty set none. Compared
   * by value, so a set rebuilt each render is no change. A selection the user
   * makes arrives through `onSelectionChange`; the host answers by setting
   * this, or does not. An id the graph does not hold is ignored until a graph
   * holds it, and reported as `selected-node-missing`. Absent, the view keeps
   * the selection itself.
   */
  selectedIds?: ReadonlySet<string>
  /** Where the view's own selection starts when the host does not control it. Read once; an id the graph does not hold is dropped and reported as `selected-node-missing`. */
  defaultSelectedIds?: ReadonlySet<string>
  /**
   * A request to reveal, frame and select a node — the declarative form of
   * the handle's `focusNode`. Compared by value: a new `id` or `key` is a new
   * request. It waits until its node is in the graph, and then, when the
   * filter must widen, until the next filter shows or hides it; then
   * `onFocusResult` reports which. Null, a newer request, or one
   * without an `id` (a `useLinkedViews` focus by values) withdraws a waiting
   * one, unreported.
   */
  focus?: Partial<FocusRequest> | null
  /** A focus request's outcome: whether the node ended visible — false at once when no filter can show it. A withdrawn request is not reported. */
  onFocusResult?: (request: FocusRequest, shown: boolean) => void
  /** Added to the root's class list; the root keeps its own. */
  className?: string
  /** Merged onto the root's style after the scheme's variables, so a key here wins over theirs. */
  style?: React.CSSProperties

  /**
   * The choice per axis. Controlled while defined: the view shows it and
   * never rewrites it — a host that controls the filter re-seeds it for a
   * new graph itself (`reseedFilter`). Absent, the view keeps the filter:
   * `defaultFilter`, or `initialFilter(taxonomy, graph)`, re-seeded from
   * each new graph on every axis the user has not touched.
   */
  filter?: FilterState
  /**
   * Every change to the filter — the user's and, when the view keeps the
   * filter itself, its own re-seed on a graph change. `touched` names the
   * axes the user changed, in the bar or through `updateFilter`; a write of the view's own (its re-seed,
   * a focus's widening) names none — so a host that controls the filter can
   * keep the set `reseedFilter` takes. A focus's widening passes the request
   * it answers as `focus` (`{ id }` from the handle); the focus lands once
   * the filter the host passes back shows its node.
   */
  onFilterChange?: (next: FilterState, touched: readonly AxisId[], focus?: FocusRequest) => void
  /**
   * Where the view's own filter starts when the host does not control it —
   * a start that depends on the host's state, which an axis filter's
   * `initialChosen` cannot see. Read once; it counts as the user's on
   * every axis where it differs from `initialFilter(taxonomy, graph)`, and a
   * later graph re-seeds the rest.
   */
  defaultFilter?: FilterState
  /** Which axes are locked against a cross-view adoption. Default: `defaultLocks`, else none. Controlling it with `onLocksChange` shows the lock toggles. */
  locks?: AxisLocks
  /** Every change to the locks. */
  onLocksChange?: (next: AxisLocks) => void
  /** Where the view's own locks start when the host does not control them. Read once. */
  defaultLocks?: AxisLocks
  /** The locks a host-side focus into this view overrode (`useLinkedViews`'s `switchTo`); flashed once per key, as the view's own are. */
  overriddenLocks?: LinkedViewState['overriddenLocks']
  /** The axes shown, in order. Default: `defaultAxes`, else every declared filter axis. Editable in the bar unless controlled without a callback. */
  axes?: readonly AxisId[]
  /** Every change to the axes shown. */
  onAxesChange?: (next: readonly AxisId[]) => void
  /** Where the view's own axes start when the host does not control them. Read once. */
  defaultAxes?: readonly AxisId[]
  /** The search control. Default: `defaultSearch`, else closed and empty. */
  search?: SearchState
  /** Every change to the search. */
  onSearchChange?: (next: SearchState) => void
  /** Where the view's own search starts when the host does not control it. Read once. */
  defaultSearch?: SearchState
  /** The pane's theme choice. Default: `defaultTheme`, else `system`. */
  theme?: ThemeChoice
  /** Every change to the theme choice. */
  onThemeChange?: (next: ThemeChoice) => void
  /** Where the view's own theme choice starts when the host does not control it. Read once. */
  defaultTheme?: ThemeChoice
  /** What `system` resolves to, for a host that knows its own theme. Given, the pane reads no ancestor's `data-theme` and no OS preference for it. */
  systemTheme?: Theme
  /** Per theme, the tokens `createTheme` overrides on the pane's root. */
  tokens?: ThemeTokens
  /**
   * The tuning — the forces and the node scale, as the user set them.
   * Controlled while defined: the view reads it, retunes it for the graph and
   * taxonomy it faces (a tuning on an axis the graph no longer carries
   * returns to the style axis, reported through `onTuningChange`), and
   * otherwise never writes it. Absent, the view keeps the tuning:
   * `defaultTuning`, else the taxonomy's defaults.
   */
  tuning?: Tuning
  /** Every change to the tuning — the user's in the control panel and the view's retune for the graph and taxonomy it faces. A tuning the first graph does not fit is retuned on mount, so the host learns the tuning in effect. */
  onTuningChange?: (next: Tuning) => void
  /** Where the view's own tuning starts when the host does not control it — `createTuning`'s or `tuningFromJSON`'s answer, say. Read once. */
  defaultTuning?: Tuning
  /**
   * The named tunings the control panel offers. Default `TUNING_PRESETS`;
   * `[...TUNING_PRESETS, mine]` adds a host's, `[mine]` replaces them, `[]`
   * hides the row. A preset naming an axis or scalar the taxonomy lacks is
   * listed disabled with why, and said once on the console.
   */
  presets?: readonly TuningPreset[]
  /**
   * Where in the graph's `window` the edges are drawn: a clock value,
   * clamped to `[since, until]`, at which each edge with a `series` strokes
   * its count there. Null, the whole window: every edge draws its static
   * `weight`. Default: `defaultPlayhead`, else null.
   */
  playhead?: number | null
  /** Every change to the playhead — the scrubber's seek, play and reset. */
  onPlayheadChange?: (next: number | null) => void
  /** Where the view's own playhead starts when the host does not control it. Read once. */
  defaultPlayhead?: number | null
  /** The scrubber's label for a clock value. Absent, the number. */
  playheadLabel?: (at: number) => string
  /** How fast play advances, in clock units per real second: finite and positive. Absent, the window's span over 10 s. */
  playbackSpeed?: number
  /** The host's own controls, drawn in the playback bar beside the scrubber. */
  playbackControls?: React.ReactNode

  /**
   * The selection the user made — a click, a lasso, Enter, Escape, a search
   * pick, a focus landing, the handle — as the host's own nodes in the order
   * they were selected, empty when they cleared it. Not called for a change
   * the host made through `selectedIds`. When the view keeps the selection
   * itself, also when selected nodes leave the graph, with those that remain.
   */
  onSelectionChange?: (nodes: readonly GraphNode[]) => void
  /** The graph's diagnostics, whenever they are recomputed — the first graph's included, and an empty list is a call. */
  onDiagnostics?: (diagnostics: readonly GraphDiagnostic[]) => void
  /** A node double-clicked. */
  onNodeActivate?: (node: GraphNode) => void
  /** The node under the pointer, or null. */
  onHover?: (node: GraphNode | null) => void
  /** The edge under the pointer while no node is, or null: the host's edge, the one a graduated edge stands for, or a derived containment edge. */
  onEdgeHover?: (edge: GraphEdge | null) => void
  /** The call whose comet, crossing or waiting, or mark is under the pointer while no node is, or null: the host's record. Null fires at once, without the grace node and edge hover have. */
  onCallHover?: (call: Call | null) => void
  /** A click on a call's comet, crossing or waiting, or mark: the host's record. */
  onCallClick?: (call: Call) => void
  /** The theme the pane resolved to draw in — the choice, or the host's for `system`. */
  onThemeResolved?: (theme: Theme) => void
  /** Every node's position, by id, each time the simulation comes to rest on its own — not when the user pauses it: a layout to keep and hand back as `defaultPositions`. */
  onSettled?: (positions: ReadonlyMap<string, Position>) => void
}

const NO_IDS: ReadonlySet<string> = new Set()
const NO_CALLS: readonly Call[] = []
const NO_MARKS: readonly EndMark[] = []
const OUTCOME_STRINGS = { failed: 'callFailed', timedOut: 'callTimedOut', cancelled: 'callCancelled', unreceived: 'callUnreceived' } as const satisfies Record<CallOutcome, keyof GraphViewStrings>

/** The ids of `selection` the graph holds, in order: `selection` itself when it holds them all. */
function heldBy(selection: ReadonlySet<string>, hostIndex: ReadonlyMap<string, GraphNode>): ReadonlySet<string> {
  const held = [...selection].filter(id => hostIndex.has(id))
  return held.length === selection.size ? selection : new Set(held)
}

function unheldBy(selection: ReadonlySet<string>, hostIndex: ReadonlyMap<string, GraphNode>): ReadonlySet<string> {
  return new Set([...selection].filter(id => !hostIndex.has(id)))
}

const isSpeed = (n: number) => Number.isFinite(n) && n > 0

function speedInvalid(speed: number): GraphDiagnostic {
  return { severity: 'warning', code: 'playback-speed-invalid', message: `the playback speed ${speed} is not one: it needs a finite number of clock units per second above 0; play uses the default` }
}

function selectedMissing(id: string): GraphDiagnostic {
  return { severity: 'warning', code: 'selected-node-missing', nodeId: id, message: `selected node ${JSON.stringify(id)} is not in the graph; it is not selected` }
}

/**
 * The graph view: the host's `Graph`, laid out by forces, filtered by the
 * bar, highlighted on hover and selection, tuned by the control panel and
 * drawn on a canvas. Only `graph` and a taxonomy are required; every piece
 * of state is controlled by the host or kept by the view.
 */
export const GraphView = React.forwardRef<GraphViewHandle, GraphViewProps>(function GraphView(props, ref) {
  return (
    <CanvasErrorBoundary failed={stringsOf(props.strings).paneFailed}>
      <GraphViewBody {...props} ref={ref} />
    </CanvasErrorBoundary>
  )
})

const GraphViewBody = React.forwardRef<GraphViewHandle, GraphViewProps>(function GraphViewBody({
  graph: hostGraph,
  taxonomy: taxonomyProp,
  labels,
  keyboard = 'pane',
  defaultPositions,
  counts: hostCounts,
  findings,
  glowCohesion = 1,
  legend,
  coloring: coloringProp, onColoringChange, defaultColoring,
  markedEdges,
  dimmedNodes = NO_IDS,
  dimmedEdges,
  nodeAction,
  chrome,
  strings,
  selectedIds, defaultSelectedIds = NO_IDS,
  focus,
  onFocusResult,
  className,
  style,
  filter: filterProp, onFilterChange, defaultFilter: defaultFilterProp,
  locks: locksProp, onLocksChange, defaultLocks, overriddenLocks: hostOverridden,
  axes: hostAxes, onAxesChange, defaultAxes,
  search: searchProp, onSearchChange, defaultSearch,
  theme: themeProp, onThemeChange, defaultTheme, systemTheme, tokens,
  tuning: tuningProp, onTuningChange, defaultTuning, presets = TUNING_PRESETS,
  playhead: playheadProp, onPlayheadChange, defaultPlayhead, playheadLabel, playbackSpeed, playbackControls,
  onSelectionChange, onNodeActivate, onHover, onEdgeHover, onCallHover, onCallClick, onThemeResolved, onDiagnostics, onSettled,
}: GraphViewProps, ref) {
  // The taxonomy: the prop, or the context. Neither is a wiring bug a
  // default would hide, so it is said here, once, before any hook.
  const fromContext = React.useContext(TaxonomyContext)
  const taxonomy = taxonomyProp ?? fromContext
  if (!taxonomy) {
    throw new Error('GraphView has no taxonomy: pass `taxonomy`, or mount it inside <TaxonomyContext.Provider value={…}>.')
  }
  // The host's nodes by id, for every output that hands a node back and for
  // the requests that name one.
  const hostIndex = React.useMemo(() => nodesById(hostGraph.nodes), [hostGraph])
  // State the host may control or leave to the view: the filter, the locks,
  // the axes shown, the search control, the theme choice. The first three
  // are compared by content, so a host that rebuilds one each render is not
  // read as a change.
  // The filter's writes go through `writeFilter`, which tells the host which
  // axes the user touched (the view's own writes touch none), and shadows
  // `filterRef` so a write that follows another in one commit — the re-seed
  // below, then a focus landing on the node that just arrived — builds on
  // the earlier result rather than the render's value.
  const [rawFilter, setFilterState] = useControllable(filterProp, undefined, () => defaultFilterProp ?? initialFilter(taxonomy, hostGraph), 'filter')
  const filter = useStable(rawFilter, filterStatesEqual)
  const filterRef = useLatest(filter)
  const onFilterChangeRef = useLatest(onFilterChange)
  // Whether a write reaches anyone: the view's own state, or a host that
  // listens. A controlled filter without a callback is read-only.
  const filterWritable = filterProp === undefined || onFilterChange !== undefined
  const writeFilter = React.useCallback((next: FilterState, touched: readonly AxisId[], focus?: FocusRequest) => {
    filterRef.current = next
    setFilterState(next)
    onFilterChangeRef.current?.(next, touched, focus)
  }, [filterRef, setFilterState, onFilterChangeRef])
  // The axes the user has touched — in the bar, through the handle's
  // `updateFilter`, or where `defaultFilter` differs from the opening filter.
  // State, not an inference: a choice that happens to equal a graph's
  // opening one is not thereby untouched. A later graph re-seeds the rest.
  const [touchedAxes] = React.useState(() => new Set(defaultFilterProp ? changedAxes(initialFilter(taxonomy, hostGraph), defaultFilterProp) : []))
  const userWriteFilter = React.useCallback((next: FilterState, touched: readonly AxisId[]) => {
    for (const axis of touched) touchedAxes.add(axis)
    writeFilter(next, touched)
  }, [writeFilter, touchedAxes])
  // A graph that changes while the view keeps the filter itself re-seeds
  // every axis the user has not touched: a host that mounts empty while its
  // data loads is not left blank, and a value first seen later is not born
  // hidden. The user's choices stand; a host that controls the filter
  // owns it, and the view never rewrites it.
  const seededFromRef = React.useRef(hostGraph)
  React.useEffect(() => {
    if (seededFromRef.current === hostGraph) return
    seededFromRef.current = hostGraph
    if (filterProp !== undefined) return
    const next = reseedFilter(filter, taxonomy, hostGraph, touchedAxes)
    if (next !== filter) writeFilter(next, [])
  }, [hostGraph]) // eslint-disable-line react-hooks/exhaustive-deps
  const [rawLocks, setLocks] = useControllable(locksProp, onLocksChange, () => defaultLocks ?? new Map<string, boolean>(), 'locks')
  const locks = useStable(rawLocks, locksEqual)
  const [rawAxes, setAxes] = useControllable(hostAxes, onAxesChange, () => defaultAxes ?? filterAxesOf(taxonomy).map(a => a.id), 'axes')
  const axes = useStable(rawAxes, listEqual)
  const axesEditable = hostAxes === undefined || onAxesChange !== undefined
  const s = React.useMemo(() => stringsOf(strings), [strings])
  // The pane binds `/` itself, not its bar.
  const barStrings = React.useMemo(() => ({ ...s, searchTitle: () => s.searchTitle(keyboard === 'none' ? null : '/') }), [s, keyboard])
  const [search, setSearch] = useControllable(searchProp, onSearchChange, () => defaultSearch ?? { query: '', active: false }, 'search')
  const [themeChoice, setThemeChoice] = useControllable(themeProp, onThemeChange, () => defaultTheme ?? 'system', 'theme')
  const [rawPlayhead, setPlayhead] = useControllable(playheadProp, onPlayheadChange, () => defaultPlayhead ?? null, 'playhead')
  const searchQuery = search.query
  const searchActive = search.active
  // The axes this view filters on are those shown, in order: an axis the host
  // declared but this view does not show is not filtering here.
  const filterAxes = React.useMemo(() => filterAxesOf(taxonomy, axes), [axes, taxonomy])
  const show = {
    search: chrome?.search ?? true,
    locks: chrome?.locks ?? (locksProp !== undefined && onLocksChange !== undefined),
    transport: chrome?.transport ?? true,
    diagnostics: chrome?.diagnostics ?? true,
    shortcuts: chrome?.shortcuts ?? true,
    directionLine: chrome?.directionLine ?? true,
    axisValues: chrome?.axisValues ?? true,
    activateZoom: chrome?.activateZoom ?? true,
    controls: chrome?.controls ?? true,
    coloring: chrome?.coloring ?? true,
    themeToggle: chrome?.themeToggle ?? true,
    scrubber: chrome?.scrubber ?? true,
  }
  // The host's graph, checked once: every defect named, the edges an error
  // names left out of what is drawn, and the containment edge each `parentId`
  // implies added where the host listed none. The list is shown under the bar
  // and handed to `onDiagnostics`.
  const { diagnostics: graphDiagnostics, graph } = React.useMemo(() => {
    const diagnostics = validateGraph(hostGraph, taxonomy)
    return { diagnostics, graph: withContainmentEdges(dropInvalid(hostGraph, diagnostics)) }
  }, [hostGraph, taxonomy])
  // The leaves each filter axis offers, read off the graph: the engine
  // declares no value vocabulary, so the bar learns an axis's domain from
  // the nodes.
  const valuesByAxis = React.useMemo(
    () => new Map(filterAxesOf(taxonomy).map(a => [a.id, leavesOn(a, graph.nodes)])),
    [graph, taxonomy],
  )
  const [coloring, setColoring] = useControllable(coloringProp, onColoringChange, () => defaultColoring ?? {}, 'coloring')
  const fillTier = useStable(coloring.fill, tiersEqual)
  const fill = React.useMemo(() => fillOf(fillTier, graph, taxonomy, labels), [fillTier, graph, taxonomy, labels])
  const glowTier = useStable(coloring.glow, tiersEqual)
  const glow = React.useMemo(() => glowOf(glowTier, graph, taxonomy, labels), [glowTier, graph, taxonomy, labels])
  const ringTier = useStable(coloring.ring, tiersEqual)
  const ring = React.useMemo(() => ringOf(ringTier, graph, taxonomy, labels), [ringTier, graph, taxonomy, labels])
  const graphIndex = React.useMemo(() => nodesById(graph.nodes), [graph])
  // Every edge by id: the host's own, and the containment edges derived from `parentId`.
  const edgeIndex = React.useMemo(() => new Map(graph.edges.map(e => [e.id, e])), [graph])
  const counts = React.useMemo(
    () => (typeof hostCounts === 'object' ? hostCounts : countsOn(graph.nodes, axes, { taxonomy, filter: hostCounts && filter })),
    [hostCounts, graph, axes, hostCounts === 'faceted' && filter, taxonomy],
  )
  // Every node's copies, by the key they share — derived here, once per graph.
  const copies = React.useMemo(() => copyGroups(graph), [graph])

  // --- Core state ---
  // Camera (viewport transform, container and overlay refs, every framing),
  // framing the visible nodes, set below once they are derived.
  const visibleNodesRef = React.useRef<SimNode[]>([])
  const { viewport, moveViewport, containerRef, overlayRef, overlayHeight, requestFrame, tickFrame, releaseFrame, settleFrame } = useViewport(visibleNodesRef)
  // The simulation instance + its handlers are owned by useSimulation, and the
  // RAF loop + fps by useSimulationLoop, both called below once `graph` and the
  // visible subgraph are available.

  // Interaction / highlight state (hover, selection, keyboard focus, shift, and
  // the control-panel preview) is owned by useHighlight, called below once the
  // visible subgraph it derives from is available.

  // --- Search ---
  const searchInputRef = React.useRef<HTMLInputElement>(null)
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false)

  // A pane that measures no height while displayed draws nothing and says
  // nothing: said once here, with the fix. A pane hidden by its host
  // (`display: none`, a tab shell's other tab) has no offset parent and is
  // not the case.
  const saidZeroRef = React.useRef(false)
  useIsomorphicLayoutEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const check = () => {
      if (saidZeroRef.current || el.offsetParent === null) return
      const { width, height } = el.getBoundingClientRect()
      if (width > 0 && height === 0) {
        saidZeroRef.current = true
        console.warn('[force-graph] the pane measured 0 px tall: give its parent a height — the pane fills a flex column, or a block with a height.')
      }
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const recentlyChanged = useRecentlyChanged(filter, valuesByAxis)

  // The opening frame, when a rebuild follows a drawing of no node: called
  // from useSimulation's build effect, before the new simulation is drawn.
  const onSimRebuild = () => {
    if (visibleNodesRef.current.length === 0) requestFrame({ ids: graph.nodes.map(n => n.id), when: 'drawn', hold: true })
  }

  // The tuning: the host's while `tuning` is defined, the view's own
  // otherwise. Every write — the control panel's, a retune — goes through
  // `tuningRef`, which composes two writes in one tick the way the filter's
  // ref does, tells the host, and applies the write when the view owns it.
  const [rawTuning, setTuning] = useControllable<Tuning>(tuningProp, onTuningChange, () => defaultTuning ?? defaultTuningFor(taxonomy), 'tuning')
  // Compared by content, as the filter is: a host that re-reads its tuning
  // from JSON each render is not read as a change, and the retune does not
  // write back every render.
  const tuning = openTuning(useStable(rawTuning, tuningsEqual))
  // The tuning the host handed, for the paths its reader ignored.
  const [firstDefault] = React.useState(() => defaultTuning)
  const handedTuning = tuningProp ?? firstDefault
  const tuningRef = useLatest(tuning)
  const writeTuning = React.useCallback((next: Tuning) => {
    tuningRef.current = openTuning(next)
    setTuning(next)
  }, [tuningRef, setTuning])
  const updateForces = React.useCallback((fn: (prev: ForceParams) => ForceParams) => {
    const prev = tuningRef.current
    const forces = fn(prev.forces)
    if (forces !== prev.forces) writeTuning(makeTuning(forces, prev.nodeScale))
  }, [tuningRef, writeTuning])

  // Simulation spine: the instance, version signal, running flag, the force
  // parameters as retuned for this graph and taxonomy, and every
  // sim-mutating handler.
  const {
    simRef,
    simVersion,
    running, setRunning,
    forceParams,
    resolved,
    frame,
    getNode: getSimNode,
    onParamChange: handleParamChange,
    onForceAdjust: handleForceAdjust,
    onRelayout: handleRelayout,
    onNodeDragStart: handleNodeDragStart,
    onNodeDragMove: handleNodeDragMove,
    onNodeDragEnd: handleNodeDragEnd,
    onToggleRunning: handleToggleRunning,
  } = useSimulation(graph, taxonomy, defaultPositions, onSimRebuild, tuning.forces, updateForces)

  const dragNode = React.useCallback((id: string, wx: number, wy: number) => {
    releaseFrame()
    handleNodeDragStart(id, wx, wy)
  }, [releaseFrame, handleNodeDragStart])

  const namedParams = React.useMemo(() => labelledParams(forceParams, taxonomy, labels), [forceParams, taxonomy, labels])
  const namedResolved = React.useMemo(() => (namedParams === forceParams ? resolved : resolvePhysics(namedParams, taxonomy, labels)), [namedParams, forceParams, resolved, taxonomy, labels])
  const styleLabelOf = React.useMemo(() => {
    const engine = engineOf(taxonomy)
    const labelFor = styleLabelFor(taxonomy, labels)
    return (node: GraphNode) => {
      const value = engine.styleValueOf(node)
      return value === undefined ? engine.nodeStyleOf(node).label : labelFor(value)
    }
  }, [taxonomy, labels])

  // What the layout axes offer: every axis this graph admits with its
  // measured token cost, read on the whole graph, not the visible subset —
  // tuning covers what a filter may reveal next.
  const axisChoices = React.useMemo(() => axisOptions(taxonomy, graph), [taxonomy, graph])
  const layoutAxes = React.useMemo(() => layoutAxisOptions(axisChoices, taxonomy), [axisChoices, taxonomy])
  // The theme the pane draws in: the choice, or the host's for system. The
  // scheme rides inline as custom properties in that theme, and every
  // visible edge's stroke is resolved here once, not per frame.
  const resolvedTheme = useResolvedTheme(containerRef, themeChoice, systemTheme)
  const theme = resolvedTheme ?? 'light'
  const schemeStyle = React.useMemo(() => scopeStyle(taxonomy, theme, tokens, fill), [taxonomy, theme, tokens, fill])
  const overlay = React.useMemo(() => bandOverlay(graph.nodes, forceParams, resolved, frame,
    (axis, bucket) => axis.mapping.axis === fill.axis ? fill.keys.get(bucket)?.color[theme].fill : undefined),
  [graph, forceParams, resolved, frame, fill, theme])

  // Render-time node sizing — the tuning's other half, tunable from the
  // Controls panel (Misc → Node scaling); a pure-render concern, so a change
  // reheats nothing.
  const nodeScale = tuning.nodeScale
  const handleNodeScaleChange = React.useCallback((patch: Partial<NodeScaleParams>) => {
    const prev = tuningRef.current
    writeTuning(makeTuning(prev.forces, { ...prev.nodeScale, ...patch }))
  }, [tuningRef, writeTuning])

  // The preset row, read against the tuning as the panel shows it.
  const shownTuning = React.useMemo(() => makeTuning(forceParams, nodeScale), [forceParams, nodeScale])
  const { menu: presetMenu, choose: choosePreset } = usePresets(presets, taxonomy, graph, shownTuning, tuningRef, writeTuning, handleRelayout)

  // The locks a focus overrode — the view's own, or a host's under a new
  // key — go to the bar under a key of the view's, which it flashes once.
  const [flashLocks, setFlashLocks] = React.useState(NO_OVERRIDES)
  const flash = React.useCallback((axes: ReadonlySet<AxisId>) => setFlashLocks(prev => ({ axes, key: prev.key + 1 })), [])
  React.useEffect(() => {
    if (hostOverridden && hostOverridden.axes.size > 0) flash(hostOverridden.axes)
  }, [hostOverridden?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const timeWindow = windowOf(graph)
  const playhead = timeWindow && rawPlayhead !== null ? Math.min(timeWindow.until, Math.max(timeWindow.since, rawPlayhead)) : null

  // Visible subgraph derived from the live sim (filter + edge graduation +
  // summaries), recomputed on filter / sim-rebuild.
  const { visibleNodes: filteredNodes, visibleEdges: filteredEdges, visibleIds: filteredIds, edgeTypes, undirected, origins, nodeSummaries } =
    useVisibleGraph(simRef, simVersion, filter, filterAxes, taxonomy)
  // What the playhead shows of it: a node outside its span, and every edge
  // at it, is neither drawn nor hit. The simulation keeps reading the
  // filtered set, so a seek moves nothing. The id and edge sets are the filtered
  // ones while the playhead hides nothing, so a reload that changes no span moves no reader.
  const { visibleNodes, visibleEdges, visibleIds } = React.useMemo(() => {
    const nodes = filteredNodes.filter(n => presentAt(hostIndex.get(n.id) ?? n, playhead))
    const absent = nodes.length !== filteredNodes.length
    const ids = absent ? new Set(nodes.map(n => n.id)) : filteredIds
    return { visibleNodes: nodes, visibleIds: ids, visibleEdges: absent ? filteredEdges.filter(e => ids.has(e.sourceId) && ids.has(e.targetId)) : filteredEdges }
  }, [filteredNodes, filteredEdges, filteredIds, hostIndex, playhead])
  visibleNodesRef.current = visibleNodes
  const visibleEdgesRef = useLatest(visibleEdges)

  // Every filtered edge's stroke, a call's to an absent end included, from
  // the type the derivation resolved on the edge's ORIGINAL endpoints, once,
  // not per frame. An edge no type claims draws in its relation's default
  // stroke; the diagnostics have named it.
  const typeStrokes = React.useMemo(() => {
    const strokes = new Map<GraphEdge, EdgeStroke>()
    for (const edge of filteredEdges) {
      const type = edgeTypes.get(edge.id)
      strokes.set(edge, type !== undefined ? engineOf(taxonomy).edgeStrokeFor(type) : isContainment(edge) ? CONTAINMENT_STROKE : NEUTRAL_STROKE)
    }
    return strokes
  }, [filteredEdges, edgeTypes, taxonomy])
  // Every filtered edge's comet styles, once.
  const edgeComets = React.useMemo(() => {
    const byType = new Map(taxonomy.edgeTypes().map(t => [t.id, t.comets] as const))
    const comets = new Map<GraphEdge, EdgeComets>()
    for (const [edge, stroke] of typeStrokes) {
      const type = edgeTypes.get(edge.id)
      comets.set(edge, (type !== undefined && byType.get(type)) || defaultComets(stroke))
    }
    return comets
  }, [typeStrokes, edgeTypes, taxonomy])
  const scrubbing = show.scrubber ? timeWindow : undefined
  const hasControls = React.Children.count(playbackControls) > 0
  // At a playhead, an edge with a series strokes its count there over the
  // peak of the whole graph, not of what the filter shows; else its weight.
  const peak = React.useMemo(() => peakOf(graph.edges, timeWindow), [graph, timeWindow])
  const bucket = timeWindow && playhead !== null ? bucketAt(timeWindow, playhead) : null
  const edgeStrokes = React.useMemo(() => {
    const strokes = new Map<GraphEdge, EdgeStroke>()
    for (const [edge, base] of typeStrokes) {
      const series = seriesOf(edge, timeWindow)
      strokes.set(edge, bucket !== null && series ? played(base, intensityAt(series, bucket, peak)) : weighted(base, unitWeight(edge)))
    }
    return strokes
  }, [typeStrokes, bucket, timeWindow, peak])

  // Calls play only on filtered edges drawn as given, both ends shown, or
  // one shown and the other the end the call lands on nothing at: there its
  // edge is hidden, and its comet runs to the absent end's simulated place.
  const calls = React.useMemo(() => playableCalls(hostGraph), [hostGraph])
  const calledEdges = React.useMemo(() => new Set(calls.map(c => c.edgeId)), [calls])
  const landings = React.useMemo(() => new Map(calls.map(c => {
    const edge = edgeIndex.get(c.edgeId)
    return [c, edge ? landingOf(c, hostIndex.get(edge.sourceId)!, hostIndex.get(edge.targetId)!) : null]
  })), [calls, edgeIndex, hostIndex])
  const { shownCalls, absentEdges, absentNodes } = React.useMemo(() => {
    const drawn = new Map(filteredEdges.filter(e => origins.get(e.id) === e.id).map(e => [e.id, e]))
    const shownCalls = calls.filter(c => {
      const edge = drawn.get(c.edgeId)
      const landing = landings.get(c)
      return edge && (visibleIds.has(edge.sourceId) || landing === 'caller') && (visibleIds.has(edge.targetId) || landing === 'callee')
    })
    const absentEdges = [...new Set(shownCalls.map(c => drawn.get(c.edgeId)!))].filter(e => !visibleIds.has(e.sourceId) || !visibleIds.has(e.targetId))
    const absent = new Set(absentEdges.flatMap(e => [e.sourceId, e.targetId]).filter(id => !visibleIds.has(id)))
    return { shownCalls, absentEdges, absentNodes: filteredNodes.filter(n => absent.has(n.id)) }
  }, [calls, landings, filteredEdges, filteredNodes, origins, visibleIds])
  const received = React.useMemo(() => shownCalls.filter(c => landings.get(c) !== 'callee'), [shownCalls, landings])
  const twoWay = React.useMemo(() => twoWayEdges(received), [received])
  const waitingCalls = React.useMemo(() => (playhead === null ? NO_CALLS : waitingAt(received, playhead)), [received, playhead])
  const busyNodes = React.useMemo(() => new Set(playhead === null ? [] : busyAt(received, playhead).map(c => edgeIndex.get(c.edgeId)!.targetId)), [received, playhead, edgeIndex])
  const marks = React.useMemo(() => shownCalls.flatMap(c => endMarksOf(c, landings.get(c)!)), [shownCalls, landings])
  const endMarks = React.useMemo(() => (timeWindow ? marksAt(marks, playhead) : NO_MARKS), [marks, timeWindow, playhead])

  // The edges the host marks or dims, each through its original: the visible ones, and those a call plays on to an absent end.
  const playedEdges = React.useMemo(() => (absentEdges.length === 0 ? visibleEdges : [...visibleEdges, ...absentEdges]), [visibleEdges, absentEdges])
  const visibleMarked = React.useMemo(() => visibleEdgesIn(markedEdges, playedEdges, origins), [markedEdges, playedEdges, origins])
  const visibleDimmed = React.useMemo(() => visibleEdgesIn(dimmedEdges, playedEdges, origins), [dimmedEdges, playedEdges, origins])

  // Each bucket start the playhead passes sends a comet down every directed
  // dependency edge active in that bucket and carrying no call; each call
  // time it passes, a comet down the call's edge, forward or back.
  const comets = React.useRef<Comet[]>([])
  const lastPlayhead = React.useRef<number | null>(null)
  React.useEffect(() => {
    const from = lastPlayhead.current
    lastPlayhead.current = playhead
    if (!timeWindow || reducedMotion()) return
    const crossing = visibleEdges.filter(e => !isContainment(e) && !undirected.has(e.id) && !calledEdges.has(origins.get(e.id)!))
    const now = performance.now()
    const sent = [
      ...bucketsPassed(timeWindow, from, playhead).flatMap(b => departures(crossing, timeWindow, peak, b, now)),
      ...crossings(shownCalls, from, playhead, call => landings.get(call) !== 'callee')
        .map(({ call, direction }) => ({ edgeId: call.edgeId, direction, at: now, intensity: 1, call })),
    ]
    if (sent.length > 0) comets.current = inFlight(comets.current, sent, now)
  }, [playhead]) // eslint-disable-line react-hooks/exhaustive-deps

  const series = React.useMemo(() => filteredEdges.map(e => seriesOf(e, timeWindow)).filter(s => s !== undefined), [filteredEdges, timeWindow])
  const spans = React.useMemo(() => filteredNodes.map(n => spanOf(hostIndex.get(n.id) ?? n)).filter(s => s !== undefined), [filteredNodes, hostIndex])
  const quiet = (at: number) => {
    const now = performance.now()
    return !timeWindow || comets.current.some(c => now - c.at < COMET_MS) ? null : quietUntil(timeWindow, series, shownCalls, spans, at, received)
  }

  // Parallel dependency edges — two or more between one pair of visible nodes,
  // kept apart — take lanes a few pixels either side of the line so
  // both read. One pass per visible set.
  const edgeOffsets = React.useMemo(() => edgeOffsetsOf(visibleEdges, twoWay), [visibleEdges, twoWay])

  // Labels read the graph the host holds now, not the simulation's edges.
  const edgeLabels = React.useMemo(() => edgeLabelsOf(visibleEdges, graph.edges), [visibleEdges, graph])

  // What the controls offer: only what the post-filter visible set holds —
  // `presentSetsOf`.
  // The pull half is read over the edges the simulation springs: the ones
  // the canvas draws, each classified as the host edge it stands for.
  const sprungOrigins = React.useMemo(
    () => sprungOriginsOf(filteredEdges, origins, id => edgeIndex.get(id)),
    [filteredEdges, origins, edgeIndex],
  )
  // Glow cohesion: settled when the glow, the visible set or the multiplier
  // change, never per tick; a new glow tier or multiplier warms the layout it
  // retunes, a tier only while the multiplier is not 1.
  const cohesion = React.useMemo(() => cohesionOf(glow, filteredEdges, glowCohesion), [glow, filteredEdges, glowCohesion])
  React.useEffect(() => simRef.current?.setCohesion(cohesion), [cohesion, simVersion, simRef])
  const cohesionWarmed = React.useRef({ glowTier, glowCohesion })
  React.useEffect(() => {
    const was = cohesionWarmed.current
    cohesionWarmed.current = { glowTier, glowCohesion }
    if (was.glowCohesion !== glowCohesion || (was.glowTier !== glowTier && glowCohesion !== 1)) handleForceAdjust()
  }, [glowTier, glowCohesion, handleForceAdjust])
  const present = React.useMemo<PresentSets>(
    () => presentSetsOf(filteredNodes, sprungOrigins, resolved, getSimNode),
    [filteredNodes, sprungOrigins, resolved, taxonomy, getSimNode],
  )

  const controlledSelection = selectedIds !== undefined
  useControlledWarning('selectedIds', controlledSelection)
  const [ownSelected, setOwnSelected] = React.useState(defaultSelectedIds)
  const rawSelected = useStable(controlledSelection ? selectedIds : ownSelected, setsEqual)
  const selected = React.useMemo(() => heldBy(rawSelected, hostIndex), [rawSelected, hostIndex])
  const [defaultUnheld] = React.useState(() => unheldBy(defaultSelectedIds, hostIndex))
  const unheld = useStable(controlledSelection ? unheldBy(rawSelected, hostIndex) : defaultUnheld, setsEqual)
  // Compared by content: inline presets are a new list each render, and a
  // host that re-renders on `onDiagnostics` would otherwise hear it forever.
  const ignored = useStable(React.useMemo(() => ignoredDiagnostics(handedTuning, presetMenu.choices), [handedTuning, presetMenu.choices]),
    (a, b) => listEqual(a.map(d => d.message), b.map(d => d.message)))
  // The filter's entries, not its choices: a toggle does not recompute the list.
  const entries = useStable(axesOf(filter), listEqual)
  const speed = playbackSpeed !== undefined && isSpeed(playbackSpeed) ? playbackSpeed : undefined
  const diagnostics = React.useMemo(() => {
    const tiers = coloringDiagnostics({ fill: fillTier, ring: ringTier, glow: glowTier }, taxonomy)
    const refused = playbackSpeed !== undefined && speed === undefined ? [speedInvalid(playbackSpeed)] : []
    const added = [...tiers, ...filterDiagnostics(taxonomy, entries), ...frame.diagnostics, ...[...unheld].map(selectedMissing), ...ignored, ...refused]
    return added.length ? [...graphDiagnostics, ...added] : graphDiagnostics
  }, [graphDiagnostics, fillTier, ringTier, glowTier, taxonomy, entries, frame, unheld, ignored, playbackSpeed, speed])
  const selectedRef = useLatest(selected)
  const onSelectionChangeRef = useLatest(onSelectionChange)
  // Read through refs so the callback never goes stale: the physics loop
  // holds it across renders, and a focus landing after a graph change must
  // report the new graph's nodes, not the ones the loop was created with.
  const hostIndexRef = useLatest(hostIndex)
  const requestSelect = React.useCallback((next: ReadonlySet<string>) => {
    const held = heldBy(next, hostIndexRef.current)
    if (!controlledSelection) setOwnSelected(held)
    if (!setsEqual(held, selectedRef.current)) onSelectionChangeRef.current?.([...held].map(id => hostIndexRef.current.get(id)!))
  }, [controlledSelection, hostIndexRef, selectedRef, onSelectionChangeRef])
  const selectOnly = React.useCallback((id: string | null) => {
    if (id === null) requestSelect(NO_IDS)
    else if (hostIndexRef.current.has(id)) requestSelect(new Set([id]))
  }, [requestSelect, hostIndexRef])
  const handleSelectNode = React.useCallback((id: string | null, additive: boolean) => {
    if (!additive || id === null) return selectOnly(id)
    const next = new Set(selectedRef.current)
    if (!next.delete(id)) next.add(id)
    requestSelect(next)
  }, [selectOnly, requestSelect, selectedRef])
  const handleLassoSelect = React.useCallback((ids: string[]) => requestSelect(new Set([...selectedRef.current, ...ids])), [requestSelect, selectedRef])
  // The view's own selection does not outlive its nodes: a graph that no
  // longer holds some drops them, and the host hears those that remain.
  React.useEffect(() => {
    if (controlledSelection || selected === rawSelected) return
    setOwnSelected(selected)
    onSelectionChangeRef.current?.([...selected].map(id => hostIndex.get(id)!))
  }, [hostIndex]) // eslint-disable-line react-hooks/exhaustive-deps

  // Hover / keyboard-focus / shift + control-panel preview state, plus the
  // derived transitive-dependency highlight sets and focusedNodeId.
  const {
    hoveredNodeId, setHoveredNodeId,
    shiftHeld,
    focusedNodeId, moveFocus,
    highlightedNodes, highlightedEdges,
    activeSection, setActiveSection,
    activePushBucket, setActivePushBucket,
    activeGravityBucket, setActiveGravityBucket,
    activePullEdge, setActivePullEdge,
  } = useHighlight(visibleNodes, visibleEdges, visibleIds, undirected, getSimNode, graph, taxonomy, selected, hostIndex)

  // The glow as drawn: each source restricted to the visible set, the one the
  // colour panel emphasises glowing stronger.
  const [emphasizedGlow, setEmphasizedGlow] = React.useState<string | null>(null)
  const activeGlows = React.useMemo(() => activeGlowsOf(glow, filteredIds, theme, emphasizedGlow), [glow, filteredIds, theme, emphasizedGlow])

  // What the colour panel, the view's or the host's, is handed: each tier's
  // value tree while one is shown; a fill absent or on an undeclared axis
  // shows `styleTier`.
  const coloringWritable = coloringProp === undefined || onColoringChange !== undefined
  const showsPanel = legend !== undefined || show.coloring
  const panel = React.useMemo<ColorPanelProps | undefined>(() => {
    if (!showsPanel) return undefined
    const tree = (name: keyof Coloring, tier: TierColoring | undefined) => tierTree(name, tier, graph, taxonomy, labels, filteredIds, theme)
    return {
      coloring,
      onColoringChange: coloringWritable ? setColoring : undefined,
      trees: { fill: tree('fill', fillTier) ?? tree('fill', styleTier(taxonomy))!, ring: tree('ring', ringTier), glow: tree('glow', glowTier) },
      emphasize: setEmphasizedGlow,
    }
  }, [showsPanel, coloring, coloringWritable, setColoring, fillTier, ringTier, glowTier, graph, taxonomy, labels, filteredIds, theme])

  // Canvas glow set: the active glows with the one under the hovered/selected
  // node strengthened, so one surfaces from many faint ones as the pointer
  // moves.
  const glows = React.useMemo(
    () => boostGlowsFor(activeGlows, [hoveredNodeId, ...selected]),
    [activeGlows, hoveredNodeId, selected],
  )

  // Search matches against all nodes (not just visible). When search is
  // active we return a Set even if empty so the canvas dims everything —
  // an empty search with a query is "no matches yet, all non-matching",
  // not "no search active".
  // Hidden matches are counted on the chip hiding them: the first declared
  // axis the node fails, under its value there — a precedence a host's own
  // filter bar can share, so the two read alike.
  const { visibleMatchIds, hiddenMatches } = React.useMemo(() => {
    if (!searchQuery) return { visibleMatchIds: null as Set<string> | null, hiddenMatches: undefined }
    const lq = searchQuery.toLowerCase()
    const sim = simRef.current
    if (!sim) return { visibleMatchIds: new Set<string>(), hiddenMatches: undefined }
    // The host's hook is handed the host's own node, never the simulation's copy.
    const split = hiddenMatchesOf({ nodes: sim.nodes, filter, taxonomy, axes, visibleIds: filteredIds, matches: node => taxonomy.searchText(hostIndex.get(node.id) ?? node).toLowerCase().includes(lq) })
    return { visibleMatchIds: split.visible, hiddenMatches: split }
  }, [searchQuery, filteredIds, filter, axes, taxonomy, hostIndex])

  // Every node's position, by id: what `getPositions` answers and `onSettled` hears.
  const positions = () => new Map((simRef.current?.nodes ?? []).map(n => [n.id, { x: n.x, y: n.y }]))
  const onSettledRef = useLatest(onSettled)
  const { fps } = useSimulationLoop({
    simRef, running, setRunning,
    onSettled: () => onSettledRef.current?.(positions()),
    visibleIds: filteredIds, visibleEdges: filteredEdges, origins,
    filter, axes: filterAxes,
    hoveredNodeId,
    requestFrame, tickFrame, settleFrame,
  })

  const { hover: handleHoverNode, hold: holdNodeHover } = useHoverGrace(setHoveredNodeId)
  // The edge under the pointer, anchored where the pointer met it; shown only
  // while no node is hovered and only while the edge is drawn.
  const [hoveredEdge, setHoveredEdge] = React.useState<EdgeHover | null>(null)
  const keepEdgeAnchor = React.useCallback((next: EdgeHover | null) => setHoveredEdge(prev => (next && prev?.id === next.id ? prev : next)), [])
  const { hover: handleHoverEdge, hold: holdEdgeHover } = useHoverGrace(keepEdgeAnchor)
  const shownEdgeIds = React.useMemo(() => new Set(visibleEdges.map(e => e.id)), [visibleEdges])
  const shownEdge = hoveredNodeId === null && hoveredEdge && shownEdgeIds.has(hoveredEdge.id) ? hoveredEdge : null
  // A node or edge the playhead takes away is no longer hovered.
  React.useEffect(() => {
    if (hoveredNodeId !== null && !visibleIds.has(hoveredNodeId)) setHoveredNodeId(null)
    if (hoveredEdge && !shownEdgeIds.has(hoveredEdge.id)) setHoveredEdge(null)
  }, [hoveredNodeId, hoveredEdge, visibleIds, shownEdgeIds, setHoveredNodeId])
  const shownOrigin = shownEdge && (edgeIndex.get(origins.get(shownEdge.id)!) ?? null)

  // What the host hears: the hover, a double-click, the resolved theme and
  // the graph's diagnostics — always the host's own node objects, never the
  // view's copies. Read through refs, so a host passing a fresh function
  // each render is not re-notified of an unchanged value. The hover does not
  // fire for the empty state the view mounts in; the diagnostics do, since
  // a host wants its first graph's defects too. The selection reports from
  // `requestSelect`, above.
  const onHoverRef = useLatest(onHover)
  const onEdgeHoverRef = useLatest(onEdgeHover)
  const onCallClickRef = useLatest(onCallClick)
  const onCallHoverRef = useLatest(onCallHover)
  const hoveredCall = React.useRef<string | null>(null)
  const [hoveredMark, setHoveredMark] = React.useState<MarkHit | null>(null)
  const handleHoverCall = React.useCallback((hit: CallHit | MarkHit | null) => {
    const call = hit?.call ?? null
    const key = call && callKey(call)
    setHoveredMark(hit && 'outcome' in hit ? hit : null)
    if (key === hoveredCall.current) return
    hoveredCall.current = key
    onCallHoverRef.current?.(call)
  }, [onCallHoverRef])
  const handleClickCall = React.useCallback((call: Call) => onCallClickRef.current?.(call), [onCallClickRef])
  const onNodeActivateRef = useLatest(onNodeActivate)
  const onThemeResolvedRef = useLatest(onThemeResolved)
  const onDiagnosticsRef = useLatest(onDiagnostics)
  const mountedRef = React.useRef(false)
  React.useEffect(() => {
    if (!mountedRef.current) return
    onHoverRef.current?.(hoveredNodeId === null ? null : hostIndex.get(hoveredNodeId) ?? null)
  }, [hoveredNodeId]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (mountedRef.current) onEdgeHoverRef.current?.(shownOrigin)
  }, [shownOrigin]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { mountedRef.current = true }, [])
  React.useEffect(() => { if (resolvedTheme) onThemeResolvedRef.current?.(resolvedTheme) }, [resolvedTheme]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { onDiagnosticsRef.current?.(diagnostics) }, [diagnostics]) // eslint-disable-line react-hooks/exhaustive-deps

  // Double-click node: center and zoom to neighbors, and tell the host.
  const handleDoubleClickNode = React.useCallback((id: string) => {
    const hostNode = hostIndex.get(id)
    if (hostNode) onNodeActivateRef.current?.(hostNode)
    if (show.activateZoom) requestFrame({ ids: neighborhoodOf(id, visibleEdges), padding: 80 })
  }, [requestFrame, hostIndex, show.activateZoom, visibleEdges])

  // Fit-to-view
  const handleFitToView = React.useCallback(() => {
    requestFrame({ ids: visibleIds })
  }, [requestFrame, visibleIds])

  // Search toggle — used by the keyboard handler (Escape closes search). The
  // filter-bar's own search button has its own copy inside FilterBar. Search
  // query is globally shared so clearing it on close affects both views.
  const toggleSearch = () => {
    if (searchActive) {
      setSearch({ query: '', active: false })
    } else {
      setSearch({ query: searchQuery, active: true })
      setTimeout(() => searchInputRef.current?.focus(), 50)
    }
  }

  // Select node from search result
  const handleSelectSearchResult = (nodeId: string) => {
    selectOnly(nodeId)
    requestFrame({ ids: [nodeId], minScale: 0 })
  }

  const [flashNode, setFlashNode] = React.useState<{ id: string; at: number } | null>(null)
  const onFocusResultRef = useLatest(onFocusResult)
  const settle = React.useCallback((id: string, request: FocusRequest | undefined, shown: boolean) => {
    if (request) onFocusResultRef.current?.(request, shown)
    if (!shown) return
    selectOnly(id)
    // Read at each frame, so the neighbors the widened filter draws count.
    const neighborhood = { [Symbol.iterator]: () => neighborhoodOf(id, visibleEdgesRef.current).values() }
    requestFrame({ ids: neighborhood, when: 'next', hold: true, released: () => setFlashNode({ id, at: performance.now() }) })
    if (!running) {
      simRef.current?.reheat(0.1)
      setRunning(true)
    }
  }, [onFocusResultRef, running, setRunning, simRef, requestFrame, selectOnly, visibleEdgesRef])
  const playheadRef = useLatest(playhead)
  const waitRef = React.useRef<{ id: string; request?: FocusRequest; from: FilterState } | null>(null)
  const focusNodeById = React.useCallback((id: string, request?: FocusRequest): boolean => {
    const waiting = waitRef.current
    waitRef.current = null
    const node = graphIndex.get(id)
    if (!node || !presentAt(node, playheadRef.current)) { settle(id, request, false); return false }
    // A waiting widening is not the host's filter until the host passes it back.
    const base = waiting?.from ?? filterRef.current
    const result = reconcileFilter({ destination: base, source: base, locks, transition: { kind: 'focus', target: { values: node.values } }, taxonomy, axes })
    const applied = filterWritable ? result.filter : base
    // A widening that cannot show the node is not written.
    const shown = passesAxes(applied, filterAxes, node)
    if (!shown || filterStatesEqual(applied, base)) { settle(id, request, shown); return shown }
    writeFilter(applied, [], request ?? { id })
    if (result.overriddenLocks.size > 0) flash(result.overriddenLocks)
    waitRef.current = { id, request, from: base }
    return true
  }, [graphIndex, filterRef, filterWritable, writeFilter, flash, locks, axes, filterAxes, settle, taxonomy])
  // The declarative focus. A request is new when its id or key differs from
  // the last one; it waits until its node is in the graph, then runs the
  // focus recipe once and reports whether the node could be shown. A null
  // withdraws a waiting request.
  const lastFocusRef = React.useRef<FocusRequest | null>(null)
  const pendingFocusRef = React.useRef<FocusRequest | null>(null)
  React.useEffect(() => {
    if (!namesNode(focus)) {
      lastFocusRef.current = null
      pendingFocusRef.current = null
      if (waitRef.current?.request) waitRef.current = null
      return
    }
    if (sameFocusRequest(lastFocusRef.current, focus)) return
    lastFocusRef.current = focus
    pendingFocusRef.current = focus
    waitRef.current = null
  }, [focus])
  // The first filter that differs from the one a waiting focus built on
  // decides it; below the withdrawals, so one in the same commit wins.
  React.useEffect(() => {
    const wait = waitRef.current
    if (!wait || filterStatesEqual(filter, wait.from)) return
    waitRef.current = null
    const node = graphIndex.get(wait.id)
    settle(wait.id, wait.request, node !== undefined && passesAxes(filter, filterAxes, node))
  }, [filter]) // eslint-disable-line react-hooks/exhaustive-deps
  // A request whose node is in the graph lands on the NEXT commit, not this
  // one: a write the host or its hook queued in this same commit — the
  // re-seed for the graph that brought the node — has reached a controlled
  // filter by then, and the recipe builds on it instead of overwriting it.
  const [landing, setLanding] = React.useState<FocusRequest | null>(null)
  React.useEffect(() => {
    const request = pendingFocusRef.current
    if (!request || !graphIndex.has(request.id)) return
    pendingFocusRef.current = null
    setLanding(request)
  }, [focus, graphIndex])
  React.useEffect(() => {
    if (!landing) return
    setLanding(null)
    // Withdrawn meanwhile (null, or a newer request): not landed, not reported.
    if (!sameFocusRequest(lastFocusRef.current, landing)) return
    focusNodeById(landing.id, landing)
  }, [landing]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useImperativeHandle(ref, () => ({
    focusNode: (id: string) => focusNodeById(id),
    select: selectOnly,
    fit: handleFitToView,
    getPositions: positions,
    setPositions: (next: ReadonlyMap<string, Position>) => {
      const sim = simRef.current
      if (!sim) return
      for (const [id, p] of next) {
        const n = sim.getNode(id)
        if (!n || n.pinned) continue
        n.x = p.x; n.y = p.y; n.vx = 0; n.vy = 0
      }
      sim.reheat(0.1)
      setRunning(true)
    },
    updateFilter: (fn: (filter: FilterState) => FilterState) => {
      const prev = filterRef.current
      const next = fn(prev)
      if (!filterStatesEqual(prev, next)) userWriteFilter(next, changedAxes(prev, next))
    },
  }), [focusNodeById, handleFitToView, setRunning, selectOnly, simRef, filterRef, userWriteFilter])

  // Keyboard, scoped by `keyboard`: on the pane, the focusable root
  // handles the keys that reach it; globally, the window does — a tab shell
  // passes `global` for its active tab and `none` for the hidden one, kept
  // mounted. A control keeps its own keys either way: Space on a button
  // activates the button, not the simulation, and Tab from a control moves
  // focus.
  const enteredRef = React.useRef(false)
  const handleKey = React.useCallback((e: KeyboardEvent) => {
    // A chord is the browser's or the host's (find, zoom, the host's own
    // shortcuts): never this pane's.
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const target = e.target instanceof Element ? e.target : null
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
    const onControl = target !== null && target !== containerRef.current &&
      target.closest('button, select, a, [contenteditable], [role="tab"]') !== null
    if (onControl && e.key !== 'Escape') return

    switch (e.key) {
      case 'Tab': {
        // Tab walks the nodes only while the pane itself is focused, in either
        // scope; from the page it moves focus as it always does, so a keyboard
        // user can always reach the host's controls.
        if (target !== containerRef.current) return
        const order = tabOrder(visibleNodes, getSimNode)
        const held = focusedNodeId === null ? -1 : order.indexOf(focusedNodeId)
        // Coming back in at the end it left by, the walk starts over from that end.
        const entering = enteredRef.current
        enteredRef.current = false
        const at = entering && held === (e.shiftKey ? 0 : order.length - 1) ? -1 : held
        const next = e.shiftKey ? (at === -1 ? order.length : at) - 1 : at + 1
        // Past either end, Tab is the browser's: it leaves the pane, which keeps the focus.
        if (next < 0 || next >= order.length) return
        e.preventDefault()
        moveFocus(order[next]!)
        break
      }
      case 'Enter': {
        e.preventDefault()
        if (focusedNodeId) selectOnly(focusedNodeId)
        break
      }
      case 'Escape': {
        // Cancelled only when something here closes; otherwise the key is the
        // host's. With nothing left to close, the pane gives focus back.
        if (shortcutsOpen) { e.preventDefault(); setShortcutsOpen(false); break }
        if (searchActive) { e.preventDefault(); toggleSearch(); break }
        if (selected.size > 0) { e.preventDefault(); selectOnly(null); break }
        if (target === containerRef.current) containerRef.current?.blur()
        break
      }
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown': {
        e.preventDefault()
        const PAN_STEP = 30
        const dx = e.key === 'ArrowLeft' ? PAN_STEP : e.key === 'ArrowRight' ? -PAN_STEP : 0
        const dy = e.key === 'ArrowUp' ? PAN_STEP : e.key === 'ArrowDown' ? -PAN_STEP : 0
        moveViewport(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }))
        break
      }
      case '+':
      case '=': {
        e.preventDefault()
        moveViewport(prev => zoomAt(prev, (containerRef.current?.clientWidth ?? 400) / 2, (containerRef.current?.clientHeight ?? 400) / 2, 1.15))
        break
      }
      case '-':
      case '_': {
        e.preventDefault()
        moveViewport(prev => zoomAt(prev, (containerRef.current?.clientWidth ?? 400) / 2, (containerRef.current?.clientHeight ?? 400) / 2, 0.85))
        break
      }
      case 'f':
      case 'F': {
        e.preventDefault()
        handleFitToView()
        break
      }
      case '/': {
        if (!show.search) break
        e.preventDefault()
        if (!searchActive) {
          setSearch({ query: searchQuery, active: true })
          setTimeout(() => searchInputRef.current?.focus(), 50)
        } else {
          searchInputRef.current?.focus()
        }
        break
      }
      case ' ': {
        e.preventDefault()
        handleToggleRunning()
        break
      }
      case '?': {
        if (!show.shortcuts) break
        e.preventDefault()
        setShortcutsOpen(prev => !prev)
        break
      }
    }
  }, [visibleNodes, getSimNode, focusedNodeId, moveFocus, selected, selectOnly, searchActive, searchQuery, setSearch, shortcutsOpen, show.search, show.shortcuts, handleFitToView, handleToggleRunning]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (keyboard !== 'global') return
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [keyboard, handleKey])
  const paneKeyDown = React.useCallback((e: React.KeyboardEvent) => handleKey(e.nativeEvent), [handleKey])

  // The host's action for the hovered node — one for every node, or the
  // host's answer per node — handed the host's own node object, never the
  // simulation's copy.
  const actionFor = React.useCallback((node: GraphNode): NodeAction | null => {
    const host = hostIndex.get(node.id) ?? node
    const action = typeof nodeAction === 'function' ? nodeAction(host) : nodeAction ?? null
    return action && { label: action.label, onSelect: () => action.onSelect(host) }
  }, [nodeAction, hostIndex])
  const hostNodeOf = React.useCallback((id: string) => hostIndex.get(id), [hostIndex])

  const nodeCount = visibleNodes.length
  const edgeCount = visibleEdges.length
  const counted = s.counts(nodeCount, edgeCount)
  const [paneFocused, setPaneFocused] = React.useState(false)
  const boxedNodeId = hoveredNodeId ?? (paneFocused ? focusedNodeId : null)
  const focusedNode = focusedNodeId === null ? undefined : getSimNode(focusedNodeId)
  const contextOf = (node: GraphNode) => {
    const nodeOf = (id: string) => hostIndex.get(id) ?? getSimNode(id)
    return linesOf(engineOf(taxonomy).contextLine(nodeOf(node.id) ?? node, node.parentId === undefined ? undefined : nodeOf(node.parentId)))
  }

  return (
    <TaxonomyContext.Provider value={taxonomy}>
    <FillContext.Provider value={fill}>
    <StringsContext.Provider value={s}>
    <div
      className={`gv-graph-view${className ? ` ${className}` : ''}`}
      ref={containerRef}
      data-gv-theme={theme}
      role="region"
      aria-label={s.paneLabel(counted)}
      tabIndex={keyboard === 'none' ? undefined : 0}
      onKeyDown={keyboard === 'pane' ? paneKeyDown : undefined}
      onFocus={e => { if (e.target === e.currentTarget) { setPaneFocused(true); enteredRef.current = true } }}
      onBlur={e => { if (e.target === e.currentTarget) setPaneFocused(false) }}
      style={{ ...schemeStyle, ...(overlayHeight ? { ['--gv-toolbar-height' as string]: `${overlayHeight}px` } : {}), ...style }}
    >
      {/* Canvas fills the full viewport beneath the floating overlay */}
      <div className="gv-graph-canvas-area">
        <CanvasErrorBoundary failed={s.canvasFailed}>
          <GraphCanvas
            nodes={visibleNodes}
            edges={visibleEdges}
            viewport={viewport}
            onViewportChange={moveViewport}
            onNodeDragStart={dragNode}
            onNodeDragMove={handleNodeDragMove}
            onNodeDragEnd={handleNodeDragEnd}
            onDoubleClickNode={handleDoubleClickNode}
            onFitView={handleFitToView}
            onHoverNode={handleHoverNode}
            onSelectNode={handleSelectNode}
            onLassoSelect={handleLassoSelect}
            highlightedNodes={highlightedNodes}
            highlightedEdges={highlightedEdges}
            hoveredNodeId={hoveredNodeId}
            hoveredEdgeId={shownEdge?.id ?? null}
            onHoverEdge={handleHoverEdge}
            selectedNodeIds={selected}
            focusedNodeId={focusedNodeId}
            flashNode={flashNode}
            searchMatchIds={visibleMatchIds}
            running={running}
            forceParams={forceParams}
            resolved={resolved}
            overlay={overlay}
            theme={theme}
            edgeStrokes={edgeStrokes}
            edgeComets={edgeComets}
            edgeOffsets={edgeOffsets}
            edgeLabels={edgeLabels}
            undirectedEdges={undirected}
            activeSection={activeSection}
            activePushBucket={activePushBucket}
            activeGravityBucket={activeGravityBucket}
            activePullEdge={activePullEdge}
            nodeScale={nodeScale}
            glows={glows}
            ring={ring}
            markedEdges={visibleMarked}
            dimmedNodes={dimmedNodes}
            dimmedEdges={visibleDimmed}
            comets={comets}
            waitingCalls={waitingCalls}
            twoWayEdges={twoWay}
            busyNodes={busyNodes}
            endMarks={endMarks}
            allEndMarks={marks}
            absentEdges={absentEdges}
            absentNodes={absentNodes}
            onHoverCall={handleHoverCall}
            onClickCall={handleClickCall}
          />
        </CanvasErrorBoundary>
        <GraphHoverTooltip
          nodeId={boxedNodeId}
          simRef={simRef}
          visibleEdges={visibleEdges}
          undirected={undirected}
          visibleIds={visibleIds}
          viewport={viewport}
          shiftHeld={shiftHeld}
          directionLine={show.directionLine}
          axisValues={show.axisValues}
          labels={labels}
          copies={copies}
          nodeSummaries={nodeSummaries}
          nodeAction={actionFor}
          contextOf={contextOf}
          onMouseEnter={holdNodeHover}
          onMouseLeave={() => handleHoverNode(null)}
        />
        <div className="gv-graph-announce" role="status">
          {focusedNode && [focusedNode.name, styleLabelOf(focusedNode), ...contextOf(focusedNode)].map((part, i) => <span key={i}>{i > 0 && ', '}{part}</span>)}
        </div>
        {nodeCount === 0 && (simRef.current?.nodes.length ?? 0) > 0 && <p className="gv-graph-empty">{filteredNodes.length > 0 ? s.paneEmptyAtPlayhead : s.paneEmpty}</p>}
        {hoveredMark && (
          <div className="gv-graph-hover-tooltip gv-graph-mark-tooltip" role="tooltip" style={{ left: hoveredMark.x, top: hoveredMark.y }}>
            <span className="gv-tooltip-name">{s[OUTCOME_STRINGS[hoveredMark.outcome]]}</span>
          </div>
        )}
        {shownEdge && shownOrigin && (
          <EdgeHoverTooltip
            hover={shownEdge}
            edge={shownOrigin}
            type={edgeTypes.get(shownEdge.id)}
            undirected={undirected.has(shownEdge.id)}
            hostNodeOf={hostNodeOf}
            onMouseEnter={holdEdgeHover}
            onMouseLeave={() => handleHoverEdge(null)}
          />
        )}
      </div>

      {/* Floating overlay: the shared filter bar (with the host's findings), the
          pane's own diagnostics, the search results. Measured whole: its height
          is `--gv-toolbar-height`, where a host control anchors. */}
      <div className="gv-graph-overlay" ref={overlayRef}>
        <div className="gv-graph-toolbar">
          <FilterBar
            chrome={{ search: show.search, locks: show.locks }}
            labels={labels}
            theme={theme}
            counts={counts}
            available={valuesByAxis}
            filter={filter}
            onFilterChange={userWriteFilter}
            locks={locks}
            onLocksChange={setLocks}
            axes={axes}
            onAxesChange={axesEditable ? setAxes : undefined}
            overriddenLocks={flashLocks}
            recentlyChanged={recentlyChanged}
            search={search}
            onSearchChange={setSearch}
            searchInputRef={searchInputRef}
            strings={barStrings}
            hiddenMatches={hiddenMatches}
            findings={findings}
          />
        </div>

        {show.diagnostics && diagnostics.length > 0 && <GraphDiagnostics diagnostics={diagnostics} />}

        {/* Search results dropdown */}
        {visibleMatchIds && visibleMatchIds.size > 0 && searchActive && (
          <div className="gv-graph-search-results">
            {visibleNodes.filter(n => visibleMatchIds.has(n.id)).map(n => (
              <button
                key={n.id}
                className="gv-graph-search-result"
                onClick={() => handleSelectSearchResult(n.id)}
              >
                <span className="gv-graph-search-result-type">{styleLabelOf(n)}</span>
                <span className="gv-graph-search-result-name">{n.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>{/* /graph-overlay */}

      {/* Bottom-left: node/edge counts (shifts right when the shortcuts panel
          is open so they don't overlap). */}
      {show.transport && <div className={`gv-graph-bottom-left${shortcutsOpen ? ' shifted' : ''}`}>
        <span className="gv-graph-count">{counted}</span>
      </div>}

      {/* Bottom-center: the theme button, and the simulation controls and live fps under `transport`. */}
      {(show.transport || show.themeToggle) && <div className="gv-graph-bottom-center">
        {show.transport && <button className="gv-graph-toolbar-btn" onClick={handleFitToView} title={s.fitTitle}>{s.fit}</button>}
        {show.themeToggle && (
          <button
            className={`gv-graph-toolbar-btn${themeChoice === 'system' ? '' : ' active'}`}
            onClick={() => setThemeChoice(THEME_CHOICES[(THEME_CHOICES.indexOf(themeChoice) + 1) % THEME_CHOICES.length])}
            title={s.themeTitle(themeChoice, theme)}
            aria-label={s.themeLabel}
          >
            {s.theme(themeChoice)}
          </button>
        )}
        {show.transport && <>
          <button
            className={`gv-graph-toolbar-btn ${running ? 'active' : ''}`}
            onClick={handleToggleRunning}
            title={running ? s.pauseTitle : s.playTitle}
          >
            {running ? s.pause : s.play}
          </button>
          {/* Always rendered (reserving its width) so toggling Play/Pause never
              shifts the centred cluster; hidden when the simulation is paused. */}
          <span className={`gv-graph-count-fps${running ? '' : ' hidden'}`} title={s.fpsTitle}>{s.fps(fps)}</span>
        </>}
      </div>}

      {/* The playback bar: the scrubber over a valid window, and the host's controls. */}
      {(scrubbing || hasControls) && <div className={`gv-playbar${!scrubbing ? ' controls-only' : hasControls ? ' with-controls' : ''}`}>
        {scrubbing && <Scrubber window={scrubbing} playhead={playhead} onPlayheadChange={setPlayhead} label={playheadLabel} speed={speed} quietUntil={quiet} />}
        {hasControls && <div className="gv-playbar-controls">{playbackControls}</div>}
      </div>}

      {/* Control panel */}
      {show.controls && <GraphControlPanel
        params={namedParams}
        resolved={namedResolved}
        onParamChange={handleParamChange}
        onAdjust={handleForceAdjust}
        onRelayout={handleRelayout}
        layoutAxes={layoutAxes}
        present={present}
        onActiveSection={setActiveSection}
        onActivePushBucket={setActivePushBucket}
        onActiveGravityBucket={setActiveGravityBucket}
        onActivePullEdge={setActivePullEdge}
        nodeScale={nodeScale}
        onNodeScaleChange={handleNodeScaleChange}
        presets={presetMenu}
        onPreset={choosePreset}
      />}

      {/* The colour panel (top-left): the host's in place of the view's. */}
      {panel && (legend ? legend(panel) : <ColorPanel {...panel} />)}

      {/* Shortcuts panel */}
      {show.shortcuts && shortcutsOpen && (
        <div className="gv-graph-shortcuts-panel">
          <div className="gv-graph-shortcuts-title">
            {s.shortcutsTitle}
            <button className="gv-graph-shortcuts-close" onClick={() => setShortcutsOpen(false)}>&times;</button>
          </div>
          <div className="gv-graph-shortcuts-list">
            {SHORTCUTS.filter(row => show.search || row !== 'shortcutSearch').map(row => (
              <div key={row} className="gv-graph-shortcut-row">
                <kbd className="gv-graph-shortcut-key">{s[row][0]}</kbd>
                <span className="gv-graph-shortcut-desc">{s[row][1]}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
    </StringsContext.Provider>
    </FillContext.Provider>
    </TaxonomyContext.Provider>
  )
})

/** The shortcuts panel's rows, in order. */
const SHORTCUTS = [
  'shortcutTab', 'shortcutEnter', 'shortcutEscape', 'shortcutArrows', 'shortcutZoom', 'shortcutFit',
  'shortcutSearch', 'shortcutRun', 'shortcutUpstream', 'shortcutToggle', 'shortcutLasso', 'shortcutHelp',
] as const

/** The pane's own findings about the host's graph: each with its code; errors name edges the view does not draw. */
function GraphDiagnostics({ diagnostics }: { diagnostics: readonly GraphDiagnostic[] }) {
  const s = useStrings()
  const errors = diagnostics.filter(d => d.severity === 'error').length
  return (
    <details className={`gv-graph-diagnostics${errors > 0 ? ' has-errors' : ''}`} role={errors > 0 ? 'alert' : undefined}>
      <summary>{s.diagnosticsSummary(errors, diagnostics.length - errors)}</summary>
      <ul>
        {diagnostics.map((d, i) => (
          <li key={i} className={`gv-graph-diagnostic ${d.severity}`}><code>{d.code}</code>{s.diagnostic(d)}</li>
        ))}
      </ul>
    </details>
  )
}

interface GraphHoverTooltipProps {
  nodeId: string | null
  simRef: React.RefObject<Simulation | null>
  visibleEdges: GraphEdge[]
  undirected: ReadonlySet<string>
  visibleIds: Set<string>
  viewport: Viewport
  shiftHeld: boolean
  /** Whether the "dependencies / dependents" line is shown. */
  directionLine: boolean
  axisValues: boolean
  labels: AxisLabels | undefined
  /** Every node's copies by their shared key, over the whole graph. */
  copies: ReadonlyMap<string, ReadonlySet<string>>
  nodeSummaries: Map<string, string>
  // The host's action for a node, when it offers one.
  nodeAction: (node: GraphNode) => NodeAction | null
  contextOf: (node: GraphNode) => React.ReactNode[]
  // The tooltip is interactive: these keep it open while the pointer is over
  // it (so the cross-view button is clickable).
  onMouseEnter: () => void
  onMouseLeave: () => void
}

function GraphHoverTooltip({ nodeId, simRef, visibleEdges, undirected, visibleIds, viewport, shiftHeld, directionLine, axisValues, labels, copies, nodeSummaries, nodeAction, contextOf, onMouseEnter, onMouseLeave }: GraphHoverTooltipProps) {
  // Before the early returns: this is a hook, and the component bails out four
  // different ways below.
  const taxonomy = useTaxonomy()
  const engine = engineOf(taxonomy)
  const fill = useFill(taxonomy)
  const s = useStrings()
  if (!nodeId) return null
  const sim = simRef.current
  if (!sim) return null
  const node = sim.getNode(nodeId)
  if (!node) return null

  const contextLines = contextOf(node)
  const action = nodeAction(node)
  const icon = engine.nodeStyleOf(node).icon
  const fillKey = fill.of.get(node.id)

  const valuesLine = axisValues
    ? taxonomy.axes()
        .filter(a => fillKey === undefined || a.id !== fill.axis)
        .flatMap(a => { const v = a.leafOf(node); return v === OTHER ? [] : [a.value(v, labels).label] })
        .join(' · ')
    : ''

  // The composition line for a node that summarises its children (counted
  // per style value, named by its abbreviation). Degree nodes are covered by
  // the connection counts row below, so the box does not say it twice.
  const summaryKind = engine.nodeStyleOf(node).summaryKind
  const compositionLine =
    summaryKind === 'children'
      ? nodeSummaries.get(nodeId) || undefined
      : undefined

  // The node's badges, as the canvas draws them above it, in one line.
  const badgesLine = node.badges && node.badges.length > 0 ? node.badges.join(' ') : undefined

  let outgoing = 0, incoming = 0, both = 0
  for (const e of visibleEdges) {
    if (isContainment(e)) continue
    if (undirected.has(e.id)) {
      if (e.sourceId === nodeId || e.targetId === nodeId) both++
      continue
    }
    if (e.sourceId === nodeId) outgoing++
    if (e.targetId === nodeId) incoming++
  }

  // Copies indicator: when the same entity has more than one node in the
  // graph, say "copy i of N" so the user knows the halo they're seeing is
  // intentional. Count only copies that survive the current filter — a hidden
  // copy isn't a copy from the user's current point of view.
  const sisters = copies.get(copyKeyOf(node))
  const visibleCopies = sisters
    ? Array.from(sisters).filter(id => visibleIds.has(id))
    : [node.id]
  const copyCount = visibleCopies.length
  const copyIndex = copyCount > 1 ? visibleCopies.indexOf(node.id) + 1 : 0

  const [sx, sy] = worldToScreen(viewport, node.x, node.y)

  return (
    <div
      className="gv-graph-hover-tooltip"
      style={{ left: sx, top: sy }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="gv-tooltip-identity">
        {icon && <span className="gv-tooltip-type-icon">{icon}</span>}
        <span className="gv-tooltip-name">{node.name}</span>
      </div>
      {fillKey !== undefined && (
        <div className="gv-tooltip-fill">
          <span className="gv-tooltip-swatch" style={{ background: `var(${fill.keys.get(fillKey)!.cssVar})` }} />
          {fill.keys.get(fillKey)!.label}
        </div>
      )}
      {valuesLine && <div className="gv-tooltip-values">{valuesLine}</div>}
      {contextLines.map((line, i) => <div key={i} className="gv-tooltip-parent">{line}</div>)}
      {compositionLine && <div className="gv-tooltip-summary">{compositionLine}</div>}
      {badgesLine && <div className="gv-tooltip-summary">{badgesLine}</div>}
      {copyCount > 1 && (
        <div className="gv-tooltip-duplicates" title={s.hoverCopyTitle}>
          {s.hoverCopy(copyIndex, copyCount)}
        </div>
      )}
      {summaryKind !== 'none' && (outgoing > 0 || incoming > 0 || both > 0) && (
        <div className="gv-tooltip-connections">
          {outgoing > 0 && <span className="gv-tooltip-conn-out">→{outgoing}</span>}
          {incoming > 0 && <span className="gv-tooltip-conn-in">←{incoming}</span>}
          {both > 0 && <span className="gv-tooltip-conn-both">↔{both}</span>}
        </div>
      )}
      {directionLine && <div className="gv-tooltip-direction">{shiftHeld ? s.hoverDependents : s.hoverDependencies}</div>}
      {action && (
        <button
          className="gv-tooltip-cross-view"
          onClick={() => action.onSelect(node)}
          title={action.label}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

/** A hover box's context, one line or several, as lines. */
function linesOf(context: ContextLine): React.ReactNode[] {
  return context === undefined || context === null ? []
    : Array.isArray(context) ? [...(context as readonly React.ReactNode[])] : [context as React.ReactNode]
}

interface EdgeHoverTooltipProps {
  hover: EdgeHover
  /** The edge the hovered one stands for: the host's own, or a derived containment edge. */
  edge: GraphEdge
  type: EdgeTypeId | undefined
  undirected: boolean
  hostNodeOf: (id: string) => GraphNode | undefined
  onMouseEnter: () => void
  onMouseLeave: () => void
}

/** The hovered edge's box: its ends, its type's tooltip and the taxonomy's lines for it, where the pointer met it. */
function EdgeHoverTooltip({ hover, edge, type, undirected, hostNodeOf, onMouseEnter, onMouseLeave }: EdgeHoverTooltipProps) {
  const taxonomy = useTaxonomy()
  const source = hostNodeOf(edge.sourceId)
  const target = hostNodeOf(edge.targetId)
  if (!source || !target) return null
  const tooltip = type === undefined ? undefined : taxonomy.edgeTypes().find(t => t.id === type)?.tooltip
  const contextLines = linesOf(engineOf(taxonomy).edgeContextLine(edge, source, target))
  return (
    <div className="gv-graph-hover-tooltip" style={{ left: hover.x, top: hover.y }} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      <div className="gv-tooltip-identity">
        <span className="gv-tooltip-name">{source.name} {undirected ? '↔' : '→'} {target.name}</span>
      </div>
      {tooltip && <div className="gv-tooltip-summary">{tooltip}</div>}
      {contextLines.map((line, i) => <div key={i} className="gv-tooltip-parent">{line}</div>)}
    </div>
  )
}
