// The filter bar: one section of chips per axis in the axes, each with its
// lock and its remove control, the search control, and a slot at the bottom
// the host fills with its findings. A host with more than one view renders
// it in each, so the views' toolbars stay in lockstep.
//
// How an axis's chips look is its filter's `presentation`; the bar names
// no axis. Given its records and how one matches, the bar badges the search
// matches its filter hides; a pane that computes its own passes them in.

import { TaxonomyContext } from './graph-view/useTaxonomy'
import { useFill } from './graph-view/useFill'
import type { AxisId, AxisLabels, AxisValue, AxisValues, ResolvedAxis } from '../graph/axis'
import type { Fill } from '../graph/coloring'
import { OTHER, countsOn, leavesOn } from '../graph/axis'
import type { Graph } from '../graph/model'
import type { Taxonomy } from '../graph/taxonomy'
import { useControllable, useLatest, useStable } from './graph-view/useControllable'
import { useTheme } from './graph-view/useTheme'
import type { ThemeChoice } from './graph-view/useTheme'
import { scopeStyle } from '../styles/tokens'
import type { ThemeTokens } from '../styles/tokens'
import { glyphOf } from '../graph/scheme'
import type { Theme } from '../graph/scheme'
import { useRecentlyChanged } from './graph-view/useRecentlyChanged'
import type { RecentlyChanged } from './graph-view/useRecentlyChanged'

/** One button in a filter bar. */
export interface FilterChip {
  /** Unique among the axis's chips. */
  id: string
  /** The chip's text. */
  label: string
  /** A glyph drawn before the label. */
  icon?: string
  /** Hover text, when the label alone does not identify the chip; absent, "Show/Hide <label>". */
  tooltip?: string
  /** The leaves it covers, toggled as a unit — "any on" turns them all off. */
  leaves: readonly AxisValue[]
  /** A sub-group's chips for its children; [] for a leaf. */
  children: readonly FilterChip[]
}

/**
 * The chips over the leaves the data presents, as a tree: the declared
 * values in tree order, a sub-group only where a leaf below it is present,
 * then the undeclared leaves as presented, then the catch-all.
 */
export function chipsOf(axis: ResolvedAxis, leaves: readonly AxisValue[], labels?: AxisLabels): FilterChip[] {
  const present = new Set(leaves)
  const declared = axis.valuesOver([])
  const chip = (v: AxisValue): FilterChip[] => {
    const below = axis.children(v)
    const children = below.flatMap(chip)
    const covered = below.length === 0 ? (present.has(v) ? [v] : []) : children.flatMap(c => c.leaves)
    if (covered.length === 0) return []
    const { label, icon, tooltip } = axis.value(v, labels)
    return [{ id: v, label, icon: icon || undefined, tooltip, leaves: covered, children }]
  }
  const known = new Set([...declared, OTHER])
  return [...declared.filter(v => axis.ancestors(v).length === 0), ...leaves.filter(v => !known.has(v)), OTHER].flatMap(chip)
}

/** The fill key a chip wears: the first of its value and its sub-groups that the fill has a key for, on the axis the fill follows; undefined is neutral. */
export function tintOf(chip: FilterChip, axis: ResolvedAxis, fill: Fill): string | undefined {
  return axis.id === fill.axis ? [chip.id, ...axis.ancestors(chip.id)].find(v => fill.keys.has(v)) : undefined
}

/** Whether a chip's leaves are all chosen, none, or some. */
function pressedOf(chip: FilterChip, chosen: AxisChosen): boolean | 'mixed' {
  const on = chip.leaves.filter(v => selects(chosen, v)).length
  return on === chip.leaves.length || (on > 0 && 'mixed')
}
import { hiddenMatchesOf, passesChosen, chosenOn } from '../filter/types'
import { NO_OVERRIDES } from '../filter/linked'
import type { LinkedViewState } from '../filter/linked'
import React from 'react'
import './FilterBar.css'
import { changedAxes, filterAxesOf, filterStatesEqual, isEmptyChosen, isOnly, listEqual, lockedFor, locksEqual, seedChosen, selects, chosenEqual, withLock, withChosen, withValues, onlyValues } from '../filter/types'
import type { AxisChosen, FilterAxis, FilterState, AxisLocks, HiddenMatches } from '../filter/types'
import { LockToggle } from './LockToggle'
import { SearchIcon } from './icons/SearchIcon'
import { StringsContext, stringsOf, useStrings } from './graph-view/strings'
import type { GraphViewStrings } from './graph-view/strings'

