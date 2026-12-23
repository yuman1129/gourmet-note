# コードガイド（VS Code で読むための地図）

グルメノートの開発環境・構成・機能・全ファイルの役割を1つにまとめたものです（2026年12月23日、v36 時点）。
VS Code でこのファイルを開き、`Ctrl + Shift + V`（Mac は `Cmd + Shift + V`）を押すと、図と表がきれいに表示されます。ファイル名のリンクを押すと、そのコードが開きます。
（図の表示には VS Code 1.121 以降が必要です）

1. [VS Code で開いて動かす](#1-vs-code-で開いて動かす)
2. [開発環境](#2-開発環境)
3. [全体の構成](#3-全体の構成)
4. [画面と機能](#4-画面と機能)
5. [コードの読み方](#5-コードの読み方)
6. [全ファイルの役割](#6-全ファイルの役割)
7. [データの形](#7-データの形)
8. [直したいことから探す](#8-直したいことから探す)
9. [変更を公開するまで](#9-変更を公開するまで)

## 1. VS Code で開いて動かす

### 準備（最初の1回だけ）

| 入れるもの | 何のため |
| --- | --- |
| [VS Code](https://code.visualstudio.com/) | コードを読む・書く |
| [Git](https://git-scm.com/) | GitHub からコードを持ってくる・変更を送る |
| [Node.js](https://nodejs.org/)（22 以降の LTS） | 手元でアプリを動かす・テストする |

入れたあとは、VS Code を一度閉じて開き直します。

### 開く

1. VS Code で `Ctrl + Shift + P`（Mac は `Cmd + Shift + P`）を押し、「Git: Clone」（日本語表示では「Git: クローン」）を選ぶ
2. `https://github.com/yuman1129/gourmet-note.git` を貼り付けて Enter
3. 保存する場所を選び、終わったら「開く」を押す
4. 「このフォルダーの作成者を信頼しますか？」と出たら「はい」を選ぶ
5. メニューの「ターミナル」→「新しいターミナル」で `npm install` を実行する（最初の1回だけ）

### 動かす

| やりたいこと | 操作 |
| --- | --- |
| アプリを動かす | `F5`（ブラウザで `http://localhost:8080` が開く） |
| 変更を見る | ファイルを保存して、ブラウザを再読み込み |
| テストする | ターミナルで `npm test` |
| 途中で止めて中身を見る | 行番号の左を押して赤い丸をつけ、`F5` で動かす |

- Chrome がないときは、左の「実行とデバッグ」で「Edge」を選びます。`npm run dev` を実行して自分でブラウザを開いても同じです。
- アドレスは `127.0.0.1` ではなく `localhost` を使います。AI と同期のサーバーが `localhost:8080` だけを許可しているためです。
- 手元で動かしたアプリの記録は、公開版の記録とは別に保存されます。試しに消しても、スマホの記録は消えません。ただし、**同期コードを入れてつなぐと本物の記録とつながる**ので、試すときは同期しないでください。

## 2. 開発環境

| 項目 | 使っているもの |
| --- | --- |
| 言語 | HTML / CSS / JavaScript（フレームワークもビルドもなし。書いたファイルがそのまま動く） |
| アプリの形 | PWA（ホーム画面に追加でき、電波がなくても開ける） |
| グラフ | Chart.js（`vendor/` に同梱） |
| 文字の読み取り | Tesseract.js（`vendor/` に同梱、端末の中で動く） |
| 記録の保存 | ブラウザの IndexedDB |
| AI | Google Gemini API（無料枠） |
| サーバー | Cloudflare Workers（無料プラン。AI の中継と同期だけに使う） |
| テスト | Vitest（25ファイル・152件） |
| 公開 | GitHub Pages（main にマージすると GitHub Actions が自動で公開） |

使えるコマンド（[package.json](../package.json) の `scripts`）:

| コマンド | すること |
| --- | --- |
| `npm run dev` | 手元でアプリを動かす |
| `npm test` | テストをすべて実行する |
| `npm run bump` | 公開前に版番号を上げる |
| `npm run fetch-data` / `build-data` / `vendor` | 成分表や Chart.js を取り込み直す（Mac / Linux 用。ふだんは使わない） |

`.vscode/` には、F5 での起動・テスト・おすすめ拡張機能の設定が入っています。

## 3. 全体の構成

```mermaid
flowchart LR
  subgraph phone["スマホ・PCのブラウザ"]
    ui["画面<br/>js/ui"] --> domain["計算<br/>js/domain"]
    ui --> store["保存の窓口<br/>js/db/store.js"]
    store --> idb[("IndexedDB<br/>記録")]
    ui --> ai["AIへの依頼<br/>js/ai"]
    sync["同期<br/>js/sync"] <--> store
  end
  pages["GitHub Pages<br/>アプリ本体と data/"] -->|配信| phone
  ai -->|写真・商品名など| worker["Cloudflare Workers<br/>worker/"]
  worker -->|APIキーをつけて送る| gemini["Gemini API"]
  sync <-->|暗号化した記録| worker
  worker <--> durable[("Durable Objects<br/>同期用の保存場所")]
```

- 記録は端末の中に保存します。サーバーに行くのは、AI を使ったときの内容と、同期を使うときの暗号化した記録だけです。
- Gemini のキーはサーバー側にだけあり、公開しているコードには入っていません。マイページで自分のキーを登録した人は、Workers を通らず Gemini に直接つながります。

## 4. 画面と機能

下のタブは4つで、ほかの画面にはその中のボタンから進みます（図は主な道だけです）。アドレスの `#/` より後ろが画面の名前です。

```mermaid
flowchart TD
  start["はじめて開く<br/>onboarding.js"] --> tabs
  link["同期の専用リンク #/link<br/>sync.js"] --> tabs
  subgraph tabs["下のタブ（いつでも行き来できる）"]
    home["ホーム #/home<br/>home.js"]
    log["記録 #/log<br/>log.js"]
    analysis["分析 #/analysis<br/>analysis.js"]
    settings["マイページ #/settings<br/>settings.js"]
  end
  home --> recipes["レシピの提案 #/recipes<br/>recipes.js"]
  home --> install["ホーム画面に追加 #/install<br/>install.js"]
  log --> dishes["マイ料理 #/dishes<br/>dishes.js"]
  log --> shopping["買い物 #/shopping<br/>shopping.js"]
```

| 画面 | できること | 画面のコード | 主な計算 |
| --- | --- | --- | --- |
| はじめての設定 | 年齢・性別・身長・体重・目的などを入れて1日の目標を決める（あとで設定も可） | [onboarding.js](../js/ui/onboarding.js)、[profile-form.js](../js/ui/profile-form.js) | [dri.js](../js/domain/dri.js)、[goals.js](../js/domain/goals.js) |
| ホーム | 達成率、PFCバランス、次の食事のおすすめ、明日の献立案、水分、からだへの負担、食事の時刻 | [home.js](../js/ui/home.js) | [recommend.js](../js/domain/recommend.js)、[planner.js](../js/domain/planner.js)、[burden.js](../js/domain/burden.js) |
| 記録 | 文章でまとめて入力、食べ物／飲み物の切り替え、お店・ジャンルから選ぶ、料理の写真や商品名から AI で調べる、外食／自炊・時刻・値段 | [log.js](../js/ui/log.js) | [parse.js](../js/domain/parse.js)、[search.js](../js/domain/search.js) |
| 買い物 | 買った食材の量と値段、レシートの読み取り | [shopping.js](../js/ui/shopping.js) | [shopping.js](../js/domain/shopping.js) |
| マイ料理 | 自分の料理・母のレシピ・商品の登録、成分表示の読み取り、料理名や写真から材料を推測 | [dishes.js](../js/ui/dishes.js) | [label.js](../js/domain/label.js)、[calc.js](../js/domain/calc.js) |
| レシピの提案 | ある食材で作れる料理、献立の買い物リスト | [recipes.js](../js/ui/recipes.js) | [recipes.js](../js/domain/recipes.js) |
| 分析 | 7日／30日のグラフ、体重、AIのアドバイス、食費（外食／自炊の割合）、食事の時間 | [analysis.js](../js/ui/analysis.js)、[money.js](../js/ui/money.js)、[timing.js](../js/ui/timing.js) | [money.js](../js/domain/money.js)、[timing.js](../js/domain/timing.js) |
| マイページ | プロフィール、年齢に合わせた食事の方針、同期、AIの設定、バックアップ、文字の大きさ、最新版への更新 | [settings.js](../js/ui/settings.js) | [age-plan.js](../js/domain/age-plan.js) |

AI を使うのは、料理の写真、レシート、成分表示、商品名、チェーン店のメニュー、料理や材料の栄養、レシピ、期間のアドバイスです。**ホームの「おすすめ」と「献立案」は AI ではなく計算式**なので、なぜその提案になったかを数字で説明できます。

## 5. コードの読み方

### 起動してから画面が出るまで

1. [index.html](../index.html) が [js/app.js](../js/app.js) を読み込む
2. `app.js` の `main()` が、`data/` の JSON 4つと保存済みのプロフィールを読む
3. `app.render()` が `#/home` などを見て、`ROUTES` / `SUB_ROUTES` から画面の関数を選ぶ
4. `renderHome(view, app)` などの関数が、`view` の中に画面を組み立てる

### 画面の作り方

HTML を文字列で書かず、[js/ui/dom.js](../js/ui/dom.js) の `h()` で部品を組み立てます。

```js
h('button', { class: 'btn primary', onclick: () => toast('押しました') }, '記録する')
// → <button class="btn primary">記録する</button>（押すとお知らせが出る）
```

### 例: 食べたものを記録すると何が起きるか

```mermaid
sequenceDiagram
  actor U as 使う人
  participant L as ui/log.js
  participant P as domain/parse.js・search.js
  participant S as db/store.js
  participant H as ui/home.js
  participant C as domain/calc.js・recommend.js
  U->>L: 「ごはん、からあげ2個」と入力
  L->>P: 品目と量に分けて、食品を探す
  P-->>L: 候補
  U->>L: 記録する
  L->>S: addLog（食品番号とグラム数）
  U->>H: ホームを開く
  H->>S: その日の記録を読む
  H->>C: 栄養を合計し、おすすめを選ぶ
  C-->>H: 達成率とおすすめ
```

栄養の値は記録に保存せず、表示するたびに成分表から計算します。成分表の JSON を差し替えれば、過去の記録にも反映されます。

### 最初に読むとよい順番

1. [js/domain/nutrients.js](../js/domain/nutrients.js)（29行）: 扱う栄養素の一覧
2. [js/domain/calc.js](../js/domain/calc.js)（109行）: 栄養の計算
3. [js/domain/recommend.js](../js/domain/recommend.js)（104行）: おすすめの選び方。面接で説明しやすい、このアプリの中心
4. [tests/recommend.test.js](../tests/recommend.test.js): 上の関数が「こう動くはず」という例
5. [js/ui/dom.js](../js/ui/dom.js)（94行）と [js/app.js](../js/app.js)（266行）: 画面の土台
6. [js/ui/home.js](../js/ui/home.js)（481行）: 実際の画面

## 6. 全ファイルの役割

### 入口とデザイン

| ファイル | 役割 |
| --- | --- |
| [index.html](../index.html) | アプリの入口。LINE から開いたときに Safari などで開き直す処理と、JS の版番号の一覧も入っている |
| [css/style.css](../css/style.css) | 全画面のデザイン |
| [sw.js](../sw.js) | Service Worker。電波がないときに保存済みのファイルを返す |
| [manifest.webmanifest](../manifest.webmanifest) | ホーム画面に追加したときの名前・アイコン・色 |
| [reset.html](../reset.html) | 開かなくなったときの読み込み直しページ |

### js/ — アプリ本体（48ファイル）

| ファイル | 役割 |
| --- | --- |
| [app.js](../js/app.js) | 起動、画面の切り替え、共通で使うデータ |
| [db/store.js](../js/db/store.js) | IndexedDB への保存・読み込み・バックアップ |
| [ai/config.js](../js/ai/config.js) | 中継サーバーの URL |
| [ai/gemini.js](../js/ai/gemini.js) | Gemini への通信、写真の縮小、モデルの切り替え、エラーの説明 |
| [ai/features.js](../js/ai/features.js) | AI に頼む仕事ごとの指示文と、答えの整え方 |
| [sync/code.js](../js/sync/code.js) | 同期コード（16文字）と暗号化 |
| [sync/sync.js](../js/sync/sync.js) | 端末どうしの同期のやり取り |

**js/domain/ — 計算（画面には触らない関数）**

| ファイル | 役割 |
| --- | --- |
| [nutrients.js](../js/domain/nutrients.js) | 栄養素の一覧と単位 |
| [calc.js](../js/domain/calc.js) | 栄養の合計、料理1人前、PFC、水分、日付 |
| [dri.js](../js/domain/dri.js) | 食事摂取基準（2025年版）から1日の目標を計算 |
| [goals.js](../js/domain/goals.js) | 筋トレ・ダイエットなどの目的、家族構成、食費の予算 |
| [age-plan.js](../js/domain/age-plan.js) | 年代ごとの食事管理の方針 |
| [occupations.js](../js/domain/occupations.js) | 職業から、ふだんの活動量の目安を出す |
| [search.js](../js/domain/search.js) | 食品検索（ひらがな・カタカナの違いを吸収） |
| [parse.js](../js/domain/parse.js) | 「からあげ2個」などの文章を品目と量に分ける |
| [recommend.js](../js/domain/recommend.js) | 足りない栄養素を補う食品を選ぶ |
| [planner.js](../js/domain/planner.js) | 明日の献立を組み立てる |
| [recipes.js](../js/domain/recipes.js) | ある食材で作れる料理、買い物リスト |
| [shopping.js](../js/domain/shopping.js) | 買った値段から食材の単価と1食分の値段を計算 |
| [money.js](../js/domain/money.js) | 食費を日・月・年、外食／自炊で集計 |
| [timing.js](../js/domain/timing.js) | 食事の時刻と間隔 |
| [burden.js](../js/domain/burden.js) | 甘いもの・カフェイン・お酒・食塩の量 |
| [advice.js](../js/domain/advice.js) | 栄養素のはたらきと、とり方のコツ |
| [guide.js](../js/domain/guide.js) | マスコットのせりふを選ぶ |
| [label.js](../js/domain/label.js) | 読み取った成分表示の文字から数値を取り出す |

**js/ui/ — 画面と部品**

| ファイル | 役割 |
| --- | --- |
| [home.js](../js/ui/home.js) | ホーム |
| [log.js](../js/ui/log.js) | 記録（いちばん大きいファイル） |
| [analysis.js](../js/ui/analysis.js) | 分析 |
| [money.js](../js/ui/money.js) | 分析の中の食費 |
| [timing.js](../js/ui/timing.js) | 食事の時間（ホームと分析） |
| [settings.js](../js/ui/settings.js) | マイページ |
| [onboarding.js](../js/ui/onboarding.js) | はじめての設定 |
| [profile-form.js](../js/ui/profile-form.js) | プロフィールの入力欄 |
| [dishes.js](../js/ui/dishes.js) | マイ料理 |
| [shopping.js](../js/ui/shopping.js) | 買い物とレシートの読み取り |
| [recipes.js](../js/ui/recipes.js) | レシピの提案と買い物リスト |
| [sync.js](../js/ui/sync.js) | 同期の画面 |
| [install.js](../js/ui/install.js) | ホーム画面への追加の案内 |
| [update.js](../js/ui/update.js) | 新しい版のお知らせと更新 |
| [ai-product.js](../js/ui/ai-product.js) | 商品名から AI で栄養を調べる部品 |
| [ai-chain.js](../js/ui/ai-chain.js) | チェーン店のメニューを AI で調べる部品 |
| [crop.js](../js/ui/crop.js) | 写真の読みたい部分を囲んで切り取る |
| [ocr.js](../js/ui/ocr.js) | AI を使わない文字の読み取り |
| [guide.js](../js/ui/guide.js) | マスコットのひとことと使い方ツアー |
| [mascot.js](../js/ui/mascot.js) | マスコット「めだまる」の絵 |
| [components.js](../js/ui/components.js) | 日付の切り替え、栄養素の棒など、共通の部品 |
| [dom.js](../js/ui/dom.js) | 画面を組み立てる道具（`h()`、お知らせ、シート） |
| [icons.js](../js/ui/icons.js) | アイコン |

### そのほか

| 場所 | 役割 |
| --- | --- |
| [data/foods.json](../data/foods.json) | 日本食品標準成分表の 2,538 食品 |
| [data/common-foods.json](../data/common-foods.json) | よく食べる 145 品と1人前の目安量 |
| [data/menu-items.json](../data/menu-items.json) | 外食・コンビニ・飲み物・お菓子 63 品（値は目安） |
| [data/genre-dishes.json](../data/genre-dishes.json) | 献立に使う6ジャンル・90品 |
| [worker/src/index.js](../worker/src/index.js) | サーバー: AI の中継と回数の制限 |
| [worker/src/sync.js](../worker/src/sync.js) | サーバー: 同期の保存場所 |
| [worker/wrangler.toml](../worker/wrangler.toml) | サーバーの設定 |
| `tests/` | テスト。`calc.test.js` は `calc.js` のテスト、のように名前でだいたい対応 |
| `scripts/` | 成分表の変換、ジャンル別料理の作成、版番号の更新 |
| `.github/workflows/` | 自動テスト、アプリの公開、サーバーの公開 |
| `vendor/` | 外部のライブラリ（編集しない） |
| `icons/`、`docs/` | アイコン画像、説明の文書 |

## 7. データの形

端末の IndexedDB（データベース名 `gourmet-note`、版 4）の中身です。ブラウザの開発者ツール（`F12`）→「アプリケーション」→「IndexedDB」で実物を見られます。

| 保存先 | 中身 |
| --- | --- |
| `profile` | プロフィール（1件だけ） |
| `logs` | 食べた記録 |
| `dishes` | マイ料理 |
| `weights` | 体重（1日1件） |
| `purchases` | 買い物 |
| `sync` / `outbox` | 同期の設定と、まだ送っていない変更の印 |

記録1件の例（ごはん1杯）:

```json
{
  "id": "（自動で付く番号）",
  "date": "2026-12-23",
  "meal": "lunch",
  "eatenAt": "12:30",
  "ref": { "type": "food", "id": "01088" },
  "grams": 150
}
```

`ref.id` は成分表の食品番号です。料理なら `type` が `dish` で `servings`（何人前）、水なら `water` で `ml` が入ります。文字の大きさ、AI のキー、自分で追加した材料などは `localStorage` にあります。全項目は [integration.md](integration.md) を見てください。

## 8. 直したいことから探す

| やりたいこと | 開くファイル |
| --- | --- |
| 色や文字の大きさを変える | [css/style.css](../css/style.css)（先頭の `:root` に色の設定） |
| ホームの並びや見出しを変える | [js/ui/home.js](../js/ui/home.js) |
| よく食べる食品を増やす | [data/common-foods.json](../data/common-foods.json) |
| 外食・飲み物・お菓子を増やす | [data/menu-items.json](../data/menu-items.json) |
| おすすめの選び方を変える | [js/domain/recommend.js](../js/domain/recommend.js) |
| 筋トレ・ダイエットの目標を変える | [js/domain/goals.js](../js/domain/goals.js) |
| AI への指示文を変える | [js/ai/features.js](../js/ai/features.js) |
| マスコットのせりふを変える | [js/domain/guide.js](../js/domain/guide.js) |
| 画面を新しく追加する | [js/app.js](../js/app.js) の `ROUTES` / `SUB_ROUTES` と、`js/ui/` に新しいファイル |

保存先を新しく増やすときは、[js/db/store.js](../js/db/store.js) の `TABLES` と `save` / `remove` を通してください。通さないと同期されません。

## 9. 変更を公開するまで

`main` に入った変更は、そのまま公開版に反映されます。作業は別のブランチで行い、確かめてからマージします。

1. VS Code の左下のブランチ名（`main`）を押し、「新しいブランチの作成」で名前をつける（例: `fix/home-color`）
2. コードを直し、`F5` で見た目を、`npm test` でテストを確かめる
3. アプリの中身を変えたときは `npm run bump` を実行する。`js/` にファイルを足したときは、[sw.js](../sw.js) の `APP_SHELL` にも書き足す
4. 左の「ソース管理」で変更を確認し、説明を書いて「コミット」→「ブランチの発行」
5. GitHub でプルリクエストを作り、テストが通ったらマージする
6. 数分で公開版が新しくなる

次に作業を始めるときは、`main` に戻して「同期」または「プル」を押し、最新のコードを取り込んでから始めます。

## くわしい文書

- [README.md](../README.md): アプリの紹介と設計のポイント
- [sync.md](sync.md): 同期の仕組み
- [ai-proxy.md](ai-proxy.md): AI の中継サーバー
- [fitness-nutrition.md](fitness-nutrition.md): 筋トレ・ダイエットの目標値の根拠
- [integration.md](integration.md): ほかのアプリとの連携
