import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AppError } from "@/lib/server/errors";
import { ExtractionSchema } from "./extraction-schema";
import { openaiExtractor } from "./extract-openai";
import { extractionProvider } from "@/lib/server/env";

import { PROMPT } from "./prompt";
import { completing } from "./complete";
import type { Extractor } from "./types";
export type { Extractor };

const claudeExtractor: Extractor = async (pdf, _filename, focus) => {
  if (!process.env.ANTHROPIC_API_KEY) throw new AppError("ANTHROPIC_API_KEY is not configured, so PDFs cannot be extracted.", 503);
  const client = new Anthropic();
  const stream = client.beta.messages.stream({
    model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
    max_tokens: 128000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: zodOutputFormat(ExtractionSchema) },
    messages: [{ role: "user", content: [
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") } },
      { type: "text", text: focus ? `${PROMPT}\n${focus}` : PROMPT },
    ] }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new AppError("The extraction model declined to process this document.", 422);
  if (msg.stop_reason === "max_tokens") throw new AppError("The statement is too large to extract in one pass. Split the PDF and upload the parts.", 422);
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try { return ExtractionSchema.parse(JSON.parse(text)); }
  catch { throw new AppError("The extraction response was not valid. Try reprocessing.", 502); }
};

/** Uses whichever provider is configured (see extractionProvider). Long statements are completed page by page. */
export const extractStatement: Extractor = completing((pdf, filename, focus) =>
  (extractionProvider().id === "openai" ? openaiExtractor : claudeExtractor)(pdf, filename, focus));
