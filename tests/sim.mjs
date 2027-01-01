// 확률 시뮬레이션 시험. 실행: npm test
// 표에 적힌 확률과 실제 판정 결과가 통계 오차 범위(표준편차의 4배) 안에서 같은지 확인한다.
import { readFileSync } from 'node:fs';
import { PPM, baseProbs, finalProbs, resolve } from '../src/logic/enhance.js';
import { drawCard, itemChances, gradeSum } from '../src/logic/cards.js';
import { rollAwaken, applyAwaken, itemStat } from '../src/logic/awaken.js';
import { newSeed, commitOf, fairRoll, verifyLog } from '../src/logic/fair.js';
import { previewAttempt, attemptEnhance } from '../src/logic/attempt.js';

const load = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const E = load('enhance.json'), C = load('cards.json'), M = load('metals.json');

let pass = 0, fail = 0;
function check(name, ok, info = '') {
  if (ok) pass++; else fail++;
  console.log((ok ? '  통과 ' : '  실패 ') + name + (info ? '  ' + info : ''));
}
// 빠른 시험용 난수(고정 시드라 결과가 매번 같다). 실제 게임은 fair.js를 쓴다.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20270101);
const roll = () => Math.floor(rnd() * PPM);
const within = (obs, p, n) => Math.abs(obs / n - p) <= 4 * Math.sqrt((p * (1 - p)) / n) + 1e-12;
const pct = (x) => (x * 100).toFixed(4) + '%';

console.log('\n[1] 강화 확률표: 합이 100%이고 기획서 표와 같은가');
for (const lv of [0, 5, 7, 10, 12, 15, 20, 25, 30, 50, 56, 100, 1000, 9999, 1000000]) {
  const p = baseProbs(lv, E);
  const sum = p.success + p.stay + p.down + p.destroy;
  check(`+${lv} 합 100%`, sum === PPM && Math.min(p.success, p.stay, p.down, p.destroy) >= 0,
    `성공 ${pct(p.success / PPM)} 유지 ${pct(p.stay / PPM)} 하락 ${pct(p.down / PPM)} 파괴 ${pct(p.destroy / PPM)}`);
}
const doc = { 0: [100, 0, 0, 0], 5: [65.9, 34.1, 0, 0], 7: [55.8, 24.2, 20, 0], 10: [43.4, 36.6, 20, 0],
  12: [36.8, 42.2, 20, 1], 15: [28.6, 47.4, 20, 4], 20: [18.9, 52.1, 20, 9], 25: [12.4, 53.6, 20, 14],
  30: [8.2, 52.8, 20, 19], 50: [1.5, 53.5, 20, 25], 56: [1, 54, 20, 25], 9999: [1, 54, 20, 25] };
for (const [lv, exp] of Object.entries(doc)) {
  const p = baseProbs(+lv, E);
  const got = [p.success, p.stay, p.down, p.destroy].map((x) => Math.round(x / 1000) / 10);
  check(`+${lv} 기획서 표와 일치`, got.every((g, i) => Math.abs(g - exp[i]) < 0.051), got.join('/'));
}

console.log('\n[2] 강화 100만 회: 실제 결과가 표시 확률과 같은가');
const N = 1_000_000;
for (const lv of [5, 10, 15, 20, 30, 56, 9999]) {
  const p = baseProbs(lv, E);
  const cnt = { success: 0, stay: 0, down: 0, destroy: 0 };
  for (let i = 0; i < N; i++) cnt[resolve(p, roll())]++;
  const ok = Object.keys(cnt).every((k) => within(cnt[k], p[k] / PPM, N));
  check(`+${lv}`, ok, Object.keys(cnt).map((k) => `${k} 기대 ${pct(p[k] / PPM)} 실제 ${pct(cnt[k] / N)}`).join(' | '));
}

console.log('\n[3] 아이템 보정: 기획서 예시와 같은가 (+56 이후)');
const ex = [
  [[], [1, 54, 20, 25]],
  [['blessing_hammer'], [11, 44, 20, 25]],
  [['divine_ember'], [31, 24, 20, 25]],
  [['divine_ember', 'divine_ember'], [61, 0, 14, 25]],
  [['divine_ember', 'ward_charm', 'fixing_nail'], [31, 69, 0, 0]],
  [['genesis_flame'], [100, 0, 0, 0]],
];
for (const [items, exp] of ex) {
  const p = finalProbs(56, E, items);
  const got = [p.success, p.stay, p.down, p.destroy].map((x) => x / 10000);
  check(items.join('+') || '없음', got.every((g, i) => g === exp[i]) && got.reduce((a, b) => a + b) === 100, got.join('/'));
}
{
  const p = finalProbs(9999, E, ['genesis_flame']);
  let all = true;
  for (let i = 0; i < N; i++) if (resolve(p, roll()) !== 'success') { all = false; break; }
  check('창세의 불꽃: +9999에서 100만 회 모두 성공', all);
  const p2 = finalProbs(20, E, ['divine_ember', 'blessing_hammer', 'blessing_dust']);
  let s = 0;
  for (let i = 0; i < N; i++) if (resolve(p2, roll()) === 'success') s++;
  check('+20에 불씨+망치+가루: 실제 성공률이 표시와 같다', within(s, p2.success / PPM, N),
    `표시 ${pct(p2.success / PPM)} 실제 ${pct(s / N)}`);
  let threw = false;
  try { finalProbs(5, E, ['blessing_dust', 'blessing_dust', 'blessing_dust', 'blessing_dust']); } catch { threw = true; }
  check('아이템 4개는 거부', threw);
}

