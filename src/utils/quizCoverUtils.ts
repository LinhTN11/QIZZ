export const QUIZ_COVER_TONE_COUNT = 6;

/**
 * Returns a deterministic tone index in [0, QUIZ_COVER_TONE_COUNT - 1]
 * using an FNV-1a style hash so each quiz always gets the same default cover palette.
 */
export function getQuizCoverToneIndex(seed: string): number {
  const normalized = seed.trim();
  if (!normalized) {
    return 0;
  }

  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0) % QUIZ_COVER_TONE_COUNT;
}

/**
 * Extracts a concise 2-character monogram from a quiz title.
 */
export function getQuizCoverMonogram(title: string): string {
  const tokens = title.trim().match(/[\p{L}\p{N}]+/gu) ?? [];
  const firstToken = tokens[0] ?? '';
  const secondToken = tokens[1] ?? '';

  if (firstToken && secondToken) {
    const first = Array.from(firstToken)[0] ?? '';
    const second = Array.from(secondToken)[0] ?? '';
    const pair = `${first}${second}`.toLocaleUpperCase('vi-VN');
    return pair || 'QZ';
  }

  if (firstToken) {
    const chars = Array.from(firstToken).slice(0, 2).join('').toLocaleUpperCase('vi-VN');
    return chars || 'QZ';
  }

  return 'QZ';
}
