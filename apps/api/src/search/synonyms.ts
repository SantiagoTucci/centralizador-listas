import { normalizeSearchText, tokenizeSearchText } from '@ferresur/shared';

export const PRODUCT_SEARCH_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['canilla', 'grifo', 'llave'],
  ['caño', 'tubo'],
  ['tarugo', 'taco', 'fischer'],
  ['codo', 'curva'],
  ['tornillo', 'tirafondo'],
  ['media', '1/2'],
  ['pulgada', 'pulgadas', 'pulg', 'in'],
  ['arandela', 'rondana'],
  ['tuerca', 'contratuerca'],
  ['clavo', 'punta'],
  ['llave inglesa', 'llave ajustable'],
  ['termica', 'interruptor termomagnetico'],
  ['cinta teflon', 'teflon', 'cinta ptfe'],
  ['flexible', 'manguera flexible'],
];

const synonymMap = new Map<string, string[]>();

for (const group of PRODUCT_SEARCH_SYNONYM_GROUPS) {
  for (const entry of group) {
    const key = normalizeSearchText(entry);
    if (!key || tokenizeSearchText(key).length !== 1) continue;
    if (!synonymMap.has(key)) {
      synonymMap.set(key, group.filter((synonym) => synonym !== entry));
    }
  }
}

export function expandProductSearchToken(token: string): string[] {
  const normalized = normalizeSearchText(token);
  if (!normalized) return [];
  return [normalized, ...(synonymMap.get(normalized) ?? [])];
}
