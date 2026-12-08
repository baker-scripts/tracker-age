export interface TrackerRecord {
  id: string;
  name: string;
  first_added: string;
  source: string;
  domains: string[];
}

export interface TrackerIndex {
  version: number;
  generated: string;
  trackers: TrackerRecord[];
}

export type Verdict = 'old' | 'young' | 'not-found' | 'no-candidate';
export type MatchedBy = 'url' | 'domain' | 'title' | 'none';

export interface PostInput {
  id: string;
  title: string;
  body: string;
  url: string;
  author: string;
  createdAt: number;
}

export interface CheckResult {
  verdict: Verdict;
  matchedBy: MatchedBy;
  candidate: string;
  tracker?: TrackerRecord;
  others: string[];
}

export interface AppConfig {
  subredditName: string;
  dryRun: boolean;
  indexUrl: string;
  flairTemplateId: string;
}
