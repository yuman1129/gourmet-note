# AI 中継サーバー（Cloudflare Workers）

利用者が API キーを入れなくても AI（Gemini）を使えるように、開発者のキーをサーバー側に隠して中継します。

```
アプリ（GitHub Pages） → 中継サーバー（Cloudflare Workers・worker/） → Gemini API
                          └ GEMINI_API_KEY はここにだけある
```

- 費用: Cloudflare Workers の無料プラン（1日10万回まで）と Gemini API の無料枠だけを使います。
- 守り: グルメノートのサイト（`yuman1129.github.io`）からの呼び出しだけを受け付け、使えるモデル・送れる大きさ（4MB）を決め、1人（IP）あたり1分10回・全体で1分30回までにしています。
- 利用者が自分のキーを登録したときは、中継サーバーを通らず Google に直接送ります。

## 公開のしかた（最初の1回だけ）

1. [Cloudflare](https://dash.cloudflare.com/sign-up) に無料で登録する。
2. Cloudflare の「Workers & Pages」を一度開く（workers.dev のサブドメインを決める画面が出たら、好きな名前で決める）。
3. 「Account ID」をコピーする（Workers & Pages の画面やアカウントのホームに表示されている）。
4. 右上のアイコン → 「My Profile」 → 「API Tokens」 → 「Create Token」 → テンプレート「Edit Cloudflare Workers」 → 「Continue to summary」 → 「Create Token」で作ったトークンをコピーする。
5. GitHub のリポジトリ → 「Settings」 → 「Secrets and variables」 → 「Actions」 → 「New repository secret」で次の3つを登録する。
   - `CLOUDFLARE_API_TOKEN`: 4 のトークン
   - `CLOUDFLARE_ACCOUNT_ID`: 3 の Account ID
   - `GEMINI_API_KEY`: Google AI Studio の Gemini API キー
6. GitHub の「Actions」 → 「Deploy AI worker」 → 「Run workflow」。終わると、結果の画面に中継サーバーの URL（`https://gourmet-note-ai.〇〇.workers.dev`）が出る。
7. その URL を `js/ai/config.js` の `PROXY_URL` に入れて公開する（このアプリでは `https://gourmet-note-ai.ryotayuma27.workers.dev`）。

## 回数の上限について

- Cloudflare Workers: 無料プランは1日10万回まで。毎日リセットされます。
- 実際に先に効くのは Gemini API の無料枠（モデルごとに1分あたり・1日あたりの回数がある）です。1分30回の全体の上限はそのためのものです。上限に達したときは、アプリが別の無料モデルに切り替えます。

以降は `worker/` を変えて main にマージすると、自動で公開し直されます。
