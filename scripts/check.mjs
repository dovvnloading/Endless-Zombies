// Static integrity checks for the dependency-free GitHub Pages release.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
let checks = 0;
const label = file => path.relative(root, file).split(path.sep).join('/');
const fail = message => failures.push(message);

function filesIn(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(file) : entry.isFile() ? [file] : [];
  });
}

function requireFile(relative) {
  checks++;
  const file = path.join(root, relative);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) fail(`Missing runtime file: ${relative}`);
  else if (relative !== '.nojekyll' && fs.statSync(file).size === 0) fail(`Empty runtime file: ${relative}`);
}

function checkReference(reference, source, kind = 'module') {
  checks++;
  if (!reference || reference.startsWith('#')) return;
  if (/^(?:data|blob):/i.test(reference)) {
    if (kind === 'module' || kind === 'script') fail(`${label(source)}: executable ${kind} must be a local file (${reference.slice(0, 60)})`);
    return;
  }
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference)) {
    fail(`${label(source)}: external runtime ${kind} is not allowed (${reference})`);
    return;
  }
  if (reference.startsWith('/')) {
    fail(`${label(source)}: root-absolute ${kind} breaks project Pages paths (${reference}); use a relative URL`);
    return;
  }
  if (kind === 'module' && !reference.startsWith('./') && !reference.startsWith('../')) {
    fail(`${label(source)}: unresolved bare module import (${reference})`);
    return;
  }
  let clean;
  try { clean = decodeURIComponent(reference.split(/[?#]/)[0]); }
  catch { fail(`${label(source)}: invalid encoded ${kind} URL (${reference})`); return; }
  const target = path.resolve(path.dirname(source), clean);
  if (!target.startsWith(root + path.sep)) {
    fail(`${label(source)}: ${kind} escapes the site directory (${reference})`);
    return;
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) fail(`${label(source)}: missing ${kind} ${reference}`);
}

for (const required of ['index.html', 'styles.css', 'src/main.js', 'src/renderer.js', 'src/world.js', 'src/actors.js', 'src/audio.js', 'src/simulation.js', 'vendor/three.module.js', 'vendor/THREE-LICENSE.txt', 'LICENSE', 'THIRD_PARTY_NOTICES.md', '.nojekyll']) requireFile(required);

const sources = filesIn(path.join(root, 'src')).filter(file => file.endsWith('.js'));
if (!sources.length) fail('No source modules found');
for (const source of sources) {
  checks++;
  const result = spawnSync(process.execPath, ['--check', source], { encoding: 'utf8' });
  if (result.error || result.status !== 0) fail(`${label(source)}: syntax check failed\n${result.stderr || result.error?.message || ''}`);
}

// All executable imports are relative. No import map, bundler, CDN or registry is needed at runtime.
for (const source of [...sources, ...filesIn(path.join(root, 'vendor')).filter(file => file.endsWith('.js'))]) {
  const content = fs.readFileSync(source, 'utf8');
  const patterns = [
    /^\s*(?:import|export)\s+(?:[^;'"\n]|\n)*?\bfrom\s*['"]([^'"]+)['"]/gm,
    /^\s*import\s*['"]([^'"]+)['"]/gm,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) for (const match of content.matchAll(pattern)) checkReference(match[1], source);
  for (const match of content.matchAll(/new\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) checkReference(match[1], source, 'asset');
}

const htmlPath = path.join(root, 'index.html');
if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  for (const tag of html.matchAll(/<(script|link|img|source|video|audio|iframe)\b[^>]*>/gi)) {
    const attributes = Object.fromEntries([...tag[0].matchAll(/([\w-]+)\s*=\s*(['"])(.*?)\2/g)].map(match => [match[1].toLowerCase(), match[3]]));
    const type = tag[1].toLowerCase();
    if (attributes.src) checkReference(attributes.src, htmlPath, type === 'script' ? 'script' : 'asset');
    if (type === 'link' && attributes.href && /(?:stylesheet|icon|manifest|modulepreload|preload|prefetch)/i.test(attributes.rel || '')) checkReference(attributes.href, htmlPath, 'asset');
    if (attributes.poster) checkReference(attributes.poster, htmlPath, 'asset');
    if (attributes.srcset) for (const candidate of attributes.srcset.split(',')) checkReference(candidate.trim().split(/\s+/)[0], htmlPath, 'asset');
  }
}

const styles = [path.join(root, 'styles.css'), ...filesIn(path.join(root, 'assets')).filter(file => file.endsWith('.css'))].filter(file => fs.existsSync(file));
for (const cssFile of styles) {
  const css = fs.readFileSync(cssFile, 'utf8');
  for (const match of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) checkReference(match[2], cssFile, 'asset');
  for (const match of css.matchAll(/@import\s*['"]([^'"]+)['"]/g)) checkReference(match[1], cssFile, 'asset');
}

if (failures.length) {
  console.error(`Static validation failed (${failures.length} issue${failures.length === 1 ? '' : 's'}):\n${failures.map(message => `- ${message}`).join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`Static validation passed: ${sources.length} source modules, ${checks} integrity checks. All runtime imports and referenced assets are local.`);
}