const NO_LOCKS: ReadonlySet<string> = new Set()

/** The search control's state. */
export interface SearchState {
  /** The text searched for. */
  query: string
  /** Whether the control is open. */
  active: boolean
}

/** Which of the bar's own controls are offered: the search on by default, the lock toggles when the host controls `locks` or asks here. */
export interface FilterBarChrome {
  /** The search control. */
  search?: boolean
  /** The lock toggle on each axis — meaningful only to a host with a second view to lock against. */
  locks?: boolean
}

/**
 * The bar's inputs. The filter and its callback are the one requirement; the
 * values each axis offers come from `available` or from `graph` — one of the
 * two — and everything else the pane supplies for its own bar has a default
 * here, so a host's second view renders the same bar without rebuilding the
 * pane's internals.
 */
export type FilterBarProps<R extends SearchRecord = SearchRecord> = FilterBarBaseProps<R> & (
  | {
      /** The leaves available per axis, `OTHER` among them to offer the catch-all's chip — the one source every axis's chips are built from; an axis with no entry renders an empty, disabled section rather than vanishing. */
      available: ReadonlyMap<AxisId, readonly AxisValue[]>
      graph?: undefined
    }
  | {
      /** The graph the bar filters: the values each axis offers are read off its nodes. */
      graph: Graph
      available?: undefined
    }
)

/** A record the bar's search runs over: its id, and its values per axis. */
type SearchRecord = { id: string; values?: AxisValues }

interface FilterBarBaseProps<R extends SearchRecord> {
  /** The taxonomy, when not supplied through `TaxonomyContext`. */
  taxonomy?: Taxonomy
  /** Names for values, per axis, ahead of the taxonomy's; a chip stays its value. */
  labels?: AxisLabels
  /** Which controls are offered. Default: the search; the lock toggles when the host controls `locks` with `onLocksChange`. */
  chrome?: FilterBarChrome
  /**
   * The bar's theme: a choice, or the resolved theme a pane hands it.
   * Default `system` — the nearest ancestor's `data-theme`, else the OS. The
   * bar carries the scheme's variables and its `data-gv-theme` on its own root,
   * so its chips read their tints without a wrapper.
   */
  theme?: ThemeChoice
  /** What `system` resolves to, for a host that knows its own theme. Given, the bar reads no ancestor's `data-theme` and no OS preference for it. */
  systemTheme?: Theme
  /** Per theme, the tokens `createTheme` overrides on the bar's root. A pane's bar takes the pane's. */
  tokens?: ThemeTokens
  /** Chip badge counts per axis and value, read by the host off its own data. Absent: the graph's entity counts (the copies of one `copyKey` once) when `graph` is given, else no badges; `faceted`, those counts under the other axes' choices (needs `graph`; with only `available`, no badges). */
  counts?: ReadonlyMap<AxisId, ReadonlyMap<AxisValue, number>> | 'faceted'
  filter: FilterState
  /** Every change the user makes, with the axis they changed — for a host that keeps which axes are the user's (`reseedFilter`). */
  onFilterChange: (next: FilterState, touched: readonly AxisId[]) => void
  /** Which axes are locked. Controlling it with `onLocksChange` shows the lock toggles; a value without its callback is read-only and shows none unless `chrome.locks` asks. */
  locks?: AxisLocks
  onLocksChange?: (next: AxisLocks) => void
  /** Axes a focus just overrode the lock of. The bar flashes them once, for 600 ms, whenever `key` changes; the host need not clear it. */
  overriddenLocks?: LinkedViewState['overriddenLocks']
  /** The values that just turned on, per axis — drives the chip flash. Default: tracked here from the filter's changes. */
  recentlyChanged?: RecentlyChanged
  /** The search control. Default: the bar's own, closed and empty. */
  search?: SearchState
  onSearchChange?: (next: SearchState) => void
  /** The search input, for a host that focuses it from its own shortcut. Absent, a shown bar binds `/` to it while focus is not in an editable field. */
  searchInputRef?: React.RefObject<HTMLInputElement | null>
  /** The bar's words, over `DEFAULT_STRINGS`. */
  strings?: Partial<GraphViewStrings>
  /** Every record the view holds, shown or hidden: with `matches`, the bar badges each chip with the matches it hides and the search with their total. */
  records?: readonly R[]
  /** Whether a record matches the search's query. */
  matches?: (record: R, query: string) => boolean
  /** A host's own `hiddenMatchesOf` result, which sets every badge. Default: read off `records`. */
  hiddenMatches?: Pick<HiddenMatches, 'hiddenCount' | 'hiddenByAxis'>
  /** The axes shown, in order; may be empty. Default: every declared axis, editable in place. */
  axes?: readonly AxisId[]
  /** Omitted by a host that controls the axes and does not want it edited in place. */
  onAxesChange?: (next: readonly AxisId[]) => void
  /** The host's findings bars, rendered under the chips. */
  findings?: React.ReactNode
  /** Flash the whole bar once whenever this value changes to something truthy — a counter a host bumps when its data reloads. */
  refreshFlash?: boolean | number
}

