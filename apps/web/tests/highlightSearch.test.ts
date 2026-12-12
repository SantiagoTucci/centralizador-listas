import { describe, expect, it } from 'vitest';
import { getHighlightedSegments } from '../src/utils/highlightSearch';

describe('resaltado de términos de búsqueda', () => {
  it('resalta cada palabra coincidente sin importar el orden', () => {
    const segments = getHighlightedSegments('Codo 90° PVC 110mm', 'pvc 110 codo');
    expect(segments.filter((segment) => segment.highlighted).map((segment) => segment.text)).toEqual(
      ['Codo', 'PVC', '110']
    );
  });

  it('ignora mayúsculas y tildes y conserva los caracteres originales', () => {
    const segments = getHighlightedSegments('CANÍLLA cromada', 'canilla');
    expect(segments).toEqual([
      { text: 'CANÍLLA', highlighted: true },
      { text: ' cromada', highlighted: false },
    ]);
  });

  it('resalta coincidencias dentro de códigos aunque tengan separadores', () => {
    const segments = getHighlightedSegments('CL-001-PVC', '001 pvc');
    expect(segments).toEqual([
      { text: 'CL-', highlighted: false },
      { text: '001', highlighted: true },
      { text: '-', highlighted: false },
      { text: 'PVC', highlighted: true },
    ]);
  });

  it('resalta fracciones equivalentes y términos repetidos', () => {
    const segments = getHighlightedSegments('Caño 1/2 para CAÑOS', 'media cano');
    expect(segments.filter((segment) => segment.highlighted).map((segment) => segment.text)).toEqual(
      ['Caño', '1/2', 'CAÑO']
    );
  });

  it('devuelve texto normal si no hay búsqueda o no hay coincidencias', () => {
    expect(getHighlightedSegments('Codo PVC', '  ')).toEqual([
      { text: 'Codo PVC', highlighted: false },
    ]);
    expect(getHighlightedSegments('Codo PVC', '[')).toEqual([
      { text: 'Codo PVC', highlighted: false },
    ]);
  });
});
