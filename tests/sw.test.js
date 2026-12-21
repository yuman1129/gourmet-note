// Service Worker のキャッシュ一覧に、アプリの JS がすべて入っているか確認する
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const listJs = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `${dir}/${f}`);

describe('sw.js', () => {
  it('js/ 以下のすべてのファイルをキャッシュ対象にしている', () => {
    for (const file of ['js/app.js', ...listJs('js/db'), ...listJs('js/domain'), ...listJs('js/ui')]) {
      expect(sw, file).toContain(`'${file}'`);
    }
  });
});
