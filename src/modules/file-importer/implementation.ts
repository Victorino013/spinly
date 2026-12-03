import * as XLSX from "xlsx";

export interface SpreadsheetSheetData {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
  readonly columnCount: number;
  readonly inferredHasHeader: boolean;
  readonly inferredNameCol: number;
  readonly inferredSecondaryNameCol: number | null;
  readonly inferredWeightCol: number | null;
  readonly numericColumns: readonly number[];
  readonly populatedColumns: readonly number[];
}

export interface TextExtractedItem {
  readonly text: string;
  readonly weight: number;
}

export type ParsedImportSource =
  | {
      readonly kind: "tabular";
      readonly fileName: string;
      readonly formatLabel: string;
      readonly sheets: readonly SpreadsheetSheetData[];
    }
  | {
      readonly kind: "list";
      readonly fileName: string;
      readonly formatLabel: string;
      readonly items: readonly TextExtractedItem[];
    };

export type ParseFileResult =
  | { readonly ok: true; readonly source: ParsedImportSource }
  | { readonly ok: false; readonly error: string };

export interface ImportBuildOptions {
  readonly sheetIndex?: number;
  readonly nameColumnIndex?: number;
  readonly secondaryNameColumnIndex?: number | null;
  readonly weightColumnIndex?: number | null;
  readonly hasHeader?: boolean;
  readonly deduplicate?: boolean;
}

export interface ImportedDraftEntry {
  readonly text: string;
  readonly weight: number;
}

export interface ImportPreviewSummary {
  readonly entries: readonly ImportedDraftEntry[];
  readonly duplicatesRemoved: number;
  readonly emptySkipped: number;
}

const SPREADSHEET_EXTENSIONS = new Set(["xlsx", "xls", "ods", "csv", "tsv"]);

const BLOCKED_BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "mp3",
  "wav",
  "ogg",
  "flac",
  "mp4",
  "webm",
  "mov",
  "avi",
  "mkv",
  "pdf",
  "exe",
  "dll",
  "msi",
  "dmg",
  "iso",
  "rar",
  "7z",
  "gz",
  "tar",
  "woff",
  "woff2",
  "ttf",
  "otf",
]);

/** Full-name or direct entity headers (highest priority if populated). */
const FULL_NAME_HEADER_PHRASES = [
  "nombre completo",
  "nombres y apellidos",
  "nombre y apellido",
  "apellidos y nombres",
  "full name",
  "fullname",
  "display name",
];

const FIRST_NAME_HEADERS = new Set([
  "nombre",
  "nombres",
  "primer nombre",
  "first name",
  "firstname",
  "given name",
]);

const LAST_NAME_HEADERS = new Set([
  "apellido",
  "apellidos",
  "primer apellido",
  "apellido paterno",
  "last name",
  "lastname",
  "surname",
  "family name",
]);

const ENTITY_NAME_KEYWORDS = new Set([
  "participante",
  "participantes",
  "participant",
  "participants",
  "opcion",
  "opciones",
  "option",
  "options",
  "item",
  "items",
  "alumno",
  "alumnos",
  "estudiante",
  "estudiantes",
  "jugador",
  "jugadores",
  "candidato",
  "candidatos",
  "premio",
  "premios",
  "elemento",
  "elementos",
  "etiqueta",
  "label",
  "texto",
  "text",
  "titulo",
  "title",
  "entrada",
  "entry",
  "empleado",
  "empleados",
  "persona",
  "personas",
  "usuario",
  "usuarios",
  "user",
  "users",
  "cliente",
  "clientes",
  "invitado",
  "invitados",
  "miembro",
  "miembros",
  "equipo",
  "equipos",
  "name",
  "names",
]);

/** Tokens that identify ID/Code columns even when combined with "Usuario" or "Alumno" (e.g., "ID Usuario"). */
const ID_DISQUALIFIER_TOKENS = new Set([
  "id",
  "uid",
  "uuid",
  "#",
  "nro",
  "no",
  "num",
  "numero",
  "codigo",
  "cod",
  "code",
  "clave",
  "key",
  "ref",
  "referencia",
  "legajo",
  "matricula",
  "expediente",
  "dni",
  "cedula",
  "rut",
  "rfc",
  "curp",
  "nit",
  "pasaporte",
  "folio",
  "orden",
]);

