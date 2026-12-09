import * as XLSX from 'xlsx';

export type PriceCellEvaluation =
  | { status: 'ok'; value: number; currencyHint?: string }
  | { status: 'empty' }
  | {
      status: 'error';
      code:
        | 'FORMULA_WITHOUT_CACHED_VALUE'
        | 'FORMULA_ERROR_VALUE'
        | 'FORMULA_AS_TEXT'
        | 'INVALID_PRICE';
      message: string;
    };

export type WorkbookFormulaEvaluator = (formula: string, sheetName: string) => number | null;

/**
 * Extrae una moneda sugerida desde el formato numérico de Excel o desde texto (ej. "USD 120.50", "U$S", "$").
 */
export function detectCurrencyHint(textOrFormat?: string): string | undefined {
  if (!textOrFormat) return undefined;
  const upper = textOrFormat.toUpperCase();
  if (upper.includes('USD') || upper.includes('U$S') || upper.includes('US$')) {
    return 'USD';
  }
  if (upper.includes('EUR') || upper.includes('€')) {
    return 'EUR';
  }
  if (upper.includes('ARS') || upper.includes('$')) {
    return 'ARS';
  }
  return undefined;
}

/**
 * Convierte cadenas con separadores de miles y decimales variados
 * (ej. "$ 1.250,50", "1,250.50", "USD 99,90") a número flotante exacto.
 */
export function parseLocalizedNumber(raw: string): { value: number | null; currencyHint?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };

  const currencyHint = detectCurrencyHint(trimmed);

  // Limpiar símbolos de moneda y espacios manteniendo dígitos, signos, puntos y comas
  const cleaned = trimmed.replace(/[^0-9.,-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === ',') {
    return { value: null };
  }

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  let normalized = cleaned;

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // Formato rioplatense/europeo: 1.234.567,89
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato anglosajón: 1,234,567.89
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    // Solo comas: si hay múltiples comas o exactamente 3 dígitos luego de una coma y empieza con >0, evaluar
    const parts = cleaned.split(',');
    if (parts.length > 2) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      // Asumimos separador decimal (ej. "1210,50" o "12,5")
      normalized = cleaned.replace(',', '.');
    }
  } else if (lastDot !== -1) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      // Múltiples puntos -> separador de miles (ej. "1.250.000")
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    return { value: null };
  }
  return { value: Math.round(num * 10000) / 10000, currencyHint };
}

type FormulaValue = number | boolean | FormulaValue[] | null;
type FormulaToken = { type: 'number' | 'reference' | 'identifier' | 'operator'; value: string };
type ReferenceResolver = (reference: string, sheetName: string) => FormulaValue;

function roundToCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function tokenizeFormula(source: string): FormulaToken[] | null {
  if (source.length > 2000) return null;
  const tokens: FormulaToken[] = [];
  let rest = source.trim();

  while (rest) {
    const whitespace = rest.match(/^\s+/);
    if (whitespace) {
      rest = rest.slice(whitespace[0].length);
      continue;
    }

    const quotedSheetReference = rest.match(/^'(?:[^']|'')+'!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?/i);
    const sheetReference = rest.match(/^[A-Za-z_][A-Za-z0-9_.]*!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?/i);
    const cellReference = rest.match(/^\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?/i);
    const number = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?/);
    const identifier = rest.match(/^[A-Za-z_][A-Za-z0-9_.]*/);
    const operator = rest.match(/^(?:<=|>=|<>|[()+\-*/^%,;=<>])/);
    const reference = quotedSheetReference || sheetReference || cellReference;

    if (reference) {
      tokens.push({ type: 'reference', value: reference[0] });
      rest = rest.slice(reference[0].length);
    } else if (number) {
      tokens.push({ type: 'number', value: number[0] });
      rest = rest.slice(number[0].length);
    } else if (identifier) {
      tokens.push({ type: 'identifier', value: identifier[0] });
      rest = rest.slice(identifier[0].length);
    } else if (operator) {
      tokens.push({ type: 'operator', value: operator[0] });
      rest = rest.slice(operator[0].length);
    } else {
      return null;
    }
    if (tokens.length > 500) return null;
  }

  return tokens;
}

function asNumber(value: FormulaValue): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return null;
}

