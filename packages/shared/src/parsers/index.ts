import * as XLSX from 'xlsx';
import type { CustomColumnMapping, ParseWorkbookResult, ParserDefinition } from '../types';
import type { SupplierExcelParser } from './types';
import { createWorkbookFormulaEvaluator } from '../excelFormulaReader';
import { autoConfigurableParser } from './autoConfigurable.parser';
import { demoFerreteriaMayoristaParser } from './demoFerreteriaMayorista.parser';

/**
 * Registro central de parsers de proveedores.
 * Para incorporar un proveedor nuevo con reglas dedicadas:
 * 1. Crear `miProveedor.parser.ts` implementando `SupplierExcelParser`.
 * 2. Registrarlo en `REGISTERED_PARSERS`.
 * No se requiere tocar controladores, base de datos ni vistas del frontend.
 */
const REGISTERED_PARSERS: SupplierExcelParser[] = [
  autoConfigurableParser,
  demoFerreteriaMayoristaParser,
];

export function listAvailableParsers(): ParserDefinition[] {
  return REGISTERED_PARSERS.map(({ id, name, description, isDemo }) => ({
    id,
    name,
    description,
    isDemo,
  }));
}

export function getParserById(parserId?: string): SupplierExcelParser {
  if (!parserId) return autoConfigurableParser;
  return REGISTERED_PARSERS.find((p) => p.id === parserId) ?? autoConfigurableParser;
}

/**
 * Lee un binario Excel (.xlsx / .xls) sin modificarlo y ejecuta el parser indicado.
 */
export function parseExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  parserId = 'auto-configurable',
  customConfig?: CustomColumnMapping | null
): ParseWorkbookResult {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellNF: true,
    cellDates: true,
    cellStyles: false,
    raw: false,
  });

  const parser = getParserById(parserId);
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
  return parser.parse(workbook, customConfig, createWorkbookFormulaEvaluator(workbook), date1904);
}

export * from './types';
export * from './sheetHelpers';
export { autoConfigurableParser, demoFerreteriaMayoristaParser };
