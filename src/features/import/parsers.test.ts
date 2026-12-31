import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  importLimits,
  importTemplateCsv,
  importTemplateHeaders,
  parseImportCsv,
  parseImportFile,
} from "./parsers";

describe("CSV import", () => {
  it("reads the AgroScanKG template and keeps identifiers as text", () => {
    const csv =
      importTemplateCsv() + '0007,pH,6.5,pH,"Method, A",2026-12-06,,\r\n';
    const parsed = parseImportCsv(csv, "analysis.csv");
    expect(parsed).toEqual({
      format: "csv",
      fileName: "analysis.csv",
      headers: [...importTemplateHeaders],
      rows: [
        {
          rowNumber: 2,
          cells: [
            "0007",
            "pH",
            "6.5",
            "pH",
            "Method, A",
            "2026-12-06",
            null,
            null,
          ],
        },
      ],
      issues: [],
    });
  });

  it("preserves decimal commas, line breaks inside quotes and source line numbers", async () => {
    const csv = [
      "sampleCode;value;notes",
      'А-001;6,25;"повторная',
      'проба"',
      "",
      "А-002;7,1;контроль",
    ].join("\r\n");
    const file = new File(["\ufeff", csv], "analysis.CSV");
    const parsed = await parseImportFile(file);
    expect(parsed.rows).toEqual([
      { rowNumber: 2, cells: ["А-001", "6,25", "повторная\r\nпроба"] },
      { rowNumber: 5, cells: ["А-002", "7,1", "контроль"] },
    ]);
    expect(parsed.issues).toEqual([]);
  });

  it("retains irregular records and their issues for the review screen", () => {
    const source = parseImportCsv(
      'sampleCode,value,notes\nS-1,5\nS-2,6,OK\nS-3,7,"unfinished',
    );
    expect(source.rows.map(({ rowNumber }) => rowNumber)).toEqual([2, 3, 4]);
    expect(source.issues).toMatchObject([
      { rowNumber: 2, code: "column-count" },
      { rowNumber: 4, code: "csv-malformed" },
    ]);
  });

  it("rejects duplicate or blank column titles", () => {
    expect(() => parseImportCsv("sampleCode, VALUE ,value\nS-1,5,6")).toThrow(
      expect.objectContaining({ code: "invalid-header" }),
    );
    expect(() => parseImportCsv("sampleCode,,value\nS-1,,5")).toThrow(
      expect.objectContaining({ code: "invalid-header" }),
    );
  });

  it("rejects invalid UTF-8, unsupported files and oversized input", async () => {
    await expect(
      parseImportFile(new File([Uint8Array.of(0xc0, 0xbb)], "analysis.csv")),
    ).rejects.toMatchObject({
      code: "invalid-encoding",
    });
    await expect(
      parseImportFile(new File(["data"], "analysis.xls")),
    ).rejects.toMatchObject({
      code: "unsupported-format",
    });
    expect(() =>
      parseImportCsv("я".repeat(importLimits.bytes / 2 + 1)),
    ).toThrow(expect.objectContaining({ code: "file-too-large" }));
    expect(() =>
      parseImportCsv("a,b\n" + "1,2\n".repeat(importLimits.rows + 1)),
    ).toThrow(expect.objectContaining({ code: "too-many-rows" }));
  });
});

const worksheetNamespace =
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationshipNamespace =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function workbook(firstSheetRows: string) {
  const entries = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="${relationshipNamespace}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${worksheetNamespace}" xmlns:r="${relationshipNamespace}">
      <sheets><sheet name="Analysis" sheetId="1" r:id="rId1"/><sheet name="Metadata" sheetId="2" r:id="rId2"/></sheets>
    </workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="${relationshipNamespace}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${relationshipNamespace}/worksheet" Target="worksheets/sheet2.xml"/>
    </Relationships>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${worksheetNamespace}"><sheetData>${firstSheetRows}</sheetData></worksheet>`,
    "xl/worksheets/sheet2.xml": `<worksheet xmlns="${worksheetNamespace}"><sheetData><row r="1">
      <c r="A1" t="inlineStr"><is><t>Ignored metadata sheet</t></is></c>
    </row></sheetData></worksheet>`,
  };
  const bytes = zipSync(
    Object.fromEntries(
      Object.entries(entries).map(([path, xml]) => [path, strToU8(xml)]),
    ),
  );
  return new File([new Uint8Array(bytes)], "analysis.xlsx");
}

const xlsxHeader = `<row r="1">
  <c r="A1" t="inlineStr"><is><t>sampleCode</t></is></c>
  <c r="B1" t="inlineStr"><is><t>value</t></is></c>
</row>`;

describe("XLSX import", () => {
  it("reads the first worksheet and keeps numeric values and gaps between rows", async () => {
    const file = workbook(
      xlsxHeader +
        `<row r="3">
      <c r="A3" t="inlineStr"><is><t>0007</t></is></c><c r="B3"><v>6.25</v></c>
    </row><row r="4">
      <c r="A4" t="inlineStr"><is><t>0008</t></is></c><c r="C4" t="b"><v>1</v></c>
    </row>`,
    );
    const parsed = await parseImportFile(file);
    expect(parsed.headers).toEqual(["sampleCode", "value"]);
    expect(parsed.rows).toEqual([
      { rowNumber: 3, cells: ["0007", 6.25, null] },
      { rowNumber: 4, cells: ["0008", null, true] },
    ]);
    expect(parsed.issues).toMatchObject([
      { rowNumber: 4, code: "column-count" },
    ]);
  });

  it("rejects sparse out-of-bounds cells before opening the worksheet", async () => {
    const wide = workbook(
      xlsxHeader + '<row r="2"><c r="XFD2"><v>2</v></c></row>',
    );
    const tall = workbook(
      xlsxHeader + '<row r="1048576"><c r="A1048576"><v>2</v></c></row>',
    );
    await expect(parseImportFile(wide)).rejects.toMatchObject({
      code: "too-many-columns",
    });
    await expect(parseImportFile(tall)).rejects.toMatchObject({
      code: "too-many-rows",
    });
  });

  it("keeps Excel dates and records a trailing spreadsheet error row", async () => {
    const file = workbook(
      xlsxHeader +
        `<row r="2"><c r="B2" t="d"><v>2026-12-06T00:00:00.000Z</v></c></row>
         <row r="3"><c r="B3" t="e"><f>1/0</f><v>#DIV/0!</v></c></row>`,
    );
    const parsed = await parseImportFile(file);
    expect(parsed.rows[0]).toEqual({
      rowNumber: 2,
      cells: [null, new Date("2026-12-06T00:00:00.000Z")],
    });
    expect(parsed.rows[1]?.rowNumber).toBe(3);
    expect(parsed.issues).toMatchObject([
      { rowNumber: 3, code: "xlsx-cell-error" },
    ]);
  });

  it("reports an invalid workbook consistently", async () => {
    const file = new File(["not a zip file"], "analysis.xlsx");
    await expect(parseImportFile(file)).rejects.toMatchObject({
      code: "invalid-workbook",
    });
  });
});
