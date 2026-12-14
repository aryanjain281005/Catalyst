/** Carries the whole reply, for the few cases where a page needs more than the message. */
export class ApiError extends Error {
  constructor(message: string, public data: Record<string, unknown>) { super(message); }
}

/** Calls our own API from the browser, with JSON or a form with files. Throws an Error whose message can be shown as it is. */
export async function api<T>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, body instanceof FormData ? { method, body } : { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error("We couldn't reach the app. Check your connection and try again.");
  }
  if (response.status === 413) throw new Error("That's too large to send. If it's a chat, export it again without media.");
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error ?? "Something went wrong. Try again.", data ?? {});
  return data as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");
