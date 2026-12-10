/** Talk timer: elapsed time with pause / resume / reset. */
export class Timer {
  private startedAt: number | null = null;
  private accumulated = 0;

  get running(): boolean {
    return this.startedAt !== null;
  }

  elapsed(): number {
    return this.accumulated + (this.startedAt !== null ? performance.now() - this.startedAt : 0);
  }

  start(): void {
    if (this.startedAt === null) this.startedAt = performance.now();
  }

  pause(): void {
    if (this.startedAt !== null) {
      this.accumulated += performance.now() - this.startedAt;
      this.startedAt = null;
    }
  }

  toggle(): void {
    if (this.running) this.pause();
    else this.start();
  }

  reset(): void {
    this.accumulated = 0;
    this.startedAt = this.startedAt !== null ? performance.now() : null;
  }
}
