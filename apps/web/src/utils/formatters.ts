const CURRENCY_SYMBOLS: Record<string, string> = {
  ARS: '$',
  USD: 'US$',
  EUR: '€',
};

/**
 * Redondea los precios al entero más cercano y los muestra con la moneda correspondiente.
 */
export function formatPrice(value: number, currency = 'ARS'): string {
  const code = (currency || 'ARS').toUpperCase();
  const roundedValue = Math.round(value);
  const formattedNumber = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(roundedValue);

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
