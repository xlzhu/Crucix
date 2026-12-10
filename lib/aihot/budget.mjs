// Shared one-round budget for AIHOT's two parallel endpoint requests (Plan §4.6).
// Extracted so the "budget exhausted -> abort" behaviour is directly testable with
// an injected clock/scheduler, without touching the 29-source shared fetch path.

/**
 * createBudget(totalMs, deps?) -> { signal, remaining(), exhausted(), dispose() }
 * - A single AbortController shared by both endpoints; a timer aborts at totalMs.
 * - remaining() is monotonic non-negative.
 * - dispose() clears the timer (call in finally so a fast round does not leave a
 *   dangling timer that aborts a later round's signal).
 *
 * deps: { now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
 *         makeController = () => new AbortController() }
 */
export function createBudget(totalMs, deps = {}) {
  const now = deps.now || (() => Date.now());
  const setTimer = deps.setTimer || setTimeout;
  const clearTimer = deps.clearTimer || clearTimeout;
  const makeController = deps.makeController || (() => new AbortController());
  const controller = makeController();
  const started = now();
  let exhaustedFlag = false;
  const timer = setTimer(() => {
    exhaustedFlag = true;
    controller.abort();
  }, totalMs);
  return {
    signal: controller.signal,
    remaining: () => Math.max(0, totalMs - (now() - started)),
    exhausted: () => exhaustedFlag || controller.signal.aborted,
    dispose: () => clearTimer(timer),
  };
}
