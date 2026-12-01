import { describe, expect, it, afterEach, vi } from "vitest";
import OpenAI from "openai";
import { openaiExtractorWith } from "@/lib/bank-statements/extract-openai";
import { extractionProvider } from "@/lib/server/env";
import { extraction } from "./fixtures/book";

/** Fake network: replies with a server-sent-event stream like the Responses API. */
function client(status: number, text: string, seen: { body?: Record<string, unknown> } = {}) {
  const response = { id: "r", object: "response", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] };
  const events = [{ type: "response.created", response: { ...response, status: "in_progress", output: [] } }, { type: "response.completed", response }];
  return new OpenAI({ apiKey: "test-not-a-real-key", maxRetries: 0, fetch: async (_u, init) => {
    seen.body = JSON.parse(String(init?.body));
    return status === 200 ? new Response(events.map((e, i) => `event: ${e.type}\ndata: ${JSON.stringify({ ...e, sequence_number: i })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } })
      : new Response(JSON.stringify({ error: { message: "secret detail" } }), { status, headers: { "content-type": "application/json" } });
  } });
}
afterEach(() => vi.unstubAllEnvs());

describe("OpenAI extraction (no network)", () => {
  it("sends the PDF without storing it and returns validated data", async () => {
    const seen: { body?: Record<string, unknown> } = {};
    const out = await openaiExtractorWith(client(200, JSON.stringify(extraction("aug")), seen))(Buffer.from("%PDF- x"), "a.pdf");
    expect(out.transactions).toHaveLength(67);
    expect(seen.body).toMatchObject({ store: false, stream: true, text: { format: { type: "json_schema", strict: true } } });
    expect(JSON.stringify(seen.body)).toContain("data:application/pdf;base64,");
  });
  it("rejects output that does not match the schema", async () => {
    await expect(openaiExtractorWith(client(200, '{"transactions":[]}'))(Buffer.from("%PDF-"), "a.pdf")).rejects.toThrow();
  });
  it("reports a rejected key without leaking details", async () => {
    await expect(openaiExtractorWith(client(401, ""))(Buffer.from("%PDF-"), "a.pdf")).rejects.toThrow("OpenAI error 401: the API key was rejected.");
  });
  it("selects the provider from the environment", () => {
    vi.stubEnv("EXTRACTION_PROVIDER", ""); vi.stubEnv("ANTHROPIC_API_KEY", ""); vi.stubEnv("OPENAI_API_KEY", "x");
    expect(extractionProvider().id).toBe("openai");
    vi.stubEnv("EXTRACTION_PROVIDER", "anthropic");
    expect(extractionProvider()).toMatchObject({ id: "anthropic", configured: false });
  });
});
