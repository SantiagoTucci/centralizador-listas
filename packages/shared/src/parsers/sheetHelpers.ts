import * as XLSX from 'xlsx';
import type { CustomColumnMapping, ParseIssue, ParsedProductItem } from '../types';
import {
  evaluatePriceCell,
  extractTextCell,
  type WorkbookFormulaEvaluator,
} from '../excelFormulaReader';

export interface SheetHeaderDetection {
  headerRowIndex: number; // 0-indexed
  headersByCol: Map<number, string>;
  codeCol?: number;
  nameCol?: number;
  priceCol?: number;
  normalPriceCol?: number;
  dateCol?: number;
  currencyCol?: number;
  unitCol?: number;
}

const CODE_SYNONYMS = ['codigo', 'cod', 'sku', 'art', 'articulo', 'id', 'ref', 'referencia', 'clave', 'item'];
const NAME_SYNONYMS = ['descripcion', 'nombre', 'producto', 'detalle', 'articulo descripcion', 'denominacion', 'concepto', 'mercaderia'];
const NORMAL_PRICE_SYNONYMS = ['precio normal', 'precio base', 'precio lista', 'precio de lista', 'precio s/iva', 'precio sin iva', 'neto', 'costo'];
const FINAL_PRICE_SYNONYMS = ['precio final', 'precio c/iva', 'precio con iva', 'precio venta'];
const PRICE_SYNONYMS = ['precio', 'importe', 'valor', 'unitario', 'p.unit', 'precio unitario'];
const CURRENCY_SYNONYMS = ['moneda', 'divisa', 'curr', 'currency'];
const UNIT_SYNONYMS = ['unidad', 'um', 'u.m.', 'medida', 'presentacion', 'bulto', 'envase'];
const DATE_SYNONYMS = ['fecha precio', 'fecha de precio', 'fecha lista', 'fecha de lista', 'fecha actualizacion', 'vigencia', 'fecha'];

export function normalizeHeader(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s./]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAny(normalized: string, candidates: string[]): boolean {
  return candidates.some(
    (c) =>
      normalized === c ||
      normalized.startsWith(`${c} `) ||
      normalized.endsWith(` ${c}`) ||
      normalized.includes(` ${c} `)
  );
}

/**
 * Convierte letra de columna ("A", "B", "AA") o nombre de encabezado al índice numérico 0-indexed.
 */
export function resolveColumnIndex(
  selector: string | undefined,
  headersByCol: Map<number, string>
): number | undefined {
  if (!selector) return undefined;
  const trimmed = selector.trim();
  if (!trimmed) return undefined;

  // 1. Coincidencia exacta o normalizada con el nombre de un encabezado
  const normTarget = normalizeHeader(trimmed);
  for (const [colIdx, headerText] of headersByCol.entries()) {
    if (headerText.trim().toLowerCase() === trimmed.toLowerCase() || normalizeHeader(headerText) === normTarget) {
      return colIdx;
    }
  }

  // 2. Si es una letra de columna pura de Excel (A, B, C ... Z, AA, AB)
  if (/^[A-Za-z]{1,2}$/.test(trimmed)) {
    const decoded = XLSX.utils.decode_col(trimmed.toUpperCase());
    if (decoded >= 0 && decoded < 200) {
      return decoded;
    }
  }

  return undefined;
}

/**
 * Escanea las primeras 30 filas de una hoja buscando dónde comienza la tabla de precios.
 * Permite manejar encabezados desplazados por logotipos, fechas o membretes del proveedor.
 */
