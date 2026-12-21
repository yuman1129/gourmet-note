// 公開用のワークフローが、アプリに必要なファイルをすべて GitHub Pages に載せているか確認する
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
const copied = workflow.match(/cp -r (.+) _site\//)[1].split(/\s+/);

describe('pages.yml', () => {
  it('ルートの HTML ファイルをすべて公開する', () => {
    const htmlFiles = readdirSync(new URL('..', import.meta.url)).filter((f) => f.endsWith('.html'));
    for (const f of htmlFiles) expect(copied, f).toContain(f);
  });
});
