const MULTI_PART_SUFFIXES = new Set(
  'co.uk org.uk ac.uk me.uk com.au net.au org.au co.nz co.jp ne.jp or.jp com.br com.mx com.ar com.tr co.za co.in co.il com.cn com.hk com.sg com.tw net.br org.pl edu.cn kiev.ua hopto.org bounceme.net us.kg myds.me spdns.eu appspot.com abcproxy.org ind-unblock.xyz mrunblock.bond ninjaproxy1.com nocensor.cloud proxyninja.net proxyninja.org proxyportal.fun proxyportal.pw root.yt torrentbay.st torrentsbay.org uk-unblock.pro uk-unblock.xyz unblocked.bar unblocked.monster unblocked.rest unblockit.download unblockninja.com'.split(' '),
);

export const normKey = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function registrable(host: string): string {
  const h = host.toLowerCase().replace(/^\.+|\.+$/g, '').split(':')[0] ?? '';
  if (/^[\d.]+$/.test(h)) return h;
  const labels = h.split('.');
  if (labels.length <= 2) return h;
  if (MULTI_PART_SUFFIXES.has(labels.slice(-2).join('.'))) return labels.slice(-3).join('.');
  return labels.slice(-2).join('.');
}

const FILE_TLDS = new Set('txt png jpg jpeg gif webp md json mp4 mkv avi pdf zip rar torrent html htm js css py exe iso nfo srt'.split(' '));
const URL_RE = /https?:\/\/[^\s<>()[\]"'`]+/gi;
const BARE_RE = /(?<![\w@/.-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24})(?![\w-])/gi;

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Registrable domains of every URL in the text, in order of appearance. */
export function urlDomains(text: string): string[] {
  const out: string[] = [];
  for (const m of text.match(URL_RE) ?? []) {
    const host = hostOf(m);
    if (host) out.push(registrable(host));
  }
  return out;
}

/** Registrable domains written without a scheme (example.org, www.example.org/path). */
export function bareDomains(text: string): string[] {
  const noUrls = text.replace(URL_RE, ' ');
  const out: string[] = [];
  for (const m of noUrls.matchAll(BARE_RE)) {
    const host = m[1] ?? '';
    if (!FILE_TLDS.has(host.split('.').pop() ?? '')) out.push(registrable(host));
  }
  return out;
}