function flattenNumbers(values: FormulaValue[]): number[] | null {
  const flattened: number[] = [];
  for (const value of values) {
    if (Array.isArray(value)) {
      const nested = flattenNumbers(value);
      if (!nested) return null;
      flattened.push(...nested);
    } else if (value !== null) {
      const number = asNumber(value);
      if (number === null) return null;
      flattened.push(number);
    }
  }
  return flattened;
}

function evaluateFormulaExpression(
  formula: string,
  sheetName: string,
  resolveReference: ReferenceResolver
): number | null {
  const source = formula.replace(/^=/, '').trim();
  const tokens = tokenizeFormula(source);
  if (!tokens?.length) return null;

  let position = 0;
  const peek = () => tokens[position];
  const take = () => tokens[position++];
  const match = (value: string) => {
    if (peek()?.value !== value) return false;
    position++;
    return true;
  };

  const parseComparison = (): FormulaValue => {
    let left = parseAdditive();
    const operator = peek()?.value;
    if (!operator || !['=', '<>', '<', '<=', '>', '>='].includes(operator)) return left;
    take();
    const a = asNumber(left);
    const b = asNumber(parseAdditive());
    if (a === null || b === null) return null;
    if (operator === '=') left = a === b;
    else if (operator === '<>') left = a !== b;
    else if (operator === '<') left = a < b;
    else if (operator === '<=') left = a <= b;
    else if (operator === '>') left = a > b;
    else left = a >= b;
    return left;
  };

  const parseAdditive = (): FormulaValue => {
    let value = parseMultiplicative();
    while (peek()?.value === '+' || peek()?.value === '-') {
      const operator = take().value;
      const left = asNumber(value);
      const right = asNumber(parseMultiplicative());
      value = left === null || right === null ? null : operator === '+' ? left + right : left - right;
    }
    return value;
  };

  const parseMultiplicative = (): FormulaValue => {
    let value = parsePower();
    while (peek()?.value === '*' || peek()?.value === '/') {
      const operator = take().value;
      const left = asNumber(value);
      const right = asNumber(parsePower());
      value =
        left === null || right === null || (operator === '/' && right === 0)
          ? null
          : operator === '*' ? left * right : left / right;
    }
    return value;
  };

  const parsePower = (): FormulaValue => {
    const left = parseUnary();
    if (!match('^')) return left;
    const a = asNumber(left);
    const b = asNumber(parsePower());
    if (a === null || b === null) return null;
    const result = Math.pow(a, b);
    return Number.isFinite(result) ? result : null;
  };

  const parseUnary = (): FormulaValue => {
    if (match('+')) return parseUnary();
    if (match('-')) {
      const value = asNumber(parseUnary());
      return value === null ? null : -value;
    }
    let value = parsePrimary();
    while (match('%')) {
      const number = asNumber(value);
      value = number === null ? null : number / 100;
    }
    return value;
  };

  const parsePrimary = (): FormulaValue => {
    const token = take();
    if (!token) return null;
    if (token.type === 'number') return Number(token.value);
    if (token.type === 'reference') return resolveReference(token.value, sheetName);

    if (token.type === 'operator' && token.value === '(') {
      const value = parseComparison();
      return match(')') ? value : null;
    }

    if (token.type === 'identifier') {
      const upperName = token.value.toUpperCase();
      if (upperName === 'TRUE') return true;
      if (upperName === 'FALSE') return false;
      if (!match('(')) return null;

      const args: FormulaValue[] = [];
      if (!match(')')) {
        do {
          args.push(parseComparison());
          if (peek()?.value === ',') take();
          else if (peek()?.value === ';') take();
          else break;
        } while (position < tokens.length);
        if (!match(')')) return null;
      }
      return evaluateFunction(upperName, args);
    }

    return null;
  };

  const result = parseComparison();
  if (position !== tokens.length) return null;
  const number = asNumber(result);
  return number === null ? null : roundToCents(number);
}