/** Metadata columns in HR/CRM exports that contain text but are NOT the person/item name. */
const METADATA_NON_NAME_HEADERS = new Set([
  "correo",
  "correo electronico",
  "email",
  "e mail",
  "mail",
  "telefono",
  "celular",
  "movil",
  "phone",
  "genero",
  "gender",
  "sexo",
  "estado",
  "status",
  "estatus",
  "pais",
  "country",
  "ciudad",
  "city",
  "municipio",
  "provincia",
  "departamento",
  "area",
  "cargo",
  "puesto",
  "rol",
  "role",
  "observaciones",
  "observacion",
  "notas",
  "nota",
  "comentarios",
  "comentario",
  "descripcion",
  "direccion",
  "address",
  "fecha",
  "fecha nacimiento",
  "fecha registro",
  "date",
  "edad",
  "age",
]);

const WEIGHT_HEADER_KEYWORDS = new Set([
  "peso",
  "pesos",
  "weight",
  "weights",
  "boleto",
  "boletos",
  "ticket",
  "tickets",
  "oportunidad",
  "oportunidades",
  "puntos",
  "points",
  "multiplicador",
  "participaciones",
  "chances",
  "probabilidad",
]);

const SUMMARY_SECTION_PREFIXES = [
  "resumen",
  "metrica general",
  "metricas",
  "total de registros",
  "estadisticas",
  "subtotal",
  "total general",
];

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx >= 0 ? fileName.slice(idx + 1).trim().toLowerCase() : "";
}

function normalizeToken(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9#]+/g, " ")
    .trim();
}

function hasIdToken(headerCell: string): boolean {
  const normalized = normalizeToken(headerCell);
  if (!normalized) return false;
  if (ID_DISQUALIFIER_TOKENS.has(normalized)) return true;
  const words = normalized.split(/\s+/);
  return words.some((w) => ID_DISQUALIFIER_TOKENS.has(w));
}

function isMetadataHeader(headerCell: string): boolean {
  const normalized = normalizeToken(headerCell);
  if (!normalized) return false;
  if (METADATA_NON_NAME_HEADERS.has(normalized)) return true;
  const words = normalized.split(/\s+/);
  return words.some(
    (w) =>
      w === "correo" ||
      w === "email" ||
      w === "telefono" ||
      w === "fecha" ||
      w === "observaciones" ||
      w === "estado" ||
      w === "genero",
  );
}

function isFullNameHeader(headerCell: string): boolean {
  if (hasIdToken(headerCell)) return false;
  const normalized = normalizeToken(headerCell);
  return FULL_NAME_HEADER_PHRASES.includes(normalized);
}

function isFirstNameHeader(headerCell: string): boolean {
  if (hasIdToken(headerCell)) return false;
  const normalized = normalizeToken(headerCell);
  return FIRST_NAME_HEADERS.has(normalized);
}

function isLastNameHeader(headerCell: string): boolean {
  if (hasIdToken(headerCell)) return false;
  const normalized = normalizeToken(headerCell);
  return LAST_NAME_HEADERS.has(normalized);
}

function matchesKeywordSet(
  cell: string,
  keywords: ReadonlySet<string>,
): boolean {
  const normalized = normalizeToken(cell);
  if (!normalized) return false;
  if (keywords.has(normalized)) return true;
  const words = normalized.split(/\s+/);
  return words.some((w) => keywords.has(w));
}

function isKnownHeaderCell(cell: string): boolean {
  const norm = normalizeToken(cell);
  if (!norm) return false;
  return (
    isFullNameHeader(cell) ||
    isFirstNameHeader(cell) ||
    isLastNameHeader(cell) ||
    hasIdToken(cell) ||
    isMetadataHeader(cell) ||
    matchesKeywordSet(cell, ENTITY_NAME_KEYWORDS) ||
    matchesKeywordSet(cell, WEIGHT_HEADER_KEYWORDS)
  );
}

export function parsePositiveWeight(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[+]?\d+(?:[.,]\d+)?$/.test(trimmed)) return null;
  const parsed = Number.parseFloat(trimmed.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(9999, Math.round(parsed * 100) / 100);
}

/**
 * Strips common Markdown/text list prefixes (`- `, `* `, `• `, `1. `, `2) `, `- [ ] `)
 * and trims surrounding whitespace.
 */
export function cleanEntryText(raw: string): string {
  let text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return "";

  text = text
    .replace(/^[-*+•‣▪]\s*\[[ xX]\]\s+/, "")
    .replace(/^[-*+•‣▪]\s+/, "")
    .replace(/^\d{1,4}[.)]\s+(?=\S)/, "")
    .trim();

  if (
    (text.startsWith('"') && text.endsWith('"') && text.length >= 2) ||
    (text.startsWith("'") && text.endsWith("'") && text.length >= 2)
  ) {
    text = text.slice(1, -1).trim();
  }

  return text;
}