function rendered(element: HTMLElement): boolean {
  for (let e: HTMLElement | null = element; e; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false
  return true
}

/** The height of the first line of a row's items, laid out at these offsets from its top. */
export function firstLine(items: readonly { top: number; bottom: number }[]): number {
  const onIt = items.filter(i => i.top < items[0].bottom)
  return onIt.length ? Math.max(...onIt.map(i => i.bottom)) : 0
}

/** A row's first line of chips, down to the foot of any sub-group that ends before the next line starts, and how many of its chips lie below it. */
export function rowLine(items: readonly { top: number; bottom: number }[], chips: readonly { top: number; bottom: number }[]): { height: number; rest: number } {
  const line = firstLine(chips)
  const next = Math.min(...chips.filter(c => c.top >= line).map(c => c.top))
  const height = Math.max(line, ...items.filter(i => i.bottom <= next).map(i => i.bottom))
  return { height, rest: chips.filter(c => c.top >= height).length }
}

/** The axes a change of filter opens: those whose choice changed, but for the ones it leaves as they are. */
export function axesOpenedBy(prev: FilterState, next: FilterState, leftAsIs: readonly AxisId[]): AxisId[] {
  return changedAxes(prev, next).filter(axis => !leftAsIs.includes(axis))
}

/** The axes a filter re-seeded: their presented values changed between two readings, and the filter selects their seed. */
export function axesReseeded(taxonomy: Taxonomy, prev: ReadonlyMap<string, readonly string[]>, next: ReadonlyMap<string, readonly string[]>, filter: FilterState): AxisId[] {
  return filterAxesOf(taxonomy, [...new Set([...prev.keys(), ...next.keys()])]).filter(a => {
    const leaves = next.get(a.id) ?? []
    return !listEqual(prev.get(a.id) ?? [], leaves) && chosenEqual(chosenOn(filter, a.id), seedChosen(a, leaves))
  }).map(a => a.id)
}

/** An axis's chips: until it is open, the first line of them and a count of the rest, which opens it. */
function ChipRow({ className, open, onOpenChange, children }: {
  className: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}) {
  const s = useStrings()
  const ref = React.useRef<HTMLDivElement>(null)
  const [line, setLine] = React.useState({ height: 0, rest: 0 })
  // Measured before paint on every render, since chips, counts and badges
  // change widths, and again whenever the pane's width moves the wrap.
  const measure = React.useCallback(() => {
    const row = ref.current!
    const group = row.querySelector<HTMLElement>(':scope > .gv-header-axis-label + .gv-chip-subgroup')
    if (group) {
      delete group.dataset.breaks
      group.style.flexBasis = ''
      const label = group.previousElementSibling as HTMLElement
      if (group.offsetTop > label.offsetTop + label.offsetHeight) {
        group.dataset.breaks = ''
        group.style.flexBasis = `${row.offsetLeft + row.offsetWidth - label.offsetLeft - label.offsetWidth - parseFloat(getComputedStyle(row).columnGap)}px`
      }
    }
    const at = (items: Iterable<Element>) => [...items].map(item => {
      const { offsetTop, offsetHeight } = item as HTMLElement
      return { top: offsetTop - row.offsetTop, bottom: offsetTop - row.offsetTop + offsetHeight }
    })
    const next = rowLine(at(row.children), at(row.querySelectorAll(':scope > :not(.gv-chip-subgroup), .gv-chip-subgroup > :not(.gv-chip-subgroup)')))
    setLine(prev => (prev.height === next.height && prev.rest === next.rest ? prev : next))
  }, [])
  React.useLayoutEffect(measure)
  React.useEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [measure])
  const collapsed = !open && line.rest > 0
  return (
    <>
      <div
        ref={ref}
        className={`${className}${collapsed ? ' collapsed' : ''}`}
        style={collapsed ? { maxHeight: line.height } : undefined}
        // A chip reached by keyboard past the first line opens the axis, so focus is never on a chip out of sight.
        onFocus={e => { if (collapsed && e.target.offsetTop - ref.current!.offsetTop >= line.height) onOpenChange(true) }}
      >
        {children}
      </div>
      {line.rest > 0 && (
        <button
          className="gv-header-more"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          title={open ? s.rowLessTitle : s.rowMoreTitle(line.rest)}
        >{open ? s.rowLess : s.rowMore(line.rest)}</button>
      )}
    </>
  )
}

