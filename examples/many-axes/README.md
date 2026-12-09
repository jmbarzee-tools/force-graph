# Many axes — an example host

A company's service map: about a hundred services and their datastores, the
calls between them and where each stores its data. Every node carries five
axes besides its kind, so this is the filter bar and the layout controls at
their busiest.

- **Team**, **Product** and **Language** fit the layout's ceiling of 24
  columns, so the push/pull and gravity dropdowns can lay the map out by any
  of them. **Region** and **Last deployed** have up to thirty values each, so
  the dropdowns list them disabled, with their column count.
- Region wears `presentation: 'tag'` and the rest chips. Last deployed nests
  its weeks under their quarter, each quarter a chip of its own and a row in
  the colour panel.
- A datastore has no language, so it falls in Language's catch-all bucket.
- The map opens with every axis on one row of chips. A second bar, a
  `FilterBar` beside the view, starts hidden behind a toggle.
- The colouring opens from `defaultColoring`: the nodes fill by Team, ring by
  Language and glow by Product. The colour panel changes it, and an axis of
  thirty values scrolls under its picker.
- The counts under the canvas are in German, through `strings.counts`.

## Run

From the repository root:

```sh
npx vite --config examples/many-axes/vite.config.ts        # http://localhost:5180
node_modules/.bin/tsc --noEmit -p examples/many-axes/tsconfig.json
```
