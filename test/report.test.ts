import { describe, expect, it } from 'vitest';

import { toCsv } from '../src/core/csv.js';
import { loadIndex, parseIndex, type Fetcher, type KeyValue } from '../src/core/index-source.js';
import { buildMatcher } from '../src/core/match.js';
import { applyVerdict, modNoteText, reportReason, type ActionPort } from '../src/core/report.js';
import { loadConfig } from '../src/core/settings.js';
import type { AppConfig, CheckResult, PostInput, TrackerIndex } from '../src/core/types.js';
import bundled from '../src/core/index.bundled.json' with { type: 'json' };

const young: CheckResult = {
  verdict: 'young',
  matchedBy: 'url',
  candidate: 'retrotoon.world',
  tracker: { id: 'retrotoon', name: 'RetroToon', first_added: '2026-05-12', source: 'jackett', domains: [] },
  others: [],
};
const missing: CheckResult = { verdict: 'not-found', matchedBy: 'domain', candidate: 'x.example', others: [] };
const post: PostInput = { id: 't3_abc', title: 't', body: '', url: '', author: 'someuser', createdAt: 1_780_000_000 };

function fakePort() {
  const calls: string[] = [];
  const port: ActionPort = {
    report: async (id, reason) => void calls.push(`report ${id} ${reason}`),
    flair: async (id, _s, tpl) => void calls.push(`flair ${id} ${tpl}`),
    modNote: async (_s, user, id, note) => void calls.push(`note ${user} ${id} ${note}`),
  };
  return { port, calls };
}

const cfg = (over: Partial<AppConfig>): AppConfig => ({ subredditName: 'OpenSignups', dryRun: true, indexUrl: '', flairTemplateId: 'tpl1', ...over });

describe('report text', () => {
  it('uses the agreed reason strings', () => {
    expect(reportReason(young)).toBe('Tracker definition first added 2026-05-12 (<1 year)');
    expect(reportReason(missing)).toBe('not in Jackett/Prowlarr');
    expect(reportReason({ ...young, verdict: 'old' })).toBeNull();
  });
  it('keeps mod notes under 250 characters', () => {
    expect(modNoteText({ ...missing, candidate: 'a'.repeat(400) }).length).toBeLessThanOrEqual(250);
  });
});

describe('applyVerdict', () => {
  it('dry run only adds a mod note', async () => {
    const { port, calls } = fakePort();
    expect(await applyVerdict(port, cfg({}), post, young)).toBe('dry-run note');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('[dry run]');
  });
  it('live mode reports, flairs, and notes', async () => {
    const { port, calls } = fakePort();
    expect(await applyVerdict(port, cfg({ dryRun: false }), post, young)).toBe('reported');
    expect(calls.map((c) => c.split(' ')[0])).toEqual(['report', 'flair', 'note']);
    expect(calls[0]).toBe('report t3_abc Tracker definition first added 2026-05-12 (<1 year)');
  });
  it('live mode skips the flair when no template is set', async () => {
    const { port, calls } = fakePort();
    await applyVerdict(port, cfg({ dryRun: false, flairTemplateId: '' }), post, missing);
    expect(calls.map((c) => c.split(' ')[0])).toEqual(['report', 'note']);
  });
  it('does nothing for an old tracker', async () => {
    const { port, calls } = fakePort();
    expect(await applyVerdict(port, cfg({ dryRun: false }), post, { ...young, verdict: 'old' })).toBe('none');
    expect(calls).toHaveLength(0);
  });
});

describe('settings', () => {
  it('stays in dry run unless explicitly switched off', () => {
    expect(loadConfig({}, 'S').dryRun).toBe(true);
    expect(loadConfig({ dryRun: undefined }, 'S').dryRun).toBe(true);
    expect(loadConfig({ dryRun: false }, 'S').dryRun).toBe(false);
  });
  it('rejects a non-GitHub index URL', () => {
    expect(loadConfig({ indexUrl: 'https://evil.example/i.json' }, 'S').indexUrl).toContain('raw.githubusercontent.com');
  });
});

