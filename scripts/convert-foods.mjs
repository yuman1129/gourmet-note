// 日本食品標準成分表（八訂）増補2023年 の Excel を、アプリで使う JSON に変換するスクリプト。
// 使い方: npm run fetch-data && npm run build-data
import ExcelJS from 'exceljs';
import { writeFile } from 'node:fs/promises';
import { NUTRIENT_KEYS } from '../js/domain/nutrients.js';

const SRC = new URL('../data/raw/seibunhyo-8th-2023.xlsx', import.meta.url);
const OUT = new URL('../data/foods.json', import.meta.url);

// 成分識別子（Excel 12行目）→ アプリ内のキー。左にあるものほど優先して使う。
const SOURCE_COLUMNS = {
  energy: ['ENERC_KCAL'],
  protein: ['PROTCAA', 'PROT-'],
  fat: ['FATNLEA', 'FAT-'],
  carbs: ['CHOAVLDF-', 'CHOCDF-'],
  fiber: ['FIB-'],
  salt: ['NACL_EQ'],
  calcium: ['CA'],
  iron: ['FE'],
  vitA: ['VITA_RAE'],
  vitD: ['VITD'],
  vitB1: ['THIA'],
  vitB2: ['RIBF'],
  vitC: ['VITC'],
};

/**
 * 成分表のセル値を数値にする。
 * "(1.2)" = 推定値 → 1.2 / "Tr" = 微量 → 0 / "(0)" = 推定ゼロ → 0 / "-" = 未測定 → null
 */
export function parseCell(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return raw;
  const s = String(raw).trim().replace(/^\((.*)\)$/, '$1');
  if (s === '' || s === '-' || s === '*') return null;
  if (s === 'Tr') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** ExcelJS のセル値（数式・リッチテキストを含む）を素の値にする */
function plain(value) {
  if (value && typeof value === 'object') {
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('result' in value) return value.result;
  }
  return value;
}

/** 食品名の全角スペースや［］をそろえ、表示用に整える */
export function cleanName(name) {
  return String(name)
    .replace(/\u3000+/g, ' ')
    .replace(/［|］/g, (c) => (c === '［' ? '[' : ']'))
    .replace(/\s+/g, ' ')
    .trim();
}

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(SRC);
  const ws = wb.getWorksheet('表全体');

  // 成分識別子の行を探す
  let idRow;
  ws.eachRow((row, i) => {
    if (!idRow && row.values.includes('ENERC_KCAL')) idRow = i;
  });
  const ids = ws.getRow(idRow).values.map((v) => (typeof v === 'string' ? v.trim() : v));
  const colOf = (code) => ids.indexOf(code);

  const foods = [];
  ws.eachRow((row, i) => {
    if (i <= idRow) return;
    const v = row.values; // 1始まり
    const id = plain(v[2]);
    if (!/^\d{5}$/.test(String(id ?? ''))) return;
    const values = NUTRIENT_KEYS.map((key) => {
      for (const code of SOURCE_COLUMNS[key]) {
        const n = parseCell(plain(v[colOf(code)]));
        if (n !== null) return n;
      }
      return null;
    });
    foods.push({ id: String(id), g: Number(plain(v[1])), n: cleanName(plain(v[4])), v: values });
  });

  const out = {
    source: '日本食品標準成分表（八訂）増補2023年（文部科学省）',
    sourceUrl: 'https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html',
    unit: '可食部100gあたり',
    keys: NUTRIENT_KEYS,
    foods,
  };
  await writeFile(OUT, JSON.stringify(out));
  console.log(`foods.json: ${foods.length} 食品を書き出しました`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
