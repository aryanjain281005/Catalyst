/**
 * Next.js remembers the answer to a GET request for the rest of a page render, so a page that
 * saves rows and then reads them again would see the old answer: Today showed no cards on a
 * guest's first visit, because it read the empty list, saved the cards, then got the empty list
 * back. A request with its own abort signal is never remembered, so every database read is fresh.
 */
export const freshFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? new AbortController().signal });
