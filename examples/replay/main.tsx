import React from 'react'
import { createRoot } from 'react-dom/client'
import { DEFAULT_STRINGS, GraphView, useScheme } from '@jmbarzee/force-graph'
import type { Call, CallOutcome, GraphViewHandle, ThemeChoice } from '@jmbarzee/force-graph'
import { graph, startPositions, taxonomy, untouchedEdges, untouchedNodes } from './graph'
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
/** The call as its record has it; a shatter's or ripple's tooltip names an outcome the library inferred. */
const describe = (call: Call) => [
  call.id,
  call.attempt && `attempt ${call.attempt}`,
  call.outcome ? `ends: ${OUTCOME[call.outcome]}` : call.endedAt === undefined ? 'one way' : 'returns',
].filter(Boolean).join(' · ')

function App() {
  const [theme, setTheme] = React.useState<ThemeChoice>('system')
  const [playhead, setPlayhead] = React.useState<number | null>(0)
  const [speed, setSpeed] = React.useState(1)
  const [dim, setDim] = React.useState(false)
  const [hovered, setHovered] = React.useState<Call | null>(null)
  const { scopeProps } = useScheme(taxonomy, { choice: theme })
  const next = CALL_TIMES.find(t => playhead === null || t > playhead)
  // The view opens at rest on the seeded positions; settle from them.
  const view = React.useRef<GraphViewHandle>(null)
  React.useEffect(() => view.current?.setPositions(startPositions), [])
  return (
    <>
      <header className="replay-header" {...scopeProps}>
        <span>One order, replayed: each comet is a call, from the client's request to the last result.</span>
        <label>
          <input type="checkbox" checked={dim} onChange={e => setDim(e.target.checked)} /> Dim what this run didn't touch
        </label>
        <output className="replay-readout">{hovered ? describe(hovered) : 'Hover a comet, shatter or ripple to read its call'}</output>
      </header>
      <GraphView
        ref={view}
        graph={graph}
        defaultPositions={startPositions}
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
