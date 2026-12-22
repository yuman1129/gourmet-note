// Gemini に頼む3つの仕事: 料理の写真から推測 / レシートの読み取り / 栄養成分表示の読み取り
import { askGemini, splitTall } from './gemini.js';

const S = (type, extra = {}) => ({ type, ...extra });

/** 料理の写真から、料理名と、1人分の食べ物ごとの量を推測する */
export async function guessMeal(image) {
  const schema = S('OBJECT', {
    properties: {
      is_food: S('BOOLEAN'),
      dish_name: S('STRING', { description: '料理全体の名前（例: 唐揚げ定食）' }),
      confidence: S('STRING', { enum: ['high', 'medium', 'low'] }),
      items: S('ARRAY', {
        items: S('OBJECT', {
          properties: {
            name: S('STRING', { description: '日本で一般的な料理名・食品名（例: ごはん、鶏の唐揚げ、キャベツの千切り、みそ汁）' }),
            grams: S('NUMBER', { description: '写っている量の推定（g）。飲み物は mL' }),
          },
          required: ['name', 'grams'],
        }),
      }),
      note: S('STRING', { description: '推測が難しい点など、ひとこと（日本語）' }),
    },
    required: ['is_food', 'dish_name', 'confidence', 'items'],
  });
  const prompt = [
    'あなたは日本の管理栄養士です。この写真の食事を、栄養計算のために分析してください。',
    '- 料理全体の名前（dish_name）と、写っている食べ物を1品ずつ（items）に分けてください。定食やセットはごはん・主菜・副菜・汁物に分けます。',
    '- name は、日本食品標準成分表や一般的なメニューで探しやすい、短い日本語の名前にしてください（例: 「鶏の唐揚げ」ではなく「唐揚げ」、「キャベツの千切り」ではなく「キャベツ」）。商品名やブランド名は使わないでください。',
    '- grams は写っている量（1人分）を食器の大きさから推定したグラム数です。ごはん茶碗1杯は約150g が目安です。',
    '- 食べ物が写っていない場合は is_food を false にしてください。',
  ].join('\n');
  const { result, model } = await askGemini({ prompt, image, schema });
  return { ...result, items: (result.items ?? []).filter((i) => i.name && i.grams > 0), model };
}

/** レシートの写真から、買ったものの一覧を読み取る */
export async function readReceipt(image) {
  const schema = S('OBJECT', {
    properties: {
      is_receipt: S('BOOLEAN'),
      shop: S('STRING', { description: 'お店の名前（例: イオン）。わからなければ空' }),
      date: S('STRING', { description: '買った日 YYYY-MM-DD。わからなければ空' }),
      total: S('INTEGER', { description: 'レシートの合計金額（税込）' }),
      items: S('ARRAY', {
        items: S('OBJECT', {
          properties: {
            original: S('STRING', { description: 'レシートに書かれている商品名' }),
            name: S('STRING', { description: '一般的な食材名（例: 鶏むね肉、牛乳、キャベツ、お米）' }),
            is_food: S('BOOLEAN', { description: '食べ物・飲み物なら true。洗剤やレジ袋などは false' }),
            count: S('INTEGER'),
            price: S('INTEGER', { description: 'その行の金額（個数分の合計・値引き後）' }),
            grams: S('NUMBER', { description: '1個の内容量（g または mL）。商品名から分かるときだけ。分からなければ 0' }),
          },
          required: ['original', 'name', 'is_food', 'count', 'price'],
        }),
      }),
    },
    required: ['is_receipt', 'items'],
  });
  const prompt = [
    'この日本のスーパー・コンビニのレシートを読み取り、買った商品を1行ずつ items に入れてください。',
    '- 値引き・割引の行は、直前の商品の price から引いてください（値引きだけの行は作らない）。',
    '- 小計・合計・お預り・お釣り・ポイント・消費税の行は items に入れないでください。',
    '- 「×2」「2個」などがあれば count に入れ、price は個数分の合計にしてください。',
    '- name は食材として分かりやすい短い日本語にしてください（例: 「国産若鶏ムネ」→「鶏むね肉」）。',
    '- grams は「500ml」「300g」「5kg（→5000）」のように商品名に書いてあるときだけ入れてください。',
    '- レシートでなければ is_receipt を false にしてください。',
  ];
  // 長いレシートは上から順に分けて送る（1枚あたりの文字が大きくなり、読み間違いが減る）
  const pieces = await splitTall(image);
  if (pieces.length > 1) prompt.push(`- 長いレシートなので、上から順に${pieces.length}枚の写真に分けています。写真の境目は少し重ねてあるので、重なった部分に写っている同じ行は1回だけ数えてください。`);
  const { result, model } = await askGemini({ prompt: prompt.join('\n'), images: pieces, schema });
  return { ...result, items: (result.items ?? []).filter((i) => i.price != null), model };
}

