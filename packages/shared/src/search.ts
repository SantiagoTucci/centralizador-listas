const FRACTION_PATTERN = /(?<!\d)1\s*\/\s*2(?!\d)/g;

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[½]/g, ' media ')
    .replace(FRACTION_PATTERN, ' media ')
    .replace(/[°"“”'’]/g, ' ')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function tokenizeSearchText(value: string): string[] {
  const normalized = normalizeSearchText(value);
  return normalized ? normalized.split(' ') : [];
}
