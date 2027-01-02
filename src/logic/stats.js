// 기대치 대 실제 통계. 화면 코드 없이 숫자만 다룬다.
// 시도할 때마다 "그때 화면에 보였던 확률"을 더해 두고(기대 횟수), 실제로 나온 횟수와 나란히 센다.
// 단위: 기대 횟수 e = 확률(ppm)의 합, 분산 v = p×(1-p)의 합(ppm 단위로 반올림한 정수).
import { PPM } from './enhance.js';
import { blessChance } from './bless.js';

export const OUTCOMES = ['success', 'stay', 'down', 'destroy'];
export const BAND_LEVELS = 10; // 강화 통계를 묶는 단계 수(+0~9, +10~19, …)
export const SIGMA_LIMIT = 4;  // 정상 범위 = 기대 횟수 ± 표준편차의 4배(자동 시험과 같은 기준)

const variance = (ppm) => Math.round((ppm * (PPM - ppm)) / PPM);
const isCount = (n) => Number.isInteger(n) && n >= 0;

export function newStats() {
  return { enhance: {}, awaken: {}, cards: { n: 0, grades: {} } };
}

/** 셈 한 칸: n = 시도 수, a = 실제 횟수, e = 기대 횟수(ppm 합), v = 분산(ppm 합) */
const newCell = () => ({ n: 0, a: 0, e: 0, v: 0 });
function addTo(cell, ppm, happened) {
  cell.n += 1;
  cell.a += happened ? 1 : 0;
  cell.e += ppm;
  cell.v += variance(ppm);
}

export const bandOf = (level) => Math.floor(level / BAND_LEVELS);
export function bandLabel(band) {
  const from = band * BAND_LEVELS;
  return `+${from}~${from + BAND_LEVELS - 1}`;
}

/** 강화 한 번의 결과(attemptEnhance가 돌려준 값)를 통계에 더한다. */
export function recordEnhance(stats, r) {
  const band = (stats.enhance[bandOf(r.levelBefore)] ||= Object.fromEntries(OUTCOMES.map((k) => [k, newCell()])));
  for (const k of OUTCOMES) addTo(band[k], r.probs[k], r.outcome === k);
  if (r.outcome === 'success') addTo((stats.awaken[r.metalBefore] ||= newCell()), r.awakenPpm, !!r.awaken);
}

/**
 * 카드 한 장의 결과를 통계에 더한다. 기대 횟수는 그때의 등급 확률표 그대로.
 * 축복 대상 재료가 나온 카드는 축복 칸(cards.bless)에도 센다(기획서 5-9).
 */
export function recordCard(stats, cardCfg, card, blessCfg = null) {
  stats.cards.n += 1;
  for (const g of cardCfg.grades) addTo((stats.cards.grades[g.id] ||= newCell()), g.ppm, card.grade === g.id);
  const ppm = blessChance(card.item, blessCfg);
  if (ppm) addTo((stats.cards.bless ||= newCell()), ppm, !!card.blessed);
}

/**
 * 셈 한 칸을 화면에 보여 줄 값으로 바꾼다.
 * expected = 기대 횟수, low~high = 정상 범위(횟수), ok = 실제 횟수가 그 안에 있는가
 */
export function judge(cell) {
  const expected = cell.e / PPM;
  const spread = SIGMA_LIMIT * Math.sqrt(cell.v / PPM);
  const low = Math.max(0, Math.ceil(expected - spread - 1e-9));
  const high = Math.min(cell.n, Math.floor(expected + spread + 1e-9));
  return { n: cell.n, actual: cell.a, expected, low, high, ok: cell.a >= low && cell.a <= high };
}

/** 여러 칸을 하나로 합친다(전체 합계용). */
export function sumCells(cells) {
  const out = newCell();
  for (const c of cells) { out.n += c.n; out.a += c.a; out.e += c.e; out.v += c.v; }
  return out;
}

/** 강화 통계 표: 묶음별 줄 + 전체 줄. 각 줄 = { label, n, success, stay, down, destroy }(각각 judge 결과) */
export function enhanceRows(stats) {
  const bands = Object.keys(stats.enhance).map(Number).sort((x, y) => x - y);
  const row = (label, get) => {
    const cells = Object.fromEntries(OUTCOMES.map((k) => [k, judge(get(k))]));
    return { label, n: cells.success.n, ...cells };
  };
  const rows = bands.map((b) => row(bandLabel(b), (k) => stats.enhance[b][k]));
  const total = row('전체', (k) => sumCells(bands.map((b) => stats.enhance[b][k])));
  return { rows, total };
}

const validCell = (c) => c && [c.n, c.a, c.e, c.v].every(isCount) && c.a <= c.n;
/** 저장에서 읽은 통계가 쓸 수 있는 모양인지 */
export function validStats(s) {
  return !!s && typeof s === 'object'
    && s.enhance && typeof s.enhance === 'object'
    && Object.entries(s.enhance).every(([b, row]) => isCount(Number(b)) && row && OUTCOMES.every((k) => validCell(row[k])))
    && s.awaken && typeof s.awaken === 'object' && Object.values(s.awaken).every(validCell)
    && s.cards && isCount(s.cards.n) && s.cards.grades && typeof s.cards.grades === 'object'
    && Object.values(s.cards.grades).every(validCell)
    && (s.cards.bless === undefined || validCell(s.cards.bless)); // 축복 칸은 축복 기능이 생긴 뒤의 저장에만 있다
}
