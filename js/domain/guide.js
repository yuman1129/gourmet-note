// マスコットのせりふを決めるロジック。AIは使わず、記録した数字から条件で選ぶ。
// 体型や食べすぎを責める言い方はしない。
import { NUTRIENT_BY_KEY, formatAmount } from './nutrients.js';
import { BURDEN_LIMITS } from './burden.js';

/** ホームで、記録へのコメントのあとに順番に話す使い方のコツ */
export const HOME_TIPS = [
  { mood: 'normal', text: '栄養素のバーを押すと、はたらきと、多くとれる食べものがわかるよ。' },
  { mood: 'think', text: '冷蔵庫のあまりもので何が作れるか、いっしょに考えようか？', link: { href: '#/recipes?tab=cook', label: 'レシピを見る' } },
  { mood: 'normal', text: '買ったものを書いておくと、自炊1食の値段を計算できるよ。', link: { href: '#/shopping', label: '買い物を書く' } },
  { mood: 'normal', text: 'よく食べるものは「マイ料理」に登録すると、次から1回押すだけで記録できるよ。', link: { href: '#/dishes', label: 'マイ料理へ' } },
];

/** 画面ごとの案内（はじめて開いたときだけ出す） */
export const PAGE_HINTS = {
  log: { mood: 'happy', text: 'ここで食べたものを書いてね。「ラーメン、からあげ2個」みたいに、まとめて書いてもだいじょうぶ！' },
  analysis: { mood: 'think', text: '記録がたまるほど、くせが見えてくるよ。上のボタンで「栄養」「食費」「食事の時間」を切り替えてね。' },
  settings: { mood: 'normal', text: '年齢や体重を入れると、目標があなた用になるよ。使い方を聞きたくなったら、下の「使い方を聞く」を押してね。' },
  dishes: { mood: 'happy', text: 'いつものコンビニごはんや自炊の料理を、ここに登録しておけるよ。' },
  shopping: { mood: 'normal', text: '買ったものの量と値段を書いてね。自炊1食がいくらか、代わりに計算するよ。' },
  recipes: { mood: 'happy', text: '家にある食材を選んでね。作れる料理を探してくるよ！' },
};

/** 使い方ツアー */
export const TOUR = [
  { mood: 'happy', title: 'はじめまして！', text: (name) => `ぼくは${name}。食べたものを書くと、足りない栄養と、次に食べるといいものを教えるよ。` },
  { mood: 'normal', title: '1. 食べたものを書く', text: () => '下の「記録」から、名前で探すか、文章でまとめて書いてね。写真から料理を推測することもできるよ。' },
  { mood: 'think', title: '2. ホームでたしかめる', text: () => '「ホーム」に、今日の合計と、次の食事のおすすめが出るよ。明日の献立案も考えておくね。' },
  { mood: 'normal', title: '3. ときどきふり返る', text: () => '「分析」で、1週間や1か月の栄養、食費、食べた時間を見られるよ。' },
  { mood: 'happy', title: '準備はばっちり！', text: () => 'まずは、さっき食べたものを1つだけ書いてみよう。完ぺきじゃなくてだいじょうぶ！' },
];

function greeting(hour) {
  if (hour >= 4 && hour < 10) return 'おはよう！朝ごはんは食べた？食べたものを教えてね。';
  if (hour >= 10 && hour < 17) return 'こんにちは！今日はまだ何も書いていないよ。食べたものを教えてね。';
  if (hour >= 17 && hour < 23) return 'こんばんは！今日食べたもの、思い出せる分だけ書いておこう。';
  return '夜おそくまでおつかれさま。記録は明日でもだいじょうぶだよ。';
}

/**
 * ホームでのせりふを、大事な順に返す（最後に使い方のコツが続く）
 * @param {{isToday:boolean, hour:number, count:number, totals:object, targets:object, burden?:{sugar:number,caffeine:number,alcohol:number}, recommended?:{name:string, reason:{key:string}}}} ctx
 *   count: その日の記録の数 / recommended: おすすめの1品目（不足がなければ undefined）
 * @returns {{mood:string, text:string, link?:{href:string,label:string}}[]}
 */
export function homeLines({ isToday, hour, count, totals, targets, burden = {}, recommended }) {
  if (!isToday) {
    return [
      count > 0
        ? { mood: 'normal', text: `この日は ${count}品、合わせて ${Math.round(totals.energy).toLocaleString()}kcal の記録だよ。` }
        : { mood: 'think', text: 'この日の記録はまだないよ。思い出したら、あとからでも書けるよ。' },
    ];
  }
  if (count === 0) return [{ mood: 'happy', text: greeting(hour) }, ...HOME_TIPS];

  const lines = [];
  for (const key of ['alcohol', 'caffeine', 'sugar']) {
    if ((burden[key] ?? 0) >= BURDEN_LIMITS[key].limit) lines.push({ mood: 'worry', text: `${BURDEN_LIMITS[key].label}が、1日の目安まできたよ。次の飲みものは、水やお茶にしてみない？` });
  }
  if (totals.salt > targets.salt) lines.push({ mood: 'worry', text: '塩分が目標をこえたみたい。次は汁を残すか、うす味にすると楽になるよ。' });
  if (totals.energy > targets.energy * 1.1) lines.push({ mood: 'normal', text: '今日はしっかり食べたね。何日かの平均で見ればいいから、あせらなくてだいじょうぶ。' });

  if (recommended) {
    const { key } = recommended.reason;
    const rest = Math.max(0, targets[key] - (totals[key] ?? 0));
    lines.push({ mood: 'think', text: `${NUTRIENT_BY_KEY[key].label}が、あと${formatAmount(key, rest)}。次は「${recommended.name}」なんてどう？` });
  } else {
    lines.push({ mood: 'happy', text: 'ビタミンもミネラルも、目標の近くまでとれているよ。すごい！' });
  }
  return [...lines, ...HOME_TIPS];
}
