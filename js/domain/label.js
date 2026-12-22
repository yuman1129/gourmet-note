// 栄養成分表示（パッケージの表）を写真から読み取った文字から、数値を取り出す。
// OCR の文字は崩れやすいので、表記ゆれと読み間違いを吸収してから探す。

/** OCR でよくある読み間違いを直し、数字を探しやすい形にそろえる */
export function normalizeLabelText(text) {
  let s = String(text ?? '').normalize('NFKC');
  // 日本語の OCR は文字の間に空白が入りやすい（「た ん ぱく 質」）ので詰める
  s = s.replace(/([^\x00-\x7F])[ \t]+(?=[^\x00-\x7F])/g, '$1');
  // 数字の間の空白（「5 2 0」）と、数字の後の空白（「520 kcal」）を詰める
  s = s.replace(/(\d)[ \t]+(?=[\d.,])/g, '$1').replace(/(\d[.,・･])[ \t]+(?=\d)/g, '$1').replace(/(\d)[ \t]+(?=(kcal|kca1|Kcal|g|9|mg|ｇ))/g, '$1');
  // 小数点の読み間違い（「15,2」「15・2」）
  s = s.replace(/(\d)[,・･](\d)/g, '$1.$2');
  // 数字に挟まれた O / o / l / I を 0 / 1 に
  s = s.replace(/(\d)[Oo](?=\d|\.|g|k)/g, (_, d) => `${d}0`).replace(/(\d)[lI|](?=\d|\.)/g, (_, d) => `${d}1`);
  // 「脂質 Og」のように 0 が英字の O に読まれたもの
  s = s.replace(/(^|[^A-Za-z\d.])[Oo](?=\s*m?g(?![a-z]))/g, '$10');
  // 行の終わりで切れた「食塩相／当量」「炭水／化物」などをつなぐ
  s = s.replace(/食塩相?\s*\n\s*(相?当量)/g, '食塩$1').replace(/炭水\s*\n\s*化物/g, '炭水化物').replace(/たんぱ\s*\n\s*く質/g, 'たんぱく質');
  // 単位の読み間違い
  s = s.replace(/kca[1lI|]/gi, 'kcal').replace(/Kcal/g, 'kcal');
  return s;
}

// 項目名の表記ゆれ。OCR で1文字落ちても見つかるように短めの形も入れる。
const PATTERNS = {
  energy: ['エネルギー', 'エネルギ', '熱量', 'カロリー', 'ネルギー'],
  protein: ['たんぱく質', 'たんぱく', 'タンパク質', 'タンパク', '蛋白質', 'んぱく質', 'ぱく質'],
  fat: ['脂質', '脂肪'],
  carbs: ['炭水化物', '水化物'],
  sugar: ['糖質'],
  fiber: ['食物繊維', '物繊維'],
  salt: ['食塩相当量', '食塩相当', '塩相当量', '食塩'],
  sodium: ['ナトリウム', 'トリウム'],
};

const NUMBER = '(\\d+(?:\\.\\d+)?)';

/** 項目名のあとに続く最初の数値（と単位）を探す */
function findValue(text, names, unitPattern = '') {
  for (const name of names) {
    const re = new RegExp(`${name}[^\\d\\n]{0,12}?${NUMBER}\\s*${unitPattern}`);
    const m = text.match(re);
    if (m) return { value: Number(m[1]), unit: m[2] ?? null };
  }
  return null;
}

/**
 * 栄養成分表示の文字から数値を取り出す
 * @returns {{values: Record<string, number>, found: string[], per: string|null, notes: string[]}}
 */
export function parseNutritionLabel(rawText) {
  const text = normalizeLabelText(rawText);
  const values = {};
  const notes = [];

  const energy = findValue(text, PATTERNS.energy);
  if (energy) values.energy = energy.value;
  for (const key of ['protein', 'fat', 'carbs', 'sugar', 'fiber', 'salt']) {
    const v = findValue(text, PATTERNS[key]);
    if (v) values[key] = v.value;
  }

  // 炭水化物の代わりに「糖質」「食物繊維」が書かれている表示
  if (values.carbs === undefined && values.sugar !== undefined) {
    values.carbs = round1(values.sugar + (values.fiber ?? 0));
    notes.push('炭水化物は「糖質＋食物繊維」で計算しました');
  }

  // 食塩相当量がなく、ナトリウムだけのときは換算する（食塩相当量 = ナトリウム × 2.54）
  if (values.salt === undefined) {
    const na = findValue(text, PATTERNS.sodium, '(mg|g)?');
    if (na) {
      const grams = na.unit === 'g' ? na.value : na.value / 1000;
      values.salt = round1(grams * 2.54);
      notes.push('食塩相当量はナトリウムから換算しました');
    }
  }

  // ありえない値は、読み間違いとして捨てる（1食で 5000kcal、食塩 50g など）
  const LIMITS = { energy: 5000, protein: 300, fat: 300, carbs: 600, sugar: 600, fiber: 100, salt: 40 };
  for (const [key, max] of Object.entries(LIMITS)) {
    if (values[key] !== undefined && !(values[key] >= 0 && values[key] <= max)) delete values[key];
  }

  // 小数点の読み落とし（11.3 → 113）: エネルギーより明らかに多い栄養素は、10で割ると合うなら直す
  // たんぱく質・炭水化物は 1g = 4kcal、脂質は 1g = 9kcal
  if (values.energy > 0) {
    for (const [key, kcal] of [['protein', 4], ['fat', 9], ['carbs', 4]]) {
      const v = values[key];
      if (v !== undefined && v * kcal > values.energy * 1.3 && (v / 10) * kcal <= values.energy * 1.3) {
        values[key] = round1(v / 10);
        notes.push(`${{ protein: 'たんぱく質', fat: '脂質', carbs: '炭水化物' }[key]}は小数点を読み落としたようなので ${values[key]}g に直しました`);
      }
    }
  }

  // 「1食(350g)当たり」「100g当たり」などの基準
  const perMatch = text.match(/(1\s*[食個本袋枚杯包箱パック][^\n当]{0,14}|\d+\s*(?:g|ml|mL)\s*)(?:当たり|当り|あたり)/);
  const per = perMatch ? perMatch[0].replace(/\s+/g, '') : null;
  if (per && /^\d+(g|ml|mL)/.test(per) && !/^1[食個本袋枚杯包箱]/.test(per)) notes.push(`表示は「${per}」の値です。食べた量に合わせて直してください`);

  const found = ['energy', 'protein', 'fat', 'carbs', 'salt'].filter((k) => values[k] !== undefined);
  return { values, found, per, notes };
}

const round1 = (x) => Math.round(x * 10) / 10;