/**
 * 栄養成分表示の写真から数値を読む（ペットボトルの曲がった面も、AIなら読みやすい）
 * 「100mlあたり」の表示は、内容量が分かれば1本あたりに直す
 */
export async function readLabel(image) {
  const schema = S('OBJECT', {
    properties: {
      found: S('BOOLEAN'),
      per_text: S('STRING', { description: '表示の単位（例: 1本(500ml)当たり、100g当たり）' }),
      per_amount: S('NUMBER', { description: '表示の単位の量（g または mL）。1食・1本などで量が書かれていなければ 0' }),
      package_amount: S('NUMBER', { description: '商品1個の内容量（g または mL）。分からなければ 0' }),
      energy: S('NUMBER'),
      protein: S('NUMBER'),
      fat: S('NUMBER'),
      carbs: S('NUMBER', { description: '炭水化物。糖質と食物繊維だけが書かれていれば、その合計' }),
      salt: S('NUMBER', { description: '食塩相当量（g）。ナトリウム（mg）だけなら ×2.54÷1000 で換算' }),
    },
    required: ['found', 'per_text', 'energy', 'protein', 'fat', 'carbs', 'salt'],
  });
  const prompt = [
    'この写真の「栄養成分表示」を読み取ってください。容器が曲がっていて文字がゆがんでいても、表の数値を正確に読んでください。',
    '- エネルギー(kcal)、たんぱく質(g)、脂質(g)、炭水化物(g)、食塩相当量(g) を数値で入れてください。',
    '- 表示の単位（「100ml当たり」「1本当たり」など）を per_text に、その量を per_amount に入れてください。',
    '- 内容量（例: 500ml）が写っていれば package_amount に入れてください。',
    '- 栄養成分表示が写っていなければ found を false にしてください。',
  ].join('\n');
  const { result, model } = await askGemini({ prompt, image, schema });
  return { ...toPackage(result), model };
}

/** 「100mlあたり」の値を、内容量から1個あたりに直す */
export function toPackage(label) {
  const keys = ['energy', 'protein', 'fat', 'carbs', 'salt'];
  const per = Number(label.per_amount) || 0;
  const pack = Number(label.package_amount) || 0;
  const factor = per > 0 && pack > 0 && Math.abs(pack - per) > 0.5 ? pack / per : 1;
  const values = Object.fromEntries(keys.map((k) => [k, Math.round((Number(label[k]) || 0) * factor * 10) / 10]));
  values.energy = Math.round(values.energy);
  return { ...label, values, factor };
}

/**
 * レシートの各行の金額を、合計（税込）に合わせて割り振る
 * 外税のレシートでは、商品の金額の合計より合計金額が大きくなるため
 */
export function fitToTotal(items, total) {
  const sum = items.reduce((s, i) => s + (i.price || 0), 0);
  if (!(total > 0) || sum <= 0 || total <= sum) return items;
  const ratio = total / sum;
  let left = total;
  return items.map((it, idx) => {
    const price = idx === items.length - 1 ? left : Math.round(it.price * ratio);
    left -= price;
    return { ...it, price };
  });
}

const GOAL_TEXT = { health: '健康的な食事', muscle: '筋トレ中でたんぱく質を多めにしたい', diet: 'やせたいのでエネルギー控えめ・たんぱく質しっかり', women: '鉄・カルシウムを多めにとりたい' };

