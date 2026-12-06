export function createUniqueId(prefix: string): string {
  const unique = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${unique}`;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Deterministic FNV-1a dual-32-bit hash ID for idempotent legacy migration. */
export function createDeterministicId(prefix: string, seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${prefix}-det-${part1}${part2}`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validIsoDate(value: unknown, fallback: string): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year
    && dt.getUTCMonth() === month - 1
    && dt.getUTCDate() === day
  );
}

export function validDateKey(value: unknown, fallback: string): string {
  return isValidDateKey(value) ? value : fallback;
}

export function clampPositiveInt(value: unknown, fallback: number, min = 1, max = 999): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  if (rounded < min || rounded > max) return fallback;
  return rounded;
}

export const MAX_WEIGHT_KG = 2000;

export function validOptionalWeight(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_WEIGHT_KG) return null;
  return Math.round(value * 100) / 100;
}

export function backupRawOnce(backupKey: string, raw: string): void {
  try {
    if (localStorage.getItem(backupKey) === null) {
      localStorage.setItem(backupKey, raw);
    }
  } catch {
    // Storage unavailable or full.
  }
}

export function loadArrayWithSanitizer<T extends { id: string }>(
  key: string,
  backupKey: string,
  idPrefix: string,
  sanitize: (raw: unknown, now: string) => T | null,
): T[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return [];
  }
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backupRawOnce(backupKey, raw);
    return [];
  }
  if (!Array.isArray(parsed)) {
    backupRawOnce(backupKey, raw);
    return [];
  }

  const now = new Date().toISOString();
  const seenIds = new Set<string>();
  const result: T[] = [];
  for (const entry of parsed) {
    const item = sanitize(entry, now);
    if (!item) continue;
    if (seenIds.has(item.id)) item.id = createUniqueId(idPrefix);
    seenIds.add(item.id);
    result.push(item);
  }

  if (result.length !== parsed.length) backupRawOnce(backupKey, raw);
  return result;
}

export function saveJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
