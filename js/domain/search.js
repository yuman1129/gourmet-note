// 食品検索。ひらがな・カタカナ・全角半角の違いを吸収して探す。

/** 検索用に文字列をそろえる（カタカナ→ひらがな、全角英数→半角、記号と空白を除く） */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・、。,.()（）［］\[\]＜＞<>「」]/g, '');
}

/**
 * 検索用の索引を作る。よく食べる食品（common）は別名でも引けて、上位に出る。
 * @param {{id:string,n:string}[]} foods 成分表の食品
 * @param {{id:string,name:string,aliases?:string[]}[]} common よく食べる食品
 */
export function buildIndex(foods, common) {
  const commonEntries = common.map((c) => ({
    type: 'common',
    item: c,
    keys: [c.name, ...(c.aliases ?? [])].map(normalize),
  }));
  const foodEntries = foods.map((f) => ({ type: 'food', item: f, keys: [normalize(f.n)] }));
  return { commonEntries, foodEntries };
}

function rank(keys, q) {
  let best = Infinity;
  for (const k of keys) {
    if (k === q) best = Math.min(best, 0);
    else if (k.startsWith(q)) best = Math.min(best, 1);
    else if (k.includes(q)) best = Math.min(best, 2);
  }
  return best;
}

/**
 * 検索する。スペース区切りの語はすべて含むものだけを返す（AND検索）。
 * @returns {{type:'common'|'food', item:object}[]}
 */
export function search(index, query, limit = 30) {
  const words = String(query ?? '')
    .split(/[\s\u3000]+/)
    .map(normalize)
    .filter(Boolean);
  if (words.length === 0) return [];

  const hits = [];
  const collect = (entries, base) => {
    for (const e of entries) {
      let score = 0;
      for (const w of words) {
        const r = rank(e.keys, w);
        if (r === Infinity) {
          score = Infinity;
          break;
        }
        score += r;
      }
      if (score !== Infinity) hits.push({ entry: e, score: base + score * 10 + e.keys[0].length / 1000 });
    }
  };
  collect(index.commonEntries, 0);
  collect(index.foodEntries, 100);
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map((h) => ({ type: h.entry.type, item: h.entry.item }));
}