function hasBinarySignature(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length === 0) return false;

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return true;
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return true;
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return true;
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return true;
  }
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return true;
  }

  if (SPREADSHEET_EXTENSIONS.has(ext)) {
    return false;
  }

  if (
    bytes.length >= 2 &&
    ((bytes[0] === 0xff && bytes[1] === 0xfe) ||
      (bytes[0] === 0xfe && bytes[1] === 0xff))
  ) {
    return false;
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return true;
  }

  const sampleLength = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLength; i += 1) {
    if (bytes[i] === 0x00) {
      return true;
    }
  }

  return false;
}

function decodeTextBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * RFC-4180-compatible delimited text parser preserving blank separator rows
 * so `extractPrimaryTable` can isolate the main dataset from summary footers.
 */
function parseDelimitedRawGrid(
  text: string,
  forcedDelimiter?: string,
): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const delimiter = forcedDelimiter ?? detectCsvDelimiter(clean);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows;
}

function detectCsvDelimiter(text: string): string {
  const sampleLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 12);

  if (sampleLines.length === 0) return ",";

  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestScore = -1;

  for (const cand of candidates) {
    const counts = sampleLines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i]!;
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === cand) count += 1;
      }
      return count;
    });

    const minCount = Math.min(...counts);
    const maxCount = Math.max(...counts);
    if (maxCount === 0) continue;

    const consistencyBonus = minCount === maxCount && minCount > 0 ? 100 : 0;
    const score = consistencyBonus + counts.reduce((a, b) => a + b, 0);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
}

function countNonEmptyCells(row: readonly string[]): number {
  let count = 0;
  for (const c of row) {
    if (c.length > 0) count += 1;
  }
  return count;
}

function isSummaryBannerRow(row: readonly string[]): boolean {
  const nonEmpty = row.filter((c) => c.length > 0);
  if (nonEmpty.length === 0 || nonEmpty.length > 3) return false;
  return nonEmpty.some((cell) => {
    const norm = normalizeToken(cell);
    return (
       norm === "total" ||
      SUMMARY_SECTION_PREFIXES.some((prefix) => norm.startsWith(prefix))
    );
  });
}

/**
 * Isolates the primary data table from top report banners and bottom summary/pivot
 * footer blocks (such as `,Resumen de Datos...,` or `,Total de Registros,` after blank rows).
 */
export function extractPrimaryTable(rawRows: unknown[][]): string[][] {
  const stringRows: string[][] = rawRows.map((row) => {
    if (!Array.isArray(row)) return [];
    const mapped = row.map((cell) =>
      cell === null || cell === undefined ? "" : String(cell).trim(),
    );
    let lastNonEmpty = mapped.length - 1;
    while (lastNonEmpty >= 0 && mapped[lastNonEmpty] === "") {
      lastNonEmpty -= 1;
    }
    return lastNonEmpty < 0 ? [] : mapped.slice(0, lastNonEmpty + 1);
  });

  // Skip leading blank rows
  let startIdx = 0;
  while (startIdx < stringRows.length && stringRows[startIdx]!.length === 0) {
    startIdx += 1;
  }
  if (startIdx >= stringRows.length) return [];

  // Skip optional 1-2 cell report title banner at top if a real multi-column header sits right below
  for (
    let lookahead = startIdx + 1;
    lookahead < Math.min(stringRows.length, startIdx + 8);
    lookahead += 1
  ) {
    const candidate = stringRows[lookahead]!;
    const initialFilled = countNonEmptyCells(stringRows[startIdx]!);
    const candidateFilled = countNonEmptyCells(candidate);

    if (
      initialFilled <= 2 &&
      candidateFilled >= 4 &&
      candidate.filter((c) => isKnownHeaderCell(c)).length >= 2
    ) {
      startIdx = lookahead;
      break;
    }
  }

  // Collect contiguous main block & evaluate post-blank-row blocks
  const keptRows: string[][] = [];
  const filledCounts: number[] = [];

  let i = startIdx;
  while (i < stringRows.length) {
    const row = stringRows[i]!;

    if (row.length === 0) {
      // Blank row encountered: check if we already have a multi-column table
      // and what sits after the blank row(s)
      let nextNonBlank = i + 1;
      while (
        nextNonBlank < stringRows.length &&
        stringRows[nextNonBlank]!.length === 0
      ) {
        nextNonBlank += 1;
      }
      if (nextNonBlank >= stringRows.length) break;

      if (keptRows.length >= 2) {
        const sortedCounts = [...filledCounts].sort((a, b) => a - b);
        const medianFilled =
          sortedCounts[Math.floor(sortedCounts.length / 2)] ?? 1;

        if (medianFilled >= 4) {
          // Inspect next up-to-6 non-blank rows
          const upcoming = stringRows
            .slice(nextNonBlank, nextNonBlank + 8)
            .filter((r) => r.length > 0);
          const avgUpcomingFilled =
            upcoming.reduce((sum, r) => sum + countNonEmptyCells(r), 0) /
            Math.max(1, upcoming.length);

          if (
            avgUpcomingFilled < medianFilled * 0.45 ||
            isSummaryBannerRow(upcoming[0]!)
          ) {
            // Everything below this blank separator is a summary/footer block!
            break;
          }
        } else if (isSummaryBannerRow(stringRows[nextNonBlank]!)) {
          break;
        }
      }

      i = nextNonBlank;
      continue;
    }

    // Even without a blank row, stop if a wide table suddenly hits a 1-2 cell "Total" / "Resumen" footer
    if (keptRows.length >= 3) {
      const sortedCounts = [...filledCounts].sort((a, b) => a - b);
      const medianFilled =
        sortedCounts[Math.floor(sortedCounts.length / 2)] ?? 1;
      if (
        medianFilled >= 4 &&
        countNonEmptyCells(row) <= 2 &&
        isSummaryBannerRow(row)
      ) {
        break;
      }
    }

    keptRows.push(row);
    filledCounts.push(countNonEmptyCells(row));
    i += 1;
  }

  let maxCols = 0;
  for (const r of keptRows) {
    if (r.length > maxCols) maxCols = r.length;
  }
  if (maxCols === 0) return [];

  return keptRows.map((row) =>
    row.length === maxCols
      ? row
      : [...row, ...Array<string>(maxCols - row.length).fill("")],
  );
}

