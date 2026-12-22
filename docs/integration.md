# ほかのアプリとの連携（筋トレアプリなど）

グルメノートのデータは端末の中（IndexedDB）に保存しています。端末どうしの同期では暗号化した記録だけを預けるので、サーバーからほかのアプリに渡すことはできません。
ほかのアプリと合わせて使うときは、マイページの「バックアップを書き出す」で作られる JSON を受け渡しの形にします。
筋トレアプリ側の作りが決まったら、この形を土台に相談して決めます。

## 書き出す JSON の形

```jsonc
{
  "app": "gourmet-note",
  "version": 4,                       // データベースの版
  "exportedAt": "2026-12-21T11:00:00.000Z",
  "profile": {
    "name": "たまご", "occupation": "engineer", "age": 22, "sex": "male", "heightCm": 170, "weightKg": 63,
    "activity": 1,                    // からだの動かし方（0〜2）
    "goal": "muscle",                 // health / muscle / diet / women
    "household": "single", "adults": 1, "children": 0,
    "incomeMan": 350                  // 任意（年収・万円）
  },
  "logs": [
    {
      "id": "…", "date": "2026-12-21", "meal": "lunch",   // breakfast / lunch / dinner / snack
      "eatenAt": "12:30",            // 食べた時刻（v0.7〜）
      "price": 650,                  // 値段（円、任意・v0.7〜）
      "priceSource": "actual",       // actual: 自分で入れた金額 / estimate: 目安（v0.8〜）
      "ref": { "type": "food", "id": "menu:…" },          // food（成分表・定番・外食）/ dish（マイ料理・ジャンル料理）/ water
      "grams": 450,                  // food のとき
      "servings": 1,                 // dish のとき
      "ml": 200                      // water のとき
    }
  ],
  "dishes": [ /* マイ料理（材料とグラム） */ ],
  "weights": [ { "date": "2026-12-21", "kg": 63.2 } ],
  "purchases": [                      // 買い物（v0.8〜）
    { "id": "…", "date": "2026-12-22", "name": "鶏むね肉", "foodId": "11220", "grams": 300, "count": 2, "price": 580, "shop": "イオン" }
  ]
}
```

- 栄養の値は記録に保存せず、`ref` と量から `data/foods.json`（成分表）・`data/common-foods.json`・`data/menu-items.json`・`data/genre-dishes.json` を引いて計算します。同じ計算は `js/domain/nutrients.js` にあります。
- 1日・1回の食事のまとめ方は `js/domain/timing.js`（30分以内の記録を1回の食事にまとめる）と `js/domain/money.js`（日・月の食費）にあります。

## 連携で使えそうなこと（構想）

| 筋トレアプリから | グルメノートでできること |
|---|---|
| トレーニングした日・時刻 | トレーニング前後の食事の時刻と、たんぱく質量（1回20〜40gの目安）を表示 |
| 消費エネルギー | その日の目標エネルギーに足す |
| 体重・体脂肪 | 体重グラフと目標値（たんぱく質 g/kg）に反映 |

目標値の根拠は [fitness-nutrition.md](fitness-nutrition.md) にまとめています。
