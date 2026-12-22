// Service Worker のキャッシュ一覧に、アプリの JS がすべて入っているか確認する
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const listJs = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `${dir}/${f}`);

describe('sw.js', () => {
  it('js/ 以下のすべてのファイルをキャッシュ対象にしている', () => {
    for (const file of ['js/app.js', ...listJs('js/ai'), ...listJs('js/db'), ...listJs('js/domain'), ...listJs('js/ui')]) {
      expect(sw, file).toContain(`'${file}'`);
    }
  });

  it('index.html の import map が、すべての JS を sw.js と同じ版番号で読み込む', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const version = sw.match(/CACHE_VERSION = 'gourmet-note-v(\d+)'/)[1];
    const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
    for (const file of ['js/app.js', ...listJs('js/ai'), ...listJs('js/db'), ...listJs('js/domain'), ...listJs('js/ui')]) {
      expect(map[`./${file}`], file).toBe(`./${file}?v=${version}`);
    }
    expect(html).toContain(`src="js/app.js?v=${version}"`);
  });
});