describe('csv', () => {
  it('quotes titles with commas and quotes', () => {
    const csv = toCsv([{ post: { ...post, title: 'A, "B"' }, result: young }]);
    expect(csv.split('\n')[1]).toContain('"A, ""B"""');
  });
});

describe('loadIndex', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const store = (): KeyValue & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v) };
  };
  const text = JSON.stringify(bundled);
  const ok: Fetcher = async () => ({ ok: true, status: 200, text: async () => text });
  const down: Fetcher = async () => {
    throw new Error('domain not allowed');
  };

  it('fetches then serves the cache', async () => {
    const kv = store();
    expect((await loadIndex('u', kv, ok, now)).source).toBe('fetched');
    expect((await loadIndex('u', kv, down, now)).source).toBe('cached');
  });
  it('uses the stale cache when the fetch fails after the TTL', async () => {
    const kv = store();
    await loadIndex('u', kv, ok, now);
    const later = new Date(now.getTime() + 7 * 3_600_000);
    expect((await loadIndex('u', kv, down, later)).source).toBe('cached');
  });
  it('falls back to the bundled copy with no cache', async () => {
    expect((await loadIndex('u', store(), down, now)).source).toBe('bundled');
  });
  it('rejects a truncated index', () => {
    expect(() => parseIndex(JSON.stringify({ version: 1, trackers: [] }))).toThrow();
    expect(() => parseIndex(JSON.stringify({ version: 2, trackers: bundled.trackers }))).toThrow();
  });
  const damaged = { id: 'x', name: 'X', first_added: '2020-01-01' };
  const withDamaged = JSON.stringify({ ...bundled, trackers: [damaged, null, { ...bundled.trackers[0], domains: [1] }, ...bundled.trackers] });
  it('builds a matcher when one entry has no domains', () => {
    expect(() => buildMatcher(parseIndex(JSON.stringify({ ...bundled, trackers: [damaged, ...bundled.trackers] })))).not.toThrow();
  });
  it('drops the damaged entries and keeps the others', () => {
    expect(parseIndex(withDamaged).trackers).toEqual(bundled.trackers);
  });
  it('rejects an index with too few sound entries', () => {
    const trackers = bundled.trackers.map((t, i) => (i < 299 ? t : { ...t, domains: null }));
    expect(() => parseIndex(JSON.stringify({ ...bundled, trackers }))).toThrow();
  });
  it('fetches a new address while the old copy is fresh', async () => {
    const kv = store();
    await loadIndex('u', kv, ok, now);
    expect((await loadIndex('v', kv, ok, now)).source).toBe('fetched');
    expect((await loadIndex('u', kv, down, now)).source).toBe('cached');
  });
  it('ignores a cached copy that does not parse', async () => {
    const kv = store();
    await loadIndex('u', kv, ok, now);
    for (const k of kv.data.keys()) kv.data.set(k, `${now.getTime()}\n{"version":1,"trackers":[]}`);
    expect((await loadIndex('u', kv, down, now)).source).toBe('bundled');
    expect((await loadIndex('u', kv, ok, now)).source).toBe('fetched');
  });
  it('serves the fresh cached copy without a fetch', async () => {
    const kv = store();
    const own = JSON.stringify({ ...bundled, generated: '2026-12-01' });
    let fetches = 0;
    const counted: Fetcher = async () => {
      fetches += 1;
      return { ok: true, status: 200, text: async () => own };
    };
    await loadIndex('u', kv, counted, now);
    const second = await loadIndex('u', kv, counted, now);
    expect(fetches).toBe(1);
    expect(second.source).toBe('cached');
    expect(second.index).toEqual(JSON.parse(own));
  });
  it('bundled index parses', () => {
    expect((parseIndex(text) as TrackerIndex).trackers.length).toBeGreaterThan(300);
  });
});
