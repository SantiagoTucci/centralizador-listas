import type * as XLSX from 'xlsx';
import type { CustomColumnMapping, ParseWorkbookResult } from '../types';
import type { SupplierExcelParser } from './types';
import {
  applyCustomMapping,
  detectHeaderRowAndColumns,
  extractHeadersAtRow,
  extractProductsFromSheet,
} from './sheetHelpers';
import type { WorkbookFormulaEvaluator } from '../excelFormulaReader';

/**
 * Parser inteligente + configurable:
 * - Si se provee `customConfig`, utiliza exactamente la hoja, fila y columnas definidas.
 * - Si no se provee `customConfig`, recorre las hojas del Excel buscando encabezados reconocibles
 *   (Código, Descripción/Producto, Precio/Neto, Moneda, Unidad) incluso si empiezan en la fila 5 o 10.
 * - Si el formato del Excel no se reconoce automáticamente, informa `UNRECOGNIZED_STRUCTURE`
 *   y devuelve las hojas y columnas detectadas para que el administrador configure el mapeo en la UI.
 */
export const autoConfigurableParser: SupplierExcelParser = {
  id: 'auto-configurable',
  name: 'Detección Automática / Mapeo Configurable',
  description:
    'Detecta automáticamente encabezados habituales (Código, Descripción, Precio) en cualquier fila u hoja, o permite mapear columnas manualmente.',

  parse(
    workbook: XLSX.WorkBook,
    customConfig?: CustomColumnMapping | null,
    formulaEvaluator?: WorkbookFormulaEvaluator,
    date1904 = false
  ): ParseWorkbookResult {
    const detectedSheets = workbook.SheetNames ?? [];
    if (detectedSheets.length === 0) {
      return {
        parserId: this.id,
        parserName: this.name,
        detectedSheets: [],
        selectedSheet: '',
        detectedHeaders: [],
        headerRowNumber: 1,
        items: [],
        issues: [
          {
            sheet: '',
            row: 1,
            severity: 'critical',
            code: 'EMPTY_WORKBOOK',
            message: 'El archivo Excel no contiene hojas visibles.',
          },
        ],
        hasCriticalErrors: true,
      };
    }

    if (customConfig && customConfig.nameColumn && customConfig.priceColumn) {
      return applyCustomMapping(
        workbook,
        this.id,
        this.name,
        customConfig,
        formulaEvaluator,
        date1904
      );
    }

    // Buscar la primera hoja (o la hoja indicada en customConfig.sheetName) con estructura tabular reconocible
    const candidateSheets =
      customConfig?.sheetName && detectedSheets.includes(customConfig.sheetName)
        ? [customConfig.sheetName]
        : detectedSheets;

    for (const sheetName of candidateSheets) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;

      const detection = detectHeaderRowAndColumns(sheet);
      if (detection && detection.nameCol !== undefined && detection.priceCol !== undefined) {
        const { items, issues } = extractProductsFromSheet({
          sheetName,
          sheet,
          headerRowIndex: detection.headerRowIndex,
          codeCol: detection.codeCol,
          nameCol: detection.nameCol,
          priceCol: detection.priceCol,
          normalPriceCol: detection.normalPriceCol,
          dateCol: detection.dateCol,
          currencyCol: detection.currencyCol,
          unitCol: detection.unitCol,
          defaultCurrency: customConfig?.defaultCurrency || 'ARS',
          formulaEvaluator,
          date1904,
        });

        const displayHeaders = Array.from(
          extractHeadersAtRow(sheet, detection.headerRowIndex).values()
        );

        if (items.length > 0 || issues.length > 0) {
          return {
            parserId: this.id,
            parserName: this.name,
            detectedSheets,
            selectedSheet: sheetName,
            detectedHeaders: displayHeaders,
            headerRowNumber: detection.headerRowIndex + 1,
            items,
            issues,
            hasCriticalErrors:
              issues.some((i) => i.severity === 'critical') || items.length === 0,
          };
        }
      }
    }

    // Formato no reconocido automáticamente: devolver metadatos de la primera hoja para configurar en UI
    const fallbackSheetName = candidateSheets[0];
    const fallbackSheet = workbook.Sheets[fallbackSheetName];
    const fallbackHeaders = fallbackSheet
      ? Array.from(extractHeadersAtRow(fallbackSheet, 0).values())
      : [];

    return {
      parserId: this.id,
      parserName: this.name,
      detectedSheets,
      selectedSheet: fallbackSheetName,
      detectedHeaders: fallbackHeaders,
      headerRowNumber: 1,
      items: [],
      issues: [
        {
          sheet: fallbackSheetName,
          row: 1,
          severity: 'critical',
          code: 'UNRECOGNIZED_STRUCTURE',
          message:
            'No se pudo reconocer automáticamente la estructura de columnas de este Excel. Configurá abajo en qué hoja, fila y columnas están el Producto y el Precio.',
        },
      ],
      hasCriticalErrors: true,
    };
  },
};
