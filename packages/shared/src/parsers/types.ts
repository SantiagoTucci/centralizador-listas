import type * as XLSX from 'xlsx';
import type {
  CustomColumnMapping,
  ParseWorkbookResult,
  ParserDefinition,
} from '../types';

export interface SupplierExcelParser extends ParserDefinition {
  /**
   * Procesa un Workbook de SheetJS y lo transforma al formato estándar de Ferresur.
   */
  parse(workbook: XLSX.WorkBook, customConfig?: CustomColumnMapping | null): ParseWorkbookResult;
}
