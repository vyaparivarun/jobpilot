import ExcelJS from "exceljs";
import type { JobListItem } from "./repo";

/** Neutralises spreadsheet formula injection (CSV/XLSX injection, OWASP). */
export function safeCell(v: unknown): string | number {
  if (typeof v === "number") return v;
  const s = v == null ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export async function buildJobsWorkbook(jobs: JobListItem[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "JobPilot";
  wb.created = new Date();
  const ws = wb.addWorksheet("Jobs", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Score", key: "score", width: 8 },
    { header: "Title", key: "title", width: 40 },
    { header: "Company", key: "company", width: 24 },
    { header: "Location", key: "location", width: 24 },
    { header: "Work mode", key: "remote", width: 11 },
    { header: "Status", key: "status", width: 12 },
    { header: "Filter", key: "filter", width: 20 },
    { header: "Found", key: "found", width: 12 },
    { header: "Tailored resume", key: "tailored", width: 15 },
    { header: "Why it matches", key: "reasons", width: 60 },
    { header: "Salary", key: "salary", width: 18 },
    { header: "Posted", key: "posted", width: 12 },
    { header: "Source", key: "source", width: 12 },
    { header: "Apply link", key: "applyUrl", width: 60 },
  ];
  for (const j of jobs) {
    const row = ws.addRow({
      score: j.score,
      title: safeCell(j.title),
      company: safeCell(j.company),
      location: safeCell(j.location),
      remote: j.remote,
      status: j.status,
      filter: safeCell(j.filterName ?? ""),
      found: j.foundAt ? new Date(j.foundAt).toISOString().slice(0, 10) : "",
      tailored: j.hasTailored ? (j.tailoredFlags ? "Needs review" : "Ready") : "",
      reasons: safeCell(j.matchReasons.join("; ")),
      salary: safeCell(j.salary ?? ""),
      posted: j.postedAt ? new Date(j.postedAt).toISOString().slice(0, 10) : "",
      source: j.source,
      applyUrl: j.applyUrl.startsWith("https://") ? { text: "Open", hyperlink: j.applyUrl } : "",
    });
    row.alignment = { vertical: "top", wrapText: true };
  }
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6CBD" } };
  ws.autoFilter = { from: "A1", to: "N1" };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
