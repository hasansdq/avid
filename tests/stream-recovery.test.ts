import { expect, test } from "bun:test";
import { PeerRecovery } from "../src/components/stream/peer-recovery";

test("peer retries stay independent, deduplicate, back off and continue beyond 12 attempts", () => {
  const pending = new Map<number, { run: () => void; delay: number }>();
  const clock = globalThis.setTimeout;
  const cancel = globalThis.clearTimeout;
  let id = 0;
  try {
    globalThis.setTimeout = ((run: () => void, delay: number) => {
      pending.set(++id, { run, delay });
      return id;
    }) as unknown as typeof setTimeout;
    globalThis.clearTimeout = ((key: number) => pending.delete(key)) as unknown as typeof clearTimeout;
    const recovery = new PeerRecovery();
    let calls = 0;
    const retry = () => { calls++; };
    for (let i = 0; i < 10; i++) recovery.schedule(String(i), retry);
    recovery.schedule("0", retry);
    expect(pending.size).toBe(10);
    for (let i = 1; i < 10; i++) recovery.reset(String(i));
    for (let i = 0; i < 25; i++) {
      expect(pending.size).toBe(1);
      const [key, task] = [...pending][0];
      pending.delete(key);
      const base = Math.min(15000, 1500 * 2 ** i);
      expect(task.delay).toBeGreaterThanOrEqual(base);
      expect(task.delay).toBeLessThan(base + 750);
      task.run();
      recovery.schedule("0", retry);
    }
    expect(calls).toBe(25);
    recovery.reset("0");
    recovery.schedule("0", retry);
    expect([...pending.values()][0].delay).toBeLessThan(2250);
    recovery.clear();
    expect(pending.size).toBe(0);
  } finally {
    globalThis.setTimeout = clock;
    globalThis.clearTimeout = cancel;
  }
});
