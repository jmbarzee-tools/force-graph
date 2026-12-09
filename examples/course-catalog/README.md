# Course catalog — an example host

A university course catalog drawn with `@jmbarzee/force-graph`:
faculties contain departments, departments contain courses, courses contain
labs. Prerequisite, co-requisite and recommended links cross the hierarchy, and
only the edge's own `link` tells them apart. A cross-listed course (Biochemistry
is both CHEM 310 and BIOL 310) is one node per listing, joined by a
`cross-listed` edge. Degree programmes, under the faculties that award them, are
an axis the glow reads, and catalog errors are findings.

The example imports only the package's public entry.

## Run

From the repository root:

```sh
npx vite --config examples/course-catalog/vite.config.ts        # http://localhost:5179
node_modules/.bin/tsc --noEmit -p examples/course-catalog/tsconfig.json
```

Add `?theme=dark` (or `light`) to the URL to pin the pane's theme, and
`?focus=lab:CHEM%20101L` to open framed on a lab, which the opening filter
hides.

## What each file exercises

| File | Library seam |
|---|---|
| `data.ts` | None. This is the domain data in its own shape. |
| `taxonomy.ts` | `createTaxonomy`. It declares a style axis (`entity`, which is also the allow-list filter), its values by label, glyph, colour and size under two sub-groups (the physics and the rest bands are the library's defaults), edge types (containment classified by its declared pairs and left to the library's stroke, the three requirement kinds by `match` on the `link` axis over one pair declared with array ends, a course or a lab on each side, the co-requisite `undirected`, and the `cross-listed` type by `match` on `link`, course to course and `undirected`), two filter axes with opposite `emptyMeans` (one with an `initialChosen`, the other with a catch-all labelled "No campus"), a `term` axis that does not filter and that the ring reads, a `programme` axis declaring the catalog's programmes under their faculties as sub-groups, which the glow reads, payload scalars that answer raw numbers for the frame to normalise (`normalize: 'range'` for the level), `contextLine` and `highlight`. |
| `graph.ts` | `Graph`. It writes `parentId` and no containment edge (the library derives it), sets its own `link` axis on every dependency edge (no relation: a dependency is the default) and weights it by its target's credits over the heaviest's, declares a twelve-week `window` a bucket a day and gives every requirement a daily `series` of lookups — once at registration, three study bursts that come later the higher its target's level, and once before the exam, on days of its own — scaled by its target's credits, so its total over the heaviest total is its weight (`series.test.ts`), labels its heaviest requirements with their lookup totals (`labels.test.ts`), gives a cross-listed course's nodes one `copyKey` and joins its first listing to each other with a `cross-listed` edge (`crossListed.test.ts`), rings a listing no department owns, puts each course and lab on its term, and puts each course and lab on its home programme, the first that lists it (`glow.test.ts`). |
| `App.tsx` | `labels` beside the graph, naming the campus values on their chips and the band legend. `GraphView` state props by need: `filter` controlled (the details panel narrows it), `selectedIds`/`onSelectionChange` controlled (a set rebuilt each render from the nodes reported; closing the panel clears the selection), the axes, the locks (none: one view has nothing to lock against, so no toggles) and `search` left to the view, `theme` controlled, the details panel resolving the same choice through `useScheme`. Also `TaxonomyContext`, `initialFilter`, `counts="faceted"` (each chip counts what the other axis leaves visible, a cross-listed course once), `findings`, `nodeAction` and `onNodeActivate` (details), `focus` through `useFocusRequest` (Reveal: a keyed request the view honours once its node is in the graph — widen the filter, frame, select), `withChosen`, `nodesById`/`copyGroups` and `payloadString`/`payloadNumber` for the details panel's listings, `onSettled` into `defaultPositions` through `positions.ts`, `dimmedNodes` and `dimmedEdges` (a toggle dims what is off the Autumn term, and the edges touching it), and `defaultColoring`, the glow on the programme axis with each faculty split into its programmes and the ring on the term axis, for the colour panel to change, IDST 300 opening selected: ringed, dashed, and a copy of PHIL 300. |
| `positions.ts` | `Position`. It keeps the positions `onSettled` hands over in `localStorage`, and reads them back for `defaultPositions`, so a reload opens where the nodes came to rest. |
| `main.tsx` | `themeChoiceOf`. |
| `app.css` | The pane's and the panel's `data-gv-theme`, the library's tokens on both, and the scheme's `--gv-node-<value>`. |
