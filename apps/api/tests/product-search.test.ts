import { describe, expect, it } from 'vitest';
import { buildProductSearchQuery } from '../src/search/productSearch';
import { expandProductSearchToken } from '../src/search/synonyms';

describe('búsqueda de productos', () => {
  it('expande abreviaturas y sinónimos configurados', () => {
    expect(expandProductSearchToken('CANILLA')).toEqual(['canilla', 'grifo', 'llave']);
    expect(expandProductSearchToken('torn')).toEqual(['torn']);
    expect(expandProductSearchToken('media')).toEqual(['media', '1/2']);
  });

  it('arma cláusulas AND por palabra y OR por sinónimo con prefijos', () => {
    expect(buildProductSearchQuery('pvc 110 codo')).toBe(
      '"pvc"* AND "110"* AND ("codo"* OR "curva"*)'
    );
    expect(buildProductSearchQuery('torn')).toBe('"torn"*');
    expect(buildProductSearchQuery('canilla')).toBe(
      '("canilla"* OR "grifo"* OR "llave"*)'
    );
  });

  it('iguala fracciones y medidas escritas juntas o con espacios', () => {
    expect(buildProductSearchQuery('caño 1/2')).toContain('("media"* OR "1 2")');
    expect(buildProductSearchQuery('PVC 110mm')).toBe(
      '"pvc"* AND ("110mm"* OR "110 mm")'
    );
    expect(buildProductSearchQuery('M6-20')).toBe('"m6"* AND "20"*');
  });

  it('ignora consultas sin tokens buscables', () => {
    expect(buildProductSearchQuery(' - ° "" ')).toBeNull();
  });
});
