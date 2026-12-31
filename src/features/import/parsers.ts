import Papa from "papaparse";

export type ImportCell = string | number | boolean | Date | null;
export type ImportFormat = "csv" | "xlsx";

export interface ImportSourceRow {
  rowNumber: number;
  cells: ImportCell[];
}

export interface ImportSourceIssue {
  rowNumber?: number;
  code: string;
  message: string;
}

export interface ImportSource {
  format: ImportFormat;
  fileName: string;
  headers: string[];
  rows: ImportSourceRow[];
  issues: ImportSourceIssue[];
}

type ImportFileErrorCode =
  | "empty-file"
  | "file-too-large"
  | "unreadable-file"
  | "unsupported-format"
  | "invalid-encoding"
  | "invalid-header"
  | "too-many-rows"
  | "too-many-columns"
  | "invalid-workbook";

export class ImportFileError extends Error {
  constructor(
    public readonly code: ImportFileErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ImportFileError";
  }
}

export const importLimits = {
  bytes: 5 * 1024 * 1024,
  rows: 2_000,
  columns: 64,
} as const;

const maxWorkbookEntries = 256;
const maxWorkbookBytes = 32 * 1024 * 1024;
const maxHeaderLength = 160;

export const importTemplateHeaders = [
  "sampleCode",
  "analyte",
  "value",
  "unit",
  "method",
  "measuredAt",
  "qualifier",
  "notes",
] as const;

export function importTemplateCsv(): string {
  return "\ufeff" + importTemplateHeaders.join(",") + "\r\n";
}

function isEmpty(cell: ImportCell): boolean {
  return cell === null || (typeof cell === "string" && cell.trim() === "");
}

function checkSourceSize(bytes: number) {
  if (bytes === 0) throw new ImportFileError("empty-file", "Файл пуст.");
  if (bytes > importLimits.bytes) {
    throw new ImportFileError(
      "file-too-large",
      "Размер файла превышает 5 МиБ.",
    );
  }
}

function checkGrid(rowNumber: number, columns: number) {
  if (rowNumber > importLimits.rows + 1) {
    throw new ImportFileError(
      "too-many-rows",
      "В файле больше 2000 строк данных.",
    );
  }
  if (columns > importLimits.columns) {
    throw new ImportFileError(
      "too-many-columns",
      "В файле больше 64 столбцов.",
    );
  }
}

function parseHeaders(cells: ImportCell[]): string[] {
  checkGrid(1, cells.length);
  const headers = cells.map((value) =>
    typeof value === "string" ? value.trim() : "",
  );
  const unique = new Set(headers.map((header) => header.toLowerCase()));
  if (
    !headers.length ||
    unique.size !== headers.length ||
    headers.some((header) => !header || header.length > maxHeaderLength)
  ) {
    throw new ImportFileError(
      "invalid-header",
      "В первой строке нужны непустые и уникальные названия столбцов длиной до 160 символов.",
    );
  }
  return headers;
}

function delimiterFor(text: string): "," | ";" {
  const candidates = ([",", ";"] as const).map((delimiter) => {
    const preview = Papa.parse<string[]>(text, { delimiter, preview: 1 });
    const header = preview.data[0] ?? [];
    return {
      delimiter,
      columns: preview.errors.length ? 0 : header.length,
      canonical: header.filter((value) =>
        importTemplateHeaders.some(
          (name) => name.toLowerCase() === value.trim().toLowerCase(),
        ),
      ).length,
    };
  });
  candidates.sort(
    (left, right) =>
      right.canonical - left.canonical || right.columns - left.columns,
  );
  const first = candidates[0];
  const second = candidates[1];
  if (
    first.columns > 1 &&
    first.columns === second.columns &&
    first.canonical === second.canonical
  ) {
    throw new ImportFileError(
      "invalid-header",
      "Не удалось определить разделитель. Используйте запятую или точку с запятой.",
    );
  }
  return first.delimiter;
}

function countLineEndings(text: string, start: number, end: number): number {
  let count = 0;
  for (let index = start; index < end; index += 1) {
    const char = text.charCodeAt(index);
    if (char === 10 || (char === 13 && text.charCodeAt(index + 1) !== 10))
      count += 1;
  }
  return count;
}

