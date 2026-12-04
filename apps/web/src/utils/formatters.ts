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
  const hasDecimals = Math.abs(value % 1) > 0.0001;

  const formattedNumber = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: hasDecimals ? 2 : 2,
    maximumFractionDigits: 4,
  }).format(value);

  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `;
  return `${symbol} ${formattedNumber}`;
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
