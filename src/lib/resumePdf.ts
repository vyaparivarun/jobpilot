/**
 * Builds a clean one-column PDF of the tailored resume for one job. Content comes only from the user's own
 * resume lines, the fact-checked tailored bullets and the profile they entered; nothing is generated here.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export interface ResumePdfInput {
  name: string;
  contact: string[]; // email, phone, links, city
  summary?: string;
  tailoredBullets: { text: string; sourceLines: number[] }[];
  lines: string[]; // the original resume fact lines
}

// Standard PDF fonts only cover WinAnsi; map common characters and drop the rest.
const MAP: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "•": "-", "₹": "Rs ", " ": " ", "…": "..." };
export function winAnsi(s: string) {
  return s.replace(/[^\x20-\x7E -ÿ]/g, (ch) => MAP[ch] ?? "");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = winAnsi(text).split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= width) line = next;
    else {
      if (line) out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

export async function buildResumePdf(input: ResumePdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${winAnsi(input.name)} - Resume`);
  doc.setProducer("JobPilot");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 50, width = W - 2 * M; // A4
  let page = doc.addPage([W, H]);
  let y = H - M;
  const ensure = (h: number) => {
    if (y - h < M) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const write = (text: string, opts: { font?: PDFFont; size?: number; indent?: number; gap?: number; color?: number } = {}) => {
    const font = opts.font ?? regular, size = opts.size ?? 10.5, indent = opts.indent ?? 0;
    for (const l of wrap(text, font, size, width - indent)) {
      ensure(size + 4);
      page.drawText(l, { x: M + indent, y: y - size, size, font, color: rgb(opts.color ?? 0.1, opts.color ?? 0.1, opts.color ?? 0.1) });
      y -= size + 4;
    }
    y -= opts.gap ?? 0;
  };
  const heading = (t: string) => {
    y -= 6;
    ensure(30);
    write(t.toUpperCase(), { font: bold, size: 10, color: 0.25 });
    page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.6, color: rgb(0.7, 0.7, 0.7) });
    y -= 6;
  };
  const bullet = (t: string) => {
    ensure(16);
    page.drawText("-", { x: M + 2, y: y - 10.5, size: 10.5, font: regular });
    write(t, { indent: 12, gap: 2 });
  };

  write(input.name, { font: bold, size: 20, gap: 2 });
  if (input.contact.length) write(input.contact.filter(Boolean).join("  |  "), { size: 9.5, color: 0.3, gap: 4 });
  if (input.summary?.trim()) {
    heading("Summary");
    write(input.summary);
  }
  if (input.tailoredBullets.length) {
    heading("Relevant experience");
    for (const b of input.tailoredBullets) bullet(b.text);
  }
  // Everything from the original resume that the tailored bullets did not already cover (roles, education,
  // skills), in its original order, so nothing true is lost. Line 0 is usually the candidate's name.
  const used = new Set(input.tailoredBullets.flatMap((b) => b.sourceLines));
  const rest = input.lines.map((l, i) => ({ l, i })).filter(({ l, i }) => !used.has(i) && !(i === 0 && l.trim().toLowerCase() === input.name.trim().toLowerCase()));
  if (rest.length) {
    heading(input.tailoredBullets.length ? "More from my background" : "Experience");
    for (const { l } of rest) bullet(l);
  }
  return doc.save();
}
