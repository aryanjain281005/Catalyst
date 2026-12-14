import { z } from "zod";

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Reads a model's reply as JSON and checks it. Tolerates code fences and stray text around the object. */
export function parseReply<T>(text: string, schema: z.ZodType<T>): Parsed<T> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) return { ok: false, error: "The reply contained no JSON object." };
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch (error) {
    return { ok: false, error: `The reply was not valid JSON: ${(error as Error).message}` };
  }
  const result = schema.safeParse(raw);
  return result.success ? { ok: true, value: result.data } : { ok: false, error: z.prettifyError(result.error) };
}

// Providers reject some length and format rules, so those are only checked by us afterwards.
const UNSUPPORTED = new Set(["$schema", "minLength", "maxLength", "pattern", "format", "minItems", "maxItems", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]);

/** The zod schema as plain JSON Schema that both providers accept. */
export function providerSchema(schema: z.ZodType): Record<string, unknown> {
  const clean = (node: unknown, isPropertyMap = false): unknown => {
    if (Array.isArray(node)) return node.map((n) => clean(n));
    if (node === null || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => isPropertyMap || !UNSUPPORTED.has(key))
        .map(([key, value]) => [key, clean(value, !isPropertyMap && key === "properties")]),
    );
  };
  return clean(z.toJSONSchema(schema)) as Record<string, unknown>;
}
