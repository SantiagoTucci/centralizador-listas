import type * as XLSX from 'xlsx';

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

/**
 * Evalúa de forma segura una fórmula aritmética pura (ej. "=1000*1.21" o "=(500+200)*1.105")
 * SOLO cuando la fórmula no depende de referencias a otras celdas y Excel no guardó caché.
 * Nunca inventa valores ni evalúa referencias desconocidas.
 */
function tryEvaluateConstantArithmeticFormula(formula: string): number | null {
  const expr = formula.replace(/^=/, '').trim().replace(/,/g, '.');
  // Solo permitir números, espacios, paréntesis y operadores aritméticos básicos (+ - * /)
  if (!/^[0-9+\-*/().\s]+$/.test(expr)) {
    return null;
  }
  // Evitar operadores duplicados sospechosos
  if (/[+\-*/]{2,}/.test(expr.replace(/\s+/g, ''))) {
    return null;
  }

  try {
    // Tokenizador y evaluador Shunting-Yard minimalista sin usar eval() ni Function()
    const tokens = expr.match(/\d+(?:\.\d+)?|[()+\-*/]/g);
    if (!tokens || tokens.join('') !== expr.replace(/\s+/g, '')) {
      return null;
    }

    const precedence: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
    const values: number[] = [];
    const ops: string[] = [];

    const applyOp = () => {
      const op = ops.pop();
      const b = values.pop();
      const a = values.pop();
      if (op === undefined || a === undefined || b === undefined) {
        throw new Error('Expresión inválida');
      }
      if (op === '+') values.push(a + b);
      else if (op === '-') values.push(a - b);
      else if (op === '*') values.push(a * b);
      else if (op === '/') {
        if (b === 0) throw new Error('División por cero');
        values.push(a / b);
      }
    };

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (/^\d/.test(token)) {
        values.push(Number(token));
      } else if (token === '(') {
        ops.push(token);
      } else if (token === ')') {
        while (ops.length && ops[ops.length - 1] !== '(') {
          applyOp();
        }
        if (ops.pop() !== '(') return null;
      } else if (token in precedence) {
        // Soporte para signo negativo unario al inicio o tras '('
        if (token === '-' && (i === 0 || tokens[i - 1] === '(')) {
          values.push(0);
        }
        while (
          ops.length &&
          ops[ops.length - 1] in precedence &&
          precedence[ops[ops.length - 1]] >= precedence[token]
        ) {
          applyOp();
        }
        ops.push(token);
      }
    }

    while (ops.length) {
      if (ops[ops.length - 1] === '(') return null;
      applyOp();
    }

    if (values.length !== 1 || !Number.isFinite(values[0])) {
      return null;
    }
    return Math.round(values[0] * 10000) / 10000;
  } catch {
    return null;
  }
}

/**
 * Inspecciona una celda de SheetJS (XLSX.CellObject) garantizando las reglas de negocio:
 * 1. Si es celda numérica directa o fórmula con valor calculado almacenado (`cell.v`), devuelve el número real.
 * 2. Si tiene fórmula (`cell.f`) pero NO tiene resultado calculado almacenado:
 *    - Si es aritmética constante pura (ej. `=1000*1.21`), calcula `1210` de forma determinística.
 *    - Si referencia otras celdas (ej. `=B4*Hoja2!A1`) sin resultado almacenado, reporta error crítico explícito
 *      (`FORMULA_WITHOUT_CACHED_VALUE`). Jamás devuelve la fórmula como texto ni la reemplaza por 0.
 * 3. Si la fórmula tiene un error de Excel (`#REF!`, `#DIV/0!`, `#VALUE!`, `#NAME?`), reporta `FORMULA_ERROR_VALUE`.
 * 4. Si alguien escribió `=A1*1.21` en una celda formateada como texto plano, lo detecta y bloquea (`FORMULA_AS_TEXT`).
 */
export function evaluatePriceCell(cell: XLSX.CellObject | undefined): PriceCellEvaluation {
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
    if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
      return {
        status: 'ok',
        value: Math.round(cell.v * 10000) / 10000,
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
        value: constantEval,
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
      value: Math.round(cell.v * 10000) / 10000,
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
