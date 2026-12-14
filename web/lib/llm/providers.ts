export type Quality = "fast" | "smart";
export type Message = { role: "user" | "assistant"; text: string };
export type Request = { system: string; messages: Message[]; schema: Record<string, unknown>; quality: Quality; signal: AbortSignal };

/** A tool the model may ask for, with its arguments as JSON Schema. */
export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };
/** Gemini signs its tool calls and wants the signature back with the result. */
export type ToolCall = { id: string; name: string; args: Record<string, unknown>; signature?: string };
export type ChatMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; calls: ToolCall[] }
  | { role: "tool"; id: string; name: string; result: string };
export type ChatRequest = { system: string; messages: ChatMessage[]; tools: ToolSpec[]; signal: AbortSignal };
export type ChatReply = { text: string; calls: ToolCall[] };

interface Service {
  name: string;
  model(quality: Quality): string;
  available(): boolean;
}
export interface Provider extends Service {
  complete(request: Request): Promise<string>;
}
export interface ChatProvider extends Service {
  chat(request: ChatRequest): Promise<ChatReply>;
}

/** The provider is overloaded or we hit its free limit. Worth one more try after a short wait. */
export class Busy extends Error {
  constructor(message: string, readonly waitMs: number) {
    super(message);
  }
}

/** A reply can arrive in pieces. Two whole sentences need a space between them; a word cut in half doesn't. */
export const joinParts = (parts: string[]) =>
  parts.reduce((all, part) => all + (/[.!?]$/.test(all) && /^\p{Lu}/u.test(part) ? " " : "") + part, "").trim();

async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal) {
  const response = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal,
  });
  if (!response.ok) {
    const message = `HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`;
    if (response.status !== 429 && response.status !== 503) throw new Error(message);
    throw new Busy(message, Number(response.headers.get("retry-after")) * 1000 || 1500);
  }
  return response.json();
}

/** Gemini wants all results of one round in a single turn. */
function geminiContents(messages: ChatMessage[]) {
  const contents: { role: "user" | "model"; parts: object[] }[] = [];
  messages.forEach((m, i) => {
    if (m.role === "user") contents.push({ role: "user", parts: [{ text: m.text }] });
    else if (m.role === "assistant") contents.push({ role: "model", parts: [
      ...(m.text ? [{ text: m.text }] : []),
      // A call first made by Groq has no signature. This is Google's documented stand-in for that case.
      ...m.calls.map((c) => ({ functionCall: { name: c.name, args: c.args }, thoughtSignature: c.signature ?? "skip_thought_signature_validator" })),
    ] });
    else {
      const part = { functionResponse: { name: m.name, response: { result: m.result } } };
      if (messages[i - 1]?.role === "tool") contents.at(-1)!.parts.push(part);
      else contents.push({ role: "user", parts: [part] });
    }
  });
  return contents;
}

const callId = () => `call_${crypto.randomUUID().slice(0, 8)}`;

const gemini: Provider & ChatProvider = {
  name: "gemini",
  model: (quality) => (quality === "fast" ? "gemini-3.5-flash-lite" : "gemini-3.8-flash"),
  available: () => Boolean(process.env.GEMINI_API_KEY),
  async complete({ system, messages, schema, quality, signal }) {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model(quality)}:generateContent`,
      { "x-goog-api-key": process.env.GEMINI_API_KEY! },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
      },
      signal,
    );
    return (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  },
  async chat({ system, messages, tools, signal }) {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model("fast")}:generateContent`,
      { "x-goog-api-key": process.env.GEMINI_API_KEY! },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: geminiContents(messages),
        tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }],
      },
      signal,
    );
    type Part = { text?: string; thought?: boolean; thoughtSignature?: string; functionCall?: { name: string; args?: Record<string, unknown> } };
    const parts: Part[] = data.candidates?.[0]?.content?.parts ?? [];
    return {
      text: joinParts(parts.filter((p) => !p.thought).map((p) => p.text ?? "")),
      calls: parts.flatMap((p) => (p.functionCall ? [{ id: callId(), name: p.functionCall.name, args: p.functionCall.args ?? {}, signature: p.thoughtSignature }] : [])),
    };
  },
};

const groq = (model: string): Provider & ChatProvider => ({
  name: "groq",
  model: () => model,
  available: () => Boolean(process.env.GROQ_API_KEY),
  async complete({ system, messages, schema, quality, signal }) {
    const data = await post(
      "https://api.groq.com/openai/v1/chat/completions",
      { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      {
        model: this.model(quality),
        messages: [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))],
        reasoning_effort: "low", // Long reasoning uses up the free token limit before the answer is finished.
        response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema } },
      },
      signal,
    );
    return data.choices?.[0]?.message?.content ?? "";
  },
  async chat({ system, messages, tools, signal }) {
    const data = await post(
      "https://api.groq.com/openai/v1/chat/completions",
      { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      {
        model, reasoning_effort: "low",
        messages: [{ role: "system", content: system }, ...messages.map((m) =>
          m.role === "user" ? { role: "user", content: m.text }
            : m.role === "tool" ? { role: "tool", tool_call_id: m.id, content: m.result }
              : { role: "assistant", content: m.text, ...(m.calls.length > 0 && { tool_calls: m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) }) })],
        tools: tools.map((t) => ({ type: "function", function: t })),
      },
      signal,
    );
    const reply = data.choices?.[0]?.message ?? {};
    return {
      text: (reply.content ?? "").trim(),
      calls: (reply.tool_calls ?? []).map((c: { id: string; function: { name: string; arguments: string } }) => ({ id: c.id, name: c.function.name, args: JSON.parse(c.function.arguments || "{}") })),
    };
  },
});

/**
 * In order of preference. The next one is used when the one before fails. The
 * smaller Groq model writes weaker text, but has its own free limit.
 */
export const PROVIDERS: (Provider & ChatProvider)[] = [gemini, groq("openai/gpt-oss-120b"), groq("openai/gpt-oss-20b")];