function isSequentialIndexColumn(values: readonly string[]): boolean {
  const nonEmpty = values.filter((v) => v.length > 0);
  if (nonEmpty.length < 3) return false;
  return nonEmpty.every((val, idx) => Number(val) === idx + 1);
}

/**
 * Scores how much a column's cell values look like human/item names vs IDs, emails,
 * phones, dates, single-letter codes, or low-cardinality status enums.
 */
function scoreColumnValuesAsNames(
  values: readonly string[],
  totalRowCount: number,
): number {
  const nonEmpty = values.filter((v) => v.length > 0);
  if (nonEmpty.length === 0) return -10_000;

  const fillRatio = nonEmpty.length / Math.max(1, totalRowCount);
  if (fillRatio < 0.15) return -5_000;

  const sample = nonEmpty.slice(0, 60);
  let codeLike = 0;
  let emailLike = 0;
  let phoneOrDateLike = 0;
  let pureNumeric = 0;
  let humanWordLike = 0;
  let totalLength = 0;

  for (const val of sample) {
    totalLength += val.length;
    if (parsePositiveWeight(val) !== null) {
      pureNumeric += 1;
      continue;
    }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      emailLike += 1;
      continue;
    }
    if (
      /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(val) ||
      /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(val) ||
      /^\+?[\d\s()-]{7,}$/.test(val)
    ) {
      phoneOrDateLike += 1;
      continue;
    }
    // Alphanumeric code pattern: USR-0001, EMP_12, A001, SKU-99
    if (
      /^[A-Za-z]{1,6}[-_#]?\d{2,}$/.test(val) ||
      /^\d+[-_][A-Za-z0-9]+$/.test(val)
    ) {
      codeLike += 1;
      continue;
    }
    if (/^[\p{L}\s.'-]+$/u.test(val) && val.length >= 3 && val.length <= 42) {
      humanWordLike += 1;
    }
  }

  const n = sample.length;
  if (pureNumeric / n >= 0.8) return -4_000;
  if (emailLike / n >= 0.5) return -3_500;
  if (phoneOrDateLike / n >= 0.5) return -3_500;
  if (codeLike / n >= 0.5) return -3_000;

  const avgLen = totalLength / n;
  // Single-letter codes like M/F or S/N
  if (avgLen <= 2.1) return -2_500;

  const uniqueRatio =
    new Set(sample.map((s) => s.toLowerCase())).size / Math.max(1, n);

  let score = fillRatio * 100 + (humanWordLike / n) * 140 + uniqueRatio * 60;

  // Long paragraph descriptions/observations are less likely to be wheel slice names
  if (avgLen > 34) {
    score -= 80;
  }

  return score;
}

export function analyzeTabularSheet(
  name: string,
  rows: readonly (readonly string[])[],
): SpreadsheetSheetData {
  const columnCount = rows[0]?.length ?? 0;
  if (rows.length === 0 || columnCount === 0) {
    return {
      name,
      rows: [],
      columnCount: 0,
      inferredHasHeader: false,
      inferredNameCol: 0,
      inferredSecondaryNameCol: null,
      inferredWeightCol: null,
      numericColumns: [],
      populatedColumns: [],
    };
  }

  const firstRow = rows[0]!;
  let inferredHasHeader = false;

  if (rows.length >= 2) {
    const keywordMatches = firstRow.filter((cell) => isKnownHeaderCell(cell));
    if (keywordMatches.length >= 1) {
      inferredHasHeader = true;
    } else {
      const firstRowHasNoNumbers =
        firstRow.some((c) => c.length > 0) &&
        firstRow.every((c) => parsePositiveWeight(c) === null);

      const bodyRows = rows.slice(1);
      let anyBodyNumericColumn = false;
      for (let col = 0; col < columnCount; col += 1) {
        const colVals = bodyRows
          .map((r) => r[col] ?? "")
          .filter((v) => v.length > 0);
        if (colVals.length > 0) {
          const numCount = colVals.filter(
            (v) => parsePositiveWeight(v) !== null,
          ).length;
          if (numCount / colVals.length >= 0.75) {
            anyBodyNumericColumn = true;
            break;
          }
        }
      }

      if (firstRowHasNoNumbers && anyBodyNumericColumn) {
        inferredHasHeader = true;
      }
    }
  }

  const dataRows = inferredHasHeader ? rows.slice(1) : rows;
  const totalDataRows = Math.max(1, dataRows.length);

  const populatedColumns: number[] = [];
  for (let col = 0; col < columnCount; col += 1) {
    const nonEmptyCount = dataRows.filter(
      (r) => (r[col] ?? "").trim().length > 0,
    ).length;
    if (nonEmptyCount > 0) {
      populatedColumns.push(col);
    }
  }

  const isSubstantiallyPopulated = (col: number) => {
    const count = dataRows.filter(
      (r) => (r[col] ?? "").trim().length > 0,
    ).length;
    return count / totalDataRows >= 0.25;
  };

  let inferredNameCol = -1;
  let inferredSecondaryNameCol: number | null = null;

  if (inferredHasHeader) {
    // Priority 1: Populated "Nombre Completo" / "Full Name" column
    const fullNameIdx = firstRow.findIndex(
      (cell, idx) => isFullNameHeader(cell) && isSubstantiallyPopulated(idx),
    );

    if (fullNameIdx >= 0) {
      inferredNameCol = fullNameIdx;
    } else {
      // Priority 2: Populated "Nombre" + optional populated "Apellido" pair!
      const firstNameIdx = firstRow.findIndex(
        (cell, idx) => isFirstNameHeader(cell) && isSubstantiallyPopulated(idx),
      );
      const lastNameIdx = firstRow.findIndex(
        (cell, idx) =>
          idx !== firstNameIdx &&
          isLastNameHeader(cell) &&
          isSubstantiallyPopulated(idx),
      );

      if (firstNameIdx >= 0) {
        inferredNameCol = firstNameIdx;
        if (lastNameIdx >= 0) {
          inferredSecondaryNameCol = lastNameIdx;
        }
      } else {
        // Priority 3: Entity name header ("Participante", "Alumno", "Opción", etc.) NOT disqualified by ID tokens!
        inferredNameCol = firstRow.findIndex(
          (cell, idx) =>
            !hasIdToken(cell) &&
            !isMetadataHeader(cell) &&
            matchesKeywordSet(cell, ENTITY_NAME_KEYWORDS) &&
            isSubstantiallyPopulated(idx),
        );
      }
    }
  }

  // Priority 4: Content-driven scoring across all columns (avoids USR-0001, emails, phones, dates, M/F, empty cols)
  if (inferredNameCol < 0) {
    let bestScore = -Infinity;
    for (let col = 0; col < columnCount; col += 1) {
      const colVals = dataRows.map((r) => r[col] ?? "");
      let score = scoreColumnValuesAsNames(colVals, totalDataRows);

      if (inferredHasHeader) {
        const header = firstRow[col] ?? "";
        if (hasIdToken(header)) score -= 2_500;
        if (isMetadataHeader(header)) score -= 600;
        if (matchesKeywordSet(header, WEIGHT_HEADER_KEYWORDS)) score -= 1_500;
      }

      if (score > bestScore) {
        bestScore = score;
        inferredNameCol = col;
      }
    }
  }

  if (inferredNameCol < 0) {
    inferredNameCol = populatedColumns[0] ?? 0;
  }

  // Identify valid numeric columns and infer optional weight column
  const numericColumns: number[] = [];
  let inferredWeightCol: number | null = null;

  if (dataRows.length > 0) {
    for (let col = 0; col < columnCount; col += 1) {
      const vals = dataRows
        .map((r) => r[col] ?? "")
        .filter((v) => v.length > 0);
      if (vals.length === 0) continue;
      const validNums = vals.filter((v) => parsePositiveWeight(v) !== null);
      if (validNums.length / vals.length >= 0.8) {
        numericColumns.push(col);
      }
    }
  }

  if (columnCount >= 2 && dataRows.length > 0) {
    if (inferredHasHeader) {
      const explicitWeightCol = firstRow.findIndex(
        (cell, colIdx) =>
          colIdx !== inferredNameCol &&
          colIdx !== inferredSecondaryNameCol &&
          !hasIdToken(cell) &&
          matchesKeywordSet(cell, WEIGHT_HEADER_KEYWORDS) &&
          numericColumns.includes(colIdx),
      );

      if (explicitWeightCol >= 0) {
        inferredWeightCol = explicitWeightCol;
      }
    } else if (
      columnCount === 2 &&
      inferredNameCol === 0 &&
      numericColumns.includes(1) &&
      !isSequentialIndexColumn(dataRows.map((r) => r[1] ?? ""))
    ) {
      inferredWeightCol = 1;
    }
  }

  return {
    name,
    rows,
    columnCount,
    inferredHasHeader,
    inferredNameCol,
    inferredSecondaryNameCol,
    inferredWeightCol,
    numericColumns,
    populatedColumns,
  };
}

function parseJsonSource(fileName: string, rawText: string): ParseFileResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error:
        "El archivo JSON tiene errores de sintaxis. Verifica las comas y comillas e inténtalo de nuevo.",
    };
  }

  let candidateArray: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    candidateArray = parsed;
  } else if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    const arrayKey = Object.keys(record).find((k) => Array.isArray(record[k]));
    if (arrayKey) {
      candidateArray = record[arrayKey] as unknown[];
    }
  }

  if (!candidateArray || candidateArray.length === 0) {
    return {
      ok: false,
      error:
        "No se encontró una lista de elementos válida dentro del archivo JSON.",
    };
  }

  if (
    candidateArray.every(
      (item) =>
        typeof item === "string" ||
        typeof item === "number" ||
        item === null ||
        item === undefined,
    )
  ) {
    const items: TextExtractedItem[] = candidateArray
      .map((item) =>
        item === null || item === undefined ? "" : cleanEntryText(String(item)),
      )
      .filter((t) => t.length > 0)
      .map((text) => ({ text, weight: 1 }));

    if (items.length === 0) {
      return {
        ok: false,
        error: "La lista del archivo JSON no contiene textos válidos.",
      };
    }

    return {
      ok: true,
      source: {
        kind: "list",
        fileName,
        formatLabel: "JSON",
        items,
      },
    };
  }

  const objectItems = candidateArray.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item),
  );

  if (objectItems.length === 0) {
    return {
      ok: false,
      error: "El archivo JSON no contiene entradas legibles.",
    };
  }

  const keys = Array.from(
    new Set(objectItems.flatMap((obj) => Object.keys(obj))),
  );
  if (keys.length === 0) {
    return {
      ok: false,
      error: "Los objetos del archivo JSON están vacíos.",
    };
  }

  const matrix: string[][] = [
    keys,
    ...objectItems.map((obj) =>
      keys.map((key) => {
        const val = obj[key];
        if (val === null || val === undefined || typeof val === "object") {
          return "";
        }
        return String(val).trim();
      }),
    ),
  ];

  const analyzed = analyzeTabularSheet(
    "Datos JSON",
    extractPrimaryTable(matrix),
  );
  if (analyzed.rows.length <= 1) {
    return {
      ok: false,
      error: "No se encontraron valores utilizables en los objetos JSON.",
    };
  }

  return {
    ok: true,
    source: {
      kind: "tabular",
      fileName,
      formatLabel: "JSON",
      sheets: [analyzed],
    },
  };
}