export function parseImportCsv(
  csv: string,
  fileName = "import.csv",
): ImportSource {
  checkSourceSize(csv.length);
  checkSourceSize(new TextEncoder().encode(csv).length);
  const text = csv.replace(/^\ufeff/, "");
  if (text.includes("\0")) {
    throw new ImportFileError(
      "invalid-encoding",
      "Сохраните CSV в кодировке UTF-8.",
    );
  }
  if (!text.trim()) throw new ImportFileError("empty-file", "Файл пуст.");

  const rows: ImportSourceRow[] = [];
  const issues: ImportSourceIssue[] = [];
  let headers: string[] | undefined;
  let cursor = 0;
  let physicalRow = 1;
  let logicalRow = 0;

  Papa.parse<string[]>(text, {
    delimiter: delimiterFor(text),
    step({ data, errors, meta }) {
      const rowNumber = physicalRow;
      physicalRow += countLineEndings(text, cursor, meta.cursor);
      cursor = meta.cursor;
      logicalRow += 1;
      if (
        cursor === text.length &&
        data.length === 1 &&
        isEmpty(data[0]) &&
        !errors.length
      )
        return;
      checkGrid(logicalRow, data.length);

      if (!headers) {
        if (errors.length) {
          throw new ImportFileError(
            "invalid-header",
            "Проверьте кавычки в заголовках CSV.",
          );
        }
        headers = parseHeaders(data);
        return;
      }
      if (!errors.length && data.every(isEmpty)) return;

      for (const error of errors) {
        issues.push({
          rowNumber,
          code: "csv-malformed",
          message:
            error.code === "MissingQuotes"
              ? "В строке есть незакрытая кавычка."
              : "Некорректные кавычки в строке CSV.",
        });
      }
      if (data.length !== headers.length) {
        issues.push({
          rowNumber,
          code: "column-count",
          message: `Ожидалось столбцов: ${headers.length}. Найдено: ${data.length}.`,
        });
      }
      rows.push({
        rowNumber,
        cells: data.map((cell) => (cell === "" ? null : cell)),
      });
    },
  });

  if (!headers)
    throw new ImportFileError("invalid-header", "Добавьте строку заголовков.");
  return { format: "csv", fileName, headers, rows, issues };
}

function lastPopulatedColumn(row: ImportCell[]): number {
  let width = row.length;
  while (width > 0 && isEmpty(row[width - 1])) width -= 1;
  return width;
}

function excelColumnNumber(letters: string): number {
  return [...letters.toUpperCase()].reduce(
    (column, letter) => column * 26 + letter.charCodeAt(0) - 64,
    0,
  );
}

function workbookText(part?: Uint8Array): string {
  if (!part) return "";
  const encoding =
    part[0] === 0xff && part[1] === 0xfe
      ? "utf-16le"
      : part[0] === 0xfe && part[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding).decode(part);
}

