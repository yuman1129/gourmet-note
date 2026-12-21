// 初回設定画面
import { store } from '../db/store.js';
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
        h('h2', {}, 'はじめに教えてください'),
        h('p', { class: 'muted' }, '厚生労働省「日本人の食事摂取基準（2025年版）」から、あなたの1日の目標値を計算します。入力した内容はこの端末の中だけに保存されます。'),
        profileForm(
          null,
          async (profile) => {
            await store.saveProfile(profile);
            app.setProfile(profile);
            app.go('home');
            app.render();
          },
          'はじめる',
        ),
      ),
    ),
  );
}
