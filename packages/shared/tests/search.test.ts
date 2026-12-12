import { describe, expect, it } from 'vitest';
import { normalizeSearchText, tokenizeSearchText } from '../src/search';

describe('normalización de búsqueda', () => {
  it('elimina mayúsculas, tildes y símbolos sin perder los términos', () => {
    expect(normalizeSearchText('Codo 90° PVC 110mm')).toBe('codo 90 pvc 110 mm');
    expect(normalizeSearchText('TORNILLO MÉTRICO M6-20')).toBe('tornillo metrico m6 20');
    expect(normalizeSearchText('Caño 1/2"')).toBe('cano media');
  });

  it('tokeniza palabras independientemente del orden y omite entradas vacías', () => {
    expect(tokenizeSearchText('  PVC 110 codo /  ')).toEqual(['pvc', '110', 'codo']);
    expect(tokenizeSearchText(' - ° "" ')).toEqual([]);
  });
});
