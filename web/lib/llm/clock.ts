import { AsyncLocalStorage } from "node:async_hooks";
import { Busy } from "./providers";

/** Hosting stops a request at 60 seconds. This keeps time to save what was found and to answer. */
const MARGIN_MS = 2_000;
/** Less than this isn't enough for a reply, so nothing new starts. */
const SHORTEST_MS = 3_000;
/** A longer traffic jam is left to the next provider. */
const LONGEST_WAIT_MS = 8_000;

const deadline = new AsyncLocalStorage<number>();

/** Every AI call inside `work` shares this deadline, however many there are. */
export const finishBy = <T>(at: number, work: () => Promise<T>) => deadline.run(Math.min(at, deadline.getStore() ?? Infinity), work);

export class OutOfTime extends Error {}

/** Counts down the time one task may use, or what is left of the whole request if that is less. */
export function startClock(budgetMs: number) {
  const end = Math.min(Date.now() + budgetMs, deadline.getStore() ?? Infinity) - MARGIN_MS;
  const left = () => end - Date.now();
  const hasTime = () => left() >= SHORTEST_MS;

  /** Stops waiting when the time is up, even if the provider ignores the signal. */
  async function once<T>(ask: (signal: AbortSignal) => Promise<T>, longestMs: number) {
    if (!hasTime()) throw new OutOfTime("There was no time left to ask");
    const ms = Math.min(longestMs, left());
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new OutOfTime(`No reply within ${Math.round(ms / 1000)} seconds`);
        stop.abort(error);
        reject(error);
      }, ms);
    });
    try {
      return await Promise.race([ask(stop.signal), late]);
    } finally {
      clearTimeout(timer!);
    }
  }

  return {
    hasTime,
    /** Asks once. Waits out one short traffic jam and asks again, if there is time for both. */
    async ask<T>(ask: (signal: AbortSignal) => Promise<T>, longestMs: number) {
      try {
        return await once(ask, longestMs);
      } catch (error) {
        if (!(error instanceof Busy) || error.waitMs > LONGEST_WAIT_MS || left() - error.waitMs < SHORTEST_MS) throw error;
        await new Promise((resolve) => setTimeout(resolve, error.waitMs));
        return once(ask, longestMs);
      }
    },
  };
}
