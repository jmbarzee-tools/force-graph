// The playhead's control: play/pause, a seek over the window, a reset to the
// whole window, and the clock at the playhead.

import React from 'react'
import './Scrubber.css'
import type { TimeWindow } from '../graph/model'
import { useLatest } from './graph-view/useControllable'
import { useStrings } from './graph-view/strings'

/** How long play takes across the whole window at the default speed. */
const PLAY_S = 10
const NUMBER = new Intl.NumberFormat()

interface ScrubberProps {
  window: TimeWindow
  /** A clock value in `[since, until]`, or null for the whole window. */
  playhead: number | null
  onPlayheadChange: (next: number | null) => void
  label?: (at: number) => string
  /** Clock units per real second. */
  speed?: number
}

export function Scrubber({ window: span, playhead, onPlayheadChange, label = NUMBER.format, speed = (span.until - span.since) / PLAY_S }: ScrubberProps) {
  const s = useStrings()
  const [playing, setPlaying] = React.useState(false)
  const latest = useLatest({ playhead, onPlayheadChange })

  // Play runs from the playhead (the start, from the whole window or the
  // end) to the end at `speed`, then pauses.
  React.useEffect(() => {
    if (!playing) return
    const from = latest.current.playhead
    const start = from === null || from >= span.until ? span.since : from
    let t0: number | undefined
    let id = requestAnimationFrame(function step(t) {
      t0 ??= t
      const at = Math.min(span.until, start + (speed * (t - t0)) / 1000)
      latest.current.onPlayheadChange(at)
      if (at < span.until) id = requestAnimationFrame(step)
      else setPlaying(false)
    })
    return () => cancelAnimationFrame(id)
  }, [playing, span.since, span.until, speed, latest])

  const text = playhead === null ? `${label(span.since)} – ${label(span.until)}` : label(playhead)
  const seek = (next: number | null) => {
    setPlaying(false)
    onPlayheadChange(next)
  }

  return (
    <div className="gv-scrubber">
      <button
        className="gv-scrubber-btn"
        onClick={() => setPlaying(p => !p)}
        aria-label={playing ? s.scrubberPause : s.scrubberPlay}
        title={playing ? s.scrubberPause : s.scrubberPlay}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
          {playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M2 1l9 5-9 5z" />}
        </svg>
      </button>
      <input
        className="gv-scrubber-seek"
        type="range"
        min={span.since}
        max={span.until}
        step="any"
        value={playhead ?? span.since}
        onChange={e => seek(Number(e.target.value))}
        aria-label={s.scrubberPlayhead}
        aria-valuetext={text}
      />
      <button
        className={`gv-scrubber-btn${playhead === null ? ' active' : ''}`}
        onClick={() => seek(null)}
        aria-label={s.scrubberWhole}
        title={s.scrubberWhole}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M1 2v8M11 2v8M3 6h6" />
        </svg>
      </button>
      <output className="gv-scrubber-time">
        {text}
      </output>
    </div>
  )
}
