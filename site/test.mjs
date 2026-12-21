import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import vm from 'node:vm';

const dist = new URL('dist/', import.meta.url);
const files = await readdir(dist, { recursive: true });
const pages = Object.fromEntries(await Promise.all(
  files.filter((f) => f.endsWith('.html')).map(async (f) => [f, await readFile(new URL(f, dist), 'utf8')]),
));

test('every page in the spec exists', () => {
  for (const p of ['index', 'installed', 'connect', 'not-installed', 'privacy', 'terms', 'support', 'security', '404'])
    assert.ok(pages[`${p}.html`], p);
});

test('every internal link and file resolves', () => {
  for (const [name, html] of Object.entries(pages)) {
    for (const [, target] of html.matchAll(/(?:href|src)="([/#][^"]*)"/g)) {
      const [path, hash] = target.split('#');
      const file = path === '' ? name : path === '/' ? 'index.html' : /\.\w+$/.test(path) ? path.slice(1) : `${path.slice(1)}.html`;
      assert.ok(files.includes(file), `${name} links to ${target}`);
      if (hash) assert.ok(pages[file].includes(`id="${hash}"`), `${name} links to ${target}`);
    }
  }
});

test('nothing loads from another site, and nothing is inline', () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.doesNotMatch(html, /<(?:script|img|iframe|link)[^>]*(?:src|href)="(?:https?:)?\/\//, name);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|<style|\sstyle="|\son\w+="/, name);
  }
});

test('home page is under 200 KB before fonts', async () => {
  const parts = ['index.html', 'style.css', 'demo.js', 'certificate.js', 'dave.svg', 'favicon.svg'];
  const sizes = await Promise.all(parts.map(async (f) => (await stat(new URL(f, dist))).size));
  assert.ok(sizes.reduce((a, b) => a + b) < 200_000);
});

test('the certificate filter blocks the obvious and leaves names alone', async () => {
  const source = await readFile(new URL('certificate.js', dist), 'utf8');
  const start = source.indexOf('const BLOCKED');
  const end = source.indexOf('const sign');
  const allowed = vm.runInNewContext(`${source.slice(start, end)}; allowed`);
  for (const bad of ['shit', 'Sh1t', 's h i t', 's.h.i.t', 'F*** fucking', 'b!tch', 'a55hole']) assert.equal(allowed(bad), false, bad);
  for (const fine of ['Linda', 'Dave Kowalski', 'the Scunthorpe office', 'Dick', 'Cassandra', 'assessing risk', 'a 3 4 5 plan', 'José'])
    assert.equal(allowed(fine), true, fine);
});
