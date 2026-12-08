import bundled from './index.bundled.json' with { type: 'json' };
import type { TrackerIndex } from './types.js';

export const INDEX_CACHE_KEY = 'tracker-age:index';
export const INDEX_CACHE_TTL_MS = 6 * 3_600_000;
export const STALE_AFTER_DAYS = 14;

export interface KeyValue {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
}

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export function parseIndex(text: string): TrackerIndex {
  const data = JSON.parse(text) as Partial<TrackerIndex>;
  if (data.version !== 1 || !Array.isArray(data.trackers) || data.trackers.length < 300) {
    throw new Error('index.json failed validation (version or tracker count)');
  }
  return data as TrackerIndex;
}

export interface LoadedIndex {
  index: TrackerIndex;
  source: 'fetched' | 'cached' | 'bundled';
}

/** Fetch the daily index; fall back to the cached copy, then to the copy bundled at build time. */
export async function loadIndex(url: string, kv: KeyValue, fetcher: Fetcher, now: Date): Promise<LoadedIndex> {
  const cached = await kv.get(INDEX_CACHE_KEY);
  let cachedAt = 0;
  let cachedText = '';
  if (cached) {
    const sep = cached.indexOf('\n');
    cachedAt = Number(cached.slice(0, sep));
    cachedText = cached.slice(sep + 1);
  }
  if (cachedText && now.getTime() - cachedAt < INDEX_CACHE_TTL_MS) {
    return { index: parseIndex(cachedText), source: 'cached' };
  }
  try {
    const res = await fetcher(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const index = parseIndex(text);
    await kv.set(INDEX_CACHE_KEY, `${now.getTime()}\n${text}`);
    return { index, source: 'fetched' };
  } catch (err) {
    console.error(`index fetch failed (${String(err)}); using ${cachedText ? 'stale cache' : 'bundled copy'}`);
    if (cachedText) return { index: parseIndex(cachedText), source: 'cached' };
    return { index: bundled as TrackerIndex, source: 'bundled' };
  }
}

export function indexAgeDays(index: TrackerIndex, now: Date): number {
  return Math.floor((now.getTime() - Date.parse(`${index.generated}T00:00:00Z`)) / 86_400_000);
}
