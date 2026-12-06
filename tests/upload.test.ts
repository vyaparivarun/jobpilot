import { describe, expect, it } from "vitest";
import { assertSafePdf, extractPdfText, sanitizeFileName, toFactLines, validateResumeFile } from "@/lib/upload";
import { fileFrom, makePdf } from "./helpers";

describe("resume upload validation", () => {
  it("accepts a normal PDF and extracts text", async () => {
    const pdf = await makePdf();
    const { bytes, fileName } = await validateResumeFile(fileFrom(pdf, "My Resume.pdf"));
    expect(fileName).toBe("My Resume.pdf");
    const text = await extractPdfText(bytes);
    expect(text).toContain("seller onboarding portal");
  });
  it("rejects missing, empty, oversized, wrong type and spoofed files", async () => {
    await expect(validateResumeFile(null)).rejects.toThrow(/Attach/);
    await expect(validateResumeFile(fileFrom(Buffer.alloc(0)))).rejects.toThrow(/empty/);
    await expect(validateResumeFile(fileFrom(Buffer.alloc(6 * 1024 * 1024, 1)))).rejects.toThrow(/5 MB/);
    await expect(validateResumeFile(fileFrom(await makePdf(), "resume.docx"))).rejects.toThrow(/Only PDF/);
    await expect(validateResumeFile(fileFrom(Buffer.from("MZ\x90\x00 not a pdf %%EOF"), "resume.pdf"))).rejects.toThrow(/not a valid PDF/);
  });
  it("rejects PDFs with embedded JavaScript", async () => {
    const pdf = await makePdf();
    const evil = Buffer.concat([pdf.subarray(0, 20), Buffer.from("\n1 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj\n"), pdf.subarray(20)]);
    expect(() => assertSafePdf(evil)).toThrow(/active content/);
  });
  it("rejects truncated PDFs", async () => {
    const pdf = await makePdf();
    expect(() => assertSafePdf(pdf.subarray(0, pdf.length - 200))).toThrow(/truncated/);
  });
  it("rejects image-only / near-empty PDFs", async () => {
    await expect(extractPdfText(await makePdf(["Hi"]))).rejects.toThrow(/couldn't read text/);
  });
  it("sanitises filenames (no path traversal)", () => {
    expect(sanitizeFileName("../../etc/passwd.pdf")).toBe("passwd.pdf");
    expect(sanitizeFileName("C:\\Users\\x\\cv<script>.pdf")).toBe("cv_script_.pdf");
  });
  it("splits resume text into fact lines", () => {
    const lines = toFactLines("Header\n● Led launch of X ● Managed team of 8\n- Ran experiments\n\n");
    expect(lines).toEqual(["Header", "Led launch of X", "Managed team of 8", "Ran experiments"]);
  });
  it("re-joins lines wrapped by the PDF and drops page footers", () => {
    const text = "Managed 28 sellers, growing GMV from ~$10,000/day to ~$30,000/day in\nGMV (+300%)\nLed go-to-market for brands Activa, Longway,\nCandes, and Sunflame\nPage 1\nBuilt internal\nautomation for the team";
    expect(toFactLines(text)).toEqual([
      "Managed 28 sellers, growing GMV from ~$10,000/day to ~$30,000/day in GMV (+300%)",
      "Led go-to-market for brands Activa, Longway, Candes, and Sunflame",
      "Built internal automation for the team",
    ]);
  });
  it("redacts email, phone and LinkedIn before facts leave the app", () => {
    const [l] = toFactLines("Delhi, India | someone.name@gmail.com | +91 98765 43210 | https://www.linkedin.com/in/someone");
    expect(l).toBe("Delhi, India | [email] | [phone] | [linkedin]");
    expect(toFactLines("Grew revenue 300% across 28 accounts in 2022")[0]).toContain("300% across 28 accounts in 2022");
  });
});
