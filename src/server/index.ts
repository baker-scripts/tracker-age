/** Devvit Web server: the post trigger, the dry-run menu item, and the settings validator. */
import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, reddit, redis, settings } from '@devvit/web/server';
import type { MenuItemRequest, OnPostSubmitRequest, SettingsValidationRequest, SettingsValidationResponse, UiResponse } from '@devvit/web/shared';
import type { WikiPagePermissionLevel } from '@devvit/web/server';
import { Hono } from 'hono';

import { csvAsWikiPage, toCsv } from '../core/csv.js';
import { indexAgeDays, loadIndex, STALE_AFTER_DAYS } from '../core/index-source.js';
import { buildMatcher, checkPost } from '../core/match.js';
import { applyVerdict, type ActionPort } from '../core/report.js';
import { loadConfig, validateIndexUrl } from '../core/settings.js';
import type { CheckResult, PostInput } from '../core/types.js';

const app = new Hono();
const DRYRUN_PAGE = 'tracker-age-dryrun';
const SEEN_TTL_MS = 30 * 86_400_000;

const kv = {
  get: (k: string) => redis.get(k),
  set: (k: string, v: string) => redis.set(k, v),
};

/** Runs the work once per key. Concurrent callers skip it; a failure frees the key so a later delivery can retry. */
async function once(key: string, work: () => Promise<void>): Promise<void> {
  const claimed = await redis.set(key, '1', { nx: true, expiration: new Date(Date.now() + SEEN_TTL_MS) });
  if (!claimed) return;
  try {
    await work();
  } catch (err) {
    await redis.del(key);
    throw err;
  }
}

// Each step has its own key, so a retry does not repeat the steps that already worked.
const port: ActionPort = {
  report: (postId, reason) =>
    once(`tracker-age:report:${postId}`, async () => {
      await reddit.report(await reddit.getPostById(postId as `t3_${string}`), { reason });
    }),
  flair: (postId, subredditName, templateId) =>
    once(`tracker-age:flair:${postId}`, async () => {
      await reddit.setPostFlair({ postId: postId as `t3_${string}`, subredditName, flairTemplateId: templateId });
    }),
  modNote: (subredditName, user, postId, note) =>
    once(`tracker-age:note:${postId}`, async () => {
      await reddit.addModNote({ subreddit: subredditName, user, note, redditId: postId as `t3_${string}` });
    }),
};

async function currentConfig() {
  return loadConfig(await settings.getAll<Record<string, unknown>>(), context.subredditName);
}

async function currentMatcher(url: string, now: Date) {
  const { index, source } = await loadIndex(url, kv, (u) => fetch(u), now);
  const age = indexAgeDays(index, now);
  if (age > STALE_AFTER_DAYS) console.warn(`index is ${age} days old (source ${source})`);
  return { matcher: buildMatcher(index), source, age };
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

app.post('/internal/triggers/on-post-submit', async (c) => {
  try {
    const body = await c.req.json<OnPostSubmitRequest>();
    const p = body.post;
    if (!p) return c.json({}, 200);
    const cfg = await currentConfig();
    const author = body.author?.name ?? '';
    if (!author || author === 'AutoModerator') return c.json({}, 200);
    await once(`tracker-age:seen:${p.id}`, async () => {
      const now = new Date();
      const { matcher, source } = await currentMatcher(cfg.indexUrl, now);
      const post: PostInput = { id: p.id, title: p.title, body: p.selftext, url: p.url, author, createdAt: p.createdAt || Math.floor(now.getTime() / 1000) };
      const result = checkPost(post, matcher, now);
      const action = await applyVerdict(port, cfg, post, result);
      console.log(`${p.id} ${result.verdict} via ${result.matchedBy}:${result.candidate} tracker=${result.tracker?.id ?? '-'} first=${result.tracker?.first_added ?? '-'} dryRun=${cfg.dryRun} index=${source} action=${action}`);
    });
  } catch (err) {
    console.error(`on-post-submit failed: ${errorText(err)}`);
    return c.json({}, 500);
  }
  return c.json({}, 200);
});

app.post('/internal/menu/age-check-200', async (c) => {
  await c.req.json<MenuItemRequest>();
  try {
    const cfg = await currentConfig();
    const now = new Date();
    const { matcher, source } = await currentMatcher(cfg.indexUrl, now);
    const posts = await reddit.getNewPosts({ subredditName: cfg.subredditName, limit: 200, pageSize: 100 }).all();
    const rows: { post: PostInput; result: CheckResult }[] = posts.map((p) => {
      const post: PostInput = { id: p.id, title: p.title, body: p.body ?? '', url: p.url, author: p.authorName, createdAt: Math.floor(p.createdAt.getTime() / 1000) };
      return { post, result: checkPost(post, matcher, now) };
    });
    const page = { subredditName: cfg.subredditName, page: DRYRUN_PAGE, content: csvAsWikiPage(toCsv(rows)), reason: 'tracker-age dry run' };
    try {
      await reddit.createWikiPage(page);
    } catch {
      await reddit.updateWikiPage(page);
    }
    await reddit.updateWikiPageSettings({ subredditName: cfg.subredditName, page: DRYRUN_PAGE, listed: false, permLevel: 2 as WikiPagePermissionLevel });
    const count = (v: string) => rows.filter((r) => r.result.verdict === v).length;
    const text = `Checked ${rows.length}: ${count('young')} under 1 year, ${count('not-found')} not found, ${count('old')} old (index: ${source}). CSV on wiki/${DRYRUN_PAGE}.`;
    console.log(text);
    return c.json<UiResponse>({ showToast: { text, appearance: 'success' } });
  } catch (err) {
    console.error(`age-check-200 failed: ${errorText(err)}`);
    return c.json<UiResponse>({ showToast: { text: `Age check failed: ${errorText(err)}`, appearance: 'neutral' } });
  }
});

app.post('/internal/settings/validate-index-url', async (c) => {
  const req = await c.req.json<SettingsValidationRequest<string>>();
  const error = validateIndexUrl(req.value);
  return c.json<SettingsValidationResponse>(error ? { success: false, error } : { success: true });
});

serve({ fetch: app.fetch, createServer, port: getServerPort() });
