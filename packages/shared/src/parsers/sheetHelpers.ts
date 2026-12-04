import * as XLSX from 'xlsx';
import type { CustomColumnMapping, ParseIssue, ParsedProductItem } from '../types';
import { evaluatePriceCell, extractTextCell } from '../excelFormulaReader';

export interface SheetHeaderDetection {
  headerRowIndex: number; // 0-indexed
  headersByCol: Map<number, string>;
  codeCol?: number;
  nameCol?: number;
  priceCol?: number;
  currencyCol?: number;
  unitCol?: number;
}

const CODE_SYNONYMS = ['codigo', 'cod', 'sku', 'art', 'articulo', 'id', 'ref', 'referencia', 'clave', 'item'];
const NAME_SYNONYMS = ['descripcion', 'nombre', 'producto', 'detalle', 'articulo descripcion', 'denominacion', 'concepto', 'mercaderia'];
const PRICE_SYNONYMS = ['precio', 'precio final', 'precio lista', 'neto', 'importe', 'valor', 'costo', 'unitario', 'p.unit', 'precio unitario', 'precio c/iva', 'precio s/iva'];
const CURRENCY_SYNONYMS = ['moneda', 'divisa', 'curr', 'currency'];
const UNIT_SYNONYMS = ['unidad', 'um', 'u.m.', 'medida', 'presentacion', 'bulto', 'envase'];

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
    let currencyCol: number | undefined;
    let unitCol: number | undefined;

    for (let c = range.s.c; c <= maxScanCol; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const raw = extractTextCell(sheet[addr]);
      if (!raw) continue;
      headersByCol.set(c, raw);

      const norm = normalizeHeader(raw);
      if (!norm) continue;

      if (priceCol === undefined && matchesAny(norm, PRICE_SYNONYMS)) {
        priceCol = c;
      } else if (nameCol === undefined && matchesAny(norm, NAME_SYNONYMS)) {
        nameCol = c;
      } else if (codeCol === undefined && matchesAny(norm, CODE_SYNONYMS)) {
        codeCol = c;
      } else if (currencyCol === undefined && matchesAny(norm, CURRENCY_SYNONYMS)) {
        currencyCol = c;
      } else if (unitCol === undefined && matchesAny(norm, UNIT_SYNONYMS)) {
        unitCol = c;
      }
    }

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
  currencyCol?: number;
  unitCol?: number;
  defaultCurrency?: string;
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
    const codeCell =
      opts.codeCol !== undefined ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.codeCol })] : undefined;
    const currencyCell =
      opts.currencyCol !== undefined ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.currencyCol })] : undefined;
    const unitCell =
      opts.unitCol !== undefined ? opts.sheet[XLSX.utils.encode_cell({ r, c: opts.unitCol })] : undefined;

    const name = extractTextCell(nameCell);
    const code = extractTextCell(codeCell) || null;
    const priceEval = evaluatePriceCell(priceCell);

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
      // Si una fila tiene producto pero la fórmula falló o no tiene caché calculado, es CRÍTICO
      const isFormulaCritical =
        priceEval.code === 'FORMULA_WITHOUT_CACHED_VALUE' ||
        priceEval.code === 'FORMULA_ERROR_VALUE' ||
        priceEval.code === 'FORMULA_AS_TEXT';

      issues.push({
        sheet: opts.sheetName,
        row: excelRowNumber,
        column: XLSX.utils.encode_col(opts.priceCol),
        severity: isFormulaCritical ? 'critical' : 'warning',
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

      items.push({
        code,
        name,
        price: priceEval.value,
        currency,
        unit,
        rowNumber: excelRowNumber,
      });
    }
  }

  return { items, issues };
}

export function applyCustomMapping(
  workbook: XLSX.WorkBook,
  parserId: string,
  parserName: string,
  config: CustomColumnMapping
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
    currencyCol,
    unitCol,
    defaultCurrency: config.defaultCurrency || 'ARS',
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
