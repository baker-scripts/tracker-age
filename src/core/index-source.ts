import bundled from './index.bundled.json' with { type: 'json' };
import type { TrackerIndex, TrackerRecord } from './types.js';

export const INDEX_CACHE_KEY = 'tracker-age:index';
export const INDEX_CACHE_TTL_MS = 6 * 3_600_000;
export const STALE_AFTER_DAYS = 14;

export interface KeyValue {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
}

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

function isRecord(t: unknown): t is TrackerRecord {
  const r = t as Partial<TrackerRecord> | null;
  return (
    [r?.id, r?.name, r?.first_added].every((v) => typeof v === 'string') &&
    Array.isArray(r?.domains) &&
    r.domains.every((d) => typeof d === 'string')
  );
}

/** Parse the index without its damaged entries; throw when too few sound ones are left. */
export function parseIndex(text: string): TrackerIndex {
  const data = JSON.parse(text) as Partial<TrackerIndex>;
  const trackers = Array.isArray(data.trackers) ? data.trackers.filter(isRecord) : [];
  if (data.version !== 1 || trackers.length < 300) {
    throw new Error('index.json failed validation (version or tracker count)');
  }
  return { ...data, trackers } as TrackerIndex;
}

export interface LoadedIndex {
  index: TrackerIndex;
  source: 'fetched' | 'cached' | 'bundled';
}

/** Fetch the daily index; fall back to the cached copy, then to the copy bundled at build time. */
export async function loadIndex(url: string, kv: KeyValue, fetcher: Fetcher, now: Date): Promise<LoadedIndex> {
  const cacheKey = `${INDEX_CACHE_KEY}:${url}`;
  const cached = await kv.get(cacheKey);
  let cachedAt = 0;
  let cachedIndex: TrackerIndex | undefined;
  if (cached) {
    const sep = cached.indexOf('\n');
    cachedAt = Number(cached.slice(0, sep));
    try {
      cachedIndex = parseIndex(cached.slice(sep + 1));
    } catch (err) {
      console.error(`cached index ignored (${String(err)})`);
    }
  }
  if (cachedIndex && now.getTime() - cachedAt < INDEX_CACHE_TTL_MS) {
    return { index: cachedIndex, source: 'cached' };
  }
  try {
    const res = await fetcher(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const index = parseIndex(text);
    await kv.set(cacheKey, `${now.getTime()}\n${text}`);
    return { index, source: 'fetched' };
  } catch (err) {
    console.error(`index fetch failed (${String(err)}); using ${cachedIndex ? 'stale cache' : 'bundled copy'}`);
    if (cachedIndex) return { index: cachedIndex, source: 'cached' };
    return { index: bundled as TrackerIndex, source: 'bundled' };
  }
}

export function indexAgeDays(index: TrackerIndex, now: Date): number {
  return Math.floor((now.getTime() - Date.parse(`${index.generated}T00:00:00Z`)) / 86_400_000);
}
