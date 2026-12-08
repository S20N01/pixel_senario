// Stages the site for GitHub Pages in _site/, with everything the page loads under a versioned folder:
//
//   _site/index.html         the page, with <base href="v/<hash>/">: every relative URL it has resolves in there
//   _site/v/<hash>/…         css/, js/, assets/ and vendor/, as in the repo
//   _site/assets/share.jpg   the link-preview image, also at the stable address og:image names
//
// Why: Pages serves every file with a 10-minute cache lifetime and the site has no build step to fingerprint names.
// Without versions, a reload after a deploy can pair the new page with scripts and styles still cached from the old
// one. <hash> is a digest of the versioned files, so changed files always come from new URLs.
// Only the current version is published. A browser holding the previous page in its cache also holds the files that
// page loaded, fetched with it, so it keeps working until they expire together.
//
// Run: npm run stage, then try it with: python3 -m http.server -d _site
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, SERVED, bytes, filesUnder, read } from './site.mjs';

const OUT = path.join(ROOT, '_site');
const STABLE = ['assets/share.jpg'];

const versioned = filesUnder(...SERVED).filter((file) => file !== 'index.html');
const digest = createHash('sha256');
for (const file of versioned) digest.update(`${file}\0`).update(bytes(file));
const version = digest.digest('hex').slice(0, 10);

const html = read('index.html');
if (/<base\b/i.test(html)) throw new Error('index.html already has a <base>; staging adds its own');
const charset = html.match(/^([ \t]*)<meta charset="[^"]*"\s*\/?>\n/im);
if (!charset) throw new Error('index.html has no <meta charset> line, which the <base> follows');
const page = html.replace(charset[0], `${charset[0]}${charset[1]}<base href="v/${version}/" />\n`);

const copy = (from, to) => {
  mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  cpSync(path.join(ROOT, from), path.join(OUT, to));
};
rmSync(OUT, { recursive: true, force: true });
for (const file of versioned) copy(file, `v/${version}/${file}`);
for (const file of STABLE) copy(file, file);
writeFileSync(path.join(OUT, 'index.html'), page);
console.log(`✓ staged ${versioned.length} files under _site/v/${version}/`);
