export const DEFAULT_UPDATE_HIGHLIGHTS: readonly string[] = [
  'Cải thiện độ ổn định và trải nghiệm học tập trên QIZZ.',
];

const BARE_VERSION_PATTERN = /^(?:qizz\s*)?v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/i;
const HEADING_PATTERN = /^#+\s+/;
const BULLET_PREFIX_PATTERN = /^(?:[-*•–—]\s+|\d+[.)]\s+)/;

function isPlaceholderNotes(trimmed: string, version?: string): boolean {
  if (BARE_VERSION_PATTERN.test(trimmed)) {
    return true;
  }

  if (!version) {
    return false;
  }

  const normalized = trimmed.toLowerCase();
  const verLower = version.trim().toLowerCase();
  return (
    normalized === verLower ||
    normalized === `v${verLower}` ||
    normalized === `qizz ${verLower}` ||
    normalized === `qizz v${verLower}`
  );
}

/**
 * Parses updater release notes into clean bullet lines suitable for end users.
 * Returns an empty array when notes are missing or only contain a version placeholder.
 */
export function parseReleaseNotes(
  rawNotes: string | null | undefined,
  version?: string,
): string[] {
  const trimmed = rawNotes?.trim() ?? '';
  if (!trimmed || isPlaceholderNotes(trimmed, version)) {
    return [];
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !HEADING_PATTERN.test(line))
    .map((line) => line.replace(BULLET_PREFIX_PATTERN, '').trim())
    .filter((line) => line.length > 0 && !isPlaceholderNotes(line, version));
}

/**
 * Returns user-facing highlights for an update, falling back to a friendly default message.
 */
export function getDisplayReleaseNotes(
  rawNotes: string | null | undefined,
  version?: string,
): string[] {
  const parsed = parseReleaseNotes(rawNotes, version);
  return parsed.length > 0 ? parsed : [...DEFAULT_UPDATE_HIGHLIGHTS];
}

function parseSemverParts(rawVersion: string | null | undefined): number[] | null {
  const cleaned = rawVersion?.trim().replace(/^v/i, '') ?? '';
  if (!cleaned) return null;
  const core = cleaned.split(/[-+]/)[0] ?? '';
  if (!/^\d+(?:\.\d+)*$/.test(core)) return null;
  return core.split('.').map((part) => Number(part));
}

/**
 * Returns true strictly when `candidate` represents a newer numeric semver than `current`.
 */
export function isNewerVersion(
  candidate: string | null | undefined,
  current: string | null | undefined,
): boolean {
  const a = parseSemverParts(candidate);
  const b = parseSemverParts(current);
  if (!a || !b) return false;

  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const numA = a[i] ?? 0;
    const numB = b[i] ?? 0;
    if (numA > numB) return true;
    if (numA < numB) return false;
  }

  return false;
}