function parsePlainTextList(
  fileName: string,
  rawText: string,
  formatLabel: string,
): ParseFileResult {
  const clean = rawText.replace(/^\uFEFF/, "").trim();
  if (!clean) {
    return {
      ok: false,
      error: "El archivo de texto está vacío.",
    };
  }

  const rawLines = clean
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 && !/^#{1,6}\s/.test(line) && !/^---+$/.test(line),
    );

  let tokens: string[];
  if (rawLines.length >= 2) {
    tokens = rawLines;
  } else {
    const single = rawLines[0] ?? clean;
    if (single.includes(";")) {
      tokens = single.split(";");
    } else if (single.includes(",")) {
      tokens = single.split(",");
    } else {
      tokens = [single];
    }
  }

  const items: TextExtractedItem[] = tokens
    .map((token) => cleanEntryText(token))
    .filter((text) => text.length > 0)
    .map((text) => ({ text, weight: 1 }));

  if (items.length === 0) {
    return {
      ok: false,
      error:
        "No se encontraron opciones de texto válidas tras limpiar el archivo.",
    };
  }

  return {
    ok: true,
    source: {
      kind: "list",
      fileName,
      formatLabel,
      items,
    },
  };
}

/**
 * Pure byte-level parser for spreadsheets and text lists.
 */