export function detectHeaderRowAndColumns(sheet: XLSX.WorkSheet): SheetHeaderDetection | null {
  const ref = sheet['!ref'];
  if (!ref) return null;
  const range = XLSX.utils.decode_range(ref);
  const maxScanRow = Math.min(range.e.r, range.s.r + 35);
  const maxScanCol = Math.min(range.e.c, range.s.c + 30);

  let bestMatch: (SheetHeaderDetection & { score: number }) | null = null;

  for (let r = range.s.r; r <= maxScanRow; r++) {
    const headersByCol = new Map<number, string>();
    let codeCol: number | undefined;
    let nameCol: number | undefined;
    let priceCol: number | undefined;
    let normalPriceCol: number | undefined;
    let dateCol: number | undefined;
    let currencyCol: number | undefined;
    let unitCol: number | undefined;

    for (let c = range.s.c; c <= maxScanCol; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const raw = extractTextCell(sheet[addr]);
      if (!raw) continue;
      headersByCol.set(c, raw);

      const norm = normalizeHeader(raw);
      if (!norm) continue;

      if (nameCol === undefined && matchesAny(norm, NAME_SYNONYMS)) {
        nameCol = c;
      } else if (codeCol === undefined && matchesAny(norm, CODE_SYNONYMS)) {
        codeCol = c;
      } else if (dateCol === undefined && matchesAny(norm, DATE_SYNONYMS)) {
        dateCol = c;
      } else if (normalPriceCol === undefined && matchesAny(norm, NORMAL_PRICE_SYNONYMS)) {
        normalPriceCol = c;
      } else if (priceCol === undefined && matchesAny(norm, FINAL_PRICE_SYNONYMS)) {
        priceCol = c;
      } else if (priceCol === undefined && matchesAny(norm, PRICE_SYNONYMS)) {
        priceCol = c;
      } else if (currencyCol === undefined && matchesAny(norm, CURRENCY_SYNONYMS)) {
        currencyCol = c;
      } else if (unitCol === undefined && matchesAny(norm, UNIT_SYNONYMS)) {
        unitCol = c;
      }
    }

    if (priceCol === undefined) priceCol = normalPriceCol;

    let score = 0;
    if (nameCol !== undefined) score += 4;
    if (priceCol !== undefined) score += 5;
    if (codeCol !== undefined) score += 2;
    if (currencyCol !== undefined) score += 1;
    if (unitCol !== undefined) score += 1;

    if (nameCol !== undefined && priceCol !== undefined && (!bestMatch || score > bestMatch.score)) {
      bestMatch = {
        headerRowIndex: r,
        headersByCol,
        codeCol,
        nameCol,
        priceCol,
        normalPriceCol,
        dateCol,
        currencyCol,
        unitCol,
        score,
      };
    }
  }

  if (!bestMatch) return null;
  const { score: _unused, ...detection } = bestMatch;
  return detection;
}

export function extractHeadersAtRow(sheet: XLSX.WorkSheet, rowIndex0: number): Map<number, string> {
  const headersByCol = new Map<number, string>();
  const ref = sheet['!ref'];
  if (!ref) return headersByCol;
  const range = XLSX.utils.decode_range(ref);
  const maxCol = Math.min(range.e.c, range.s.c + 40);

  for (let c = range.s.c; c <= maxCol; c++) {
    const colLetter = XLSX.utils.encode_col(c);
    const addr = XLSX.utils.encode_cell({ r: rowIndex0, c });
    const raw = extractTextCell(sheet[addr]);
    headersByCol.set(c, raw ? `${colLetter}: ${raw}` : colLetter);
  }
  return headersByCol;
}

export interface ExtractRowsOptions {
  sheetName: string;
  sheet: XLSX.WorkSheet;
  headerRowIndex: number; // 0-indexed
  codeCol?: number;
  nameCol: number;
  priceCol: number;
  normalPriceCol?: number;
  dateCol?: number;
  currencyCol?: number;
  unitCol?: number;
  defaultCurrency?: string;
  defaultPriceDate?: string;
  formulaEvaluator?: WorkbookFormulaEvaluator;
  date1904?: boolean;
}

/**
 * Extrae todos los productos válidos de una hoja a partir de las columnas resueltas,
 * validando fórmulas de precio celda por celda.
 */