/** 買った食材で作れる料理を、AIに3つ考えてもらう */
export async function suggestRecipes(foodNames, { goal = 'health', household = 'single', budget = null } = {}) {
  const schema = S('OBJECT', {
    properties: {
      recipes: S('ARRAY', {
        items: S('OBJECT', {
          properties: {
            name: S('STRING'),
            minutes: S('INTEGER', { description: '調理時間（分）' }),
            kcal: S('NUMBER', { description: '1人分のエネルギーの目安' }),
            ingredients: S('ARRAY', { items: S('OBJECT', { properties: { name: S('STRING'), amount: S('STRING', { description: '例: 100g、1個、大さじ1' }) }, required: ['name', 'amount'] }) }),
            steps: S('ARRAY', { items: S('STRING') }),
            point: S('STRING', { description: '栄養や節約のポイントをひとこと' }),
          },
          required: ['name', 'ingredients', 'steps'],
        }),
      }),
    },
    required: ['recipes'],
  });
  const prompt = [
    'あなたは日本の家庭料理にくわしい管理栄養士です。',
    `冷蔵庫にある食材：${foodNames.join('、')}`,
    `条件：${GOAL_TEXT[goal] ?? GOAL_TEXT.health}。${household === 'single' ? '一人暮らしで、手軽に作れるもの。' : '家族で食べるもの。'}${budget ? `1食の予算は約${budget}円。` : ''}`,
    '- この食材をなるべく使う料理を3つ考えてください。調味料（塩・しょうゆ・みそ・砂糖・油など）は家にあるものとしてかまいません。',
    '- 材料は1人分、手順は3〜5行の短い日本語にしてください。',
    '- 変わった組み合わせは避け、日本の家庭でよく作る料理にしてください。',
  ].join('\n');
  const { result, model } = await askGemini({ prompt, schema });
  return { recipes: (result.recipes ?? []).slice(0, 3), model };
}

/**
 * 商品名（モンスター、レッドブル など）から、市販品の候補と1個あたりの栄養の目安を出してもらう
 * 結果はマイ料理に保存するので、同じ商品で何度もAIを呼ばなくてすむ
 */
export async function lookupProduct(query) {
  const schema = S('OBJECT', {
    properties: {
      products: S('ARRAY', {
        items: S('OBJECT', {
          properties: {
            name: S('STRING', { description: '商品名と味・種類（例: モンスターエナジー、モンスター ウルトラ）' }),
            maker: S('STRING', { description: 'メーカー名' }),
            size: S('STRING', { description: '容量の表示（例: 355ml缶、1袋60g）' }),
            amount: S('NUMBER', { description: '1個の内容量（g または mL）' }),
            is_drink: S('BOOLEAN'),
            energy: S('NUMBER', { description: '1個あたりのエネルギー（kcal）' }),
            protein: S('NUMBER', { description: '1個あたり（g）' }),
            fat: S('NUMBER', { description: '1個あたり（g）' }),
            carbs: S('NUMBER', { description: '1個あたりの炭水化物（g）' }),
            salt: S('NUMBER', { description: '1個あたりの食塩相当量（g）' }),
            caffeine: S('NUMBER', { description: '1個あたりのカフェイン（mg）。含まなければ 0' }),
            alcohol: S('NUMBER', { description: '1個あたりの純アルコール（g）。含まなければ 0' }),
            sweet: S('BOOLEAN', { description: '砂糖入りの甘い飲み物・お菓子なら true' }),
            price: S('INTEGER', { description: '日本での一般的な価格（円・税込）。分からなければ 0' }),
            confidence: S('STRING', { enum: ['high', 'medium', 'low'], description: '栄養の値にどれだけ自信があるか' }),
          },
          required: ['name', 'amount', 'is_drink', 'energy', 'protein', 'fat', 'carbs', 'salt', 'confidence'],
        }),
      }),
    },
    required: ['products'],
  });
  const prompt = [
    'あなたは日本の食品にくわしい管理栄養士です。',
    `「${query}」に当てはまる、日本で売られている市販品（飲み物・お菓子・コンビニ商品・冷凍食品など）を、よく売れているものから最大5つ挙げてください。`,
    '- 同じブランドで味や種類が違うもの（例: モンスターの緑・ウルトラ・パイプラインパンチ）は別々に挙げてください。容量違いは代表的な1つにしてください。',
    '- 栄養の値は、商品の栄養成分表示をもとにした「1個（1本・1袋）あたり」の値にしてください。100mlあたりの表示なら内容量で換算してください。',
    '- 正確な値を知らないときは、似た商品から推定し、confidence を low にしてください。',
    '- 当てはまる市販品が思いつかないときは、products を空にしてください。',
  ].join('\n');
  const { result, model } = await askGemini({ prompt, schema });
  const products = (result.products ?? []).filter((p) => p.name && p.amount > 0 && p.energy >= 0).slice(0, 5);
  return { products, model };
}

