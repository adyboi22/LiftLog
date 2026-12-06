export function createUniqueId(prefix: string): string {
  const unique = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${unique}`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validIsoDate(value: unknown, fallback: string): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

export function validDateKey(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}

export function clampPositiveInt(value: unknown, fallback: number, min = 1, max = 999): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  if (rounded < min || rounded > max) return fallback;
  return rounded;
}

export function validOptionalWeight(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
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