export function parseImportPayload(input: {
  readonly fileName: string;
  readonly mimeType?: string;
  readonly bytes: Uint8Array;
}): ParseFileResult {
  const { fileName, mimeType = "", bytes } = input;
  const ext = getExtension(fileName);
  const lowerMime = mimeType.toLowerCase();

  if (bytes.length === 0) {
    return {
      ok: false,
      error: "El archivo está vacío. Selecciona un archivo con contenido.",
    };
  }

  if (
    BLOCKED_BINARY_EXTENSIONS.has(ext) ||
    lowerMime.startsWith("image/") ||
    lowerMime.startsWith("audio/") ||
    lowerMime.startsWith("video/") ||
    lowerMime === "application/pdf" ||
    hasBinarySignature(bytes, ext)
  ) {
    return {
      ok: false,
      error:
        "Este formato binario no es compatible. Sube una hoja de cálculo (.xlsx, .xls, .ods, .csv) o un archivo de texto (.txt, .md, .json).",
    };
  }

  // 1. Delimited text spreadsheets (.csv, .tsv)
  if (
    ext === "csv" ||
    ext === "tsv" ||
    lowerMime === "text/csv" ||
    lowerMime === "text/tab-separated-values"
  ) {
    const text = decodeTextBytes(bytes);
    const forcedDelim =
      ext === "tsv" || lowerMime === "text/tab-separated-values"
        ? "\t"
        : undefined;
    const rawGrid = parseDelimitedRawGrid(text, forcedDelim);
    const rows = extractPrimaryTable(rawGrid);

    if (rows.length === 0) {
      return {
        ok: false,
        error: "El archivo delimitado no contiene filas con datos.",
      };
    }

    const sheet = analyzeTabularSheet(
      ext === "tsv" ? "Hoja TSV" : "Hoja CSV",
      rows,
    );

    return {
      ok: true,
      source: {
        kind: "tabular",
        fileName,
        formatLabel: ext === "tsv" ? "TSV" : "CSV",
        sheets: [sheet],
      },
    };
  }

  // 2. Workbook spreadsheets (.xlsx, .xls, .ods)
  if (
    ext === "xlsx" ||
    ext === "xls" ||
    ext === "ods" ||
    lowerMime.includes("spreadsheet") ||
    lowerMime.includes("excel")
  ) {
    try {
      const workbook = XLSX.read(bytes, { type: "array" });
      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        return {
          ok: false,
          error: "El libro de cálculo no contiene hojas legibles.",
        };
      }

      const sheets: SpreadsheetSheetData[] = [];
      for (const sheetName of workbook.SheetNames) {
        const worksheet = workbook.Sheets[sheetName];
        if (!worksheet) continue;
        const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
          header: 1,
          defval: "",
          blankrows: true,
          raw: false,
        });
        const primaryRows = extractPrimaryTable(rawMatrix);
        if (primaryRows.length > 0) {
          sheets.push(analyzeTabularSheet(sheetName, primaryRows));
        }
      }

      if (sheets.length === 0) {
        return {
          ok: false,
          error: "Todas las hojas del archivo están vacías.",
        };
      }

      return {
        ok: true,
        source: {
          kind: "tabular",
          fileName,
          formatLabel: ext ? ext.toUpperCase() : "Excel",
          sheets,
        },
      };
    } catch {
      return {
        ok: false,
        error:
          "No se pudo leer la hoja de cálculo. Verifica que el archivo no esté dañado ni protegido con contraseña.",
      };
    }
  }

  // 3. JSON & Plain Text / Markdown / Generic text files
  const decodedText = decodeTextBytes(bytes);
  if (ext === "json" || lowerMime === "application/json") {
    return parseJsonSource(fileName, decodedText);
  }

  const trimmed = decodedText.trim();
  if (
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}"))
  ) {
    const maybeJson = parseJsonSource(fileName, decodedText);
    if (maybeJson.ok) return maybeJson;
  }

  // Auto-detect CSV-formatted content pasted into a .txt file (e.g., "ID Usuario,Nombre,Apellido...")
  const firstLines = trimmed.split(/\r?\n/).slice(0, 5);
  if (firstLines.length >= 2) {
    const commaCounts = firstLines.map((l) => (l.match(/,/g) ?? []).length);
    const semiCounts = firstLines.map((l) => (l.match(/;/g) ?? []).length);
    if (
      (commaCounts[0]! >= 2 && commaCounts[1]! === commaCounts[0]!) ||
      (semiCounts[0]! >= 2 && semiCounts[1]! === semiCounts[0]!)
    ) {
      const rows = extractPrimaryTable(parseDelimitedRawGrid(decodedText));
      if (rows.length >= 2 && (rows[0]?.length ?? 0) >= 3) {
        const sheet = analyzeTabularSheet("Tabla detectada", rows);
        return {
          ok: true,
          source: {
            kind: "tabular",
            fileName,
            formatLabel: "Tabla de texto",
            sheets: [sheet],
          },
        };
      }
    }
  }

  const formatLabel =
    ext === "md" || ext === "markdown"
      ? "Markdown"
      : ext
        ? ext.toUpperCase()
        : "Texto";

  return parsePlainTextList(fileName, decodedText, formatLabel);
}

