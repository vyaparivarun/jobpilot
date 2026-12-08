/**
 * Swappable LLM "brain". Defaults to Google Gemini's free tier; Groq's free tier is the alternative.
 * Every call asks for JSON that matches a schema and is validated again with zod by the caller.
 */
export type JsonSchema = Record<string, unknown>;

export class LlmRateLimited extends Error {
  constructor(public retryAfterMs: number) {
    super("LLM rate limited");
  }
}
export class LlmError extends Error {}

/** Kept well under the 60 s Vercel Hobby function limit so a step can always finish and save. */
export const LLM_TIMEOUT_MS = 40_000;

export interface LlmRequest {
  system: string;
  user: string;
  schema: JsonSchema;
  maxOutputTokens?: number;
}

export interface Llm {
  name: string;
  generateJson(req: LlmRequest): Promise<unknown>;
}

let override: Llm | null = null;
/** Test hook. */
export function setLlmForTests(llm: Llm | null) {
  override = llm;
}

function retryAfter(res: Response, fallbackMs: number) {
  const h = Number(res.headers.get("retry-after"));
  return Number.isFinite(h) && h > 0 ? Math.min(h * 1000, 120_000) : fallbackMs;
}

function parseJsonLoose(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf("{");
    const end = t.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
    throw new LlmError("Model did not return JSON");
  }
}

export function geminiLlm(apiKey: string, model: string): Llm {
  return {
    name: `gemini:${model}`,
    async generateJson({ system, user, schema, maxOutputTokens = 8192 }) {
      const body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens, temperature: 0.2 },
      };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });
      if (res.status === 429 || res.status === 503) throw new LlmRateLimited(retryAfter(res, 30_000));
      if (!res.ok) throw new LlmError(`Gemini error ${res.status}`);
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (!text) throw new LlmError(`Gemini returned no content (${data.candidates?.[0]?.finishReason ?? "unknown"})`);
      return parseJsonLoose(text);
    },
  };
}

export function groqLlm(apiKey: string, model: string): Llm {
  return {
    name: `groq:${model}`,
    async generateJson({ system, user, schema, maxOutputTokens = 8192 }) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: maxOutputTokens,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: `${system}\n\nRespond with one JSON object matching this JSON Schema:\n${JSON.stringify(schema)}` },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });
      if (res.status === 429 || res.status === 503) throw new LlmRateLimited(retryAfter(res, 20_000));
      if (!res.ok) throw new LlmError(`Groq error ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return parseJsonLoose(data.choices?.[0]?.message?.content ?? "");
    },
  };
}

export function getLlm(): Llm | null {
  if (override) return override;
  const provider = (process.env.LLM_PROVIDER ?? "gemini").toLowerCase();
  if (provider === "groq" && process.env.GROQ_API_KEY) return groqLlm(process.env.GROQ_API_KEY, process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile");
  if (process.env.GEMINI_API_KEY) return geminiLlm(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL ?? "gemini-3-flash-preview");
  return null; // pipeline degrades to transparent heuristics only
}