console.log('\n[4] 카드 2,000만 장: 등급·재료 비율이 공개 확률과 같은가');
check('등급 확률 합 100%', gradeSum(C) === PPM);
{
  const NC = 20_000_000;
  const g = {}, it = {};
  for (let i = 0; i < NC; i++) {
    const r = drawCard(C, roll(), roll());
    g[r.grade] = (g[r.grade] || 0) + 1;
    const key = r.item + (r.qty > 1 ? ' x' + r.qty : '');
    it[key] = (it[key] || 0) + 1;
  }
  for (const gr of C.grades) {
    check(`등급 ${gr.name}`, within(g[gr.id] || 0, gr.ppm / PPM, NC), `기대 ${pct(gr.ppm / PPM)} 실제 ${pct((g[gr.id] || 0) / NC)}`);
  }
  const ch = itemChances(C);
  for (const key of ['blessing_dust', 'blessing_hammer', 'divine_ember', 'genesis_flame', 'iron', 'adamantium']) {
    check(`재료 ${C.itemNames[key]}`, within(it[key] || 0, ch[key] / PPM, NC), `기대 ${pct(ch[key] / PPM)} 실제 ${pct((it[key] || 0) / NC)}`);
  }
  const exp = { blessing_dust: 10000, blessing_hammer: 3000, divine_ember: 800, genesis_flame: 200 };
  check('강화 확률 아이템 획득 확률이 기획서와 같다(1% / 0.3% / 0.08% / 0.02%)',
    Object.entries(exp).every(([k, v]) => Math.abs(ch[k] - v) < 1e-6));
}

console.log('\n[5] 각성 100만 회: 금속별 확률·종류 비율');
for (const m of M.metals) {
  let n = 0;
  const types = {};
  for (let i = 0; i < N; i++) {
    const item = { slot: 'weapon', metal: m.id, level: 10 };
    const r = rollAwaken(item, M, roll(), roll(), roll());
    if (r) { n++; types[r.type] = (types[r.type] || 0) + 1; }
  }
  const tot = M.awakenTypes.reduce((a, t) => a + t.weight, 0);
  const typesOk = M.awakenTypes.every((t) => within(types[t.id] || 0, t.weight / tot, n));
  check(`${m.name} 각성`, within(n, m.awakenPpm / PPM, N) && typesOk, `기대 ${pct(m.awakenPpm / PPM)} 실제 ${pct(n / N)}`);
}
{
  const item = { slot: 'weapon', metal: 'iron', level: 20 };
  for (let i = 0; i < 4; i++) applyAwaken(item, M, 'tier_up', 0);
  const ada = { slot: 'weapon', metal: 'adamantium', level: 20 };
  check('철 + 재질 승급 4번 = 아다만티움과 같은 능력치', item.metal === 'adamantium' && itemStat(item, M, E) === itemStat(ada, M, E));
  applyAwaken(item, M, 'tier_up', 0);
  check('아다만티움에서 승급하면 초월(1.5배)', item.transcend === 1 && Math.abs(itemStat(item, M, E) / itemStat(ada, M, E) - 1.5) < 1e-9);
  applyAwaken(item, M, 'mythic_mark', 0); applyAwaken(item, M, 'mythic_mark', 0);
  check('신화 각인은 1회만, 두 번째는 고대의 힘으로 대체', item.mythicMark === true && item.ancient === 1);
}

console.log('\n[6] 검증 가능한 난수: 고르게 나오고, 공개된 시드로 다시 계산하면 일치하는가');
{
  const seed = newSeed(), commit = await commitOf(seed), client = 'player-test';
  const NF = 200_000, bins = new Array(10).fill(0);
  const log = [];
  for (let i = 0; i < NF; i++) {
    const r = await fairRoll(seed, client, i, 'enhance');
    bins[Math.floor(r / 100000)]++;
    if (i < 500) log.push({ nonce: i, label: 'enhance', roll: r });
  }
  check('10개 구간에 고르게 분포', bins.every((b) => within(b, 0.1, NF)), bins.join(','));
  const v = await verifyLog(seed, commit, client, log);
  check('공개된 시드로 500건 재계산 → 전부 일치', v.ok && v.checked === 500);
  const bad = log.map((e) => ({ ...e })); bad[123].roll = (bad[123].roll + 1) % PPM;
  check('기록을 한 건이라도 바꾸면 검증 실패', !(await verifyLog(seed, commit, client, bad)).ok);
  check('다른 시드를 내밀면 검증 실패', !(await verifyLog(newSeed(), commit, client, log)).ok);
}