/**
 * Browser File entry point accepting any `File` dropped or selected by the user.
 */
export async function parseImportFile(file: File): Promise<ParseFileResult> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    return parseImportPayload({
      fileName: file.name,
      mimeType: file.type,
      bytes: new Uint8Array(arrayBuffer),
    });
  } catch {
    return {
      ok: false,
      error: "No fue posible leer el archivo desde tu dispositivo.",
    };
  }
}

/**
 * Synchronously builds the clean list of entries & statistics for live UI preview
 * and final import confirmation.
 */
export function buildImportedEntries(
  source: ParsedImportSource,
  options: ImportBuildOptions = {},
): ImportPreviewSummary {
  const deduplicate = options.deduplicate ?? false;
  let rawDrafts: { text: string; weight: number }[] = [];
  let emptySkipped = 0;

  if (source.kind === "list") {
    rawDrafts = source.items.map((item) => ({
      text: item.text.trim(),
      weight: item.weight,
    }));
  } else {
    const sheetIdx = Math.min(
      Math.max(0, options.sheetIndex ?? 0),
      Math.max(0, source.sheets.length - 1),
    );
    const sheet = source.sheets[sheetIdx];
    if (!sheet || sheet.rows.length === 0) {
      return { entries: [], duplicatesRemoved: 0, emptySkipped: 0 };
    }

    const hasHeader = options.hasHeader ?? sheet.inferredHasHeader;
    const nameCol = Math.min(
      Math.max(0, options.nameColumnIndex ?? sheet.inferredNameCol),
      Math.max(0, sheet.columnCount - 1),
    );
    const secondaryNameCol =
      options.secondaryNameColumnIndex !== undefined
        ? options.secondaryNameColumnIndex
        : sheet.inferredSecondaryNameCol;
    const weightCol =
      options.weightColumnIndex !== undefined
        ? options.weightColumnIndex
        : sheet.inferredWeightCol;

    const dataRows = hasHeader ? sheet.rows.slice(1) : sheet.rows;

    for (const row of dataRows) {
      const primaryPart = (row[nameCol] ?? "").trim();
      const secondaryPart =
        secondaryNameCol !== null &&
        secondaryNameCol >= 0 &&
        secondaryNameCol < sheet.columnCount &&
        secondaryNameCol !== nameCol
          ? (row[secondaryNameCol] ?? "").trim()
          : "";

      const combinedName =
        primaryPart && secondaryPart
          ? `${primaryPart} ${secondaryPart}`
          : primaryPart;

      if (!combinedName) {
        emptySkipped += 1;
        continue;
      }

      let weight = 1;
      if (
        weightCol !== null &&
        weightCol >= 0 &&
        weightCol < sheet.columnCount
      ) {
        const parsedWeight = parsePositiveWeight(row[weightCol] ?? "");
        if (parsedWeight !== null) {
          weight = parsedWeight;
        }
      }

      rawDrafts.push({ text: combinedName, weight });
    }
  }

  if (!deduplicate) {
    return {
      entries: rawDrafts,
      duplicatesRemoved: 0,
      emptySkipped,
    };
  }

  const seen = new Set<string>();
  const uniqueEntries: ImportedDraftEntry[] = [];
  let duplicatesRemoved = 0;

  for (const item of rawDrafts) {
    const key = item.text.toLocaleLowerCase("es");
    if (seen.has(key)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(key);
    uniqueEntries.push(item);
  }

  return {
    entries: uniqueEntries,
    duplicatesRemoved,
    emptySkipped,
  };
}

/**
 * Formats column index into spreadsheet column letters (0 -> A, 25 -> Z, 26 -> AA).
 */
export function getColumnLetter(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let result = "";
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}
