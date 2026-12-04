import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  evaluatePriceCell,
  parseExcelBuffer,
  parseGoogleDriveUrl,
  parseLocalizedNumber,
} from '../src/index';

describe('Lectura de fórmulas y formatos numéricos en Excel', () => {
  it('interpreta una fórmula aritmética constante (=1000*1.21 -> 1210) incluso sin caché', () => {
    const cell: XLSX.CellObject = { t: 'n', f: '1000*1.21' };
    const res = evaluatePriceCell(cell);
    expect(res).toEqual({ status: 'ok', value: 1210, currencyHint: undefined });
  });

  it('recupera el valor numérico almacenado en caché cuando hay referencias a otras celdas', () => {
    const cell: XLSX.CellObject = { t: 'n', f: 'D6*1.21', v: 2420.5, z: '$ #,##0.00' };
    const res = evaluatePriceCell(cell);
    expect(res).toEqual({ status: 'ok', value: 2420.5, currencyHint: 'ARS' });
  });

  it('detecta y reporta error crítico cuando una fórmula referencial NO tiene valor calculado almacenado', () => {
    const cell: XLSX.CellObject = { t: 'n', f: 'D6*HojaCotizacion!B1' };
    const res = evaluatePriceCell(cell);
    expect(res.status).toBe('error');
    if (res.status === 'error') {
      expect(res.code).toBe('FORMULA_WITHOUT_CACHED_VALUE');
    }
  });

  it('detecta errores nativos de Excel (#REF!, #DIV/0!) y nunca los reemplaza por cero', () => {
    const cell: XLSX.CellObject = { t: 'e', w: '#REF!' };
    const res = evaluatePriceCell(cell);
    expect(res.status).toBe('error');
    if (res.status === 'error') {
      expect(res.code).toBe('FORMULA_ERROR_VALUE');
    }
  });

  it('normaliza separadores de miles y decimales tanto rioplatenses como anglosajones', () => {
    expect(parseLocalizedNumber('$ 1.250,75').value).toBe(1250.75);
    expect(parseLocalizedNumber('USD 1,250.75')).toEqual({ value: 1250.75, currencyHint: 'USD' });
  });
});

describe('Importación completa de Workbook con múltiples filas y fórmulas', () => {
  it('procesa correctamente un libro con encabezados desplazados y fórmulas almacenadas', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['PROVEEDOR EJEMPLO S.A. - LISTA VIGENTE'],
      [],
      ['Código', 'Descripción del Artículo', 'Precio Final'],
      ['FER-001', 'Taladro Percutor 750W', 1000],
    ]);
    // Sobrescribir celda C4 con fórmula real y resultado calculado
    ws['C4'] = { t: 'n', f: '1000*1.21', v: 1210 };
    XLSX.utils.book_append_sheet(wb, ws, 'Lista General');

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const parsed = parseExcelBuffer(buf, 'auto-configurable');

    expect(parsed.hasCriticalErrors).toBe(false);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      code: 'FER-001',
      name: 'Taladro Percutor 750W',
      price: 1210,
    });
  });
});

describe('Validación de URLs de Google Drive', () => {
  it('extrae el File ID de enlaces compartidos de Google Drive y Google Sheets', () => {
    const drive = parseGoogleDriveUrl(
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view?usp=sharing'
    );
    expect(drive.fileId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz123456');
    expect(drive.resourceType).toBe('file');

    const sheets = parseGoogleDriveUrl(
      'https://docs.google.com/spreadsheets/d/1XyZ9876543210AbCdEfGhIjKlMnOpQrS/edit#gid=0'
    );
    expect(sheets.fileId).toBe('1XyZ9876543210AbCdEfGhIjKlMnOpQrS');
    expect(sheets.resourceType).toBe('spreadsheet');
  });

  it('rechaza dominios externos o protocolos inseguros', () => {
    expect(() => parseGoogleDriveUrl('https://sitio-malicioso.com/file/d/123456789012/view')).toThrow();
    expect(() => parseGoogleDriveUrl('http://drive.google.com/file/d/123456789012/view')).toThrow();
  });
});
