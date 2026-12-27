import { describe, expect, it } from 'vitest';

import { toCsv } from '../src/core/csv.js';
import type { CheckResult, PostInput } from '../src/core/types.js';

const titleCell = (title: string): string => {
  const post: PostInput = { id: 't3_x', title, body: '', url: '', author: 'u', createdAt: 1 };
  const result: CheckResult = { verdict: 'old', matchedBy: 'title', candidate: 'c' } as CheckResult;
  const row = toCsv([{ post, result }]).split('\n').slice(1).join('\n');
  return row.slice('t3_x,1970-01-01T00:00:01.000Z,u,'.length, row.lastIndexOf(',old,'));
};

describe('toCsv', () => {
  it.each([
    ['=1+1', "'=1+1"],
    ['+1', "'+1"],
    ['-1', "'-1"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\t=1', "'\t=1"],
    ['=HYPERLINK("https://example.com","x")', '"\'=HYPERLINK(""https://example.com"",""x"")"'],
  ])('writes %j as text, not a formula', (title, want) => {
    expect(titleCell(title)).toBe(want);
  });

  it.each([
    ['A tracker = open', 'A tracker = open'],
    ['One, two', '"One, two"'],
  ])('keeps %j unchanged apart from quoting', (title, want) => {
    expect(titleCell(title)).toBe(want);
  });
});
