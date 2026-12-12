import { tokenizeSearchText } from '@ferresur/shared';

export interface HighlightedTextSegment {
  text: string;
  highlighted: boolean;
}

interface NormalizedText {
  value: string;
  starts: number[];
  ends: number[];
}

interface TextRange {
  start: number;
  end: number;
}

function isWordCharacter(value: string): boolean {
  return /[\p{L}\p{N}]/u.test(value);
}

function normalizeWithOffsets(value: string): NormalizedText {
  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];

  const append = (text: string, start: number, end: number) => {
    normalized += text;
    for (let index = 0; index < text.length; index += 1) {
      starts.push(start);
      ends.push(end);
    }
  };

  let sourceOffset = 0;
  for (const sourceCharacter of value) {
    const sourceEnd = sourceOffset + sourceCharacter.length;
    const canonicalCharacter =
      sourceCharacter === '½'
        ? '1 2'
        : sourceCharacter
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
            .toLowerCase();

    if (!canonicalCharacter) {
      if (ends.length > 0) ends[ends.length - 1] = sourceEnd;
      sourceOffset = sourceEnd;
      continue;
    }

    for (const character of canonicalCharacter) {
      if (isWordCharacter(character)) {
        append(character, sourceOffset, sourceEnd);
      } else if (normalized && !normalized.endsWith(' ')) {
        append(' ', sourceOffset, sourceEnd);
      } else if (ends.length > 0) {
        ends[ends.length - 1] = sourceEnd;
      }
    }
    sourceOffset = sourceEnd;
  }

  return { value: normalized, starts, ends };
}

function getTermVariants(term: string): string[] {
  return term === 'media' ? [term, '1 2'] : [term];
}

function findMatches(text: NormalizedText, terms: string[]): TextRange[] {
  const ranges: TextRange[] = [];
  for (const term of terms) {
    for (const variant of getTermVariants(term)) {
      let offset = 0;
      while (offset < text.value.length) {
        const index = text.value.indexOf(variant, offset);
        if (index < 0) break;
        const previousCharacter = index > 0 ? text.value[index - 1] : '';
        if (!isWordCharacter(previousCharacter)) {
          ranges.push({
            start: text.starts[index],
            end: text.ends[index + variant.length - 1],
          });
        }
        offset = index + variant.length;
      }
    }
  }

  return ranges.sort((left, right) => left.start - right.start || left.end - right.end);
}

export function getHighlightedSegments(
  value: string,
  search: string
): HighlightedTextSegment[] {
  const terms = tokenizeSearchText(search);
  if (!value || terms.length === 0) {
    return [{ text: value, highlighted: false }];
  }

  const normalizedText = normalizeWithOffsets(value);
  const matches = findMatches(normalizedText, terms);
  if (matches.length === 0) return [{ text: value, highlighted: false }];

  const segments: HighlightedTextSegment[] = [];
  let sourceOffset = 0;
  let activeMatch: TextRange | null = null;

  for (const match of matches) {
    if (activeMatch && match.start <= activeMatch.end) {
      activeMatch.end = Math.max(activeMatch.end, match.end);
      continue;
    }

    if (activeMatch) {
      if (sourceOffset < activeMatch.start) {
        segments.push({
          text: value.slice(sourceOffset, activeMatch.start),
          highlighted: false,
        });
      }
      segments.push({
        text: value.slice(activeMatch.start, activeMatch.end),
        highlighted: true,
      });
      sourceOffset = activeMatch.end;
    }
    activeMatch = { ...match };
  }

  if (activeMatch) {
    if (sourceOffset < activeMatch.start) {
      segments.push({
        text: value.slice(sourceOffset, activeMatch.start),
        highlighted: false,
      });
    }
    segments.push({
      text: value.slice(activeMatch.start, activeMatch.end),
      highlighted: true,
    });
    sourceOffset = activeMatch.end;
  }
  if (sourceOffset < value.length) {
    segments.push({ text: value.slice(sourceOffset), highlighted: false });
  }

  return segments;
}
