import { describe, expect, it } from 'vitest';
import { getListFreshness, LIST_FRESHNESS_THRESHOLDS } from '../src/utils/listFreshness';

describe('antigüedad de listas', () => {
  const now = new Date('2025-03-31T12:00:00.000Z');

  it('usa verde antes de los 15 días', () => {
    const result = getListFreshness('2025-03-17T12:00:00.000Z', now);
    expect(result.className).toBe('text-emerald-700');
    expect(result.label).toBe('Actualizada');
    expect(LIST_FRESHNESS_THRESHOLDS.recentDays).toBe(15);
  });

  it('usa ámbar desde los 15 y hasta los 30 días inclusive', () => {
    expect(getListFreshness('2025-03-16T12:00:00.000Z', now).className).toBe(
      'text-amber-600'
    );
    expect(getListFreshness('2025-03-01T12:00:00.000Z', now).className).toBe(
      'text-amber-600'
    );
    expect(LIST_FRESHNESS_THRESHOLDS.staleAfterDays).toBe(30);
  });

  it('usa rojo con peso semibold después de 30 días', () => {
    const result = getListFreshness('2025-02-28T12:00:00.000Z', now);
    expect(result.className).toBe('text-red-600 font-semibold');
    expect(result.label).toBe('Desactualizada - conviene actualizar');
  });

  it('usa tono neutro cuando la fecha falta o no es válida', () => {
    expect(getListFreshness(null, now).className).toBe('text-slate-500');
    expect(getListFreshness('fecha inválida', now).className).toBe('text-slate-500');
    expect(getListFreshness('2025-02-31T12:00:00.000Z', now).className).toBe(
      'text-slate-500'
    );
  });
});
