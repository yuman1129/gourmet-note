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
 * 成分表の正式名称を読みやすくする。
 * 「＜畜肉類＞ ぶた [大型種肉] ロース 脂身つき 生」→「ぶた 大型種肉 ロース 脂身つき 生」
 */
export function displayName(name) {
  return String(name)
    .replace(/＜[^＞]*＞\s*/g, '')
    .replace(/^（[^）]*）\s*/, '')
    .replace(/\[([^\]]*)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 検索用の索引を作る。よく食べる食品（common）・料理（dishes: マイ料理と外食メニュー）は
 * 別名でも引けて、成分表の食品より上位に出る。
 * @param {{id:string,n:string}[]} foods 成分表の食品
 * @param {{id:string,name:string,aliases?:string[]}[]} common よく食べる食品
 * @param {{id:string,name:string,aliases?:string[]}[]} dishes マイ料理・外食メニュー
 */
export function buildIndex(foods, common, dishes = []) {
  const named = (type) => (c) => ({ type, item: c, keys: [c.name, ...(c.aliases ?? [])].map(normalize) });
  const commonEntries = [...dishes.map(named('dish')), ...common.map(named('common'))];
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
 * @returns {{type:'common'|'dish'|'food', item:object}[]}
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
      // 同じ一致度なら、料理（外食・マイ料理）→ よく食べる食品 → 名前が短いもの の順
      const typeBias = e.type === 'dish' ? 0 : 1;
      if (score !== Infinity) hits.push({ entry: e, score: base + score * 10 + typeBias + e.keys[0].length / 1000 });
    }
  };
  collect(index.commonEntries, 0);
  collect(index.foodEntries, 100);
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map((h) => ({ type: h.entry.type, item: h.entry.item }));
}
