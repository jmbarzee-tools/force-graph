/** The replay layer's clock: real milliseconds that pass only while it runs, so whatever it stops on holds where it is. */
export class LayerClock {
  private held = 0
  private since = performance.now()
  private until = 0

  get running(): boolean {
    return this.now() < this.until
  }

  now(): number {
    return Math.min(this.until, this.held + performance.now() - this.since)
  }

  /** Runs the clock on from where it reads until it reads `until`, where it stops: `Infinity` runs it on, a time it has passed stops it now. */
  runUntil(until: number): void {
    this.held = this.now()
    this.since = performance.now()
    this.until = until
  }
}
