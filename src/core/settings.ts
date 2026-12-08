import { DEFAULT_INDEX_URL } from './report.js';
import type { AppConfig } from './types.js';

export type Validator = (value: unknown) => string | undefined;

export const validateIndexUrl: Validator = (value) => {
  try {
    const u = new URL(String(value ?? ''));
    return u.protocol === 'https:' && u.hostname === 'raw.githubusercontent.com'
      ? undefined
      : 'Use an https://raw.githubusercontent.com/ URL.';
  } catch {
    return 'Not a valid URL.';
  }
};

export function loadConfig(raw: Record<string, unknown>, subredditName: string): AppConfig {
  const url = typeof raw.indexUrl === 'string' && !validateIndexUrl(raw.indexUrl) ? raw.indexUrl : DEFAULT_INDEX_URL;
  return {
    subredditName,
    // Anything but an explicit false stays in dry-run.
    dryRun: raw.dryRun !== false,
    indexUrl: url,
    flairTemplateId: typeof raw.flairTemplateId === 'string' ? raw.flairTemplateId.trim() : '',
  };
}
