import * as XLSX from 'xlsx';
import type { CustomColumnMapping, ParseIssue, ParseWorkbookResult, ParsedProductItem } from '../types';
import type { SupplierExcelParser } from './types';
import { evaluatePriceCell, extractTextCell } from '../excelFormulaReader';

/**
 * [PARSER DEMOSTRATIVO - EJEMPLO DE IMPORTADOR DEDICADO POR PROVEEDOR]
 *
 * Muestra cómo incorporar un nuevo proveedor con reglas propias sin tocar el resto de Ferresur.
 * Caso demostrado:
 * - El Excel del proveedor tiene una hoja de "Portada / Condiciones" y una o varias hojas de rubros.
 * - El encabezado comienza en la fila 5 (después del membrete y tipo de cambio).
 * - Columnas esperadas:
 *   Columna A: SKU / Código
 *   Columna B: Artículo / Descripción
 *   Columna C: Unidad de venta
 *   Columna D: Costo Base
 *   Columna E: Precio Final c/IVA (fórmula ej. `=D6*1.21`)
 */
export const demoFerreteriaMayoristaParser: SupplierExcelParser = {
  id: 'demo-mayorista-iva',
  name: '[DEMO] Mayorista con Membrete + Fórmula IVA (Col A..E)',
  description:
    'Parser demostrativo para archivos con membrete superior (encabezado en fila 5), múltiples hojas de rubros y precio final calculado con fórmula en Columna E.',
  isDemo: true,

  parse(workbook: XLSX.WorkBook, _customConfig?: CustomColumnMapping | null): ParseWorkbookResult {
    const detectedSheets = workbook.SheetNames ?? [];
    const dataSheets = detectedSheets.filter(
      (name) => !['portada', 'condiciones', 'info'].includes(name.trim().toLowerCase())
    );

    const targetSheets = dataSheets.length > 0 ? dataSheets : detectedSheets;
    const allItems: ParsedProductItem[] = [];
    const allIssues: ParseIssue[] = [];
    const HEADER_ROW_INDEX = 4; // Fila 5 en Excel (0-indexed = 4)

    for (const sheetName of targetSheets) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet || !sheet['!ref']) continue;

      const range = XLSX.utils.decode_range(sheet['!ref']);
      if (range.e.r <= HEADER_ROW_INDEX) continue;

      for (let r = HEADER_ROW_INDEX + 1; r <= range.e.r; r++) {
        const excelRow = r + 1;
        const code = extractTextCell(sheet[XLSX.utils.encode_cell({ r, c: 0 })]) || null;
        const name = extractTextCell(sheet[XLSX.utils.encode_cell({ r, c: 1 })]);
        const unit = extractTextCell(sheet[XLSX.utils.encode_cell({ r, c: 2 })]) || null;
        const finalPriceCell = sheet[XLSX.utils.encode_cell({ r, c: 4 })];

        if (!name && !finalPriceCell) continue;
        if (name && !finalPriceCell) continue; // Subtítulo de rubro

        const priceResult = evaluatePriceCell(finalPriceCell);
        if (priceResult.status === 'error') {
          allIssues.push({
            sheet: sheetName,
            row: excelRow,
            column: 'E',
            severity: 'critical',
            code: priceResult.code,
            message: `[${sheetName} - Fila ${excelRow}] ${priceResult.message}`,
          });
          continue;
        }

        if (priceResult.status === 'ok' && name && priceResult.value > 0) {
          allItems.push({
            code,
            name: targetSheets.length > 1 ? `[${sheetName}] ${name}` : name,
            price: priceResult.value,
            currency: priceResult.currencyHint || 'ARS',
            unit,
            rowNumber: excelRow,
          });
        }
      }
    }

    if (allItems.length === 0 && allIssues.length === 0) {
      allIssues.push({
        sheet: targetSheets[0] || '',
        row: 5,
        severity: 'critical',
        code: 'UNRECOGNIZED_STRUCTURE',
        message:
          'El archivo no coincide con la estructura del Parser Demostrativo (Fila 5 de encabezados y Precio Final en Columna E). Seleccioná "Detección Automática / Mapeo Configurable".',
      });
    }

    return {
      parserId: this.id,
      parserName: this.name,
      detectedSheets,
      selectedSheet: targetSheets.join(', '),
      detectedHeaders: ['A: Código', 'B: Descripción', 'C: Unidad', 'D: Costo Neto', 'E: Precio c/IVA'],
      headerRowNumber: 5,
      items: allItems,
      issues: allIssues,
      hasCriticalErrors:
        allIssues.some((i) => i.severity === 'critical') || allItems.length === 0,
    };
  },
};
