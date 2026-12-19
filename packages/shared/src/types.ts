import { z } from 'zod';

export const MAX_PRODUCT_PAGE_SIZE = 25;

export interface CloudflareUsageMetric {
  used: number;
  limit: number;
  remaining: number;
  overLimit: number;
  percentUsed: number;
}

export interface ConfiguredCloudflareUsage {
  configured: true;
  fetchedAt: string;
  periodStart: string;
  today: {
    workerRequests: number;
    d1ReadQueries: number;
    d1WriteQueries: number;
    d1RowsRead: number;
    d1RowsWritten: number;
  };
  last30Days: {
    workerRequests: CloudflareUsageMetric;
    d1RowsRead: CloudflareUsageMetric;
    d1RowsWritten: CloudflareUsageMetric;
  };
}

export interface UnconfiguredCloudflareUsage {
  configured: false;
  message: string;
}

export type CloudflareUsage = ConfiguredCloudflareUsage | UnconfiguredCloudflareUsage;

export type SourceType = 'upload' | 'gdrive';
export type ImportStatus = 'pending' | 'success' | 'error';

export interface Supplier {
  id: string;
  name: string;
  defaultParserId: string;
  createdAt: string;
}

export interface CustomColumnMapping {
  sheetName?: string;
  headerRow?: number; // 1-indexed row where headers start
  codeColumn?: string; // Header name or column letter (e.g. "A", "CODIGO")
  nameColumn: string;  // Header name or column letter (e.g. "B", "DESCRIPCION")
  priceColumn: string; // Header name or column letter (e.g. "C", "PRECIO FINAL")
  normalPriceColumn?: string;
  dateColumn?: string;
  currencyColumn?: string;
  unitColumn?: string;
  defaultCurrency?: string;
}

export interface PriceListSummary {
  id: string;
  supplierId: string;
  supplierName: string;
  name: string;
  sourceType: SourceType;
  driveUrl: string | null;
  parserId: string;
  parserConfig: CustomColumnMapping | null;
  importedAt: string | null;
  latestPriceDate: string | null;
  itemCount: number;
  lastImportStatus: ImportStatus;
  lastImportError: string | null;
  createdAt: string;
}

export interface PriceListCatalogItem {
  id: string;
  supplierName: string;
  name: string;
  itemCount: number;
  importedAt: string | null;
}

export interface PaginatedResult<T> {
  items: T[];
  hasMore: boolean;
  totalCount: number;
}

export interface ProductPriceRow {
  id: string;
  productId: string;
  listId: string;
  code: string | null;
  name: string;
  normalPrice: number | null;
  price: number;
  priceDate: string;
  currency: string;
  unit: string | null;
  rowNumber: number | null;
}

export interface GlobalProductPriceRow extends ProductPriceRow {
  listName: string;
  supplierName: string;
}

export type ParseIssueSeverity = 'warning' | 'critical';

export interface ParseIssue {
  sheet: string;
  row: number;
  column?: string;
  severity: ParseIssueSeverity;
  code:
    | 'FORMULA_WITHOUT_CACHED_VALUE'
    | 'FORMULA_ERROR_VALUE'
    | 'FORMULA_AS_TEXT'
    | 'INVALID_PRICE'
    | 'INVALID_PRICE_DATE'
    | 'UNRECOGNIZED_STRUCTURE'
    | 'EMPTY_WORKBOOK';
  message: string;
}

export interface ParsedProductItem {
  code: string | null;
  name: string;
  normalPrice?: number | null;
  price: number;
  priceDate?: string;
  currency: string;
  unit: string | null;
  rowNumber: number;
}

export interface ParseWorkbookResult {
  parserId: string;
  parserName: string;
  detectedSheets: string[];
  selectedSheet: string;
  detectedHeaders: string[];
  headerRowNumber: number;
  items: ParsedProductItem[];
  issues: ParseIssue[];
  hasCriticalErrors: boolean;
}

