import { describe, expect, it } from 'vitest';

import { bareDomains, registrable, urlDomains } from '../src/core/domains.js';

describe('two-part domain endings', () => {
  it.each(['net.br', 'org.pl', 'edu.cn', 'kiev.ua', 'hopto.org', 'bounceme.net', 'us.kg', 'myds.me', 'spdns.eu'])('keeps the site label before %s', (suffix) => {
    expect(registrable(`www.tracker.${suffix}`)).toBe(`tracker.${suffix}`);
    expect(urlDomains(`https://www.tracker.${suffix}/signup`)).toEqual([`tracker.${suffix}`]);
    expect(bareDomains(`join at www.tracker.${suffix} today`)).toEqual([`tracker.${suffix}`]);
  });

  it.each([
    ['www.example.org', 'example.org'],
    ['a.b.example.com', 'example.com'],
    ['www.example.co.uk', 'example.co.uk'],
    ['www.example.com.br', 'example.com.br'],
    ['www.example.pl', 'example.pl'],
    ['www.example.ua', 'example.ua'],
    ['www.kiev.com', 'kiev.com'],
  ])('resolves the ordinary domain %s as before', (host, domain) => {
    expect(registrable(host)).toBe(domain);
  });
});

describe('shared proxy hosts', () => {
  it.each([
    'appspot.com', 'abcproxy.org', 'ind-unblock.xyz', 'mrunblock.bond', 'ninjaproxy1.com', 'nocensor.cloud', 'proxyninja.net',
    'proxyninja.org', 'proxyportal.fun', 'proxyportal.pw', 'root.yt', 'torrentbay.st', 'torrentsbay.org', 'uk-unblock.pro',
    'uk-unblock.xyz', 'unblocked.bar', 'unblocked.monster', 'unblocked.rest', 'unblockit.download', 'unblockninja.com',
  ])('maps a link on %s to the full host', (suffix) => {
    expect(urlDomains(`https://tracker.${suffix}/signup`)).toEqual([`tracker.${suffix}`]);
  });
});

describe('look-alike endings', () => {
  it.each(['net.br.com', 'org.pl.org', 'edu.cn.net', 'kiev.ua.io'])('does not treat %s as a two-part ending', (name) => {
    const suffix = name.split('.').slice(-2).join('.');
    expect(registrable(`www.tracker.${name}`)).not.toBe(`tracker.${name}`);
    expect(registrable(`www.tracker.${name}`)).toBe(suffix);
  });
});
