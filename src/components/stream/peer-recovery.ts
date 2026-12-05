// One pending retry per peer and direction. Keep backoff across failed negotiations.
export class PeerRecovery {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private attempts = new Map<string, number>();

  schedule(id: string, retry: () => void, grace = 0) {
    if (this.timers.has(id)) return;
    const step = this.attempts.get(id) ?? 0;
    const delay = Math.max(grace, Math.min(15000, 1500 * 2 ** step)) + Math.random() * 750;
    this.timers.set(id, setTimeout(() => {
      this.timers.delete(id);
      this.attempts.set(id, Math.min(step + 1, 4));
      retry();
    }, delay));
  }

  cancel(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }

  reset(id: string) {
    this.cancel(id);
    this.attempts.delete(id);
  }

  clear() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.attempts.clear();
  }
}
