import { describe, expect, it } from 'vitest';
import { parseVersion } from '../js/ui/update.js';

describe('parseVersion', () => {
  it('sw.js から版番号を取り出す', () => {
    expect(parseVersion("const CACHE_VERSION = 'gourmet-note-v35';\n")).toBe(35);
  });
  it('見つからないときは 0', () => {
    expect(parseVersion('<html>404</html>')).toBe(0);
    expect(parseVersion(undefined)).toBe(0);
  });
});
