import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(fileURLToPath(new URL(name, root)), 'utf8');
const dist = name => read('web/dist/' + name);
const origin = 'https://contractorsprequal.com';
const index = JSON.parse(read('data/index.json'));
const states = Object.keys(index.states);
assert.equal(states.length, 51, 'Expected all states and DC');
const paths = states.map(code => '/state/' + code.toLowerCase() + '/');
const pages = ['/', '/about/', '/state/', ...paths];
const urls = pages.map(path => origin + path);
const locations = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.equal(dist('CNAME').trim(), new URL(origin).hostname);
assert.ok(dist('robots.txt').includes('Sitemap: ' + origin + '/sitemap-index.xml'));
assert.deepEqual(locations(dist('sitemap-index.xml')), [origin + '/sitemap-0.xml']);
assert.deepEqual(locations(dist('sitemap-0.xml')).sort(), urls.sort());
assert.deepEqual(JSON.parse(dist('search-index.json')).map(entry => entry.url).sort(), paths.sort());

// Rebuilding the site does not verify the source records.
const review = [];
for (const code of states) {
  const record = JSON.parse(read('data/' + code + '.json'));
  const info = index.states[code];
  assert.equal(info.name, record.stateName, code);
  assert.equal(info.qualificationStage, record.agencies[0].qualificationStage, code);
  assert.equal(info.hasPrequalification, info.qualificationStage === 'prequal', code);
  assert.ok(record.agencies[0].notes && record.agencies[0].sourceUrl.startsWith('https://'), code);
  const date = record.lastVerified || record.lastChecked;
  const age = (Date.now() - Date.parse(date)) / 86400000;
  assert.ok(Number.isFinite(age) && age >= 0, 'Invalid review date for ' + code);
  if (age >= 180) review.push(code);
}
if (review.length) {
  console.warn('::warning::Records last checked at least 180 days ago: ' + review.join(', '));
}

const titles = new Set();
const descriptions = new Set();
const links = html => [...html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)].map(m => m[1]);
const home = links(dist('index.html'));
const directory = links(dist('state/index.html'));
for (const state of paths) assert.ok(directory.includes(state), 'Missing agency link to ' + state);
for (const path of pages) {
  const html = dist(path.slice(1) + 'index.html');
  const url = origin + path;
  const tag = paths.includes(path) ? 'state:' + path.split('/')[2] : 'digest';
  assert.equal((html.match(/<form[^>]*data-wage-alert\b/g) || []).length, 1, url);
  assert.ok(html.includes('data-tag="' + tag + '"'), url);
  assert.ok(html.includes('https://davis-bacon-wage-subscribe.levi-7ff.workers.dev'), url);
  assert.ok(html.includes('https://davisbaconwages.com/toolkit/?utm_source=' + new URL(origin).hostname), url);
  if (paths.includes(path)) {
    const record = JSON.parse(read('data/' + tag.slice(-2).toUpperCase() + '.json'));
    const source = record.agencyUrl || record.agencies[0].sourceUrl;
    assert.ok(source && html.includes(source.replaceAll('&', '&amp;')), url);
    assert.ok(html.includes(record.lastVerified || record.lastChecked), url);
  }
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1, url);
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), url);
  assert.ok(html.includes('property="og:url" content="' + url + '"'), url);
  const tags = [...html.matchAll(/googletagmanager\.com\/gtag\/js\?id=(G-[A-Z0-9]+)/g)];
  assert.deepEqual(tags.map(match => match[1]), ['G-C4WBJVGYC5'], url);
  assert.ok(html.includes("gtag('config', 'G-C4WBJVGYC5')"), url);
  if (path === '/') {
    assert.ok(html.includes('name="msvalidate.01" content="4ECBC283C9FA90615E5231477E5A03E0"'), url);
    assert.ok(html.includes('name="google-site-verification" content="RIHXcyZpdPwm4fHCZU9hGhOetEXFad6aGcKQ727wH1Y"'), url);
  }
  assert.doesNotMatch(html, /noindex/i);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, url);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  const description = html.match(/name="description" content="([^"]+)"/)?.[1];
  assert.ok(title && !titles.has(title), 'Missing or duplicate title on ' + url);
  assert.ok(description && !descriptions.has(description), 'Missing or duplicate description on ' + url);
  titles.add(title);
  descriptions.add(description);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1] || 'null');
  assert.equal(schema?.['@type'], path === '/' ? 'WebSite' : 'BreadcrumbList', url);
  const hrefs = links(html);
  if (path !== '/') assert.ok(home.includes(path), 'No homepage link to ' + path);
  for (const href of hrefs) {
    const target = new URL(href, url);
    if (target.origin === origin) assert.ok(pages.includes(target.pathname), url + ' -> ' + href);
  }
  if (paths.includes(path)) {
    assert.ok(hrefs.includes('https://davisbaconwages.com' + path), url);
    assert.ok(hrefs.includes('https://apprenticeshipratios.com' + path), url);
  }
}
console.log('Verified ' + pages.length + ' pages, search links, metadata and sitemaps on ' + origin);