console.log('\n[7] 강화 한 번(화면이 쓰는 함수): 미리 본 확률 = 실제 판정, 결과 반영');
{
  const mk = (level, metal = 'iron') => ({ id: 1, slot: 'weapon', part: 'sword', metal, level });
  const R = (enhance, awaken = PPM - 1, awakenType = 0, awakenPick = 0) => ({ enhance, awaken, awakenType, awakenPick });

  // 미리 보기 값이 판정 함수 값과 같다
  let same = true;
  for (const lv of [0, 7, 12, 20, 56, 100, 1000]) {
    const pv = previewAttempt(mk(lv), E, M);
    const fp = finalProbs(lv, E, []);
    const r = attemptEnhance(mk(lv), { stones: 1e9 }, E, M, [], R(0));
    if (JSON.stringify(pv.probs) !== JSON.stringify(fp) || JSON.stringify(r.probs) !== JSON.stringify(fp)) same = false;
    if (pv.probs.success + pv.probs.stay + pv.probs.down + pv.probs.destroy !== PPM) same = false;
  }
  check('미리 본 확률과 실제 판정에 쓰인 확률이 같고 합 100%', same);
  check('미리 본 각성 확률이 금속 표와 같다', M.metals.every((m) => previewAttempt(mk(3, m.id), E, M).awakenPpm === m.awakenPpm));

  // 구간 경계: +12 기준 [성공][유지][하락][파괴]
  const p12 = finalProbs(12, E, []);
  const at = (roll) => { const it = mk(12); const r = attemptEnhance(it, { stones: 100 }, E, M, [], R(roll)); return { it, r }; };
  let a = at(p12.success - 1);
  check('성공 구간 마지막 숫자 → 성공, +1', a.r.outcome === 'success' && a.it.level === 13 && a.r.levelBefore === 12);
  a = at(p12.success);
  check('유지 구간 첫 숫자 → 유지, 단계 그대로', a.r.outcome === 'stay' && a.it.level === 12);
  a = at(p12.success + p12.stay);
  check('하락 구간 첫 숫자 → 하락, -1', a.r.outcome === 'down' && a.it.level === 11);
  a = at(PPM - 1);
  check('파괴 구간 → 파괴 표시, 단계는 건드리지 않음', a.r.outcome === 'destroy' && a.r.destroyed && a.it.level === 12);

  // 강화석
  const bag = { stones: 5 };
  attemptEnhance(mk(12), bag, E, M, [], R(0));
  check('강화석이 비용만큼 줄어든다(+12는 3개)', bag.stones === 2);
  let threw = false; const before = mk(12);
  try { attemptEnhance(before, bag, E, M, [], R(0)); } catch { threw = true; }
  check('강화석이 모자라면 거부하고 아무것도 바뀌지 않는다', threw && bag.stones === 2 && before.level === 12 && !before.history);

  // 각성: 성공했을 때만, 각성 확률 구간 안에서만
  const iron = M.metals[0];
  let it = mk(0); let r = attemptEnhance(it, { stones: 9 }, E, M, [], R(0, iron.awakenPpm - 1, 0, 0));
  check('성공 + 각성 구간 → 각성 기록', r.awaken && it.awakenings.length === 1 && r.usedRolls.includes('awakenType'));
  it = mk(0); r = attemptEnhance(it, { stones: 9 }, E, M, [], R(0, iron.awakenPpm, 0, 0));
  check('성공 + 각성 구간 밖 → 각성 없음', r.outcome === 'success' && r.awaken === null && !it.awakenings);
  it = mk(12); r = attemptEnhance(it, { stones: 9 }, E, M, [], R(p12.success, 0, 0, 0));
  check('성공이 아니면 각성 판정을 하지 않는다', r.awaken === null && r.usedRolls.join() === 'enhance');

  // 이력과 상한 없음
  it = mk(0); const b2 = { stones: 1e12 }; let ok = true;
  for (let i = 0; i < 200000 && ok; i++) {
    const lv = it.level;
    const res = attemptEnhance(it, b2, E, M, [], R(roll(), roll(), roll(), roll()));
    if (res.destroyed) { it = mk(0); continue; }
    if (Math.abs(it.level - lv) > 1 || it.level < 0) ok = false;
  }
  check('20만 번 연속 시도: 단계는 한 번에 1칸씩만 움직이고 0 아래로 내려가지 않는다', ok);
  it = mk(5); for (let i = 0; i < 10; i++) attemptEnhance(it, b2, E, M, [], R(PPM - 1));
  check('시도 횟수가 장비에 기록된다', it.history.attempts === 10 && it.history.stay === 10);
  for (const lv of [100, 1000, 1000000]) {
    it = mk(lv); r = attemptEnhance(it, b2, E, M, [], R(0));
    check(`+${lv}에서도 시도된다(상한 없음)`, r.outcome === 'success' && it.level === lv + 1 && Number.isFinite(itemStat(mk(100), M, E)));
  }
}

console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
