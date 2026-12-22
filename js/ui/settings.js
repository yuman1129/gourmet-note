// マイページ: プロフィール、目標値の根拠、マイ料理、バックアップ、データの出典
import { installCard } from './install.js';
import { store } from '../db/store.js';
import { NUTRIENTS, formatAmount } from '../domain/nutrients.js';
import { OCCUPATION_BY_VALUE } from '../domain/occupations.js';
import { GOALS, HOUSEHOLDS, mealBudget } from '../domain/goals.js';
import { ACTIVITY_LEVELS, targetsByAgeGroup } from '../domain/dri.js';
import { agePlan } from '../domain/age-plan.js';
import { clear, h, toast } from './dom.js';
import { guideEnabled, openTour, resetHints, setGuideEnabled } from './guide.js';
import { NAME, mascot } from './mascot.js';
import { syncCard } from './sync.js';
import { stopSync, syncState } from '../sync/sync.js';
import { profileForm } from './profile-form.js';
import { MODELS, getKey, getModel, hasKey, hasProxy, setKey, setModel, testKey } from '../ai/gemini.js';
import { updateCard } from './update.js';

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
        mascot('happy', 120),
        h('h2', {}, p.name ? `ようこそ、${p.name}さん！` : 'ようこそ！'),
        h('p', {}, `1日の目標は ${targets.energy.toLocaleString()} kcal です。さっそく今日食べたものを記録してみましょう。`),
        h('a', { class: 'btn primary block', href: '#/log' }, '記録をはじめる'),
        h('button', { type: 'button', class: 'btn block', onclick: openTour }, `${NAME}に使い方を聞く`),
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

  view.append(syncCard(app));

  if (!p.isDefault) view.append(planCard(p));

  view.append(
    h('section', { class: 'card' }, h('h2', {}, 'マイ料理'), h('p', { class: 'muted small' }, `登録数：${app.dishes.length}件。コンビニ商品や母のレシピを登録できます。`), h('a', { class: 'btn block', href: '#/dishes' }, 'マイ料理を管理する')),
    installCard() ?? h('section', { class: 'card' }, h('h2', {}, 'ホーム画面に追加'), h('p', { class: 'muted small' }, 'ホーム画面から開いています。準備はばっちりです。')),
  );

  view.append(updateCard());
  view.append(textSizeCard());
  view.append(guideCard());
  view.append(aiCard(rerender));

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
    ageCard(app.profile),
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
      h('p', { class: 'muted small' }, '記録をファイルに書き出して、手元に残しておけます。同期を使っていないときは、機種変更の前に書き出しておきましょう。'),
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
            if (!window.confirm(syncState.on ? 'この端末から、すべての記録とプロフィールを削除します。同期しているほかの端末とサーバーの記録は残ります。よろしいですか？' : 'すべての記録とプロフィールを削除します。元に戻せません。よろしいですか？')) return;
            await store.clearAll();
            await stopSync();
            app.setProfile(null);
            await app.loadDishes();
            await app.loadPrices();
            app.render();
          },
        },
        'この端末のデータをすべて削除',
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

/** AI（Gemini）の設定。キーはこの端末の中だけに保存する */
function aiCard(rerender) {
  const keyInput = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'AQ. や AIza で始まるキー', 'aria-label': 'Gemini APIキー', value: getKey() });
  const status = h('p', { class: 'small ai-status' }, hasKey() ? '自分のキーが登録済みです。' : hasProxy() ? '自分のキーは登録していません（なくても使えます）。' : 'まだ登録されていません。');
  const modelSelect = h(
    'select',
    { 'aria-label': '使うモデル', onchange: (e) => setModel(e.target.value) },
    MODELS.map((m) => h('option', { value: m.id, selected: m.id === getModel() }, m.label)),
  );
  const check = async () => {
    status.textContent = '確認しています…';
    try {
      const r = await testKey();
      status.textContent = r.ok ? `使えます（${r.model}）。` : '答えが変でした。もう一度試してください。';
    } catch (err) {
      status.textContent = err.message;
    }
  };
  return h(
    'section',
    { class: 'card ai-card' },
    h('h2', {}, 'AIで写真を読み取る'),
    hasProxy()
      ? h('p', { class: 'small ai-ready' }, 'AI（GoogleのGemini）は、このまま使えます。料理の写真から料理名と量を推測したり、レシートや曲がったペットボトルの栄養成分表示を読み取ったりできます。')
      : h('p', { class: 'muted small' }, 'GoogleのAI「Gemini」の無料APIキーを登録すると、料理の写真から料理名と量を推測したり、レシートや曲がったペットボトルの栄養成分表示を読み取ったりできます。登録しなくても、ほかの機能はすべて使えます。'),
    hasProxy() && h('p', { class: 'muted small' }, 'みんなで無料の回数を分け合っているので、混んでいるときは少し待つことがあります。自分のAPIキー（無料）を登録すると、待たずに使えます（任意）。'),
    h(
      'details',
      { class: 'ai-steps' },
      h('summary', {}, 'キーの取り方（3分）'),
      h(
        'ol',
        { class: 'small' },
        h('li', {}, h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'Google AI Studio'), ' をGoogleアカウントで開きます。'),
        h('li', {}, '「APIキーを作成」を押して、表示されたキー（AQ.… や AIza… で始まる文字）をコピーします。お金の支払い設定は不要です。'),
        h('li', {}, '安全のため、Google Cloud のAPIキー設定で「ウェブサイトの制限」に yuman1129.github.io/* を入れておくと、ほかのサイトでは使えなくなります。'),
        h('li', {}, '下の欄に貼り付けて「保存」を押します。'),
      ),
    ),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'APIキー'), keyInput),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, '使うモデル'), modelSelect, h('small', { class: 'hint' }, '回数の上限に達したときは、ほかの無料モデルを自動で試します。')),
    h(
      'div',
      { class: 'btn-row' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: async () => {
            setKey(keyInput.value.trim());
            toast(keyInput.value.trim() ? 'キーを保存しました' : 'キーを削除しました');
            if (keyInput.value.trim()) await check();
            else rerender();
          },
        },
        '保存',
      ),
      hasKey() && h('button', { type: 'button', class: 'btn', onclick: check }, '使えるか確認'),
      hasKey() &&
        h(
          'button',
          {
            type: 'button',
            class: 'btn danger-text',
            onclick: () => {
              setKey('');
              toast('キーを削除しました');
              rerender();
            },
          },
          '削除',
        ),
    ),
    status,
    h(
      'ul',
      { class: 'muted small ai-notes' },
      h('li', {}, 'キーはこの端末のブラウザの中だけに保存し、ほかの人には見えません。バックアップの書き出しにも入りません。'),
      h('li', {}, 'AIを使うときだけ、写真がGoogleに送られます。無料枠で送った内容は、Googleのサービス改善に使われることがあります。顔や個人情報が写らないようにしてください。'),
      h('li', {}, 'AIの答えは推測です。記録する前に、料理名や量を確認してください。'),
    ),
  );
}

