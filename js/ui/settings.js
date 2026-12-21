// マイページ: プロフィール、目標値の根拠、マイ料理、バックアップ、データの出典
import { store } from '../db/store.js';
import { NUTRIENTS, formatAmount } from '../domain/nutrients.js';
import { OCCUPATION_BY_VALUE } from '../domain/occupations.js';
import { GOALS, HOUSEHOLDS, mealBudget } from '../domain/goals.js';
import { ACTIVITY_LEVELS } from '../domain/dri.js';
import { clear, h, toast } from './dom.js';
import { profileForm } from './profile-form.js';

const KIND_TEXT = { min: '以上を目指す', max: '未満に抑える', range: '目安' };

const SEX_TEXT = { male: '男性', female: '女性', unspecified: '' };

export async function renderSettings(view, app) {
  const rerender = () => renderSettings(clear(view), app);
  const { targets, kind, meta } = app.targetInfo;
  const p = app.profile;
  const welcome = sessionStorage.getItem('welcome');
  sessionStorage.removeItem('welcome');

  view.append(h('h1', { class: 'page-title' }, 'マイページ'));

  if (welcome) {
    view.append(
      h(
        'section',
        { class: 'card welcome-card' },
        h('h2', {}, p.name ? `ようこそ、${p.name}さん！` : 'ようこそ！'),
        h('p', {}, `1日の目標は ${targets.energy.toLocaleString()} kcal です。さっそく今日食べたものを記録してみましょう。`),
        h('a', { class: 'btn primary block', href: '#/log' }, '記録をはじめる'),
      ),
    );
  }

  // プロフィールのまとめ
  const recordDays = (await store.allLogs()).reduce((set, l) => set.add(l.date), new Set()).size;
  const occupation = OCCUPATION_BY_VALUE[p.occupation]?.label;
  const budget = mealBudget(p);
  const facts = p.isDefault
    ? ['プロフィール未設定（標準の目安で計算中）']
    : [
        occupation,
        `${p.age}歳`,
        SEX_TEXT[p.sex],
        p.weightKg && `${p.weightKg}kg`,
        `活動量 ${ACTIVITY_LEVELS.find((a) => a.value === Number(p.activity))?.label ?? ''}`,
        GOALS.find((g) => g.value === (p.goal ?? 'health'))?.label,
        HOUSEHOLDS.find((x) => x.value === (p.household ?? 'single'))?.label,
        budget && `1食の予算 約${budget.toLocaleString()}円`,
      ].filter(Boolean);
  const editor = h(
    'details',
    { class: 'profile-edit', open: p.isDefault && !welcome },
    h('summary', { class: 'btn block' }, p.isDefault ? 'プロフィールを入力する' : 'プロフィールを編集する'),
    profileForm(
      p,
      async (profile) => {
        await store.saveProfile(profile);
        app.setProfile(profile);
        toast('保存しました。目標値を更新しました');
        rerender();
      },
      '保存する',
    ),
  );
  view.append(
    h(
      'section',
      { class: 'card profile-card' },
      h(
        'div',
        { class: 'profile-head' },
        h('div', { class: 'avatar', 'aria-hidden': 'true' }, (p.name || 'G').slice(0, 1)),
        h('div', {}, h('p', { class: 'profile-name' }, p.name ? `${p.name}さん` : 'ゲストさん'), h('p', { class: 'muted small' }, facts.join('・'))),
      ),
      h(
        'div',
        { class: 'stat-row' },
        h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '1日の目標'), h('strong', {}, `${targets.energy.toLocaleString()}kcal`)),
        h('div', { class: 'stat' }, h('span', { class: 'muted small' }, '記録した日'), h('strong', {}, `${recordDays}日`)),
        h('div', { class: 'stat' }, h('span', { class: 'muted small' }, 'マイ料理'), h('strong', {}, `${app.dishes.length}品`)),
      ),
      editor,
    ),
  );

  view.append(
    h('section', { class: 'card' }, h('h2', {}, 'マイ料理'), h('p', { class: 'muted small' }, `登録数：${app.dishes.length}件。コンビニ商品や母のレシピを登録できます。`), h('a', { class: 'btn block', href: '#/dishes' }, 'マイ料理を管理する')),
    h('section', { class: 'card' }, h('h2', {}, 'ホーム画面に追加'), h('p', { class: 'muted small' }, 'アプリのように開けて、記録も消えにくくなります。'), h('a', { class: 'btn block', href: '#/install' }, 'やり方を見る')),
  );

  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'あなたの1日の目標'),
      meta.goalNote && h('p', { class: 'goal-note' }, meta.goalNote),
      h('p', { class: 'muted small' }, `${meta.ageGroup}・基礎代謝 約${meta.bmr.toLocaleString()} kcal × 活動量係数 ${meta.pal} で計算しています。${meta.estimated ? '体重が未入力のため、年齢・性別ごとの標準体重を使っています。' : ''}${app.profile.sex === 'unspecified' ? '性別は男女の平均値を使っています。' : ''}`),
      h(
        'table',
        { class: 'ntable' },
        h('tbody', {}, NUTRIENTS.map((n) => h('tr', {}, h('th', { scope: 'row' }, n.label), h('td', {}, formatAmount(n.key, targets[n.key])), h('td', { class: 'muted' }, KIND_TEXT[kind[n.key]])))),
      ),
    ),
  );

  // バックアップ
  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json',
    hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        await store.importAll(JSON.parse(await file.text()));
        app.setProfile(await store.getProfile());
        await app.loadDishes();
        toast('読み込みました');
        rerender();
      } catch (err) {
        toast(`読み込めませんでした：${err.message}`);
      }
    },
  });
  view.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'データのバックアップ'),
      h('p', { class: 'muted small' }, '記録はこの端末のブラウザの中だけに保存されています。機種変更の前に書き出しておきましょう。'),
      h(
        'div',
        { class: 'btn-row' },
        h(
          'button',
          {
            class: 'btn',
            type: 'button',
            onclick: async () => {
              const data = await store.exportAll();
              const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
              const a = h('a', { href: url, download: `gourmet-note-${app.todayKey}.json` });
              a.click();
              URL.revokeObjectURL(url);
            },
          },
          '書き出す',
        ),
        h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, '読み込む'),
        fileInput,
      ),
      h(
        'button',
        {
          class: 'btn danger-text',
          type: 'button',
          onclick: async () => {
            if (!window.confirm('すべての記録とプロフィールを削除します。元に戻せません。よろしいですか？')) return;
            await store.clearAll();
            app.setProfile(null);
            await app.loadDishes();
            app.render();
          },
        },
        'すべてのデータを削除',
      ),
      h('p', { class: 'muted small' }, '画面が「読み込み中」のまま動かないときは、', h('a', { href: 'reset.html' }, '読み込み直しページ'), 'を開いてください。'),
    ),
  );

  view.append(
    h(
      'section',
      { class: 'card sources' },
      h('h2', {}, 'データの出典'),
      h(
        'ul',
        {},
        h('li', {}, '食品の栄養成分：', h('a', { href: 'https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html', target: '_blank', rel: 'noopener' }, '文部科学省「日本食品標準成分表（八訂）増補2023年」'), '（2,538食品）を加工して作成'),
        h('li', {}, '1日の目標値：', h('a', { href: 'https://www.mhlw.go.jp/stf/newpage_44138.html', target: '_blank', rel: 'noopener' }, '厚生労働省「日本人の食事摂取基準（2025年版）」')),
        h('li', {}, '「1人前の目安量」と外食・コンビニメニューの栄養は、成分表の食品を組み合わせた推計値です。特定のお店や商品の値ではありません。'),
      ),
      h('p', { class: 'muted small' }, 'このアプリは健康管理の目安を示すもので、医療上の助言ではありません。'),
    ),
  );
}
