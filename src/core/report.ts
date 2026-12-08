import type { AppConfig, CheckResult, PostInput } from './types.js';

export const DEFAULT_INDEX_URL = 'https://raw.githubusercontent.com/baker-scripts/tracker-age-index/main/index.json';

export function reportReason(r: CheckResult): string | null {
  if (r.verdict === 'young' && r.tracker) {
    return `Tracker definition first added ${r.tracker.first_added} (<1 year)`;
  }
  if (r.verdict === 'not-found') return 'not in Jackett/Prowlarr';
  return null;
}

export function modNoteText(r: CheckResult): string {
  const reason = reportReason(r) ?? r.verdict;
  const via = `${r.matchedBy}: ${r.candidate}`.slice(0, 60);
  const text = `tracker-age: ${reason} [${via}]`;
  return text.length <= 250 ? text : text.slice(0, 249);
}

/** What the live and dry-run modes do to Reddit; one implementation per mode. */
export interface ActionPort {
  report(postId: string, reason: string): Promise<void>;
  flair(postId: string, subredditName: string, templateId: string): Promise<void>;
  modNote(subredditName: string, user: string, postId: string, note: string): Promise<void>;
}

export async function applyVerdict(port: ActionPort, cfg: AppConfig, post: PostInput, r: CheckResult): Promise<string> {
  const reason = reportReason(r);
  if (!reason) return 'none';
  const note = modNoteText(r);
  if (cfg.dryRun) {
    await port.modNote(cfg.subredditName, post.author, post.id, `[dry run] ${note}`);
    return 'dry-run note';
  }
  await port.report(post.id, reason);
  if (cfg.flairTemplateId) await port.flair(post.id, cfg.subredditName, cfg.flairTemplateId);
  await port.modNote(cfg.subredditName, post.author, post.id, note);
  return 'reported';
}