/** 案内役のマスコットの設定 */
function guideCard() {
  const toggle = h('input', {
    type: 'checkbox',
    checked: guideEnabled(),
    onchange: () => {
      setGuideEnabled(toggle.checked);
      if (toggle.checked) resetHints();
      toast(toggle.checked ? `${NAME}がまた案内します` : `${NAME}のひとことを消しました`);
    },
  });
  return h(
    'section',
    { class: 'card guide-card' },
    h('div', { class: 'guide-card-head' }, mascot('normal', 72), h('div', {}, h('h2', {}, `案内役の${NAME}`), h('p', { class: 'muted small' }, 'ホームで記録にひとこと言ったり、はじめての画面で使い方を教えたりします。'))),
    h('button', { type: 'button', class: 'btn block', onclick: openTour }, '使い方を聞く'),
    h('label', { class: 'guide-toggle' }, toggle, h('span', {}, 'ひとことと案内を表示する')),
  );
}

const AGE_KEYS = [
  ['energy', 'エネルギー'],
  ['protein', 'たんぱく質'],
  ['salt', '食塩'],
  ['calcium', 'カルシウム'],
  ['iron', '鉄'],
];

/** 年代ごとの目標をくらべる表（同じ性別・活動量、体重は各年代の標準） */
function ageCard(profile) {
  const rows = targetsByAgeGroup(profile);
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, '年代ごとの1日の目標'),
    h('p', { class: 'muted small' }, `年をとると、必要なエネルギーは減りますが、たんぱく質はほとんど減りません。色のついた行があなたの年代です（${profile.sex === 'female' ? '女性' : profile.sex === 'male' ? '男性' : '男女の平均'}・活動量は今の設定、体重は各年代の標準）。`),
    h(
      'div',
      { class: 'table-scroll' },
      h(
        'table',
        { class: 'ntable age-table' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '年代'), AGE_KEYS.map(([, label]) => h('th', { scope: 'col' }, label)))),
        h('tbody', {}, rows.map((r) => h('tr', { class: r.current ? 'current' : null }, h('th', { scope: 'row' }, r.label), AGE_KEYS.map(([k]) => h('td', {}, formatAmount(k, r.targets[k])))))),
      ),
    ),
    h('p', { class: 'muted small' }, '出典：厚生労働省「日本人の食事摂取基準（2025年版）」。食塩は「これより少なく」の目標です。'),
  );
}

/** 文字の大きさ（ふつう／大きめ） */
function textSizeCard() {
  const large = document.documentElement.classList.contains('large-text');
  const set = (on) => {
    localStorage.setItem('largeText', on ? '1' : '0');
    document.documentElement.classList.toggle('large-text', on);
    for (const b of seg.children) b.setAttribute('aria-selected', String((b.dataset.v === '1') === on));
  };
  const seg = h(
    'div',
    { class: 'segmented two', role: 'tablist', 'aria-label': '文字の大きさ' },
    h('button', { type: 'button', role: 'tab', 'data-v': '0', 'aria-selected': String(!large), onclick: () => set(false) }, 'ふつう'),
    h('button', { type: 'button', role: 'tab', 'data-v': '1', 'aria-selected': String(large), onclick: () => set(true) }, '大きめ'),
  );
  return h('section', { class: 'card' }, h('h2', {}, '文字の大きさ'), h('p', { class: 'muted small' }, '文字やボタンが小さくて見にくいときは「大きめ」にしてください。'), seg);
}

/** 年齢から決めた、食事管理の方針 */
function planCard(profile) {
  const plan = agePlan(profile.age);
  return h(
    'section',
    { class: 'card plan-card' },
    h('p', { class: 'muted small' }, `${plan.group}のあなたの食事管理`),
    h('h2', {}, `「${plan.name}」でいきましょう`),
    h('p', {}, plan.summary),
    h('ul', { class: 'plan-points' }, plan.points.map((t) => h('li', {}, t))),
    h('p', { class: 'muted small' }, '年齢を変えると、方針も変わります。下の「年代ごとの1日の目標」で、年代ごとの違いを見られます。'),
  );
}
