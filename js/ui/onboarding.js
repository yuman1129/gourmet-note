// 初回設定画面
import { store } from '../db/store.js';
import { DEFAULT_PROFILE } from '../domain/dri.js';
import { h } from './dom.js';
import { profileForm } from './profile-form.js';

export function renderOnboarding(view, app) {
  view.append(
    h(
      'section',
      { class: 'onboarding' },
      h('div', { class: 'hero' }, h('img', { src: 'icons/icon.svg', alt: '', width: 72, height: 72 }), h('h1', {}, 'グルメノート'), h('p', {}, '食べたものを記録すると、足りない栄養素と\n次に食べるといいものがわかります。')),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'あなたに合った目標を計算します'),
        h('p', { class: 'muted small' }, '厚生労働省「日本人の食事摂取基準（2025年版）」から1日の目標を計算します。入力した内容はこの端末の中だけに保存されます。あとからいつでも変えられます。'),
        h(
          'button',
          {
            class: 'btn block skip-btn',
            type: 'button',
            onclick: async () => {
              await store.saveProfile(DEFAULT_PROFILE);
              app.setProfile(DEFAULT_PROFILE);
              app.go('log');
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
            app.go('home');
          },
          'はじめる',
        ),
      ),
    ),
  );
}
