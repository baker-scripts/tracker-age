import { describe, expect, it } from 'vitest';

import { buildMatcher, checkPost } from '../src/core/match.js';
import bundled from '../src/core/index.bundled.json' with { type: 'json' };
import type { PostInput, TrackerIndex } from '../src/core/types.js';

const matcher = buildMatcher(bundled as TrackerIndex);
const NOW = new Date('2026-12-08T12:00:00Z');

const post = (title: string, body = '', url = ''): PostInput => ({ id: 't3_x', title, body, url, author: 'u', createdAt: 1 });
const run = (title: string, body = '', url = '') => checkPost(post(title, body, url), matcher, NOW);

// Titles read from r/OpenSignups on 2026-12-08; first-add dates come from the bundled index.
describe('real r/OpenSignups titles', () => {
  const cases: [string, string, string, string?][] = [
    ['OnlyEncodes+ (OE) Open Application', 'old', 'onlyencodes-api', 'https://onlyencodes.cc/application'],
    ['RetroToon – Open signups + global freeleech until January 10!', 'young', 'retrotoon', 'https://retrotoon.world/signup.php'],
    ['CzTeam – General / 0day Private Tracker [Open Signup]', 'young', 'czteam-api'],
    ['SeedCore.net is opening registrations until November 30, 2026 (UTC)', 'young', 'seedcore-api'],
    ['PolishTorrent.top (PTT) Open Registration', 'old', 'polishtorrent'],
    ['Desitorrents signup by application', 'old', 'desitorrents-api'],
    ['Malayabits.cc Deepavali Open Signups', 'old', 'malayabits-api'],
    ['Retrotoon.world open for 4 days', 'young', 'retrotoon'],
    ['Lat-Team is open for applications', 'old', 'lat-team-api'],
    ['Speedapp.io ( former scenefz ) Signup Open!', 'old', 'SpeedApp'],
    ['[Romanian Tracker] CzTeam — Movies, TV Shows & 4K | Join Us', 'young', 'czteam-api'],
    ['[OpenSignup] SeedCore.net', 'young', 'seedcore-api'],
    ['BTSCHOOL Open for Signups', 'old', 'btschool'],
  ];
  for (const [title, verdict, id, url] of cases) {
    it(title, () => {
      const r = run(title, '', url ?? '');
      expect(r.verdict).toBe(verdict);
      expect(r.tracker?.id).toBe(id);
    });
  }

  it('ignores the weekly invite thread', () => {
    expect(run('Weekly Invite Thread - December 07, 2026').verdict).toBe('no-candidate');
  });
});

describe('matching rules', () => {
  it('matches a bare domain in the body', () => {
    const r = run('New tracker opening', 'Sign up at www.retrotoon.world/signup.php today');
    expect(r.matchedBy).toBe('domain');
    expect(r.tracker?.id).toBe('retrotoon');
  });

  it('prefers the link URL over the body', () => {
    const r = run('Open signups', 'see also speedapp.io', 'https://czteam.me/register');
    expect(r.matchedBy).toBe('url');
    expect(r.tracker?.id).toBe('czteam-api');
    expect(r.others).toContain('SpeedApp');
  });

  it('reports an unknown domain as not-found', () => {
    const r = run('Brand New Tracker open', 'join at https://brandnewtracker.example/register');
    expect(r.verdict).toBe('not-found');
    expect(r.candidate).toBe('brandnewtracker.example');
  });

  it('reports an unknown bracketed name as not-found', () => {
    expect(run('[ZzzNotATracker] open signups').verdict).toBe('not-found');
  });

  it('does not treat file names or reddit links as candidates', () => {
    expect(run('Open signups', 'screenshot.png https://i.redd.it/x.jpg and readme.md').verdict).toBe('no-candidate');
  });

  it('does not read a shared appspot.com host as a tracker', () => {
    const r = run('Open signups', 'form at https://some-form.appspot.com/join', 'https://some-form.appspot.com/join');
    expect(r.verdict).toBe('no-candidate');
    expect(r.tracker).toBeUndefined();
  });

  it('matches a tracker listed on its own appspot.com host', () => {
    const index = bundled as TrackerIndex;
    const kinozal = { ...index.trackers.find((t) => t.id === 'kinozal')!, domains: ['kinozal-tv.appspot.com'] };
    const own = buildMatcher({ ...index, trackers: [kinozal] });
    const r = checkPost(post('Open signups', '', 'https://kinozal-tv.appspot.com/signup.php'), own, NOW);
    expect(r.matchedBy).toBe('url');
    expect(r.tracker?.id).toBe('kinozal');
  });

  it('still matches Kinozal by its own domain next to an appspot.com link', () => {
    const r = run('Open signups', 'https://some-form.appspot.com/join and https://kinozal.tv/signup.php');
    expect(r.tracker?.id).toBe('kinozal');
  });

  it('reports an unknown linked tracker when the body only names an old one', () => {
    const body = 'A new home for speedapp.io users: https://brandnewtracker.example/register';
    for (const url of ['', 'https://brandnewtracker.example/register']) {
      const r = run('Brand New Tracker open', body, url);
      expect(r.verdict).toBe('not-found');
      expect(r.candidate).toBe('brandnewtracker.example');
      expect(r.tracker).toBeUndefined();
    }
  });

  it('keeps the old tracker when the post links it or its title names it', () => {
    const form = 'https://some-form.example/join';
    expect(run('Open signups', `${form} for https://speedapp.io/register`).tracker?.id).toBe('SpeedApp');
    expect(run('Speedapp.io signup open', `speedapp.io form: ${form}`).tracker?.id).toBe('SpeedApp');
    expect(run('BTSCHOOL Open for Signups', form).tracker?.id).toBe('btschool');
  });

  it('keeps the old tracker the body names when nothing unknown is linked', () => {
    expect(run('Open signups', 'speedapp.io is open, see https://i.imgur.com/x').verdict).toBe('old');
  });

  it('does not fuzzy match near names', () => {
    expect(run('Retrotun open signups').verdict).toBe('no-candidate');
  });

  it('treats exactly one year old as old', () => {
    const index: TrackerIndex = {
      version: 1,
      generated: '2026-12-08',
      trackers: [{ id: 'edge', name: 'Edge', first_added: '2025-12-08', source: 'jackett', domains: ['edge.example'] }],
    };
    expect(checkPost(post('x', 'edge.example'), buildMatcher(index), NOW).verdict).toBe('old');
    expect(checkPost(post('x', 'edge.example'), buildMatcher(index), new Date('2026-12-07T12:00:00Z')).verdict).toBe('young');
  });
});
