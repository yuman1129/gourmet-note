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

export function renderOnboarding(view, app) {
  const iosFirst =
    !isStandalone() && (detectPlatform() === "ios" || isInAppBrowser());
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
          "追加したら、ホーム画面の「グルメノート」のアイコンから開いて、続きの設定をしてください。（Safari のままで設定すると、ホーム画面から開いたときに設定が引きつがれません）",
        ),
      textSizeChoice(),
      wrapIfIos(
        iosFirst,
        h(
          "div",
          { class: "card" },
          h("h2", {}, "はじめに、あなたのことを教えてください"),
          h(
            "p",
            { class: "muted small" },
            "年齢や職業から、厚生労働省「日本人の食事摂取基準（2025年版）」をもとに1日の目標を計算します。入力した内容はこのスマホの中だけに保存され、次に開いたときもそのまま使えます。あとからマイページで変えられます。",
          ),
          h(
            "button",
            {
              class: "btn block skip-btn",
              type: "button",
              onclick: async () => {
                await store.saveProfile(DEFAULT_PROFILE);
                app.setProfile(DEFAULT_PROFILE);
                sessionStorage.setItem("welcome", "1");
                app.go("settings");
              },
            },
            "あとで設定して、すぐ記録をはじめる",
          ),
          h("p", { class: "divider" }, "または"),
          profileForm(
            null,
            async (profile) => {
              await store.saveProfile(profile);
              app.setProfile(profile);
              sessionStorage.setItem("welcome", "1");
              app.go("settings");
            },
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
