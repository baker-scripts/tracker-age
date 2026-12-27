import { bareDomains, normKey, registrable, urlDomains } from './domains.js';
import type { CheckResult, MatchedBy, PostInput, TrackerIndex, TrackerRecord } from './types.js';

export const MIN_KEY_LENGTH = 3;
const SKIP_DOMAINS = new Set(
  'reddit.com redd.it redditmedia.com redditstatic.com imgur.com github.com githubusercontent.com discord.gg discord.com youtube.com youtu.be google.com wikipedia.org twitter.com x.com t.me telegram.org telegra.ph pastebin.com gist.github.com appspot.com'.split(' '),
);

export interface Matcher {
  byDomain: Map<string, TrackerRecord>;
  byKey: Map<string, TrackerRecord>;
}

function keysOf(t: TrackerRecord): string[] {
  const keys = new Set<string>();
  for (const raw of [t.id, t.name]) {
    const k = normKey(raw.replace(/\((api|rss)\)/gi, ''));
    keys.add(k);
    keys.add(k.replace(/api$/, ''));
  }
  return [...keys].filter((k) => k.length >= MIN_KEY_LENGTH);
}

export function buildMatcher(index: TrackerIndex): Matcher {
  const byDomain = new Map<string, TrackerRecord>();
  const byKey = new Map<string, TrackerRecord>();
  const older = (a: TrackerRecord, b: TrackerRecord) => (a.first_added <= b.first_added ? a : b);
  for (const t of index.trackers) {
    for (const d of t.domains) byDomain.set(d, byDomain.has(d) ? older(byDomain.get(d)!, t) : t);
    for (const k of keysOf(t)) byKey.set(k, byKey.has(k) ? older(byKey.get(k)!, t) : t);
  }
  return { byDomain, byKey };
}

/** Bracketed token anywhere in the title, else the text before the first separator. */
export function titleTokens(title: string): { token: string; bracketed: boolean }[] {
  const out: { token: string; bracketed: boolean }[] = [];
  for (const m of title.matchAll(/[[(]([^\]\n)]{2,40})[\])]/g)) out.push({ token: m[1] ?? '', bracketed: true });
  const lead = title.replace(/^\s*[[(][^\])]*[\])]\s*/, '').split(/\s[-–—|:]\s|[:|]\s|\s{2,}/)[0] ?? '';
  const words = lead.split(/\s+/).filter(Boolean);
  for (let n = Math.min(words.length, 3); n >= 1; n--) out.push({ token: words.slice(0, n).join(' '), bracketed: false });
  return out;
}

export function checkPost(post: PostInput, matcher: Matcher, now: Date, minAgeDays = 365): CheckResult {
  const found: { by: MatchedBy; candidate: string; tracker?: TrackerRecord; bodyMention?: boolean }[] = [];
  const seen = new Set<string>();
  const add = (by: MatchedBy, candidate: string, tracker?: TrackerRecord, bodyMention = false) => {
    const key = `${by}:${candidate}`;
    if (!seen.has(key)) {
      seen.add(key);
      found.push({ by, candidate, bodyMention, ...(tracker ? { tracker } : {}) });
    }
  };

  // Anyone can host a form on appspot.com, so only a host the index lists counts.
  const skip = (d: string) => SKIP_DOMAINS.has(d) || (d.endsWith('.appspot.com') && !matcher.byDomain.has(d));

  const postUrlDomain = post.url ? urlDomains(post.url)[0] : undefined;
  if (postUrlDomain && !skip(postUrlDomain)) add('url', postUrlDomain, matcher.byDomain.get(postUrlDomain));
  for (const d of urlDomains(`${post.title}\n${post.body}`)) if (!skip(d)) add('domain', d, matcher.byDomain.get(d));
  const unknownLink = found.some((f) => !f.tracker);
  for (const d of bareDomains(post.title)) if (!skip(d)) add('domain', d, matcher.byDomain.get(d));
  for (const d of bareDomains(post.body)) if (!skip(d)) add('domain', d, matcher.byDomain.get(d), true);
  let titleCandidate = false;
  for (const { token, bracketed } of titleTokens(post.title)) {
    const key = normKey(token);
    if (key.length < MIN_KEY_LENGTH) continue;
    const tracker = matcher.byKey.get(key);
    if (tracker) add('title', token, tracker);
    else if (bracketed) {
      titleCandidate = true;
      add('title', token);
    }
  }

  // An unknown link outranks a known tracker that only the body text names.
  const hit = found.find((f) => f.tracker && !(unknownLink && f.bodyMention));
  if (hit?.tracker) {
    const cutoff = new Date(now.getTime() - minAgeDays * 86_400_000).toISOString().slice(0, 10);
    const others = [...new Set(found.filter((f) => f.tracker && f.tracker !== hit.tracker).map((f) => f.tracker!.id))];
    return {
      verdict: hit.tracker.first_added <= cutoff ? 'old' : 'young',
      matchedBy: hit.by,
      candidate: hit.candidate,
      tracker: hit.tracker,
      others,
    };
  }
  const miss = found.find((f) => f.by === 'url' || f.by === 'domain' || titleCandidate);
  if (miss) return { verdict: 'not-found', matchedBy: miss.by, candidate: miss.candidate, others: [] };
  return { verdict: 'no-candidate', matchedBy: 'none', candidate: '', others: [] };
}

export { registrable };
