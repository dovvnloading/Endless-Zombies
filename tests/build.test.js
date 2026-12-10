import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, versionUrl } from '../scripts/build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('staged release versions the complete module graph and local assets without changing source or data URLs', () => {
  const temporary = path.join(root, 'test-results');
  fs.mkdirSync(temporary, { recursive: true });
  const fixture = fs.mkdtempSync(path.join(temporary, 'build-'));
  const dataUrl = 'data:image/svg+xml,%3Csvg%3Eurl(%23noise)%3C/svg%3E';
  const originals = {
    'index.html': '<html><head><link href="./styles.css" rel="stylesheet"><link href="./favicon.ico" rel="icon"><link href="./assets/ui/relay-seal.png" rel="apple-touch-icon"></head><body><a href="./">Home</a><a href="https://github.com/example/game">Source</a><script type="module" src="./src/main.js"></script></body></html>',
    'styles.css': `@font-face{src:url('./assets/font.woff')}body{background:url("${dataUrl}")}a{background:url(https://example.com/image.png)}`,
    'favicon.ico': 'Icon fixture',
    'assets/ui/relay-seal.png': 'Touch icon fixture',
    'LICENSE': 'Fixture license',
    'THIRD_PARTY_NOTICES.md': 'Fixture notices',
    '.nojekyll': '',
    'src/main.js': "const engine = import('../vendor/three.module.js');\nconst renderer = import('./renderer.js');\n",
    'src/renderer.js': "import * as THREE from '../vendor/three.module.js';\nimport './effects.js';\nexport { value } from './math.js';\n",
    'src/effects.js': "import * as THREE from '../vendor/three.module.js';\n",
    'src/math.js': 'export const value = 1;\n',
    'src/asset-url.js': 'export const revisions = /* asset revisions */ {};\n',
    'src/texture.js': "export const icon = new URL('../assets/ui/relay-seal.png', import.meta.url);\n",
    'vendor/three.module.js': 'export const REVISION = "fixture";\n',
    'assets/font.woff': 'font fixture',
    'notes.txt': 'This is not a runtime file.',
  };
  try {
    for (const [name, contents] of Object.entries(originals)) {
      const file = path.join(fixture, name);fs.mkdirSync(path.dirname(file), { recursive: true });fs.writeFileSync(file, contents);
    }
    const built = buildSite({ sourceRoot: fixture, revision: 'abcdef1234567890abcdef1234567890abcdef1234' });
    assert.equal(built.revision, 'abcdef123456');
    const read = name => fs.readFileSync(path.join(built.destination, name), 'utf8');
    const html = read('index.html');
    assert.match(html, /src="\.\/src\/main\.js\?v=[a-f\d]{12}"/);
    assert.match(html, /href="\.\/styles\.css\?v=[a-f\d]{12}"/);
    assert.match(html, /href="\.\/favicon\.ico\?v=[a-f\d]{12}"/);
    const iconRevision = html.match(/relay-seal\.png\?v=([a-f\d]{12})/)[1];
    assert.ok(read('src/texture.js').includes(`relay-seal.png?v=${iconRevision}`));
    assert.ok(read('src/asset-url.js').includes(`"ui/relay-seal.png":"${iconRevision}"`));
    assert.equal(read('favicon.ico'), originals['favicon.ico']);
    assert.equal(read('assets/ui/relay-seal.png'), originals['assets/ui/relay-seal.png']);
    assert.match(html, /name="build-revision" content="abcdef123456"/);
    assert.ok(html.includes('href="./"'));
    assert.ok(html.includes('href="https://github.com/example/game"'));
    assert.match(read('styles.css'), /url\('\.\/assets\/font\.woff\?v=[a-f\d]{12}'\)/);
    assert.ok(read('styles.css').includes(dataUrl), 'inline SVG data must remain byte-for-byte intact');
    assert.ok(read('styles.css').includes('url(https://example.com/image.png)'));
    const vendorUrls = new Set();
    for (const name of ['src/main.js', 'src/renderer.js', 'src/effects.js']) {
      const code = read(name);
      for (const match of code.matchAll(/['"]((?:\.\/|\.\.\/)[^'"]+)['"]/g)) {
        const url = new URL(match[1], `https://example.com/game/${name}`);
        assert.match(url.searchParams.get('v') ?? '', /^[a-f\d]{12}$/, `${name} has an unversioned module`);
        const relative = url.pathname.replace('/game/', '');
        assert.ok(fs.existsSync(path.join(built.destination, relative)), `${name} points to a missing staged module`);
        if (url.pathname.endsWith('/vendor/three.module.js')) vendorUrls.add(url.href);
      }
    }
    assert.equal(vendorUrls.size, 1, 'all Three.js callers must resolve to one shared module URL');
    assert.ok(!fs.existsSync(path.join(built.destination, 'notes.txt')));
    for (const [name, contents] of Object.entries(originals)) assert.equal(fs.readFileSync(path.join(fixture, name), 'utf8'), contents, `${name} source changed`);
    const mainUrl = () => read('index.html').match(/src="(\.\/src\/main\.js\?v=[a-f\d]{12})"/)[1];
    const firstMain = mainUrl(), firstEffects = read('src/effects.js');
    const local = buildSite({ sourceRoot: fixture, revision: '' });
    assert.equal(local.revision, 'local');
    assert.equal(mainUrl(), firstMain, 'a new release ID alone keeps the same runtime cache keys');
    fs.writeFileSync(path.join(fixture, 'src/math.js'), 'export const value = 2;\n');
    buildSite({ sourceRoot: fixture, revision: 'another-release' });
    assert.notEqual(mainUrl(), firstMain, 'a transitive module edit changes its entry point URL');
    assert.equal(read('src/effects.js'), firstEffects, 'unrelated modules keep their dependency URLs');
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('versioning replaces stale revisions while preserving other query parameters and fragments', () => {
  assert.equal(versionUrl('./texture.png?quality=high&v=old#layer', 'new'), './texture.png?quality=high&v=new#layer');
  assert.equal(versionUrl('../', 'new'), '../');
  assert.equal(versionUrl('#controls', 'new'), '#controls');
  assert.equal(versionUrl('data:image/png;base64,AAAA', 'new'), 'data:image/png;base64,AAAA');
  assert.equal(versionUrl('https://example.com/model.js', 'new'), 'https://example.com/model.js');
});


test('the complete production release stages the director, HUD and versioned dependencies together', () => {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'dead-signal-release-'));
  try {
    const destination=path.join(temporary,'site');
    const built=buildSite({sourceRoot:root,destination,revision:'director-release'});
    assert.ok(built.files>40);
    const read=name=>fs.readFileSync(path.join(destination,name),'utf8');
    const html=read('index.html'),main=read('src/main.js'),simulation=read('src/simulation.js');
    assert.match(html,/id="horde-status"/);
    assert.match(html,/id="horde-announcer"[^>]*role="status"[^>]*aria-live="polite"/);
    assert.match(html,/src="\.\/src\/main\.js\?v=[a-f\d]{12}"/);
    assert.match(main,/from ['"]\.\/horde-hud\.js\?v=[a-f\d]{12}['"]/);
    assert.match(simulation,/from ['"]\.\/wave-director\.js\?v=[a-f\d]{12}['"]/);
    assert.match(simulation,/from ['"]\.\/infected-perception\.js\?v=[a-f\d]{12}['"]/);
    assert.match(read('src/infected-perception.js'),/export class InfectedPerception/);
    assert.match(read('src/wave-director.js'),/export class HordeDirector/);
    assert.match(read('src/wave-director.js'),/from ['"]\.\/horde-tactics\.js\?v=[a-f\d]{12}['"]/);
    assert.match(read('src/horde-tactics.js'),/export class HordeTactics/);
    assert.match(html,/id="warden-status"/);
    assert.match(html,/id="musicVolume"/);
    assert.match(read('src/encounter-audio.js'),/from ['"]\.\/music-director\.js\?v=[a-f\d]{12}['"]/);
    assert.match(read('src/music-director.js'),/export class ScriptedScore/);
    assert.match(read('src/horde-hud.js'),/export function hordeHud/);
    assert.match(read('styles.css'),/\.visually-hidden\s*\{/);
    assert.equal(read('src/horde-tactics.js'),fs.readFileSync(path.join(root,'src/horde-tactics.js'),'utf8'));
    assert.ok(fs.statSync(path.join(destination,'assets/ui/relay-seal.png')).size>0);
  } finally {
    fs.rmSync(temporary,{recursive:true,force:true});
  }
});
