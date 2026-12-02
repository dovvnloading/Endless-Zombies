// Stage the static game with a shared revision on every local runtime URL.
// Uses Node built-ins only; source files remain unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptFile = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(scriptFile), '..');

export function versionUrl(value, revision) {
  if (!value || /^(?:[a-z][a-z\d+.-]*:|\/|#|\?)/i.test(value)) return value;
  const hashAt = value.indexOf('#');
  const hash = hashAt < 0 ? '' : value.slice(hashAt);
  const beforeHash = hashAt < 0 ? value : value.slice(0, hashAt);
  const queryAt = beforeHash.indexOf('?');
  const pathname = queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt);
  if (!pathname || pathname.endsWith('/')) return value;
  const params = new URLSearchParams(queryAt < 0 ? '' : beforeHash.slice(queryAt + 1));
  params.set('v', revision);
  return `${pathname}?${params.toString()}${hash}`;
}

export function rewriteModule(source, revision) {
  const replace = (_, prefix, quote, specifier) => `${prefix}${quote}${versionUrl(specifier, revision)}${quote}`;
  return source
    .replace(/(^\s*(?:import|export)\s+[^;'"\n]*(?:\n[^;'"\n]*)*?\bfrom\s*)(['"])(\.\.?\/[^'"]+)\2/gm, replace)
    .replace(/(^\s*import\s*)(['"])(\.\.?\/[^'"]+)\2/gm, replace)
    .replace(/(\bimport\s*\(\s*)(['"])(\.\.?\/[^'"]+)\2/g, replace);
}

export function rewriteCss(source, revision) {
  return source
    .replace(/url\(\s*(?:(['"])(.*?)\1|([^'"\s][^)]*?))\s*\)/gs, (whole, quote, quoted, plain) => {
      const value = quoted ?? plain;
      const next = versionUrl(value.trim(), revision);
      return next === value.trim() ? whole : `url(${quote || ''}${next}${quote || ''})`;
    })
    .replace(/(@import\s*)(['"])([^'"]+)\2/g, (_, prefix, quote, value) => `${prefix}${quote}${versionUrl(value, revision)}${quote}`);
}

export function rewriteHtml(source, revision) {
  const versioned = source.replace(/\b(src|href)\s*=\s*(['"])(.*?)\2/g, (_, name, quote, value) => `${name}=${quote}${versionUrl(value, revision)}${quote}`);
  const clean = versioned.replace(/<meta\s+name=['"]build-revision['"][^>]*>\s*/gi, '');
  return clean.replace(/<\/head>/i, `<meta name="build-revision" content="${revision}"></head>`);
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : [];
  });
}

export function buildSite({ sourceRoot = projectRoot, destination, revision = process.env.GITHUB_SHA || 'local' } = {}) {
  sourceRoot = path.resolve(sourceRoot);
  destination = path.resolve(destination || path.join(sourceRoot, '_site'));
  if (destination === sourceRoot || sourceRoot.startsWith(destination + path.sep)) throw new Error('The staging destination must not contain the source directory.');
  const version = String(revision || 'local').replace(/[^a-z\d_-]/gi, '').slice(0, 12) || 'local';
  const required = ['index.html', 'styles.css', 'favicon.svg', 'LICENSE', 'THIRD_PARTY_NOTICES.md', '.nojekyll', 'src', 'vendor'];
  for (const item of required) if (!fs.existsSync(path.join(sourceRoot, item))) throw new Error(`Cannot stage missing runtime path: ${item}`);
  fs.rmSync(destination, { recursive: true, force: true });
  fs.mkdirSync(destination, { recursive: true });
  for (const item of [...required, 'assets', 'icon.svg', 'favicon.ico', 'manifest.webmanifest']) {
    const from = path.join(sourceRoot, item);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(destination, item), { recursive: true, dereference: true });
  }
  const files = walk(destination);
  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    const transform = extension === '.js' || extension === '.mjs' ? rewriteModule : extension === '.css' ? rewriteCss : extension === '.html' ? rewriteHtml : null;
    if (transform) fs.writeFileSync(file, transform(fs.readFileSync(file, 'utf8'), version));
  }
  return { revision: version, destination, files: files.length, bytes: files.reduce((sum, file) => sum + fs.statSync(file).size, 0) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptFile) {
  const result = buildSite();
  console.log(`Staged ${result.files} files (${(result.bytes / 1048576).toFixed(2)} MiB) in _site with revision ${result.revision}.`);
}
