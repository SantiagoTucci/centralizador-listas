import { describe, expect, it } from 'vitest';
import {
  buildQuickCartPdfContent,
  formatQuickCartPdfDate,
  getQuickCartPdfFilename,
  QUICK_CART_PDF_COLUMNS,
  QUICK_CART_PDF_ADDRESS,
  QUICK_CART_PDF_BUSINESS_NAME,
  QUICK_CART_PDF_LEGEND,
  QUICK_CART_PDF_TOTAL_LABEL,
} from '../src/lib/quickCartPdf';
import type { QuickCartItem } from '../src/utils/quickCart';

describe('presupuesto PDF de cuenta rápida', () => {
  it('mantiene la estructura visible y las etiquetas del presupuesto', () => {
    expect(QUICK_CART_PDF_COLUMNS).toEqual([
      'Código',
      'Producto / Descripción',
      'Cant.',
      'Precio Unit.',
      'Subtotal',
    ]);
    expect(QUICK_CART_PDF_BUSINESS_NAME).toBe('Ferretería Ferresur');
    expect(QUICK_CART_PDF_ADDRESS).toBe('Domingo Olivera 1286, Ituzaingó, Buenos Aires');
    expect(QUICK_CART_PDF_TOTAL_LABEL).toBe('Total');
    expect(QUICK_CART_PDF_LEGEND).toBe(
      'Presupuesto no válido como factura. Los precios están sujetos a modificación sin previo aviso.'
    );
  });

  it('prepara artículos, subtotales y totales por moneda usando solo datos de venta', () => {
    const items: (QuickCartItem & {
      cost: number;
      listName: string;
      supplier: string;
    })[] = [
      {
        id: 'item-1',
        code: 'TOR-01',
        name: 'Tornillo',
        price: 125.4,
        currency: 'ARS',
        quantity: 2,
        cost: 30,
        listName: 'Lista confidencial',
        supplier: 'Proveedor confidencial',
      },
      {
        id: 'item-2',
        code: null,
        name: 'Herramienta',
        price: 4.5,
        currency: 'USD',
        quantity: 1,
        cost: 1,
        listName: 'Otra lista',
        supplier: 'Otro proveedor',
      },
    ];

    const content = buildQuickCartPdfContent(items);

    expect(content.itemCount).toBe(3);
    expect(content.rows).toEqual([
      ['TOR-01', 'Tornillo', '2', '$ 125', '$ 251'],
      ['—', 'Herramienta', '1', 'US$ 5', 'US$ 5'],
    ]);
    expect(content.totals).toEqual([
      { currency: 'ARS', amount: 251 },
      { currency: 'USD', amount: 5 },
    ]);
    expect(JSON.stringify(content)).not.toMatch(
      /cost|confidencial|proveedor|lista/i
    );
  });

  it('formatea fecha y nombre de archivo según la fecha de emisión', () => {
    const emittedAt = new Date(2026, 11, 21, 15, 5);

    expect(formatQuickCartPdfDate(emittedAt)).toBe('21/12/2026 15:05');
    expect(getQuickCartPdfFilename(emittedAt)).toBe(
      'Presupuesto-Ferreteria-Ferresur-2026-12-21.pdf'
    );
  });
});
