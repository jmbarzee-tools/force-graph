# Many axes — an example host

Five filter axes of thirty values each, on a graph with no edges: the filter
bar at its busiest. Region wears `presentation: 'tag'` and the rest chips, and
Week nests its weeks ten to a sub-group, each a chip of its own and a row in
the colour panel. It opens with every axis on one row of chips, and the canvas
in view. A second bar, a `FilterBar` beside the view, starts hidden behind a
toggle. The colouring opens from `defaultColoring` and the colour panel changes
it: the nodes fill by Team, Team 1 switched off to neutral, and the chips and
the hover box wear the same colours; they ring by Product and glow by Region,
thirty values to a tab, which scroll under its picker. The counts under the
canvas are in German, through `strings.counts`.

## Run

From the repository root:

```sh
npx vite --config examples/many-axes/vite.config.ts        # http://localhost:5180
node_modules/.bin/tsc --noEmit -p examples/many-axes/tsconfig.json
```
