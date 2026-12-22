// 初回設定画面
import { store } from "../db/store.js";
import { DEFAULT_PROFILE } from "../domain/dri.js";
import { h } from "./dom.js";
import {
  detectPlatform,
  installCard,
  isInAppBrowser,
  isStandalone,
} from "./install.js";
import { NAME, mascot } from "./mascot.js";
import { profileForm } from "./profile-form.js";
import { openCodeSheet } from "./sync.js";
import { startSync } from "../sync/sync.js";

export function renderOnboarding(view, app) {
  const iosFirst =
    !isStandalone() && (detectPlatform() === "ios" || isInAppBrowser());
  // はじめから同期しておくと、あとで別の端末をつなぐのも、機種変更も簡単になる
  const syncCheck = h("input", { type: "checkbox", checked: true });
  const begin = async (profile) => {
    await store.saveProfile(profile);
    app.setProfile(profile);
    if (syncCheck.checked)
      startSync().catch((e) => console.warn("同期をはじめられませんでした", e));
    sessionStorage.setItem("welcome", "1");
    app.go("settings");
  };
  view.append(
    h(
      "section",
      { class: "onboarding" },
      h(
        "div",
        { class: "hero" },
        mascot("happy", 132),
        h("h1", {}, "グルメノート"),
        h(
          "p",
          {},
          `はじめまして、案内役の${NAME}だよ。\n足りない栄養素と、次に食べるといいものを\nいっしょに見つけよう！`,
        ),
      ),
      // はじめに、ホーム画面（パソコンはデスクトップ）に追加してもらう
      installCard({ title: "まず、ホーム画面に追加しましょう" }),
      // iPhone は Safari とホーム画面のアプリで保存場所が別なので、追加してから設定してもらう
      iosFirst &&
        h(
          "p",
          { class: "ios-first-note" },
          "追加したら、ホーム画面の「グルメノート」のアイコンから開いて、続きの設定をしてください。（Safari のままで設定すると、ホーム画面から開いたときに設定が引きつがれないことがあります）",
        ),
      textSizeChoice(),
      h(
        "section",
        { class: "card" },
        h("h2", {}, "ほかの端末でもう使っている人は"),
        h(
          "p",
          { class: "muted small" },
          "16文字のコードを入れると、同じ記録をこの端末でも使えます。",
        ),
        h(
          "button",
          { type: "button", class: "btn block", onclick: () => openCodeSheet(app) },
          "ほかの端末のコードを入れる",
        ),
      ),
      wrapIfIos(
        iosFirst,
        h(
          "div",
          { class: "card" },
          h("h2", {}, "はじめに、あなたのことを教えてください"),
          h(
            "p",
            { class: "muted small" },
            "年齢や職業から、厚生労働省「日本人の食事摂取基準（2025年版）」をもとに1日の目標を計算します。あとからマイページで変えられます。",
          ),
          h(
            "label",
            { class: "check sync-check" },
            syncCheck,
            h(
              "span",
              {},
              h("strong", {}, "ほかの端末でも使えるように保存する"),
              h(
                "small",
                {},
                "記録とプロフィールを暗号化してサーバーに預けます。外すと、この端末の中だけに保存します。",
              ),
            ),
          ),
          h(
            "button",
            {
              class: "btn block skip-btn",
              type: "button",
              onclick: () => begin(DEFAULT_PROFILE),
            },
            "あとで設定して、すぐ記録をはじめる",
          ),
          h("p", { class: "divider" }, "または"),
          profileForm(
            null,
            begin,
            "はじめる",
          ),
        ),
      ),
    ),
  );
}

/** iPhone で、まだホーム画面に追加していないときは、設定を「追加しないで使う」の中にしまう */
function wrapIfIos(iosFirst, card) {
  if (!iosFirst) return card;
  return h(
    "details",
    { class: "later-setup" },
    h("summary", {}, "ホーム画面に追加しないで、このまま使う"),
    card,
  );
}

/** 文字の大きさを最初に選べるようにする */
function textSizeChoice() {
  const large = () => document.documentElement.classList.contains("large-text");
  const btn = h("button", { type: "button", class: "btn ghost block" });
  const label = () =>
    (btn.textContent = large()
      ? "文字を ふつう にもどす"
      : "文字を 大きく する");
  btn.addEventListener("click", () => {
    const on = !large();
    localStorage.setItem("largeText", on ? "1" : "0");
    document.documentElement.classList.toggle("large-text", on);
    label();
  });
  label();
  return h("div", { class: "text-size-choice" }, btn);
}