/** AIの商品候補を、マイ料理として保存できる形に直す */
export function productToDish(p, id) {
  const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
  const caffeine = Math.round(Number(p.caffeine) || 0);
  const alcohol = r1(p.alcohol);
  const size = p.size ? `（${p.size}）` : '';
  return {
    id,
    name: `${p.name}${size}`,
    source: 'self',
    ai: true,
    role: p.is_drink ? 'drink' : 'set',
    aliases: [p.maker].filter(Boolean),
    note: `AI（Gemini）が出した目安です。${p.maker ? `メーカー：${p.maker}。` : ''}正確な値は商品の栄養成分表示で確認してください。`,
    servings: 1,
    nutrition: { energy: Math.round(Number(p.energy) || 0), protein: r1(p.protein), fat: r1(p.fat), carbs: r1(p.carbs), salt: r1(p.salt) },
    ...(p.is_drink ? { volumeMl: Math.round(p.amount) } : {}),
    ...(caffeine || alcohol ? { extras: { ...(caffeine ? { caffeine } : {}), ...(alcohol ? { alcohol } : {}) } } : {}),
    ...(p.sweet ? { sweet: true } : {}),
    ...(p.price > 0 ? { price: Math.round(p.price) } : {}),
    updatedAt: Date.now(),
  };
}

/**
 * チェーン店（外食）のメニューを、1食分の値段とカロリーの目安つきで出す（例: 山岡家、すき家、サイゼリヤ）
 * @param {string} shop お店の名前
 * @param {string} [menu] 料理名（空ならそのお店の定番メニュー）
 */
export async function lookupChainMenu(shop, menu = '') {
  const schema = S('OBJECT', {
    properties: {
      shop: S('STRING', { description: 'お店の正式な名前（例: ラーメン山岡家、すき家）。チェーン店として知らなければ空' }),
      items: S('ARRAY', {
        items: S('OBJECT', {
          properties: {
            name: S('STRING', { description: 'メニュー名とサイズ（例: 醤油ラーメン、牛丼 並盛）' }),
            energy: S('NUMBER', { description: '1食分のエネルギー（kcal）' }),
            protein: S('NUMBER', { description: '1食分（g）' }),
            fat: S('NUMBER', { description: '1食分（g）' }),
            carbs: S('NUMBER', { description: '1食分の炭水化物（g）' }),
            salt: S('NUMBER', { description: '1食分の食塩相当量（g）' }),
            price: S('INTEGER', { description: '1食分の店内価格（円・税込）。分からなければ 0' }),
            confidence: S('STRING', { enum: ['high', 'medium', 'low'], description: '値にどれだけ自信があるか' }),
          },
          required: ['name', 'energy', 'protein', 'fat', 'carbs', 'salt', 'price', 'confidence'],
        }),
      }),
    },
    required: ['shop', 'items'],
  });
  const q = String(menu ?? '').trim();
  const prompt = [
    'あなたは日本の外食チェーンにくわしい管理栄養士です。',
    q ? `日本のチェーン店「${shop}」の「${q}」に当てはまるメニューを、よく頼まれるものから最大6つ挙げてください。` : `日本のチェーン店「${shop}」の定番メニューを、よく頼まれるものから8つ挙げてください。`,
    '- 値はすべて「1食分（1人前・1杯・1個）」です。お店が公表している栄養成分と価格をもとにしてください。',
    '- サイズ違い（並・大盛りなど）は、よく頼まれる1つにしてください。',
    '- 正確な値を知らないときは、似た料理から推定し、confidence を low にしてください。',
    '- そのお店を知らないとき、または当てはまるメニューがないときは、items を空にしてください。',
  ].join('\n');
  const { result, model } = await askGemini({ prompt, schema });
  const items = (result.items ?? []).filter((p) => p.name && p.energy > 0).slice(0, 8);
  return { shop: result.shop || shop, items, model };
}

/** チェーン店のメニューを、マイ料理（外食）として保存できる形に直す */
export function chainToDish(shop, p, id) {
  const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
  return {
    id,
    name: p.name,
    source: 'self',
    ai: true,
    role: 'set',
    shop,
    eatOut: true,
    aliases: [shop],
    note: `AI（Gemini）が出した${shop}の目安です。正確な値はお店の栄養成分表で確認してください。`,
    servings: 1,
    nutrition: { energy: Math.round(Number(p.energy) || 0), protein: r1(p.protein), fat: r1(p.fat), carbs: r1(p.carbs), salt: r1(p.salt) },
    ...(p.price > 0 ? { price: Math.round(p.price) } : {}),
    updatedAt: Date.now(),
  };
}

