// 食事の時間: 何時に、どれくらい食べたか。食事どうしの間隔を見る
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
export const formatMinutes = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const formatDuration = (min) => (min >= 60 ? `${Math.floor(min / 60)}時間${min % 60 ? `${min % 60}分` : ''}` : `${min}分`);

/**
 * その日の記録を、近い時間（30分以内）ごとに1回の「食事」にまとめる
 * @param {object[]} entries その日の記録（eatenAt がないものは除く）
 * @param {(entry) => {energy:number, protein:number}} nutrientsOf 記録1件の栄養
 */
export function mealEvents(entries, nutrientsOf) {
  const timed = entries.filter((e) => e.eatenAt && e.ref.type !== 'water').map((e) => ({ e, min: toMinutes(e.eatenAt) })).sort((a, b) => a.min - b.min);
  const events = [];
  for (const { e, min } of timed) {
    const n = nutrientsOf(e);
    const last = events.at(-1);
    if (last && min - last.end <= 30) {
      last.end = min;
      last.energy += n.energy;
      last.protein += n.protein;
      last.entries.push(e);
    } else {
      events.push({ start: min, end: min, energy: n.energy, protein: n.protein, entries: [e] });
    }
  }
  // 前の食事からの間隔
  events.forEach((ev, i) => {
    ev.gap = i === 0 ? null : ev.start - events[i - 1].end;
  });
  return events;
}

/** 最後に食べてからの時間（分）。今日以外や記録がなければ null */
export function minutesSinceLast(events, nowMinutes) {
  const last = events.at(-1);
  return last && nowMinutes >= last.end ? nowMinutes - last.end : null;
}

// 筋トレ中のたんぱく質のとり方（ISSN 2017）: 1回に体重1kgあたり0.25g（20〜40g）を、3〜4時間おきに
export const PROTEIN_PER_MEAL_PER_KG = 0.25;
export const PROTEIN_SPACING = [180, 240];
