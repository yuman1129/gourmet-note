import { describe, expect, it } from 'vitest';
import { parseItem, parseMealText, portionMultiplier, splitItems } from '../js/domain/parse.js';

describe('splitItems', () => {
  it('読点・カンマ・改行・＋で分ける', () => {
    expect(splitItems('ラーメン、ライス,からあげ\nみそ汁＋サラダ')).toEqual(['ラーメン', 'ライス', 'からあげ', 'みそ汁', 'サラダ']);
  });
});

describe('parseItem', () => {
  it('数と単位を取り出す', () => {
    expect(parseItem('からあげ2個')).toMatchObject({ query: 'からあげ', multiplier: 2, grams: null });
    expect(parseItem('ごはん 1.5杯')).toMatchObject({ query: 'ごはん', multiplier: 1.5 });
    expect(parseItem('おにぎり二つ')).toMatchObject({ query: 'おにぎり', multiplier: 2 });
  });
  it('大盛り・半分などを倍率にする', () => {
    expect(parseItem('ごはん大盛り')).toMatchObject({ query: 'ごはん', multiplier: 1.5 });
    expect(parseItem('ラーメン半分')).toMatchObject({ query: 'ラーメン', multiplier: 0.5 });
  });
  it('グラム指定を取り出す', () => {
    expect(parseItem('納豆 45g')).toMatchObject({ query: '納豆', grams: 45, multiplier: 1 });
  });
  it('数字だけの名前は数として扱わない', () => {
    expect(parseItem('7')).toMatchObject({ query: '7', multiplier: 1 });
  });
});

describe('parseMealText', () => {
  it('空の項目を除いてまとめて解析する', () => {
    const r = parseMealText('ラーメン、、ライス大盛り、');
    expect(r.map((x) => [x.query, x.multiplier])).toEqual([
      ['ラーメン', 1],
      ['ライス', 1.5],
    ]);
  });
});

describe('portionMultiplier', () => {
  it('1人前の目安と単位が同じなら、その数で割る', () => {
    expect(portionMultiplier(parseItem('からあげ2個'), '3個')).toBeCloseTo(2 / 3);
    expect(portionMultiplier(parseItem('ぎょうざ10個'), '5個')).toBe(2);
  });
  it('単位が違う・単位がないときは数をそのまま倍率にする', () => {
    expect(portionMultiplier(parseItem('ごはん2杯'), '茶碗1杯')).toBe(2);
    expect(portionMultiplier(parseItem('納豆2'), '1パック')).toBe(2);
    expect(portionMultiplier(parseItem('ごはん大盛り'), '茶碗1杯')).toBe(1.5);
  });
});

describe('飲み物の量', () => {
  it('ml・cc・Lを読み取る', () => {
    expect(parseItem('コーラ 500ml')).toMatchObject({ query: 'コーラ', grams: 500, ml: 500 });
    expect(parseItem('水350cc')).toMatchObject({ query: '水', ml: 350 });
    expect(parseItem('お茶1.5L')).toMatchObject({ query: 'お茶', ml: 1500 });
    expect(parseItem('納豆45g')).toMatchObject({ grams: 45, ml: null });
  });
});