/** The classes a section's chips wear, by the axis's declared presentation. */
const LOOKS = {
  chip: { sectionClass: 'gv-chip-section', rowClass: 'gv-chip-row', chipClass: 'gv-chip', modifierPrefix: 'gv-chip', activeClass: 'active', iconClass: 'gv-chip-icon', labelClass: 'gv-chip-label' },
  tag: { sectionClass: 'gv-tag-section', rowClass: 'gv-tag-row', chipClass: 'gv-tag', modifierPrefix: '', activeClass: 'selected', iconClass: 'gv-tag-icon', labelClass: 'gv-tag-label' },
} as const

/**
 * The shared filter bar: a section of chips per axis shown with its lock and
 * remove controls, the add-axis control, the search control, and the host's
 * findings under them. The pane renders it for itself; a host renders it in
 * a second view with the same props, through `useLinkedViews`.
 */
export function FilterBar<R extends SearchRecord = SearchRecord>({
  taxonomy: taxonomyProp,
  labels,
  chrome,
  theme: themeChoice = 'system',
  systemTheme,
  tokens,
  counts: hostCounts,
  available: hostAvailable,
  graph,
  filter: filterProp,
  onFilterChange,
  locks: locksProp,
  onLocksChange,
  overriddenLocks = NO_OVERRIDES,
  recentlyChanged: hostRecentlyChanged,
  search: searchProp,
  onSearchChange,
  searchInputRef: hostInputRef,
  strings,
  records,
  matches,
  hiddenMatches,
  findings,
  refreshFlash,
  axes: hostAxes,
  onAxesChange,
}: FilterBarProps<R>) {
  const fromContext = React.useContext(TaxonomyContext)
  const taxonomy = taxonomyProp ?? fromContext
  if (!taxonomy) throw new Error('FilterBar has no taxonomy: pass `taxonomy`, or mount it inside <TaxonomyContext.Provider value={…}>.')
  const fill = useFill(taxonomy)
  const s = React.useMemo(() => stringsOf(strings), [strings])
  // The filter, locks and axes compared by content, as the pane compares
  // them: a host rebuilding one each render changes nothing here.
  const filter = useStable(filterProp, filterStatesEqual)
  const [rawLocks, setLocks] = useControllable(locksProp, onLocksChange, () => new Map<string, boolean>(), 'locks')
  const locks = useStable(rawLocks, locksEqual)
  const showLocks = chrome?.locks ?? (locksProp !== undefined && onLocksChange !== undefined)
  const showSearch = chrome?.search ?? true
  // The lock flash is the bar's: a new key lights the overridden locks for
  // 600 ms and goes out by itself, so a host passes the reconciler's answer
  // and nothing more.
  const [flashing, setFlashing] = React.useState<ReadonlySet<string>>(NO_LOCKS)
  React.useEffect(() => {
    // Every new key sets the state, an empty set included: the cleanup has
    // already cancelled the previous timer, so an empty set arriving mid-flash
    // must put the light out itself.
    setFlashing(overriddenLocks.axes)
    if (overriddenLocks.axes.size === 0) return
    const timer = setTimeout(() => setFlashing(NO_LOCKS), 600)
    return () => clearTimeout(timer)
  }, [overriddenLocks.key]) // eslint-disable-line react-hooks/exhaustive-deps
  // The whole-bar flash likewise: once per change of the value, not for as
  // long as a boolean stays set.
  const [refreshing, setRefreshing] = React.useState(false)
  React.useEffect(() => {
    if (!refreshFlash) return
    setRefreshing(true)
    const timer = setTimeout(() => setRefreshing(false), 600)
    return () => clearTimeout(timer)
  }, [refreshFlash])
  const [rawAxes, setAxes] = useControllable(hostAxes, onAxesChange, () => filterAxesOf(taxonomy).map(a => a.id), 'axes')
  const axes = useStable(rawAxes, listEqual)
  const axesEditable = hostAxes === undefined || onAxesChange !== undefined
  const [search, setSearch] = useControllable(searchProp, onSearchChange, () => ({ query: '', active: false }), 'search')
  const { query: searchQuery, active: searchActive } = search
  const ownInputRef = React.useRef<HTMLInputElement>(null)
  // React 18's types refuse a RefObject<T | null> as an element's ref; React 19's useRef(null) makes one.
  const searchInputRef = (hostInputRef ?? ownInputRef) as React.RefObject<HTMLInputElement>
  // The bar's own theme and scheme, on its root: a second view's bar needs
  // no wrapper to read its tints, and a pane's bar is handed the resolved one.
  const rootRef = React.useRef<HTMLDivElement>(null)
  const theme = useTheme(rootRef, themeChoice, systemTheme)
  const schemeStyle = React.useMemo(() => scopeStyle(taxonomy, theme, tokens, fill), [taxonomy, theme, tokens, fill])
  // The add-axis menu, open while the user picks among several.
  const [addOpen, setAddOpen] = React.useState(false)
  const labelOf = (id: string) => taxonomy.axis(id)?.label ?? id
  // Which axes show every chip: none at first, then those a change from
  // outside the bar touched, and those the user opened.
  const [open, setOpen] = React.useState<ReadonlySet<string>>(() => new Set())
  const setAxisOpen = (axis: string, to: boolean) => setOpen(prev => {
    const next = new Set(prev)
    if (to) next.add(axis)
    else next.delete(axis)
    return next
  })
  const clicked = React.useRef<readonly AxisId[]>([])
  const change = (next: FilterState, axis: AxisId) => {
    clicked.current = [axis]
    onFilterChange(next, [axis])
  }
  // Leaves for every filtering axis, not only the shown ones: an axis the
  // user removed is offered back by "+" only if its leaves are known.
  const valuesByAxis = React.useMemo(
    () => hostAvailable ?? new Map(filterAxesOf(taxonomy).map(a => [a.id, graph ? leavesOn(a, graph.nodes) : []])),
    [hostAvailable, graph, taxonomy],
  )
  const tracked = useRecentlyChanged(filter, valuesByAxis)
  const recentlyChanged = hostRecentlyChanged ?? tracked
  // Opened before paint, so the chips that turned on flash in view. An axis
  // whose values changed since the last filter change and whose choice is
  // their seed is being re-seeded, and stays as it is.
  const seenFilter = React.useRef(filter)
  const seenValues = React.useRef(valuesByAxis)
  React.useLayoutEffect(() => {
    const opened = axesOpenedBy(seenFilter.current, filter, [...clicked.current, ...axesReseeded(taxonomy, seenValues.current, valuesByAxis, filter)])
    seenFilter.current = filter
    seenValues.current = valuesByAxis
    clicked.current = []
    if (opened.length > 0) setOpen(prev => new Set([...prev, ...opened]))
  }, [filter]) // eslint-disable-line react-hooks/exhaustive-deps
  const counts = React.useMemo(
    () => (typeof hostCounts === 'object' ? hostCounts : graph && countsOn(graph.nodes, axes, { taxonomy, filter: hostCounts && filter })),
    [hostCounts, graph, axes, hostCounts === 'faceted' && filter, taxonomy],
  )
  const hidden = React.useMemo(() => {
    if (hiddenMatches) return hiddenMatches
    if (!records || !matches || !searchQuery) return undefined
    const visibleIds = new Set(records.filter(node => passesChosen({ filter, taxonomy, axes, node })).map(r => r.id))
    return hiddenMatchesOf({ nodes: records, filter, taxonomy, axes, visibleIds, matches: r => matches(r, searchQuery) })
  }, [hiddenMatches, records, matches, searchQuery, filter, taxonomy, axes])
  const hiddenCount = hidden?.hiddenCount ?? 0

  // What a section is made of: the values the host read off its data, their
  // counts and hidden matches, and the classes its declared presentation
  // wears. Every axis renders, declared or not — an axis in the list must be
  // visible and removable, whatever the taxonomy says of it.
  const lookFor = (axis: string, filtering?: FilterAxis) => ({
    leaves: [...(valuesByAxis.get(axis) ?? [])],
    counts: counts?.get(axis),
    hidden: hidden?.hiddenByAxis.get(axis),
    ...LOOKS[filtering?.filter.presentation ?? 'chip'],
  })

  // Axes the host declares that the bar is not already showing.
  const addable = filterAxesOf(taxonomy)
    .map(a => a.id)
    .filter(id => !axes.includes(id) && (valuesByAxis.get(id)?.length ?? 0) > 0)
  // The menu is for a choice: with fewer than two to choose from it closes,
  // so a stale open flag cannot show it again on a later render.
  React.useEffect(() => { if (addable.length < 2) setAddOpen(false) }, [addable.length])

  const openSearch = () => {
    if (!searchActive) setSearch({ query: searchQuery, active: true })
    setTimeout(() => searchInputRef.current?.focus(), 50)
  }
  const toggleSearch = () => (searchActive ? setSearch({ query: '', active: false }) : openSearch())

  const bindsSlash = showSearch && hostInputRef === undefined
  const openSearchRef = useLatest(openSearch)
  React.useEffect(() => {
    if (!bindsSlash) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input, textarea, select'))) return
      if (!rootRef.current || !rendered(rootRef.current)) return
      e.preventDefault()
      openSearchRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [bindsSlash, openSearchRef])

  return (
    <StringsContext.Provider value={s}>
    <div className={`gv-canvas-header${refreshing ? ' refresh-flash' : ''}`} ref={rootRef} data-gv-theme={theme} style={schemeStyle}>
      {axes.map(axis => {
        // An axis the taxonomy does not declare filters nothing and offers no
        // chips; it renders as its header, a note and the remove control, so
        // an axis in the list is always visible and always removable.
        const [filtering] = filterAxesOf(taxonomy, [axis])
        const label = labelOf(axis)
        const look = lookFor(axis, filtering)
        const chips = filtering ? chipsOf(filtering, look.leaves, labels) : []
        // No values to offer: the header and its remove control render anyway.
        const empty = chips.length === 0

        const chosen = chosenOn(filter, axis)
        const locked = lockedFor(locks, axis)
        // An `emptyMeans: 'all'` axis with nothing chosen is not "off" — it is
        // matching everything, and the chips say so rather than reading as a
        // filter that hides the lot.
        const allIncluded = isEmptyChosen(chosen) && filtering?.filter.emptyMeans === 'all'
        const sum = (chip: FilterChip, of: ReadonlyMap<AxisValue, number> | undefined) => chip.leaves.reduce((n, v) => n + (of?.get(v) ?? 0), 0)
        const render = (chip: FilterChip): React.ReactNode => {
          const pressed = pressedOf(chip, chosen)
          const isChanged = chip.leaves.some(v => recentlyChanged.get(axis)?.has(v))
          const hiddenCount = sum(chip, look.hidden)
          const count = look.counts && sum(chip, look.counts)
          const tint = filtering && tintOf(chip, filtering, fill)
          const style = tint === undefined ? undefined : ({ ['--gv-chip-tint' as string]: `var(${fill.keys.get(tint)!.cssVar})` } as React.CSSProperties)
          const pair = tint === undefined ? undefined : fill.keys.get(tint)!.color[theme]
          const disc = pair && { background: pair.fill, color: glyphOf(pair) }
          const cls = [
            look.chipClass,
            allIncluded ? 'all-included' : (pressed ? look.activeClass : ''),
            look.modifierPrefix ? `${look.modifierPrefix}-${chip.id}` : '',
            look.chipClass === 'gv-chip' && tint === undefined ? 'untinted' : '',
            isChanged ? 'recently-changed' : '',
          ].filter(Boolean).join(' ')
          // A chip standing for none of the axis's values, or all of them, has no "only".
          const offersOnly = chip.leaves.length > 0 && look.leaves.some(v => !chip.leaves.includes(v))
          const emptyAll = filtering?.filter.emptyMeans === 'all'
          const only = () => change(withChosen(filter, axis, onlyValues(chosen, chip.leaves, look.leaves, emptyAll)), axis)
          const hint = isOnly(chosen, chip.leaves, look.leaves, emptyAll) ? s.chipAll : s.chipOnly(chip.label)
          // A keyboard activation may not carry Alt on its click, so Alt+Enter and Alt+Space are taken here, the key's own click withheld.
          const altKey = (e: React.KeyboardEvent) => offersOnly && e.altKey && (e.key === 'Enter' || e.key === ' ')
          const button = (
            <button
              key={chip.id}
              type="button"
              aria-pressed={pressed}
              className={cls}
              style={style}
              onClick={e => (e.altKey && offersOnly ? only() : change(withChosen(filter, axis, withValues(chosen, chip.leaves, pressed === false)), axis))}
              onKeyDown={e => { if (altKey(e)) { e.preventDefault(); only() } }}
              onKeyUp={e => { if (altKey(e)) e.preventDefault() }}
              title={`${chip.tooltip ?? (pressed ? s.chipHide(chip.label) : s.chipShow(chip.label))}${offersOnly ? ` · ${hint}` : ''}`}
            >
              {chip.icon && <span className={look.iconClass + (disc ? ' gv-chip-icon-on-fill' : '')} style={disc}>{chip.icon}</span>}
              <span className={look.labelClass}>{chip.label}</span>
              {count !== undefined && <span className="gv-header-chip-count">{count}</span>}
              {hiddenCount > 0 && (
                <span className="gv-header-hidden-badge" title={s.chipHidden(hiddenCount)}>
                  {hiddenCount}
                </span>
              )}
            </button>
          )
          return chip.children.length === 0 ? button : (
            <span key={chip.id} className="gv-chip-subgroup" role="group" aria-label={chip.label} style={style}>
              {button}
              {chip.children.map(render)}
            </span>
          )
        }

        return (
          <React.Fragment key={axis}>
            <div className={`${look.sectionClass}${locked ? ' section-locked' : ''}`}>
              <ChipRow className={look.rowClass} open={open.has(axis)} onOpenChange={to => setAxisOpen(axis, to)}>
                <span className="gv-header-axis-label">{label}</span>
                {empty && (
                  <span className="gv-header-axis-empty" title={filtering ? s.axisEmptyTitle(label) : s.axisUndeclaredTitle(label)}>
                    {filtering ? s.axisEmpty(label) : s.axisUndeclared}
                  </span>
                )}
                {chips.map(render)}
              </ChipRow>
              {showLocks && filtering && (
                <LockToggle
                  locked={locked}
                  onClick={() => setLocks(withLock(locks, axis, !locked))}
                  flashing={flashing.has(axis)}
                  label={label}
                />
              )}
              {axesEditable && (
                <button
                  className="gv-header-remove"
                  onClick={() => {
                    // Removing an axis also stops it filtering. Keeping the
                    // choice would leave the view filtered by something with
                    // no on-screen representation and no way to reach it —
                    // invisible state that reads as a bug.
                    //
                    // "Stops filtering" is NOT "empty", and that difference is
                    // this axis's `emptyMeans` again. On a narrowing axis an
                    // empty choice matches everything; on an allow-list it
                    // matches NOTHING, so clearing it would blank the view
                    // instead of unfiltering it. Match-everything is therefore empty for
                    // one and an exclusion of nothing for the other.
                    change(withChosen(
                      filter,
                      axis,
                      filtering?.filter.emptyMeans !== 'none' ? new Set<string>() : { except: new Set<string>() },
                    ), axis)
                    setAxes(axes.filter(d => d !== axis))
                    setAxisOpen(axis, false)
                  }}
                  title={s.axisRemove(label)}
                >×</button>
              )}
            </div>
            <div className="gv-header-divider" />
          </React.Fragment>
        )
      })}

      {axesEditable && addable.length > 0 && (
        <div className="gv-header-add">
          <button
            className="gv-header-add-button"
            onClick={() => (addable.length === 1 ? setAxes([...axes, addable[0]!]) : setAddOpen(open => !open))}
            title={addable.length === 1 ? s.axisAdd(labelOf(addable[0]!)) : s.axisAddMenu}
            aria-haspopup={addable.length > 1 ? 'menu' : undefined}
            aria-expanded={addable.length > 1 ? addOpen : undefined}
          >+</button>
          {addOpen && addable.length > 1 && (
            <div className="gv-header-add-menu" role="menu" onKeyDown={e => { if (e.key === 'Escape') setAddOpen(false) }}>
              {addable.map(id => (
                <button key={id} role="menuitem" className="gv-header-add-menu-item" onClick={() => { setAxes([...axes, id]); setAddOpen(false) }}>
                  {labelOf(id)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="gv-header-divider" />

      {showSearch && <div className="gv-header-controls-section">
        <div className={`gv-header-search ${searchActive ? 'active' : ''}`}>
          <button className="gv-header-search-toggle" onClick={toggleSearch} title={s.searchTitle(bindsSlash ? '/' : null)}>
            <SearchIcon size={14} />
          </button>
          {searchActive && (
            <input
              ref={searchInputRef}
              className="gv-header-search-input"
              type="text"
              placeholder={s.searchPlaceholder}
              value={searchQuery}
              onChange={e => setSearch({ query: e.target.value, active: true })}
              onKeyDown={e => { if (e.key === 'Escape') toggleSearch() }}
            />
          )}
          {hiddenCount > 0 && (
            <span className="gv-header-search-badge" title={s.searchHidden(hiddenCount)}>
              +{hiddenCount}
            </span>
          )}
        </div>
      </div>}

      {findings}
    </div>
    </StringsContext.Provider>
  )
}
