// Checks that everything links up:
//   - every relative import in the repo's JavaScript resolves, and every module in js/ is reached from js/main.js;
//   - every local src and href in index.html exists, and its modulepreload list is exactly main.js's module graph;
//   - every relative link and image in the repo's Markdown resolves.
// Run: npm run check:links
import path from 'node:path';
import { exists, filesUnder, read, report } from './site.mjs';

const problems = [];
const posix = path.posix;
const local = (url) => !/^([a-z]+:|#|\/\/)/i.test(url); // not http:, data:, mailto:, an anchor or protocol-relative
const strip = (url) => url.replace(/[?#].*$/, '');

/** Relative import specifiers of a module, resolved to repo paths. */
function importsOf(file) {
  const specs = [...read(file).matchAll(/\b(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => m[1]);
  return specs.map((spec) => posix.join(posix.dirname(file), spec));
}

const scripts = filesUnder('js', 'test', 'tools').filter((f) => /\.m?js$/.test(f));
for (const file of scripts) {
  for (const target of importsOf(file)) {
    if (!exists(target)) problems.push(`${file} imports ${target}, which does not exist`);
  }
}

const graph = new Set();
const visit = (file) => {
  if (graph.has(file) || !exists(file)) return;
  graph.add(file);
  importsOf(file).forEach(visit);
};
visit('js/main.js');
for (const file of filesUnder('js')) if (!graph.has(file)) problems.push(`${file} is not imported by anything`);

const html = read('index.html');
for (const [, url] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
  if (local(url) && !exists(strip(url))) problems.push(`index.html links to ${url}, which does not exist`);
}
const preloaded = new Set([...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]));
for (const file of graph) if (!preloaded.has(file)) problems.push(`index.html does not preload ${file}`);
for (const file of preloaded) {
  if (!graph.has(file)) problems.push(`index.html preloads ${file}, which js/main.js never imports`);
}

const markdown = filesUnder('.').filter((f) => f.endsWith('.md'));
for (const file of markdown) {
  const text = read(file)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, ''); // links in code are examples
  for (const [, url] of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
    const target = posix.join(posix.dirname(file), strip(url));
    if (local(url) && strip(url) && !exists(target)) problems.push(`${file} links to ${url}, which does not exist`);
  }
}

report(
  problems,
  `${scripts.length} scripts, ${graph.size} site modules, all preloaded; ${markdown.length} Markdown files; no broken links`,
);