export function extractProductsFromSheet(opts: ExtractRowsOptions): {
  items: ParsedProductItem[];
  issues: ParseIssue[];
} {
  const items: ParsedProductItem[] = [];
  const issues: ParseIssue[] = [];

  const ref = opts.sheet['!ref'];
  if (!ref) {
    return { items, issues };
  }

  const range = XLSX.utils.decode_range(ref);
  const defaultCurrency = (opts.defaultCurrency || 'ARS').toUpperCase();

  for (let r = opts.headerRowIndex + 1; r <= range.e.r; r++) {
    const excelRowNumber = r + 1;

    const nameCell = opts.sheet[XLSX.utils.encode_cell({ r, c: opts.nameCol })];
    const priceCell = opts.sheet[XLSX.utils.encode_cell({ r, c: opts.priceCol })];
    const normalPriceCell =
      opts.normalPriceCol !== undefined
        ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.normalPriceCol })]
        : undefined;
    const dateCell =
      opts.dateCol !== undefined
        ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.dateCol })]
        : undefined;
    const codeCell =
      opts.codeCol !== undefined ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.codeCol })] : undefined;
    const currencyCell =
      opts.currencyCol !== undefined ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.currencyCol })] : undefined;
    const unitCell =
      opts.unitCol !== undefined ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.unitCol })] : undefined;

    const name = extractTextCell(nameCell);
    const code = extractTextCell(codeCell) || null;
    const priceEval = evaluatePriceCell(priceCell, opts.formulaEvaluator, opts.sheetName);
    const normalPriceEval = normalPriceCell
      ? evaluatePriceCell(normalPriceCell, opts.formulaEvaluator, opts.sheetName)
      : null;

    // Ignorar filas completamente vacías o subtítulos divisores de rubros sin precio
    if (!name && priceEval.status === 'empty') {
      continue;
    }

    if (name && priceEval.status === 'empty') {
      // Típica fila separadora de categoría en Excel (ej. "--- HERRAMIENTAS ELECTRICAS ---")
      continue;
    }

    if (!name && priceEval.status === 'ok') {
      // Fila con número aislado (ej. totalizador al pie de página) sin descripción de producto
      continue;
    }

    if (priceEval.status === 'error') {
      issues.push({
        sheet: opts.sheetName,
        row: excelRowNumber,
        column: XLSX.utils.encode_col(opts.priceCol),
        severity: 'warning',
        code: priceEval.code,
        message: `Fila ${excelRowNumber} ("${name || 'Sin nombre'}"): ${priceEval.message}`,
      });
      continue;
    }

    if (priceEval.status === 'ok') {
      if (priceEval.value <= 0) {
        issues.push({
          sheet: opts.sheetName,
          row: excelRowNumber,
          column: XLSX.utils.encode_col(opts.priceCol),
          severity: 'warning',
          code: 'INVALID_PRICE',
          message: `Fila ${excelRowNumber} ("${name}"): Precio menor o igual a cero (${priceEval.value}) omitido.`,
        });
        continue;
      }

      const explicitCurrency = extractTextCell(currencyCell).toUpperCase();
      const currency = explicitCurrency || priceEval.currencyHint || defaultCurrency;
      const unit = extractTextCell(unitCell) || null;
      const normalPrice =
        opts.normalPriceCol === undefined
          ? priceEval.value
          : resolveNormalPrice(
              normalPriceEval,
              normalPriceCell !== undefined,
              opts.sheetName,
              excelRowNumber,
              opts.normalPriceCol,
              name,
              issues
            );
      const explicitDate = parsePriceDate(
        dateCell,
        opts.date1904 ?? false,
        opts.formulaEvaluator,
        opts.sheetName
      );
      const hasDateValue =
        dateCell !== undefined &&
        (dateCell.f !== undefined ||
          (dateCell.v !== undefined && dateCell.v !== null && String(dateCell.v).trim() !== ''));
      if (hasDateValue && !explicitDate) {
        issues.push({
          sheet: opts.sheetName,
          row: excelRowNumber,
          column: opts.dateCol === undefined ? undefined : XLSX.utils.encode_col(opts.dateCol),
          severity: 'warning',
          code: 'INVALID_PRICE_DATE',
          message: `Fila ${excelRowNumber} ("${name}"): no se pudo interpretar la fecha del precio; se usó la fecha de importación.`,
        });
      }

      items.push({
        code,
        name,
        normalPrice,
        price: priceEval.value,
        priceDate: explicitDate || opts.defaultPriceDate || new Date().toISOString().slice(0, 10),
        currency,
        unit,
        rowNumber: excelRowNumber,
      });
    }
  }

  return { items, issues };
}

function resolveNormalPrice(
  evaluation: ReturnType<typeof evaluatePriceCell> | null,
  hasConfiguredColumn: boolean,
  sheetName: string,
  row: number,
  column: number | undefined,
  name: string,
  issues: ParseIssue[]
): number | null {
  if (!hasConfiguredColumn || evaluation?.status === 'empty') return null;
  if (evaluation?.status === 'ok' && evaluation.value > 0) return evaluation.value;

  if (evaluation?.status === 'error' || evaluation?.status === 'ok') {
    const message = evaluation.status === 'error'
      ? evaluation.message
      : `El precio normal debe ser mayor a cero (${evaluation.value}).`;
    issues.push({
      sheet: sheetName,
      row,
      column: column === undefined ? undefined : XLSX.utils.encode_col(column),
      severity: 'warning',
      code: evaluation.status === 'error' ? evaluation.code : 'INVALID_PRICE',
      message: `Fila ${row} ("${name}"): ${message} Se conservará el precio final.`,
    });
  }
  return null;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

function parsePriceDate(
  cell: XLSX.CellObject | undefined,
  date1904: boolean,
  formulaEvaluator: WorkbookFormulaEvaluator | undefined,
  sheetName: string
): string | null {
  if (!cell || cell.t === 'e') return null;
  const value = cell.v;

  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value === 'string') {
    const text = value.trim();
    const isoDateTime = text.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (isoDateTime) {
      const parts = isoDateTime[1].split('-').map(Number);
      return toIsoDate(parts[0], parts[1], parts[2]);
    }
    const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
      return toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    }

    const localMatch = text.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{2,4})$/);
    if (localMatch) {
      const year = Number(localMatch[3]) < 100 ? 2000 + Number(localMatch[3]) : Number(localMatch[3]);
      return toIsoDate(year, Number(localMatch[2]), Number(localMatch[1]));
    }
  }

  const serial =
    typeof value === 'number'
      ? value
      : cell.f
        ? formulaEvaluator?.(cell.f, sheetName) ?? null
        : null;
  if (serial === null || serial < 1 || serial > 2958465) return null;
  const parsed = XLSX.SSF.parse_date_code(serial, { date1904 });
  return parsed ? toIsoDate(parsed.y, parsed.m, parsed.d) : null;
}

