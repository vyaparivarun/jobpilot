import { HttpError } from "./http";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const PDF_MAGIC = Buffer.from("%PDF-");

export interface ValidatedUpload {
  bytes: Buffer;
  fileName: string;
}

/**
 * Defence in depth for resume uploads:
 * - size cap enforced before and after reading
 * - extension + declared MIME + magic bytes must all agree (PDF only)
 * - rejects PDFs carrying JavaScript / auto-actions / embedded files
 * - filename is sanitised and never used as a path
 */
export async function validateResumeFile(file: File | null): Promise<ValidatedUpload> {
  if (!file || typeof file === "string") throw new HttpError(400, "Attach your resume as a PDF");
  if (file.size === 0) throw new HttpError(400, "The file is empty");
  if (file.size > MAX_RESUME_BYTES) throw new HttpError(413, "Resume must be 5 MB or smaller");
  const name = sanitizeFileName(file.name || "resume.pdf");
  if (!name.toLowerCase().endsWith(".pdf")) throw new HttpError(415, "Only PDF resumes are supported");
  if (file.type && file.type !== "application/pdf") throw new HttpError(415, "Only PDF resumes are supported");

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > MAX_RESUME_BYTES) throw new HttpError(413, "Resume must be 5 MB or smaller");
  assertSafePdf(bytes);
  return { bytes, fileName: name };
}

export function assertSafePdf(bytes: Buffer) {
  // Magic bytes may be preceded by up to 1KB of junk per the PDF spec; real resumes start at 0.
  const head = bytes.subarray(0, 1024);
  if (head.indexOf(PDF_MAGIC) === -1) throw new HttpError(415, "That file is not a valid PDF");
  const tail = bytes.subarray(Math.max(0, bytes.length - 2048)).toString("latin1");
  if (!tail.includes("%%EOF")) throw new HttpError(415, "That PDF looks truncated or corrupted");
  const body = bytes.toString("latin1");
  const dangerous = [/\/JavaScript\b/, /\/JS\s*[(<]/, /\/Launch\b/, /\/EmbeddedFile\b/, /\/OpenAction\b[^>]*\/JavaScript/, /\/RichMedia\b/, /\/XFA\b/];
  if (dangerous.some((re) => re.test(body))) {
    throw new HttpError(422, "This PDF contains active content (scripts or attachments). Please export a plain PDF and try again.");
  }
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "resume.pdf";
  const cleaned = base.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\.{2,}/g, ".").slice(0, 120).trim();
  return cleaned || "resume.pdf";
}

export async function extractPdfText(bytes: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  if (pdf.numPages > 10) throw new HttpError(422, "Resume has more than 10 pages. Please upload a shorter version.");
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [text];
  const joined = pages.join("\n").replace(/\r/g, "").trim();
  if (joined.length < 200) {
    throw new HttpError(422, "We couldn't read text from this PDF. If it's a scanned image, export a text-based PDF instead.");
  }
  return joined;
}

const CONTINUES_AFTER = /(,|—|–|-|&|\/|\b(and|or|to|in|a|an|the|of|for|with|by|from|across|on|at|as|under|including))$/i;
const CONTINUATION_START = /^([a-z0-9(~$₹%+]|&)/;

/** Removes direct contact details: the matching engine and LLMs never need them. */
export function redactContact(line: string): string {
  return line
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)\d{3,5}[\s-]?\d{4,5}\b/g, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m))
    .replace(/https?:\/\/(www\.)?linkedin\.com\/in\/[^\s|]+/gi, "[linkedin]");
}

/**
 * Splits resume text into stable, numbered fact lines that tailoring must cite.
 * Re-joins lines that a PDF wrapped mid-sentence, splits inline bullets, drops page footers, redacts contact details.
 */
export function toFactLines(text: string): string[] {
  const raw = text
    .split(/\n|\s*[●•▪◦]\s+/)
    .map((l) => l.replace(/^[\s●•▪◦\-–*]+/, "").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0 && !/^page \d+( of \d+)?$/i.test(l));
  const merged: string[] = [];
  for (const line of raw) {
    const prev = merged[merged.length - 1];
    if (prev !== undefined && (CONTINUES_AFTER.test(prev) || CONTINUATION_START.test(line))) {
      merged[merged.length - 1] = `${prev} ${line}`;
    } else {
      merged.push(line);
    }
  }
  return merged.map(redactContact).filter((l) => l.length >= 3);
}