function evaluateFunction(name: string, args: FormulaValue[]): FormulaValue {
  const first = args[0];
  if (name === 'IF') {
    const condition = asNumber(first);
    if (condition === null || args.length < 2) return null;
    return condition !== 0 ? args[1] : args[2] ?? false;
  }
  if (name === 'IFERROR') {
    return first === null ? args[1] ?? null : first;
  }

  const numbers = flattenNumbers(args);
  if (!numbers) return null;
  let result: number;
  switch (name) {
    case 'SUM':
      result = numbers.reduce((sum, value) => sum + value, 0);
      break;
    case 'AVERAGE':
      if (!numbers.length) return null;
      result = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
      break;
    case 'MIN':
      if (!numbers.length) return 0;
      result = Math.min(...numbers);
      break;
    case 'MAX':
      if (!numbers.length) return 0;
      result = Math.max(...numbers);
      break;
    case 'PRODUCT':
      result = numbers.reduce((product, value) => product * value, 1);
      break;
    case 'ABS':
      if (numbers.length !== 1) return null;
      result = Math.abs(numbers[0]);
      break;
    case 'ROUND':
    case 'ROUNDUP':
    case 'ROUNDDOWN': {
      if (numbers.length < 2) return null;
      const factor = Math.pow(10, Math.trunc(numbers[1]));
      if (!Number.isFinite(factor) || factor === 0) return null;
      const scaled = numbers[0] * factor;
      const rounded =
        name === 'ROUND' ? Math.round(scaled) :
          name === 'ROUNDUP' ? Math.sign(scaled) * Math.ceil(Math.abs(scaled)) :
            Math.sign(scaled) * Math.floor(Math.abs(scaled));
      result = rounded / factor;
      break;
    }
    default:
      return null;
  }
  return Number.isFinite(result) ? result : null;
}

/**
 * Construye un evaluador acotado y sin ejecución de código para fórmulas aritméticas y referencias
 * entre celdas/hojas. Las fórmulas no soportadas, cíclicas o con errores devuelven null.
 */
