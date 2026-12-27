import type { CheckResult, PostInput } from './types.js';

const COLUMNS = ['post_id', 'created_utc', 'author', 'title', 'verdict', 'tracker', 'first_added', 'matched_by', 'candidate'];

/** A leading quote makes a spreadsheet read the cell as text, never as a formula. */
const asText = (v: string): string => (/^[=+\-@\t\r\n]/.test(v) ? `'${v}` : v);

const quote = (v: string): string => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const cell = (v: string): string => quote(asText(v));

export function toCsv(rows: { post: PostInput; result: CheckResult }[]): string {
  const lines = [COLUMNS.join(',')];
  for (const { post, result } of rows) {
    lines.push(
      [
        post.id,
        new Date(post.createdAt * 1000).toISOString(),
        post.author,
        post.title,
        result.verdict,
        result.tracker?.id ?? '',
        result.tracker?.first_added ?? '',
        result.matchedBy,
        result.candidate,
      ]
        .map(cell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Wiki pages take markdown: a four-space indent shows the CSV as a code block. */
export const csvAsWikiPage = (csv: string): string => csv.replace(/^/gm, '    ');
