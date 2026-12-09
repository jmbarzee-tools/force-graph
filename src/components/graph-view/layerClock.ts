/** The replay layer's clock: real milliseconds that pass only while it runs, so a pause holds every comet, pulse and glow where it is. */
export class LayerClock {
  /** The layer's time when it last stopped or started. */
  private held = 0
  /** The `performance.now()` it last started at, or null while stopped. */
  private since: number | null = null

  get running(): boolean {
    return this.since !== null
  }

  now(): number {
    return this.since === null ? this.held : this.held + performance.now() - this.since
  }

  /** Starts or stops the clock; either again does nothing. */
  run(running: boolean): void {
    if (running === this.running) return
    this.held = this.now()
    this.since = running ? performance.now() : null
  }
}