function xmlAttributes(text: string) {
  return new Map(
    Array.from(
      text.matchAll(/\s([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g),
      ([, name, doubleQuoted, singleQuoted]) =>
        [
          name.slice(name.lastIndexOf(":") + 1),
          doubleQuoted ?? singleQuoted,
        ] as const,
    ),
  );
}

function firstWorksheetPath(
  parts: Record<string, Uint8Array>,
): string | undefined {
  const workbook = workbookText(parts["xl/workbook.xml"]);
  const sheetTag = workbook.match(/<(?:[\w.-]+:)?sheet(?=\s)[^>]*>/);
  const relation = sheetTag && xmlAttributes(sheetTag[0]).get("id");
  if (!relation) return;
  const relationships = workbookText(parts["xl/_rels/workbook.xml.rels"]);
  for (const [tag] of relationships.matchAll(
    /<(?:[\w.-]+:)?Relationship(?=\s)[^>]*>/g,
  )) {
    const attributes = xmlAttributes(tag);
    const target = attributes.get("Target");
    if (attributes.get("Id") === relation && target) {
      return target.startsWith("/") ? target.slice(1) : "xl/" + target;
    }
  }
}

async function checkWorkbookGrid(bytes: Uint8Array) {
  const { unzipSync } = await import("fflate");
  let entries = 0;
  let expandedBytes = 0;
  const files = unzipSync(bytes, {
    filter(entry) {
      entries += 1;
      expandedBytes += entry.originalSize;
      if (entries > maxWorkbookEntries || expandedBytes > maxWorkbookBytes) {
        throw new ImportFileError(
          "file-too-large",
          "В распакованном XLSX слишком много данных.",
        );
      }
      return true;
    },
  });

  const firstWorksheet = firstWorksheetPath(files);
  const erroredRows = new Set<number>();
  // The workbook reader expands sparse row/column references into a dense grid.
  // Check references before that allocation, including rows that contain formatting alone.
  for (const [path, part] of Object.entries(files)) {
    const xml = workbookText(part);
    if (!/<(?:[\w.-]+:)?worksheet(?:\s|>)/.test(xml)) continue;
    let lastRow = 0;
    let lastColumn = 0;
    const tags =
      /<(?:[\w.-]+:)?(row|c)(?=\s|\/?>)((?:"[^"]*"|'[^']*'|[^"'<>])*)>/g;
    for (const [, kind, rawAttributes] of xml.matchAll(tags)) {
      const attributes = xmlAttributes(rawAttributes);
      const position = attributes.get("r");
      const reference = position?.match(/^([A-Za-z]*)(\d+)$/);
      if (
        position !== undefined &&
        (!reference || (kind === "row" && reference[1]))
      ) {
        throw new ImportFileError(
          "invalid-workbook",
          "В XLSX встретился неверный адрес ячейки.",
        );
      }
      if (kind === "row") {
        lastRow = reference ? Number(reference[2]) : lastRow + 1;
        lastColumn = 0;
      } else {
        lastRow = Math.max(lastRow, Number(reference?.[2] ?? 0));
        lastColumn = reference?.[1]
          ? excelColumnNumber(reference[1])
          : lastColumn + 1;
      }
      checkGrid(lastRow, lastColumn);
      if (
        kind === "c" &&
        path === firstWorksheet &&
        attributes.get("t") === "e"
      ) {
        // The reader returns Excel errors as empty cells. Preserve their source rows.
        erroredRows.add(lastRow);
      }
    }
  }
  return erroredRows;
}

async function parseWorkbook(
  file: File,
  bytes: ArrayBuffer,
): Promise<ImportSource> {
  let data: ImportCell[][];
  let erroredRows: Set<number>;
  try {
    erroredRows = await checkWorkbookGrid(new Uint8Array(bytes));
    const { readSheet } = await import("read-excel-file/browser");
    data = await readSheet(bytes, 1, { trim: false });
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    throw new ImportFileError(
      "invalid-workbook",
      "Не удалось прочитать первый лист XLSX.",
    );
  }

  if (data.length === 0)
    throw new ImportFileError("empty-file", "Первый лист XLSX пуст.");
  checkGrid(data.length, data[0].length);
  if (erroredRows.has(1)) {
    throw new ImportFileError(
      "invalid-header",
      "В заголовках XLSX есть ошибка Excel.",
    );
  }
  const headers = parseHeaders(data[0].slice(0, lastPopulatedColumn(data[0])));
  const rows: ImportSourceRow[] = [];
  const issues: ImportSourceIssue[] = [];
  const lastRow = Math.max(data.length, ...erroredRows);
  for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
    const row = data[rowNumber - 1] ?? [];
    const width = lastPopulatedColumn(row);
    const hasError = erroredRows.has(rowNumber);
    if (!width && !hasError) continue;
    if (hasError) {
      issues.push({
        rowNumber,
        code: "xlsx-cell-error",
        message: "В строке есть ячейка с ошибкой Excel.",
      });
    }
    if (width > headers.length) {
      issues.push({
        rowNumber,
        code: "column-count",
        message: "Есть данные в столбцах без заголовка.",
      });
    }
    rows.push({ rowNumber, cells: row });
  }

  return { format: "xlsx", fileName: file.name, headers, rows, issues };
}

export async function parseImportFile(file: File): Promise<ImportSource> {
  const extension = file.name.match(/\.([^.]+)$/)?.[1].toLowerCase();
  if (extension !== "csv" && extension !== "xlsx") {
    throw new ImportFileError(
      "unsupported-format",
      "Выберите файл CSV или XLSX.",
    );
  }
  checkSourceSize(file.size);
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new ImportFileError(
      "unreadable-file",
      "Не удалось открыть выбранный файл.",
    );
  }
  if (extension === "xlsx") return parseWorkbook(file, bytes);

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ImportFileError(
      "invalid-encoding",
      "Сохраните CSV в кодировке UTF-8.",
    );
  }
  return parseImportCsv(text, file.name);
}
