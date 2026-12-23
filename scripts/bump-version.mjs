// 公開前に実行する: node scripts/bump-version.mjs
// 1. sw.js の CACHE_VERSION を1つ上げる
// 2. index.html の import map に、すべての JS ファイルを「?v=版番号」つきで書き出す
// ブラウザや Service Worker のキャッシュに古いファイルが残っていても、
// 新しい版と古い版のファイルが混ざって動かなくなることを防ぐ。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function listJs(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listJs(path);
    return name.endsWith('.js') ? [relative(root, path).split(sep).join('/')] : [];
  });
}

const swPath = join(root, 'sw.js');
let sw = readFileSync(swPath, 'utf8');
const current = Number(sw.match(/CACHE_VERSION = 'gourmet-note-v(\d+)'/)[1]);
const next = process.argv.includes('--keep') ? current : current + 1;
sw = sw.replace(/CACHE_VERSION = 'gourmet-note-v\d+'/, `CACHE_VERSION = 'gourmet-note-v${next}'`);
writeFileSync(swPath, sw);

const files = listJs(join(root, 'js')).sort();
const imports = Object.fromEntries(files.map((f) => [`./${f}`, `./${f}?v=${next}`]));
const map = `<script type="importmap">\n${JSON.stringify({ imports }, null, 2)
  .split('\n')
  .map((line) => `      ${line}`)
  .join('\n')}\n    </script>`;

const indexPath = join(root, 'index.html');
let html = readFileSync(indexPath, 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, map);
html = html.replace(/<script type="module" src="js\/app\.js[^"]*"><\/script>/, `<script type="module" src="js/app.js?v=${next}"></script>`);
writeFileSync(indexPath, html);

console.log(`版番号 v${next}（JS ${files.length} ファイル）`);
