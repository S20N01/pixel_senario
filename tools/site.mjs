// What the site is: the files GitHub Pages serves. Shared by the checks (check_*.mjs) and the deploy (stage_site.mjs).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The served files and folders. Everything else in the repo is tooling, art sources or docs. */
export const SERVED = ['index.html', 'css', 'js', 'assets', 'vendor'];

const SKIP = new Set(['.git', '.venv', 'node_modules', 'build', '_site']);
const toPosix = (p) => p.split(path.sep).join('/');

/** Every file under the given repo-relative paths, as sorted repo-relative paths with forward slashes. */
export function filesUnder(...rels) {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(ROOT, rel);
    if (statSync(abs).isFile()) return out.push(toPosix(rel));
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (!SKIP.has(entry.name)) walk(path.join(rel, entry.name));
    }
  };
  rels.forEach(walk);
  return out.sort();
}

export const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
export const bytes = (rel) => readFileSync(path.join(ROOT, rel));
export const exists = (rel) => existsSync(path.join(ROOT, rel));

/** Print the problems and fail, or print the summary. */
export function report(problems, summary) {
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    process.exit(1);
  }
  console.log(`✓ ${summary}`);
}
