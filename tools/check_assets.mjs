// Checks that the site and its assets are wired together, and that a first visit stays light:
//   - every assets/ path written in the page, its CSS and JS, or the READMEs exists, as does every file a JSON in
//     assets/ names (layers.json names each layer's plate and mask);
//   - every file in assets/ is used by the site;
//   - the first load stays under BUDGET bytes on the wire.
// Run: npm run check:assets
import { gzipSync } from 'node:zlib';
import { SERVED, bytes, exists, filesUnder, read, report } from './site.mjs';

const BUDGET = 2_000_000; // bytes, the design's target for a first visit
const LINK_PREVIEW_ONLY = new Set(['assets/share.jpg']); // fetched by link previews (og:image), never by the page
const COMPRESSED = /\.(html|css|js|json|md)$/; // GitHub Pages gzips text; images go as they are

const problems = [];
const assets = filesUnder('assets');
const site = ['index.html', ...filesUnder('css', 'js')];
const docs = ['README.md', 'tools/README.md'];

/** File names (like "mask0.webp") anywhere in a parsed JSON value. */
function fileNamesIn(value) {
  if (typeof value === 'string') return /^[\w.-]+\.(webp|png|jpg|json)$/.test(value) ? [value] : [];
  if (value && typeof value === 'object') return Object.values(value).flatMap(fileNamesIn);
  return [];
}

const named = new Map(); // asset path -> the first file that names it
const usedBySite = new Set();
const note = (asset, where) => {
  if (!named.has(asset)) named.set(asset, where);
  if (!docs.includes(where)) usedBySite.add(asset);
};
for (const file of [...site, ...docs]) {
  for (const [asset] of read(file).matchAll(/assets\/[\w.-]+\.\w+/g)) note(asset, file);
}
for (const json of assets.filter((a) => a.endsWith('.json'))) {
  for (const file of fileNamesIn(JSON.parse(read(json)))) note(`assets/${file}`, json);
}

for (const [asset, where] of named) if (!exists(asset)) problems.push(`${where} names ${asset}, which does not exist`);
for (const asset of assets) if (!usedBySite.has(asset)) problems.push(`${asset} is not used by the site`);

// Every served file except the link-preview image: an upper bound on what a first visit downloads.
let wire = 0;
for (const file of filesUnder(...SERVED)) {
  if (LINK_PREVIEW_ONLY.has(file)) continue;
  const raw = bytes(file);
  wire += COMPRESSED.test(file) ? gzipSync(raw).length : raw.length;
}
const mb = (n) => (n / 1e6).toFixed(2) + ' MB';
if (wire > BUDGET) problems.push(`first load is ${mb(wire)}, over the ${mb(BUDGET)} budget`);

report(problems, `${assets.length} assets, all present and used; first load ${mb(wire)} of ${mb(BUDGET)}`);