export function applyCustomMapping(
  workbook: XLSX.WorkBook,
  parserId: string,
  parserName: string,
  config: CustomColumnMapping,
  formulaEvaluator?: WorkbookFormulaEvaluator,
  date1904 = false
): ReturnType<typeof buildResult> {
  const detectedSheets = workbook.SheetNames;
  const targetSheetName =
    config.sheetName && detectedSheets.includes(config.sheetName)
      ? config.sheetName
      : detectedSheets[0];

  const sheet = workbook.Sheets[targetSheetName];
  const headerRowIndex = Math.max(0, (config.headerRow ?? 1) - 1);

  // Construimos mapa de encabezados puros y etiquetados para resolver por nombre o letra ("A", "B", "PRECIO")
  const rawHeaders = new Map<number, string>();
  const ref = sheet['!ref'];
  if (ref) {
    const range = XLSX.utils.decode_range(ref);
    for (let c = range.s.c; c <= Math.min(range.e.c, 40); c++) {
      const text = extractTextCell(sheet[XLSX.utils.encode_cell({ r: headerRowIndex, c })]);
      if (text) rawHeaders.set(c, text);
    }
  }

  const nameCol = resolveColumnIndex(config.nameColumn, rawHeaders);
  const priceCol = resolveColumnIndex(config.priceColumn, rawHeaders);
  const normalPriceCol = resolveColumnIndex(config.normalPriceColumn, rawHeaders);
  const dateCol = resolveColumnIndex(config.dateColumn, rawHeaders);
  const codeCol = resolveColumnIndex(config.codeColumn, rawHeaders);
  const currencyCol = resolveColumnIndex(config.currencyColumn, rawHeaders);
  const unitCol = resolveColumnIndex(config.unitColumn, rawHeaders);

  const displayHeaders = Array.from(extractHeadersAtRow(sheet, headerRowIndex).values());

  if (nameCol === undefined || priceCol === undefined) {
    return buildResult({
      parserId,
      parserName,
      detectedSheets,
      selectedSheet: targetSheetName,
      detectedHeaders: displayHeaders,
      headerRowNumber: headerRowIndex + 1,
      items: [],
      issues: [
        {
          sheet: targetSheetName,
          row: headerRowIndex + 1,
          severity: 'critical',
          code: 'UNRECOGNIZED_STRUCTURE',
          message:
            'No se encontraron las columnas configuradas para Nombre o Precio en la hoja seleccionada. Verificá las letras de columna o fila de encabezado.',
        },
      ],
    });
  }

  const { items, issues } = extractProductsFromSheet({
    sheetName: targetSheetName,
    sheet,
    headerRowIndex,
    codeCol,
    nameCol,
    priceCol,
    normalPriceCol,
    dateCol,
    currencyCol,
    unitCol,
    defaultCurrency: config.defaultCurrency || 'ARS',
    formulaEvaluator,
    date1904,
  });

  if (items.length === 0 && issues.length === 0) {
    issues.push({
      sheet: targetSheetName,
      row: headerRowIndex + 1,
      severity: 'critical',
      code: 'UNRECOGNIZED_STRUCTURE',
      message: 'No se encontraron productos válidos con las columnas seleccionadas.',
    });
  }

  return buildResult({
    parserId,
    parserName,
    detectedSheets,
    selectedSheet: targetSheetName,
    detectedHeaders: displayHeaders,
    headerRowNumber: headerRowIndex + 1,
    items,
    issues,
  });
}

function buildResult(params: {
  parserId: string;
  parserName: string;
  detectedSheets: string[];
  selectedSheet: string;
  detectedHeaders: string[];
  headerRowNumber: number;
  items: ParsedProductItem[];
  issues: ParseIssue[];
}) {
  const hasCriticalErrors =
    params.issues.some((i) => i.severity === 'critical') || params.items.length === 0;
  return {
    ...params,
    hasCriticalErrors,
  };
}