/** 1週間の記録から、食生活のアドバイスを1回で作ってもらう */
export async function weeklyAdvice(summary) {
  const schema = S('OBJECT', {
    properties: {
      headline: S('STRING', { description: '1週間のまとめをひとこと（30字以内）' }),
      good: S('ARRAY', { items: S('STRING'), description: 'よかった点（1〜2個）' }),
      improve: S('ARRAY', {
        items: S('OBJECT', {
          properties: { point: S('STRING', { description: '直すとよいこと' }), how: S('STRING', { description: 'コンビニや自炊で今日からできる具体的な方法' }) },
          required: ['point', 'how'],
        }),
        description: '改善点（2〜3個）',
      }),
    },
    required: ['headline', 'good', 'improve'],
  });
  const prompt = [
    'あなたは日本の管理栄養士です。一人暮らしの利用者の1週間の食事記録の集計を見て、やさしい日本語でアドバイスしてください。',
    '- 数字の羅列ではなく、食べ物の例を出して具体的に。医療的な診断はしないでください。',
    '- 記録した日が少ないときは、記録した日だけの傾向として話してください。',
    '',
    JSON.stringify(summary),
  ].join('\n');
  const { result, model } = await askGemini({ prompt, schema });
  return { ...result, model };
}

const PER100 = S('OBJECT', {
  description: 'この材料の100gあたりの栄養（日本食品標準成分表の値に近いもの）',
  properties: { energy: S('NUMBER'), protein: S('NUMBER'), fat: S('NUMBER'), carbs: S('NUMBER'), salt: S('NUMBER') },
  required: ['energy', 'protein', 'fat', 'carbs', 'salt'],
});

/**
 * 料理の写真か料理名から、料理名・材料（1人前の量と100gあたりの栄養）を推定する
 * 料理名だけわかって栄養がわからないとき（例：ハンバーグ）にも使う
 * @param {{image?:Blob, name?:string}} input
 */
export async function estimateDish({ image, name }) {
  const schema = S('OBJECT', {
    properties: {
      is_food: S('BOOLEAN'),
      dish_name: S('STRING', { description: '料理名（例：ハンバーグ）' }),
      ingredients: S('ARRAY', {
        items: S('OBJECT', {
          properties: {
            name: S('STRING', { description: '材料名（成分表で探しやすい短い名前。例：合いびき肉、玉ねぎ、パン粉、サラダ油、ケチャップ）' }),
            grams: S('NUMBER', { description: '1人前に使う量（g）' }),
            seasoning: S('BOOLEAN', { description: '調味料・油なら true' }),
            per100: PER100,
          },
          required: ['name', 'grams', 'seasoning', 'per100'],
        }),
      }),
      note: S('STRING', { description: '推定のポイントをひとこと' }),
    },
    required: ['is_food', 'dish_name', 'ingredients'],
  });
  const prompt = [
    'あなたは日本の管理栄養士です。栄養計算のために、料理の材料と量を推定してください。',
    image ? '- 写真に写っている料理（1人前）を見て、料理名と材料を推定してください。' : `- 料理「${name}」の、日本の家庭で一般的な作り方の1人前の材料を挙げてください。`,
    '- 材料は主な食材と調味料・油を分けて、ひとつずつ挙げてください（8つくらいまで）。',
    '- per100 は、その材料の100gあたりの値です（日本食品標準成分表に近い値）。調理前の重さで考えてください。',
    '- 食べ物でなければ is_food を false にしてください。',
  ].join('\n');
  const { result, model } = await askGemini({ prompt, image, schema });
  const ingredients = (result.ingredients ?? []).filter((i) => i.name && i.grams > 0 && i.per100);
  return { ...result, ingredients, model };
}

/** 成分表にない材料の、100gあたりの栄養の目安 */
export async function estimateIngredient(name) {
  const schema = S('OBJECT', { properties: { found: S('BOOLEAN'), per100: PER100 }, required: ['found', 'per100'] });
  const prompt = [
    'あなたは日本の管理栄養士です。',
    `食材「${name}」の100gあたりのエネルギー(kcal)・たんぱく質(g)・脂質(g)・炭水化物(g)・食塩相当量(g)を、日本食品標準成分表や一般的な商品の表示に近い値で答えてください。`,
    '- 食材として思い当たらないときは found を false にしてください。',
  ].join('\n');
  const { result } = await askGemini({ prompt, schema });
  return result;
}
