import React from 'react'
import { createRoot } from 'react-dom/client'
import { DEFAULT_STRINGS, GraphView, nodesById, useScheme } from '@jmbarzee/force-graph'
import type { Call, CallOutcome, ThemeChoice } from '@jmbarzee/force-graph'
import { graph, taxonomy, untouchedEdges, untouchedNodes } from './graph'
import './app.css'

/** Clock seconds per real second at 1×: the busy stretches stay watchable. */
const BASE_SPEED = 4
const SPEEDS = [1, 4, 16]
const CALL_TIMES = [...new Set(graph.calls!.map(c => c.calledAt))].sort((a, b) => a - b)
const label = (at: number) => `T+${at.toFixed(1)}s`

const OUTCOME: Record<CallOutcome, string> = {
  unreceived: DEFAULT_STRINGS.callUnreceived,
  failed: DEFAULT_STRINGS.callFailed,
  timedOut: DEFAULT_STRINGS.callTimedOut,
  cancelled: DEFAULT_STRINGS.callCancelled,
}
const nodeById = nodesById(graph.nodes)
const edgeById = new Map(graph.edges.map(e => [e.id, e]))
const existsAt = (id: string, at: number) => {
  const span = nodeById.get(id)!.span
  return !span || (at >= span.from && (span.until === undefined || at <= span.until))
}
/** The call reached a callee absent as it was called, or its result a caller present as it called and absent as it returned. */
const landedOnNothing = (call: Call) => {
  const edge = edgeById.get(call.edgeId)!
  return !existsAt(edge.targetId, call.calledAt) || (call.endedAt !== undefined && existsAt(edge.sourceId, call.calledAt) && !existsAt(edge.sourceId, call.endedAt))
}
const describe = (call: Call) => [
  call.id,
  call.attempt && `attempt ${call.attempt}`,
  landedOnNothing(call) ? OUTCOME.unreceived : call.outcome ? OUTCOME[call.outcome] : call.endedAt === undefined ? 'One way' : 'Returned',
].filter(Boolean).join(' · ')

function App() {
  const [theme, setTheme] = React.useState<ThemeChoice>('system')
  const [playhead, setPlayhead] = React.useState<number | null>(0)
  const [speed, setSpeed] = React.useState(1)
  const [dim, setDim] = React.useState(true)
  const [hovered, setHovered] = React.useState<Call | null>(null)
  const { scopeProps } = useScheme(taxonomy, { choice: theme })
  const next = CALL_TIMES.find(t => playhead === null || t > playhead)
  return (
    <>
      <header className="replay-header" {...scopeProps}>
        <span>One order, replayed: each comet is a call, from the client's request to the last result.</span>
        <label>
          <input type="checkbox" checked={dim} onChange={e => setDim(e.target.checked)} /> Dim what this run didn't touch
        </label>
        <output className="replay-readout">{hovered ? describe(hovered) : 'Hover a comet to read its call'}</output>
      </header>
      <GraphView
        graph={graph}
        taxonomy={taxonomy}
        theme={theme}
        onThemeChange={setTheme}
        dimmedNodes={dim ? untouchedNodes : undefined}
        dimmedEdges={dim ? untouchedEdges : undefined}
        playhead={playhead}
        onPlayheadChange={setPlayhead}
        playheadLabel={label}
        playbackSpeed={BASE_SPEED * speed}
        playbackControls={
          <>
            <button type="button" disabled={next === undefined} onClick={() => setPlayhead(next!)}>Next call</button>
            <span className="replay-speed" role="group" aria-label="Speed">
              {SPEEDS.map(s => <button key={s} type="button" aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>)}
            </span>
          </>
        }
        onCallHover={setHovered}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
