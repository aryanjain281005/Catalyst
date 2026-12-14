import { route } from "@/lib/api";
import { askCopilot, askSchema } from "@/lib/copilot";

export const maxDuration = 60;

/** Streams one JSON event per line: each tool as it starts and ends, then the answer. */
export const POST = route(async ({ db, business }, request) => {
  const events = askCopilot(db, business, askSchema.parse(await request.json()));
  const first = await events.next(); // Problems before the first event still get a proper error status.
  const encoder = new TextEncoder();
  const line = (event: unknown) => encoder.encode(`${JSON.stringify(event)}\n`);
  return new Response(new ReadableStream({
    async start(controller) {
      if (!first.done) controller.enqueue(line(first.value));
      try {
        for await (const event of events) controller.enqueue(line(event));
      } catch (error) {
        console.error(error);
        controller.enqueue(line({ type: "failed", text: "Something went wrong on our side. Reload the page to see what was saved.", kept: true }));
      }
      controller.close();
    },
  }), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}, { ai: true });
