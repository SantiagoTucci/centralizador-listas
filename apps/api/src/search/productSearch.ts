import { normalizeSearchText, tokenizeSearchText } from '@ferresur/shared';
import { expandProductSearchToken } from './synonyms';

const MEASUREMENT_UNITS = new Set([
  'mm',
  'cm',
  'm',
  'kg',
  'g',
  'gr',
  'l',
  'lt',
  'ml',
  'pulg',
  'pulgada',
  'pulgadas',
  'in',
]);

function quoteFtsPhrase(value: string): string {
  return `"${normalizeSearchText(value).replace(/"/g, '""')}"`;
}

function toFtsAlternative(value: string): string {
  if (value === '1/2') return '"1 2"';
  if (/^\d+(?:mm|cm|m|kg|g|gr|l|lt|ml|pulg|pulgada|pulgadas|in)$/.test(value)) {
    return `"${value}"*`;
  }
  const tokens = tokenizeSearchText(value);
  if (tokens.length === 0) return '';
  if (tokens.length > 1) return quoteFtsPhrase(value);
  return `${quoteFtsPhrase(value)}*`;
}

export function buildProductSearchQuery(search: string): string | null {
  const tokens = tokenizeSearchText(search);
  if (tokens.length === 0) return null;

  const clauses: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const nextToken = tokens[index + 1];
    if (/^\d+$/.test(token) && nextToken && MEASUREMENT_UNITS.has(nextToken)) {
      clauses.push(
        `(${toFtsAlternative(`${token}${nextToken}`)} OR ${quoteFtsPhrase(`${token} ${nextToken}`)})`
      );
      index += 1;
      continue;
    }

    const alternatives = expandProductSearchToken(token)
      .map(toFtsAlternative)
      .filter(Boolean);
    clauses.push(alternatives.length > 1 ? `(${alternatives.join(' OR ')})` : alternatives[0]);
  }

  return clauses.join(' AND ');
}
