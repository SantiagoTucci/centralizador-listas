const CURRENCY_SYMBOLS: Record<string, string> = {
  ARS: '$',
  USD: 'US$',
  EUR: '€',
};

/**
 * Formatea precios respetando decimales y moneda de manera clara y legible.
 */
export function formatPrice(value: number, currency = 'ARS'): string {
  const code = (currency || 'ARS').toUpperCase();
  const formattedNumber = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `;
  return `${symbol} ${formattedNumber}`;
}

export function formatPriceDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const datePart = isoDate.slice(0, 10);
  const date = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return 'Sin importaciones registradas';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}
