// The playhead's control: play/pause, a seek over the window, a reset to the
// whole window, the clock at the playhead, and whether play is skipping.

import React from 'react'
import './Scrubber.css'
import type { TimeWindow } from '../graph/model'
import { useLatest } from './graph-view/useControllable'
import { useStrings } from './graph-view/strings'

/** How long play takes across the whole window at the default speed. */
const PLAY_S = 10
/** How long, in real seconds, play takes over a quiet stretch it skips. */
const SKIP_S = 0.5
/** How long before the next event, in seconds at the clock's speed, a skip lands. */
const LEAD_S = 0.25
const NUMBER = new Intl.NumberFormat()

interface ScrubberProps {
  window: TimeWindow
  /** A clock value in `[since, until]`, or null for the whole window. */
  playhead: number | null
  onPlayheadChange: (next: number | null, seek: boolean) => void
  playing: boolean
  onPlayingChange: (playing: boolean) => void
  label?: (at: number) => string
  /** Clock units per real second. */
  speed?: number
  /** Where the quiet stretch at `at` ends, or null when something is in flight there. */
  quietUntil: (at: number) => number | null
}

export function Scrubber({ window: span, playhead, onPlayheadChange, playing, onPlayingChange, label = NUMBER.format, speed = (span.until - span.since) / PLAY_S, quietUntil }: ScrubberProps) {
  const s = useStrings()
  const [skipping, setSkipping] = React.useState(false)
  const latest = useLatest({ playhead, onPlayheadChange, onPlayingChange, quietUntil })

  // Play runs from the playhead (the start, from the whole window or the
  // end) to the end at `speed`, then pauses.
  React.useEffect(() => {
    if (!playing) return
    const from = latest.current.playhead
    let at = from === null || from >= span.until ? span.since : from
    // Play's first step, off the whole window or the end, is a seek.
    let seek = at !== from
    let last: number | undefined
    let skip: { land: number; perMs: number } | undefined
    let passed = false
    let id = requestAnimationFrame(function step(t) {
      const ms = t - (last ?? t)
      last = t
      const end = latest.current.quietUntil(at)
      const land = end === null ? at : end - speed * LEAD_S
      if (skip) skip.land = Math.min(skip.land, land)
      else if (end !== null && !passed && end - at > speed) skip = { land, perMs: (land - at) / (SKIP_S * 1000) }
      if (skip && skip.land <= at) skip = undefined
      at = Math.min(span.until, at + (skip?.perMs ?? speed / 1000) * ms)
      if (skip && at >= skip.land) {
        at = skip.land
        skip = undefined
      }
      passed = end !== null && at >= end
      setSkipping(skip !== undefined)
      latest.current.onPlayheadChange(at, seek)
      seek = false
      if (at < span.until) id = requestAnimationFrame(step)
      else latest.current.onPlayingChange(false)
    })
    return () => {
      cancelAnimationFrame(id)
      setSkipping(false)
    }
  }, [playing, span.since, span.until, speed, latest])

  const text = playhead === null ? `${label(span.since)} – ${label(span.until)}` : label(playhead)
  const seek = (next: number | null) => {
    onPlayingChange(false)
    onPlayheadChange(next, true)
  }

  const notice = <>
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
      <path d="M1 2l5 4-5 4zM6 2l5 4-5 4z" />
    </svg>
    {s.scrubberSkipping}
  </>

  return (
    <div className="gv-scrubber">
      <button
        className="gv-scrubber-btn"
        onClick={() => onPlayingChange(!playing)}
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
      {/* The sizer reserves the notice's width, so the track never changes size;
          the live region beside it is always there, so a skip's text is announced. */}
      <span className="gv-scrubber-skip">
        <span className="gv-scrubber-skip-size" aria-hidden="true">{notice}</span>
        <span className="gv-scrubber-skip-live" role="status">{skipping && notice}</span>
      </span>
    </div>
  )
}
