// 카드 뽑기 판정. roll 두 개(등급용, 재료용)를 받아 결과를 돌려준다.
import { PPM } from './enhance.js';

/** gradeRoll, itemRoll: 0 이상 1,000,000 미만 정수 */
export function drawCard(cfg, gradeRoll, itemRoll) {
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
  return { grade: grade.id, item: entry.item, qty: entry.qty };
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

export function gradeSum(cfg) {
  return cfg.grades.reduce((a, g) => a + g.ppm, 0);
}