export interface ParserDefinition {
  id: string;
  name: string;
  description: string;
  isDemo?: boolean;
}

// Esquemas de validación Zod compartidos entre Frontend y Backend
export const MAX_IMPORT_BATCH_SIZE = 100;

export const CustomColumnMappingSchema = z.object({
  sheetName: z.string().trim().optional(),
  headerRow: z.number().int().min(1).max(200).optional(),
  codeColumn: z.string().trim().optional(),
  nameColumn: z.string().trim().min(1, 'Debés indicar la columna de nombre/descripción'),
  priceColumn: z.string().trim().min(1, 'Debés indicar la columna de precio'),
  normalPriceColumn: z.string().trim().optional(),
  dateColumn: z.string().trim().optional(),
  currencyColumn: z.string().trim().optional(),
  unitColumn: z.string().trim().optional(),
  defaultCurrency: z.string().trim().min(1).max(10).default('ARS').optional(),
});

export const ParsedProductItemSchema = z.object({
  code: z.string().trim().max(120).nullable(),
  name: z.string().trim().min(1).max(500),
  normalPrice: z.number().finite().positive().nullable().optional(),
  price: z.number().finite().positive('El precio debe ser mayor a cero'),
  priceDate: z.string().date().optional(),
  currency: z.string().trim().min(1).max(10).default('ARS'),
  unit: z.string().trim().max(50).nullable(),
  rowNumber: z.number().int().min(1),
});

export const PriceDateSchema = z.string().date();

export const CreateSupplierSchema = z.object({
  name: z.string().trim().min(2, 'El nombre del proveedor debe tener al menos 2 caracteres').max(120),
  defaultParserId: z.string().trim().min(1).default('auto-configurable').optional(),
});

export const CreateListSchema = z.object({
  supplierId: z.string().trim().min(1, 'Seleccioná un proveedor'),
  name: z.string().trim().min(2, 'Asigná un nombre a la lista').max(150),
  sourceType: z.enum(['upload', 'gdrive']),
  driveUrl: z.string().trim().url('URL inválida').optional().nullable(),
  parserId: z.string().trim().min(1).default('auto-configurable'),
  parserConfig: CustomColumnMappingSchema.optional().nullable(),
  items: z
    .array(ParsedProductItemSchema)
    .min(1, 'La lista debe contener al menos un producto válido')
    .max(MAX_IMPORT_BATCH_SIZE, 'Los productos deben enviarse en lotes de hasta 100 ítems')
    .optional(),
});

export const UpdateListNameSchema = z.object({
  name: z.string().trim().min(2, 'El nombre de la lista debe tener al menos 2 caracteres').max(150),
});

export const ImportBatchPayloadSchema = z.object({
  sourceType: z.enum(['upload', 'gdrive']).optional(),
  parserId: z.string().trim().min(1).optional(),
  parserConfig: CustomColumnMappingSchema.optional().nullable(),
  driveUrl: z.string().trim().url().optional().nullable(),
  items: z
    .array(ParsedProductItemSchema)
    .min(1, 'No hay productos válidos para importar')
    .max(MAX_IMPORT_BATCH_SIZE, 'Los productos deben enviarse en lotes de hasta 100 ítems'),
});

export const StartListImportSchema = z.object({
  sourceType: z.enum(['upload', 'gdrive']).optional(),
  parserId: z.string().trim().min(1).optional(),
  parserConfig: CustomColumnMappingSchema.optional().nullable(),
  driveUrl: z.string().trim().url().optional().nullable(),
});

export const ImportItemsBatchSchema = z.object({
  importId: z.string().uuid(),
  items: z.array(ParsedProductItemSchema).min(1).max(MAX_IMPORT_BATCH_SIZE),
});

export const CompleteListImportSchema = StartListImportSchema.extend({
  importId: z.string().uuid(),
  itemCount: z.number().int().positive(),
});

export const FailListImportSchema = z.object({
  importId: z.string().uuid(),
  message: z.string().trim().min(1).max(1000),
});
