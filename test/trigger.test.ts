import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (req: Request) => Response | Promise<Response>;

const fake = vi.hoisted(() => ({
  store: new Map<string, string>(),
  calls: [] as string[],
  failing: new Set<string>(),
  settings: {} as Record<string, unknown>,
  fetch: undefined as unknown,
}));

vi.mock('@hono/node-server', () => ({
  serve: (opts: { fetch: unknown }) => {
    fake.fetch = opts.fetch;
  },
}));

vi.mock('@devvit/web/server', () => {
  const act = async (name: string) => {
    await new Promise((r) => setTimeout(r, 5));
    if (fake.failing.has(name)) throw new Error(`${name} failed`);
    fake.calls.push(name);
  };
  return {
    context: { subredditName: 'OpenSignups' },
    createServer: undefined,
    getServerPort: () => 0,
    settings: { getAll: async () => fake.settings },
    redis: {
      get: async (k: string) => fake.store.get(k),
      set: async (k: string, v: string, o?: { nx?: boolean }) => {
        if (o?.nx && fake.store.has(k)) return '';
        fake.store.set(k, v);
        return 'OK';
      },
      del: async (...keys: string[]) => keys.forEach((k) => fake.store.delete(k)),
    },
    reddit: {
      getPostById: async (id: string) => ({ id }),
      report: () => act('report'),
      setPostFlair: () => act('flair'),
      addModNote: () => act('note'),
    },
  };
});

vi.stubGlobal('fetch', async () => {
  throw new Error('no network in tests');
});

await import('../src/server/index.js');

const deliver = async (): Promise<number> => {
  const body = {
    post: { id: 't3_abc', title: '[NoSuchTracker12345] open signups', selftext: '', url: '', createdAt: 1_780_000_000 },
    author: { name: 'someuser' },
  };
  const req = new Request('http://localhost/internal/triggers/on-post-submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await (fake.fetch as Handler)(req)).status;
};

beforeEach(() => {
  fake.store.clear();
  fake.calls.length = 0;
  fake.failing.clear();
  fake.settings = { dryRun: false, flairTemplateId: 'tpl1' };
});

describe('on-post-submit', () => {
  it('acts on the next delivery after a failed report', async () => {
    fake.failing.add('report');
    const failed = await deliver();
    expect(fake.calls).toEqual([]);

    fake.failing.clear();
    await deliver();
    expect(fake.calls).toEqual(['report', 'flair', 'note']);
    expect(failed).toBe(500);
  });

  it('does not repeat the steps that worked before the failure', async () => {
    fake.failing.add('flair');
    await deliver();
    fake.failing.clear();
    await deliver();
    expect(fake.calls).toEqual(['report', 'flair', 'note']);
  });

  it('acts once for two deliveries at the same time', async () => {
    expect(await Promise.all([deliver(), deliver()])).toEqual([200, 200]);
    expect(fake.calls).toEqual(['report', 'flair', 'note']);
  });

  it('acts once for a repeated delivery after success', async () => {
    await deliver();
    expect(await deliver()).toBe(200);
    expect(fake.calls).toEqual(['report', 'flair', 'note']);
  });
});
