// 카드 뽑기 판정. roll 두 개(등급용, 재료용)를 받아 결과를 돌려준다.
// 축복 데이터(blessCfg)를 함께 주면 세 번째 숫자(축복용)로 축복받은 재료인지도 정한다(기획서 5-9).
import { PPM } from './enhance.js';
import { blessChance, isBlessedRoll } from './bless.js';

/** gradeRoll, itemRoll, blessRoll: 0 이상 1,000,000 미만 정수. 등급과 재료는 blessCfg·blessRoll과 상관없이 같다. */
export function drawCard(cfg, gradeRoll, itemRoll, blessCfg = null, blessRoll = null) {
  let acc = 0;
  let grade = cfg.grades[cfg.grades.length - 1];
  for (const g of cfg.grades) {
    acc += g.ppm;
    if (gradeRoll < acc) { grade = g; break; }
  }
  const total = grade.pool.reduce((a, e) => a + e.weight, 0);
  const pick = (itemRoll / PPM) * total;
  let w = 0;
  let entry = grade.pool[grade.pool.length - 1];
  for (const e of grade.pool) {
    w += e.weight;
    if (pick < w) { entry = e; break; }
  }
  const card = { grade: grade.id, item: entry.item, qty: entry.qty };
  if (blessCfg) card.blessed = isBlessedRoll(entry.item, blessCfg, blessRoll);
  return card;
}

/** 카드 1장당 각 재료의 획득 확률(ppm). 확률 화면과 설명서가 이 값을 그대로 표시한다. */
export function itemChances(cfg) {
  const out = {};
  for (const g of cfg.grades) {
    const total = g.pool.reduce((a, e) => a + e.weight, 0);
    for (const e of g.pool) {
      const key = e.item + (e.qty > 1 ? ' x' + e.qty : '');
      out[key] = (out[key] || 0) + (g.ppm * e.weight) / total;
    }
  }
  return out;
}

/** 카드 1장에서 각 재료가 "축복받은 것"으로 나올 확률(ppm). 키는 itemChances와 같다. 대상이 아닌 재료는 0 */
export function blessedChances(cfg, blessCfg) {
  const out = {};
  for (const [key, ppm] of Object.entries(itemChances(cfg))) out[key] = (ppm * blessChance(key.split(' x')[0], blessCfg)) / PPM;
  return out;
}

export function gradeSum(cfg) {
  return cfg.grades.reduce((a, g) => a + g.ppm, 0);
}
