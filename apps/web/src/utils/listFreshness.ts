export const LIST_FRESHNESS_THRESHOLDS = {
  recentDays: 15,
  staleAfterDays: 30,
} as const;

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

interface ListFreshness {
  className: string;
  label: string;
}

const UNAVAILABLE_FRESHNESS: ListFreshness = {
  className: 'text-slate-500',
  label: 'Fecha de actualización no disponible',
};

export function getListFreshness(
  importedAt: string | null | undefined,
  now = new Date()
): ListFreshness {
  if (!importedAt) return UNAVAILABLE_FRESHNESS;

  const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(importedAt);
  if (isoDate) {
    const [, yearText, monthText, dayText] = isoDate;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth) {
      return UNAVAILABLE_FRESHNESS;
    }
  }

  const updatedAt = new Date(importedAt);
  if (Number.isNaN(updatedAt.getTime()) || Number.isNaN(now.getTime())) {
    return UNAVAILABLE_FRESHNESS;
  }

  const daysOld = Math.floor((now.getTime() - updatedAt.getTime()) / DAY_IN_MILLISECONDS);
  if (daysOld < LIST_FRESHNESS_THRESHOLDS.recentDays) {
    return { className: 'text-emerald-700', label: 'Actualizada' };
  }
  if (daysOld <= LIST_FRESHNESS_THRESHOLDS.staleAfterDays) {
    return { className: 'text-amber-600', label: 'Próxima a vencer' };
  }
  return {
    className: 'text-red-600 font-semibold',
    label: 'Desactualizada - conviene actualizar',
  };
}
