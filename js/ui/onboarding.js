// 初回設定画面
import { store } from '../db/store.js';
import { DEFAULT_PROFILE } from '../domain/dri.js';
import { h } from './dom.js';
import { NAME, mascot } from './mascot.js';
import { profileForm } from './profile-form.js';

export function renderOnboarding(view, app) {
  view.append(
    h(
      'section',
      { class: 'onboarding' },
      h('div', { class: 'hero' }, mascot('happy', 132), h('h1', {}, 'グルメノート'), h('p', {}, `はじめまして、案内役の${NAME}だよ。\n足りない栄養素と、次に食べるといいものを\nいっしょに見つけよう！`)),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'はじめに、あなたのことを教えてください'),
        h('p', { class: 'muted small' }, '年齢や職業から、厚生労働省「日本人の食事摂取基準（2025年版）」をもとに1日の目標を計算します。入力した内容はこのスマホの中だけに保存され、次に開いたときもそのまま使えます。あとからマイページで変えられます。'),
        h(
          'button',
          {
            class: 'btn block skip-btn',
            type: 'button',
            onclick: async () => {
              await store.saveProfile(DEFAULT_PROFILE);
              app.setProfile(DEFAULT_PROFILE);
              sessionStorage.setItem('welcome', '1');
              app.go('settings');
            },
          },
          'あとで設定して、すぐ記録をはじめる',
        ),
        h('p', { class: 'divider' }, 'または'),
        profileForm(
          null,
          async (profile) => {
            await store.saveProfile(profile);
            app.setProfile(profile);
            sessionStorage.setItem('welcome', '1');
            app.go('settings');
          },
          'はじめる',
        ),
      ),
    ),
  );
}
