/**
 * Letting the page breathe in the middle of long work.
 *
 * `scheduler.yield` keeps our place at the front of the queue where it
 * exists; a message channel is the nearest thing elsewhere. `setTimeout` is
 * avoided because nested timers are clamped to four milliseconds each, which
 * would add up to longer than the work itself.
 */
export function breathe(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });
}

/** Calls to the returned function only yield once `budget` ms have been used. */
export function pacer(budget = 7): () => Promise<void> {
  let from = performance.now();
  return async () => {
    if (performance.now() - from < budget) return;
    await breathe();
    from = performance.now();
  };
}
