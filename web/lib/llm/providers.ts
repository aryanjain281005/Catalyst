export type Quality = "fast" | "smart";
export type Message = { role: "user" | "assistant"; text: string };
export type Request = { system: string; messages: Message[]; schema: Record<string, unknown>; quality: Quality; signal: AbortSignal };

export interface Provider {
  name: string;
  model(quality: Quality): string;
  available(): boolean;
  complete(request: Request): Promise<string>;
}

async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal) {
  const response = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

const gemini: Provider = {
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
};

const groq: Provider = {
  name: "groq",
  // The smaller 20b model is no faster in practice and wrote weaker answers.
  model: () => "openai/gpt-oss-120b",
  available: () => Boolean(process.env.GROQ_API_KEY),
  async complete({ system, messages, schema, quality, signal }) {
    const data = await post(
      "https://api.groq.com/openai/v1/chat/completions",
      { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      {
        model: this.model(quality),
        messages: [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))],
        response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema } },
      },
      signal,
    );
    return data.choices?.[0]?.message?.content ?? "";
  },
};

/** In order of preference. The next one is used when the one before fails. */
export const PROVIDERS: Provider[] = [gemini, groq];
