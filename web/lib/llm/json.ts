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

// Providers reject some length and format rules. We turn those into words the
// model can read, and check them ourselves afterwards.
const UNSUPPORTED = new Set(["$schema", "minLength", "maxLength", "pattern", "format", "minItems", "maxItems", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]);

type Node = Record<string, unknown>;
const limits = (n: Node) => [
  n.minItems !== undefined && `At least ${n.minItems} items.`,
  n.maxItems !== undefined && `At most ${n.maxItems} items.`,
  n.maxLength !== undefined && `At most ${n.maxLength} characters.`,
  typeof n.minimum === "number" && n.minimum > Number.MIN_SAFE_INTEGER && `${n.minimum} or more.`,
  typeof n.maximum === "number" && n.maximum < Number.MAX_SAFE_INTEGER && `${n.maximum} or less.`,
].filter(Boolean).join(" ");

/** The zod schema as plain JSON Schema that both providers accept. */
export function providerSchema(schema: z.ZodType): Node {
  const clean = (node: unknown, isPropertyMap = false): unknown => {
    if (Array.isArray(node)) return node.map((n) => clean(n));
    if (node === null || typeof node !== "object") return node;
    const source = node as Node;
    const result = Object.fromEntries(
      Object.entries(source)
        .filter(([key]) => isPropertyMap || !UNSUPPORTED.has(key))
        .map(([key, value]) => [key, clean(value, !isPropertyMap && key === "properties")]),
    );
    const words = isPropertyMap ? "" : limits(source);
    return words ? { ...result, description: [source.description && `${String(source.description).replace(/\.?$/, ".")}`, words].filter(Boolean).join(" ") } : result;
  };
  return clean(z.toJSONSchema(schema)) as Node;
}
