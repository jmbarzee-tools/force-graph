# Replay — an example host

One execution of an invented order service, replayed on its graph. A
storefront `client` starts an `order` workflow, which reserves stock, asks
`fraud-check` in another namespace through Nexus, charges the card on the third
attempt, runs a `payment` child, sleeps on a durable timer, then starts a
`shipping` child that ends before its courier booking returns. The clock is
seconds since the client's request, labelled `T+12.4s`, and plays at 4 clock
seconds per real second at 1×.

The calls are in [`graph.ts`](graph.ts), one per line, grouped by the moment in
the story.

| Feature | Where the example shows it |
|---|---|
| Comets cross in a fixed time (#216) | Every comet takes the same real time to cross, at 1×, 4× or 16×. The example has calls, not `series`. |
| The host's clock (#217) | `window` is 0 to 600 s; `playheadLabel` writes `T+…s`; `playbackSpeed` is 4 × the speed picker. |
| Calls (#218) | `reserve-stock` waits at its rim from T+2 to T+5, then `charge-card` wears the busy ring; `start-order` is one way; `send-receipt` never starts and waits at its rim until it times out. |
| Lanes (#219) | `fraud-check` returns at T+18: its call and result run in two lanes on one edge, the result's head hollow. |
| Comets per edge type (#220) | Start, signal, activity, child and Nexus edges each have their own stroke and their own forward and reverse comet colours, in both themes. |
| Skipping (#221) | Play from T+58: the durable timer's five quiet minutes pass in half a second, and the bar says "Skipping a quiet stretch". |
| Spans (#222) | `shipping` exists from T+380 to T+430; `order` ends at T+560. |
| Dimming (#223) | "Dim what this run didn't touch", on by default, dims `refund`, `restock` and their edges, derived from the calls. |
| Edge labels (#224) | Each edge the run crossed is labelled with how many times, `×3` on `charge-card`, derived from the calls. |
| End marks (#225) | `charge-card` failed then timed out, the first `book-courier` booking is cancelled, `send-receipt` times out, and the courier's late result and the client's `change-address` signal land on an ended `shipping`. "Whole window" shows every mark at once. |
| Host controls in the bar (#226) | "Next call" seeks to the next call after the playhead; 1×, 4× and 16× pick the speed. Hovering a comet or a mark shows its call beside the caption, through `onCallHover`. |

## Run

From the repository root:

```sh
npx vite --config examples/replay/vite.config.ts        # http://localhost:5192
node_modules/.bin/tsc --noEmit -p examples/replay/tsconfig.json
```
