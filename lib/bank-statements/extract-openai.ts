import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { AppError } from "@/lib/server/errors";
import { extractionProvider } from "@/lib/server/env";
import { ExtractionSchema } from "./extraction-schema";
import { PROMPT } from "./prompt";
import type { Extractor } from "./types";

export function openaiExtractorWith(client?: OpenAI): Extractor {
  return async (pdf, filename, focus) => {
    if (!client && !process.env.OPENAI_API_KEY) throw new AppError("OPENAI_API_KEY is not configured, so PDFs cannot be extracted.", 503);
    let response;
    try {
      response = await (client ?? new OpenAI()).responses.stream({
        model: extractionProvider().model,
        store: false, // do not keep statement data as a retrievable response
        max_output_tokens: 128000,
        text: { format: zodTextFormat(ExtractionSchema, "bank_statement") },
        input: [{ role: "user", content: [
          { type: "input_file", filename, file_data: `data:application/pdf;base64,${pdf.toString("base64")}`, detail: "high" },
          { type: "input_text", text: focus ? `${PROMPT}\n${focus}` : PROMPT },
        ] }],
      }).finalResponse();
    } catch (e) {
      // surface the cause without echoing request details or credentials
      if (e instanceof OpenAI.APIError && e.status) {
        const why = e.status === 401 ? "the API key was rejected" : e.status === 429 ? "rate limit or billing quota reached" : e.status === 404 ? "the model is not available to this key" : "the request failed";
        throw new AppError(`OpenAI error ${e.status}: ${why}.`, e.status === 429 ? 429 : 502);
      }
      if (e instanceof SyntaxError) throw new AppError("The extraction response was cut off or invalid. Split the PDF and retry.", 502);
      throw e;
    }
    if (response.status === "incomplete") throw new AppError("The statement could not be extracted completely. Split the PDF and upload the parts.", 422);
    if (response.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"))) throw new AppError("The extraction model declined to process this document.", 422);
    const parsed = ExtractionSchema.safeParse(response.output_parsed);
    if (!parsed.success) throw new AppError("The extraction response was not valid. Try reprocessing.", 502);
    return parsed.data;
  };
}
export const openaiExtractor = openaiExtractorWith();