export function createWorkbookFormulaEvaluator(workbook: XLSX.WorkBook): WorkbookFormulaEvaluator {
  const cache = new Map<string, number | null>();
  const visiting = new Set<string>();

  const evaluateCell = (sheetName: string, address: string): number | null => {
    const key = `${sheetName}!${address}`;
    if (cache.has(key)) return cache.get(key) ?? null;
    if (visiting.has(key)) return null;

    const cell = workbook.Sheets[sheetName]?.[address] as XLSX.CellObject | undefined;
    if (!cell) return 0;
    if (cell.t === 'e') return null;
    if (cell.f) {
      visiting.add(key);
      const evaluated = evaluateFormulaExpression(cell.f, sheetName, resolveReference);
      visiting.delete(key);
      if (evaluated !== null) {
        cache.set(key, evaluated);
        return evaluated;
      }
    }

    if (typeof cell.v === 'number' && Number.isFinite(cell.v)) return cell.v;
    if (typeof cell.v === 'string') {
      const parsed = parseLocalizedNumber(cell.v);
      if (parsed.value !== null) return parsed.value;
    }
    return null;
  };

  const resolveReference: ReferenceResolver = (reference, currentSheet) => {
    const match = reference.match(
      /^(?:(?<sheet>'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(?<start>\$?[A-Z]{1,3}\$?\d+)(?::(?<end>\$?[A-Z]{1,3}\$?\d+))?$/i
    );
    if (!match?.groups) return null;

    const targetSheet = match.groups.sheet
      ? match.groups.sheet.replace(/^'|'$/g, '').replace(/''/g, "'")
      : currentSheet;
    if (!workbook.Sheets[targetSheet]) return null;

    const start = XLSX.utils.decode_cell(match.groups.start.replace(/\$/g, ''));
    const end = XLSX.utils.decode_cell((match.groups.end ?? match.groups.start).replace(/\$/g, ''));
    const rowCount = Math.abs(end.r - start.r) + 1;
    const columnCount = Math.abs(end.c - start.c) + 1;
    if (rowCount * columnCount > 1000) return null;

    if (!match.groups.end) {
      return evaluateCell(targetSheet, XLSX.utils.encode_cell(start));
    }

    const range: FormulaValue[] = [];
    for (let row = Math.min(start.r, end.r); row <= Math.max(start.r, end.r); row++) {
      for (let col = Math.min(start.c, end.c); col <= Math.max(start.c, end.c); col++) {
        range.push(evaluateCell(targetSheet, XLSX.utils.encode_cell({ r: row, c: col })));
      }
    }
    return range;
  };

  return (formula, sheetName) => evaluateFormulaExpression(formula, sheetName, resolveReference);
}

function tryEvaluateConstantArithmeticFormula(formula: string): number | null {
  return evaluateFormulaExpression(formula, '', () => null);
}

/**
 * Inspecciona una celda de SheetJS (XLSX.CellObject) garantizando las reglas de negocio:
 * 1. Prioriza recalcular una fórmula con el libro y usa su valor almacenado como respaldo.
 * 2. Si tiene fórmula (`cell.f`) pero NO tiene resultado calculado almacenado:
 *    - Intenta evaluarla de forma segura, incluyendo operaciones, funciones admitidas y referencias del libro.
 *    - Las referencias ausentes, cíclicas o las funciones no admitidas generan un error explícito.
 * 3. Si la fórmula tiene un error de Excel (`#REF!`, `#DIV/0!`, `#VALUE!`, `#NAME?`), reporta `FORMULA_ERROR_VALUE`.
 * 4. Si alguien escribió `=A1*1.21` en una celda formateada como texto plano, lo detecta y bloquea (`FORMULA_AS_TEXT`).
 */
export function evaluatePriceCell(
  cell: XLSX.CellObject | undefined,
  formulaEvaluator?: WorkbookFormulaEvaluator,
  sheetName = ''
): PriceCellEvaluation {
  if (!cell) {
    return { status: 'empty' };
  }

  const currencyHint = detectCurrencyHint(cell.z ? String(cell.z) : cell.w);

  // Caso Error de Excel (#REF!, #VALUE!, #DIV/0!, #N/A)
  if (cell.t === 'e') {
    const errText = cell.w || String(cell.v ?? 'Error de fórmula');
    return {
      status: 'error',
      code: 'FORMULA_ERROR_VALUE',
      message: `La celda contiene un error de cálculo de Excel (${errText}).`,
    };
  }

  // Caso celda con Fórmula (cell.f está presente)
  if (cell.f) {
    const evaluated = formulaEvaluator?.(cell.f, sheetName);
    if (evaluated !== null && evaluated !== undefined) {
      return {
        status: 'ok',
        value: roundToCents(evaluated),
        currencyHint,
      };
    }

    if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
      return {
        status: 'ok',
        value: roundToCents(cell.v),
        currencyHint,
      };
    }

    if (typeof cell.v === 'string') {
      const parsed = parseLocalizedNumber(cell.v);
      if (parsed.value !== null) {
        return {
          status: 'ok',
          value: parsed.value,
          currencyHint: parsed.currencyHint ?? currencyHint,
        };
      }
    }

    // No hay valor calculado almacenado en el archivo: probamos solo si es aritmética constante pura (=1000*1.21)
    const constantEval = tryEvaluateConstantArithmeticFormula(cell.f);
    if (constantEval !== null) {
      return {
        status: 'ok',
        value: roundToCents(constantEval),
        currencyHint,
      };
    }

    return {
      status: 'error',
      code: 'FORMULA_WITHOUT_CACHED_VALUE',
      message: `La celda contiene la fórmula "=${cell.f}" sin valor calculado almacenado en el archivo. Abrí y guardá el archivo en Excel o Google Sheets antes de importar.`,
    };
  }

  // Caso celda numérica estándar
  if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    return {
      status: 'ok',
      value: roundToCents(cell.v),
      currencyHint,
    };
  }

  // Caso celda de texto
  if (typeof cell.v === 'string' || typeof cell.w === 'string') {
    const rawStr = String(cell.v ?? cell.w ?? '').trim();
    if (!rawStr) {
      return { status: 'empty' };
    }

    if (rawStr.startsWith('=')) {
      const constantEval = tryEvaluateConstantArithmeticFormula(rawStr);
      if (constantEval !== null) {
        return { status: 'ok', value: constantEval, currencyHint };
      }
      return {
        status: 'error',
        code: 'FORMULA_AS_TEXT',
        message: `La celda contiene una fórmula escrita como texto sin calcular ("${rawStr}").`,
      };
    }

    const parsed = parseLocalizedNumber(rawStr);
    if (parsed.value !== null) {
      return {
        status: 'ok',
        value: parsed.value,
        currencyHint: parsed.currencyHint ?? currencyHint,
      };
    }

    return {
      status: 'error',
      code: 'INVALID_PRICE',
      message: `Valor de precio no numérico: "${rawStr}".`,
    };
  }

  return { status: 'empty' };
}

/**
 * Extrae texto limpio de una celda de código, descripción o unidad,
 * evitando devolver fórmulas crudas si existen valores cacheados.
 */
export function extractTextCell(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === 'e') return '';
  if (cell.v !== undefined && cell.v !== null) {
    return String(cell.v).trim();
  }
  if (cell.w !== undefined && cell.w !== null) {
    return String(cell.w).trim();
  }
  return '';
}
