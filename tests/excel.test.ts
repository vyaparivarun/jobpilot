import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildJobsWorkbook, safeCell } from "@/lib/excel";

describe("Excel export", () => {
  it("neutralises formula injection", () => {
    expect(safeCell("=HYPERLINK(\"http://evil\")")).toBe("'=HYPERLINK(\"http://evil\")");
    expect(safeCell("+1")).toBe("'+1");
    expect(safeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(safeCell("Normal")).toBe("Normal");
    expect(safeCell(42)).toBe(42);
  });
  it("produces a readable workbook with one row per job", async () => {
    const buf = await buildJobsWorkbook([
      { id: "1", title: "=cmd|' /C calc'!A0", company: "Acme", location: "Delhi", remote: "hybrid", url: "https://a", applyUrl: "https://a/apply", source: "lever", score: 81, status: "new", hasTailored: true, tailoredFlags: 0, matchReasons: ["Title matches"], filterName: "APM Delhi", searchIds: [], foundAt: new Date("2026-12-01") },
    ]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Jobs")!;
    expect(ws.rowCount).toBe(2);
    expect(String(ws.getRow(2).getCell(2).value)).toMatch(/^'=/);
    expect(ws.getRow(2).getCell(7).value).toBe("APM Delhi");
    expect(ws.getRow(2).getCell(9).value).toBe("Ready");
  });
});
