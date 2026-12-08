import type { Extraction } from "./extraction-schema";
export type Extractor = (pdf: Buffer, filename: string, focus?: string) => Promise<Extraction>;
