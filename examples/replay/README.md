# Replay — an example host

One execution of an invented order service, replayed on its graph: a
storefront `client` starts an `order` workflow, which reserves stock, checks
for fraud through Nexus, charges the card, runs a `payment` child, sleeps on a
durable timer and then starts a `shipping` child that ends before its courier
booking returns. The clock is seconds since the client's request, and the calls
are in [`graph.ts`](graph.ts), one per line, grouped by the moment in the story.

| Feature | Where | When to look |
|---|---|---|
| Comets cross in a fixed time | every comet, at 1×, 4× or 16× | any time |
| The host's clock | `T+…s` in the bar; 1× is 4 clock seconds per real second | any time |
| A call waits, then the callee is busy | `reserve-stock` | T+2 to T+9 |
| A call that never starts | `send-receipt`, waiting at its rim until it times out | T+470 to T+530 |
| Call and result in two lanes | `charge-card`: attempt 1's result and attempt 2's call cross | T+26 |
| Comets per edge type | start, signal, activity, child and Nexus edges, each call brighter than its edge and each result darker | any time, in both themes |
| A quiet stretch skipped | the durable timer; the bar says "Skipping a quiet stretch" | play from T+58 |
| A node's span | `payment` T+44 to T+56, `shipping` T+380 to T+430, `order` until T+560 | around those times |
| Dimming | "Dim what this run didn't touch" dims `refund`, `restock` and their edges | any time |
| Edge labels | how many calls each edge carried, `×3` on `charge-card` | any time |
| End marks | failed and timed out on `charge-card`; cancelled on `book-courier`; timed out on `send-receipt`; the courier's late result and the client's signal never received by `shipping` | T+24, T+34, T+392, T+450, T+460, T+530, or "Whole window" for all |
| Controls in the bar | "Next call" seeks to the next call; 1×, 4× and 16× pick the speed | any time |
| Hover | a comet or mark fills the readout beside the caption, through `onCallHover` | any time |

## Run

From the repository root:

```sh
npx vite --config examples/replay/vite.config.ts        # http://localhost:5192
node_modules/.bin/tsc --noEmit -p examples/replay/tsconfig.json
```
