import type { Extraction } from "./extraction-schema";
export type Extractor = (pdf: Buffer, filename: string) => Promise<Extraction>;
