// 확률 시뮬레이션 시험. 실행: npm test
// 표에 적힌 확률과 실제 판정 결과가 통계 오차 범위(표준편차의 4배) 안에서 같은지 확인한다.
import { readFileSync, existsSync } from 'node:fs';
import { PPM, baseProbs, finalProbs, resolve, itemEffect } from '../src/logic/enhance.js';
import { drawCard, itemChances, blessedChances, gradeSum } from '../src/logic/cards.js';
import { blessedId, isBlessedId, baseId, blessChance, isBlessedRoll, blessedName, blessOf, blessCount, fullyBlessed, blessUseTag } from '../src/logic/bless.js';
import { rollAwaken, applyAwaken, itemStat, awakenTypeOf } from '../src/logic/awaken.js';
import { newSeed, commitOf, fairRoll, verifyLog } from '../src/logic/fair.js';
import { previewAttempt, attemptEnhance, canAddItem, canUseBlessedStone, awakenPpmFor } from '../src/logic/attempt.js';
import { dayIndex, dayLabel, msUntilNextDay, refreshCards, refillMinutes, refillIndex, msUntilNextRefill } from '../src/logic/daily.js';
import { countOf, addMaterial, materialGrades, grantStarter, drawOne, canCraft, craft, craftPlan, buryItem, graveView, openParts, isHiddenPart, shownItems, discardItem } from '../src/logic/bag.js';
import { newState, serialize, parse } from '../src/logic/save.js';
import { elementOf, elementOfRune, canApplyRune, applyRune } from '../src/logic/element.js';
import { lookOf, formOf, lookNames, nextLookLevel, effectsOf, effectNames, baseEffectNames, nextEffectLevel, blessRate, cardAurora, cardHint, cardSound, bestCardSound, runeSound, optionSound, fusionSound, fusionSequenceSound } from '../src/logic/look.js';
import { tableOf, unopenedCount, waitingCount, dealCount, dealTable, openCard, openAll, validTable } from '../src/logic/table.js';
import { OUTCOMES, newStats, recordEnhance, recordCard, judge, enhanceRows, bandOf, validStats } from '../src/logic/stats.js';
import { dataTag, optionTag, blessTag, fusionTag, cardLabels, appendLog, cardContexts, optionContexts, fusionContexts, replayLog, verifyDay } from '../src/logic/record.js';
import { rankPoints, rankIndexOf, rankOf, rankedStat } from '../src/logic/rank.js';
import { FUSION_OUTCOMES, FUSION_ROLLS, fusionSum, fusionRange, fusionOutcome, fusionText, fusionOf, isFusable, fuseBlock, canFuse, fuse } from '../src/logic/fusion.js';
import { OPTION_ROLLS, optionSum, optionRange, optionOf, valueCount, valueOf, valueRange, valueChances, optionText, optionSlots, optionTexts, canSocket, socketOption, gemId } from '../src/logic/option.js';

const load = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const E = load('enhance.json'), C = load('cards.json'), M = load('metals.json'), Q = load('equipment.json'), O = load('ornaments.json'), F = load('effects.json'), EL = load('elements.json'), OP = load('options.json'), R = load('ranks.json'), FU = load('fusion.json');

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
    const r = attemptEnhance(mk(lv), { materials: { stone: 1e9 } }, E, M, [], R(0));
    if (JSON.stringify(pv.probs) !== JSON.stringify(fp) || JSON.stringify(r.probs) !== JSON.stringify(fp)) same = false;
    if (pv.probs.success + pv.probs.stay + pv.probs.down + pv.probs.destroy !== PPM) same = false;
  }
  check('미리 본 확률과 실제 판정에 쓰인 확률이 같고 합 100%', same);
  check('미리 본 각성 확률이 금속 표와 같다', M.metals.every((m) => previewAttempt(mk(3, m.id), E, M).awakenPpm === m.awakenPpm));

  // 구간 경계: +12 기준 [성공][유지][하락][파괴]
  const p12 = finalProbs(12, E, []);
  const at = (roll) => { const it = mk(12); const r = attemptEnhance(it, { materials: { stone: 100 } }, E, M, [], R(roll)); return { it, r }; };
  let a = at(p12.success - 1);
  check('성공 구간 마지막 숫자 → 성공, +1', a.r.outcome === 'success' && a.it.level === 13 && a.r.levelBefore === 12);
  a = at(p12.success);
  check('유지 구간 첫 숫자 → 유지, 단계 그대로', a.r.outcome === 'stay' && a.it.level === 12);
  a = at(p12.success + p12.stay);
  check('하락 구간 첫 숫자 → 하락, -1', a.r.outcome === 'down' && a.it.level === 11);
  a = at(PPM - 1);
  check('파괴 구간 → 파괴 표시, 단계는 건드리지 않음', a.r.outcome === 'destroy' && a.r.destroyed && a.it.level === 12);

  // 강화석
  const bag = { materials: { stone: 5 } };
  attemptEnhance(mk(12), bag, E, M, [], R(0));
  check('강화석이 비용만큼 줄어든다(+12는 3개)', bag.materials.stone === 2);
  let threw = false; const before = mk(12);
  try { attemptEnhance(before, bag, E, M, [], R(0)); } catch { threw = true; }
  check('강화석이 모자라면 거부하고 아무것도 바뀌지 않는다', threw && bag.materials.stone === 2 && before.level === 12 && !before.history);

  // 각성: 성공했을 때만, 각성 확률 구간 안에서만
  const iron = M.metals[0];
  let it = mk(0); let r = attemptEnhance(it, { materials: { stone: 9 } }, E, M, [], R(0, iron.awakenPpm - 1, 0, 0));
  check('성공 + 각성 구간 → 각성 기록', r.awaken && it.awakenings.length === 1 && r.usedRolls.includes('awakenType'));
  it = mk(0); r = attemptEnhance(it, { materials: { stone: 9 } }, E, M, [], R(0, iron.awakenPpm, 0, 0));
  check('성공 + 각성 구간 밖 → 각성 없음', r.outcome === 'success' && r.awaken === null && !it.awakenings);
  it = mk(12); r = attemptEnhance(it, { materials: { stone: 9 } }, E, M, [], R(p12.success, 0, 0, 0));
  check('성공이 아니면 각성 판정을 하지 않는다', r.awaken === null && r.usedRolls.join() === 'enhance');

  // 이력과 상한 없음
  it = mk(0); const b2 = { materials: { stone: 1e12 } }; let ok = true;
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

console.log('\n[8] 카드 충전: 정해진 간격마다 들어오고, 3번 치까지만 쌓임(기획서 5-1)');
{
  const t = (iso) => Date.parse(iso);
  check('한국 시간 23:59와 00:00은 다른 날', dayIndex(t('2027-01-01T14:59:59Z')) + 1 === dayIndex(t('2027-01-01T15:00:00Z')));
  check('날짜 표시가 한국 날짜', dayLabel(dayIndex(t('2027-01-01T15:00:00Z'))) === '2027-01-02');
  check('자정까지 남은 시간', msUntilNextDay(t('2027-01-01T14:59:00Z')) === 60000);
  // 정식 규칙: 하루 1번(간격 1440분)
  const CD = { ...C, refillMinutes: 1440 };
  check('간격이 하루면 충전 칸 번호 = 날짜 번호, 남은 시간 = 자정까지', refillIndex(t('2027-01-01T03:00:00Z'), CD) === dayIndex(t('2027-01-01T03:00:00Z')) && msUntilNextRefill(t('2027-01-01T14:59:00Z'), CD) === 60000
    && refillMinutes({}) === 1440 && refillMinutes({ refillMinutes: 0 }) === 1440 && refillMinutes({ refillMinutes: 2.5 }) === 1440);
  const cards = { left: 0, day: null };
  check(`하루 간격: 처음이면 한 번 치 ${C.dailyCards}장`, refreshCards(cards, t('2027-01-01T03:00:00Z'), CD) === C.dailyCards && cards.left === C.dailyCards);
  check('하루 간격: 같은 날 다시 확인해도 늘지 않음', refreshCards(cards, t('2027-01-01T10:00:00Z'), CD) === 0 && cards.left === C.dailyCards);
  cards.left = 0;
  check('하루 간격: 다 뽑으면 그날은 0장(잠김)', refreshCards(cards, t('2027-01-01T14:59:59Z'), CD) === 0 && cards.left === 0);
  check('하루 간격: 자정이 지나면 다시 한 번 치', refreshCards(cards, t('2027-01-01T15:00:00Z'), CD) === C.dailyCards && cards.left === C.dailyCards);
  check('하루 간격: 안 뽑고 하루 더 지나면 2번 치', refreshCards(cards, t('2027-01-02T15:00:01Z'), CD) === C.dailyCards && cards.left === 2 * C.dailyCards);
  refreshCards(cards, t('2027-01-20T15:00:01Z'), CD);
  check(`하루 간격: 오래 안 들어와도 ${C.maxStoredDays}번 치(${C.dailyCards * C.maxStoredDays}장)까지만`, cards.left === C.dailyCards * C.maxStoredDays);
  const d = cards.day;
  check('하루 간격: 시계를 과거로 돌려도 더 주지 않음', refreshCards(cards, t('2027-01-05T00:00:00Z'), CD) === 0 && cards.day === d);

  // 지금 데이터의 간격(테스트 설정 10분)
  const every = refillMinutes(C), stepMs = every * 60000, cap = C.dailyCards * C.maxStoredDays;
  check(`데이터: 충전 간격은 ${every}분(1분 이상의 정수)이고 하루를 나누어떨어뜨린다`, Number.isInteger(C.refillMinutes) && every >= 1 && 1440 % every === 0);
  const base = t('2027-01-01T15:00:00Z'); // 한국 시간 자정 = 충전 칸의 시작
  check('충전 시각은 한국 시간 자정부터 간격만큼씩 끊은 시각이다', refillIndex(base, C) === refillIndex(base - 1, C) + 1 && refillIndex(base + stepMs - 1, C) === refillIndex(base, C) && refillIndex(base + stepMs, C) === refillIndex(base, C) + 1);
  check('다음 충전까지 남은 시간', msUntilNextRefill(base, C) === stepMs && msUntilNextRefill(base + stepMs - 1000, C) === 1000 && msUntilNextRefill(base + 1, C) === stepMs - 1);
  const c2 = { left: 0, day: null };
  check(`처음이면 한 번 치 ${C.dailyCards}장`, refreshCards(c2, base + 1000, C) === C.dailyCards && c2.left === C.dailyCards && c2.every === every);
  check('같은 칸 안에서는 다시 확인해도 늘지 않음', refreshCards(c2, base + stepMs - 1, C) === 0 && c2.left === C.dailyCards);
  c2.left = 0;
  check('다 뽑으면 다음 충전까지 0장', refreshCards(c2, base + stepMs - 1, C) === 0 && c2.left === 0);
  check(`간격(${every}분)이 지나면 다시 ${C.dailyCards}장`, refreshCards(c2, base + stepMs, C) === C.dailyCards && c2.left === C.dailyCards);
  check('안 뽑고 한 칸 더 지나면 2번 치', refreshCards(c2, base + 2 * stepMs + 5, C) === C.dailyCards && c2.left === 2 * C.dailyCards);
  check(`오래 지나도 ${cap}장까지만(한꺼번에 많이 지나도 같다)`, refreshCards(c2, base + 500 * stepMs, C) === C.dailyCards && c2.left === cap && refreshCards({ left: 3, day: refillIndex(base, C), every }, base + 100000 * stepMs, C) === cap - 3);
  const d2 = c2.day;
  check('시계를 과거로 돌려도 더 주지 않음', refreshCards(c2, base, C) === 0 && c2.day === d2 && c2.left === cap);
  let sum = 0; const c3 = { left: 0, day: null };
  for (let k = 0; k < 6; k++) { sum += refreshCards(c3, base + k * stepMs + 7, C); c3.left = 0; }
  check('칸마다 꼬박꼬박 받으면 칸 수 × 한 번 치만큼만 받는다(더도 덜도 아님)', sum === 6 * C.dailyCards);

  // 간격 숫자가 바뀔 때: 저장이 이어진다
  const old = { left: 4, day: dayIndex(base + 3600000) }; // 하루 간격이던 때의 저장(every 없음), 그날 이미 받음
  const got = refreshCards(old, base + 3600000, C);
  check('하루 간격이던 저장을 짧은 간격으로 열면: 그날 자정부터 지난 칸만큼 받는다(상한까지)', every === 1440 ? got === 0 : (got === Math.min(cap, 4 + Math.min(Math.floor(3600000 / stepMs), C.maxStoredDays) * C.dailyCards) - 4 && old.every === every && old.day === refillIndex(base + 3600000, C)));
  const back = { left: 0, day: refillIndex(base + 3600000, C), every };
  check('짧은 간격의 저장을 하루 간격으로 되돌리면: 그날은 더 안 주고, 다음 날 자정에 준다(막히지 않는다)', refreshCards(back, base + 2 * 3600000, CD) === 0 && back.every === 1440 && back.day === dayIndex(base)
    && refreshCards(back, base + 86400000, CD) === C.dailyCards);
  const st2 = newState(); refreshCards(st2.cards, base, C);
  const re = parse(serialize(st2));
  check('저장했다 불러와도 충전 기록(칸 번호·간격)이 남는다', re && re.cards.day === st2.cards.day && re.cards.every === every && refreshCards(re.cards, base + 1, C) === 0);
}

console.log('\n[9] 가방·카드 받기·제작·저장');
{
  const st = newState();
  const gift = grantStarter(st, C);
  check('시작 선물은 데이터의 내용 그대로', JSON.stringify(gift) === JSON.stringify(C.starterKit)
    && Object.entries(C.starterKit).every(([k, v]) => countOf(st.bag, k) === v));
  check('시작 선물은 한 번만', grantStarter(st, C) === null && countOf(st.bag, 'iron') === C.starterKit.iron);

  // 카드 뽑기: 장수가 줄고, 나온 재료가 가방에 쌓인다
  refreshCards(st.cards, Date.parse('2027-01-01T03:00:00Z'), C);
  const total0 = Object.values(st.bag.materials).reduce((a, b) => a + b, 0);
  let gained = 0;
  for (let i = 0; i < C.dailyCards; i++) gained += drawOne(st, C, roll(), roll()).qty;
  check('하루치를 다 뽑으면 남은 카드 0', st.cards.left === 0);
  check('뽑은 만큼 가방에 쌓인다', Object.values(st.bag.materials).reduce((a, b) => a + b, 0) === total0 + gained);
  let locked = false; try { drawOne(st, C, 0, 0); } catch { locked = true; }
  check('카드가 없으면 더 뽑을 수 없다', locked && st.cards.left === 0);
  const r0 = drawCard(C, 0, 0);
  st.cards.left = 1; const before = countOf(st.bag, r0.item); const got = drawOne(st, C, 0, 0);
  check('같은 숫자면 판정 함수와 같은 카드가 나온다', got.item === r0.item && got.qty === r0.qty && countOf(st.bag, r0.item) === before + r0.qty);

  // 제작
  st.bag.materials = { iron: M.craftCost + 2, steel: M.craftCost - 1 };
  check('금속이 모자라면 만들 수 없다', !canCraft(st.bag, 'steel', M) && canCraft(st.bag, 'iron', M));
  let refused = false; try { craft(st, 'steel', 'sword', M, Q); } catch { refused = true; }
  check('모자란 금속으로 제작하면 거부, 재료 그대로', refused && countOf(st.bag, 'steel') === M.craftCost - 1 && st.items.length === 0);
  const QA = { ...Q, parts: Q.parts.map((p) => ({ ...p, hidden: false })) }; // 숨김 표시를 뗀 데이터(갑옷을 다시 켰을 때)
  const it = craft(st, 'iron', 'helmet', M, QA, 123);
  check(`제작하면 금속 ${M.craftCost}개가 줄고 장비가 생긴다`, countOf(st.bag, 'iron') === 2 && st.items.length === 1
    && it.level === 0 && it.metal === 'iron' && it.part === 'helmet' && it.slot === 'armor');
  check('새 장비의 능력치 = 금속 기본값', itemStat(it, M, E) === M.metals[0].baseStat);
  const it2 = (addMaterial(st.bag, 'iron', M.craftCost), craft(st, 'iron', 'sword', M, Q));
  check('장비마다 고유 번호가 다르다', it2.id !== it.id && it2.slot === 'weapon');
  check('8부위 모두 무기/갑옷으로 나뉜다', Q.parts.length === 8 && Q.parts.filter((p) => p.slot === 'weapon').length === 4
    && Q.parts.every((p) => Q.statNames[p.slot]));
  const mg = materialGrades(C);
  check('재료마다 나오는 카드 등급을 알 수 있다', mg.iron === 'common' && mg.genesis_flame === 'mythic' && Object.keys(C.itemNames).every((k) => mg[k]));

  // 만든 장비로 강화: 강화석은 가방에서
  addMaterial(st.bag, 'stone', 3);
  const res = attemptEnhance(it2, st.bag, E, M, [], { enhance: 0, awaken: PPM - 1, awakenType: 0, awakenPick: 0 });
  check('강화하면 가방의 강화석이 줄어든다', res.outcome === 'success' && countOf(st.bag, 'stone') === 2 && it2.level === 1);

  // 저장 → 불러오기
  st.anvilId = it2.id;
  const back = parse(serialize(st));
  check('저장했다 불러오면 내용이 같다', back && JSON.stringify(back) === JSON.stringify(st));
  check('깨진 저장은 버린다(새로 시작)', parse('{oops') === null && parse('{}') === null
    && parse(JSON.stringify({ ...st, version: 999 })) === null
    && parse(JSON.stringify({ ...st, bag: { materials: { iron: -5 } } })) === null);

  // 파괴 → 묘지
  buryItem(st, it2, 124);
  check('파괴된 장비는 목록에서 빠지고 묘지에 기록된다', st.items.length === 1 && st.anvilId === null
    && st.graveyard.length === 1 && st.graveyard[0].id === it2.id && st.graveyard[0].level === 1);

  // 묘지에 남기는 내용
  const dead = { id: 77, slot: 'weapon', part: 'sword', metal: 'steel', level: 23, look: 4242, madeDay: 100,
    history: { attempts: 61, success: 30, stay: 21, down: 9 }, awakenings: [{ type: 'special', detail: '빙결', atLevel: 4 }, { type: 'ancient', detail: '', atLevel: 9 }],
    specials: ['빙결'], ancient: 1 };
  st.items.push(dead);
  const g = buryItem(st, dead, 130, itemStat(dead, M, E));
  check('묘지 기록: 단계·날짜·모양 번호·시도 횟수·각성 횟수', g.level === 23 && g.day === 130 && g.look === 4242 && g.attempts === 61 && g.awakenings === 2 && g.madeDay === 100);
  check('묘지 기록: 파괴 당시 능력치, 각성 효과, 성공·유지·하락 횟수', g.stat === itemStat(dead, M, E) && g.specials.join() === '빙결' && g.ancient === 1 && g.transcend === 0 && g.mythicMark === false
    && g.history.success === 30 && g.history.stay === 21 && g.history.down === 9 && g.attempts === g.history.success + g.history.stay + g.history.down + 1);
  const big = buryItem(st, { id: 78, slot: 'armor', part: 'helmet', metal: 'iron', level: 9000 }, 131, itemStat({ metal: 'iron', level: 9000 }, M, E));
  check('능력치가 숫자로 셀 수 없이 크면 "너무 큼" 표시만 남긴다(저장해도 깨지지 않음)', big.statBig === true && !('stat' in big) && parse(serialize(st)).graveyard.slice(-1)[0].statBig === true && big.attempts === 0);
  buryItem(st, { id: 79, slot: 'weapon', part: 'spear', metal: 'iron', level: 12 }, 131);
  const vNew = graveView(st), vLv = graveView(st, 'level');
  check('묘지 보기: 요약(개수·가장 높았던 단계), 최신순, 단계 높은 순', vNew.count === 4 && vNew.best === 9000 && vNew.list.map((x) => x.id).join() === `79,78,77,${it2.id}`
    && vLv.list.map((x) => x.level).join() === '9000,23,12,1' && st.graveyard[0].id === it2.id);
  const old = JSON.parse(serialize(st)); old.graveyard = [{ id: 5, part: 'sword', metal: 'iron', level: 14, day: 120, look: null, awakenings: 1, attempts: 20 }];
  const oldBack = parse(JSON.stringify(old));
  check('묘지 화면이 생기기 전의 기록도 그대로 열린다', oldBack && graveView(oldBack).best === 14 && graveView(oldBack).list[0].history === undefined);
  check('묘지가 비어 있으면 0개', graveView(newState()).count === 0 && graveView(newState()).best === 0);
}

console.log('\n[10] 장비의 모습: 강화하면 형태와 빛이 바뀌고, 붙는 물건은 없으며, 겉모습만 바꾼다');
{
  const mk = (look, level, metal = 'iron', part = 'sword') => ({ id: 1, slot: 'weapon', part, metal, level, look });
  const sword = Q.parts.find((p) => p.id === 'sword'), spear = Q.parts.find((p) => p.id === 'spear'), helmet = Q.parts.find((p) => p.id === 'helmet');
  const ctx = { part: sword, elemCfg: EL, optCfg: OP };
  const sig = (it) => JSON.stringify(lookOf(it, O, ctx));
  check('같은 번호·같은 단계면 언제나 같은 모습', sig(mk(123456, 20)) === sig(mk(123456, 20)));
  check('+0~+4에는 기본 형태뿐이고 빛이 없다', [0, 1, 4].every((lv) => { const L = lookOf(mk(777, lv), O, ctx); return L.form.index === 0 && !L.rim && !L.aura && !L.halo && !L.circle && !L.optionGlow; }));
  check('장비 위에 붙는 물건(보석·금장식·문양·도는 보석)이 없다', [3, 7, 10, 15, 20, 56, 1000].every((lv) => {
    const L = lookOf(mk(4242, lv), O, ctx);
    return !('gems' in L) && !('crest' in L) && !('engraving' in L) && !('orbit' in L);
  }) && O.steps.every((s) => ['rim', 'aura', 'halo', 'circle'].includes(s.kind))
    && Q.parts.every((p) => !('deco' in p)) && !lookNames(mk(4242, 56), O, ctx).some((n) => /보석|금장식|문양/.test(n)));

  // 형태: 데이터의 단계표대로 바뀌고, 하락하면 그 단계의 형태로 돌아간다
  const formAt = (lv, part = sword) => formOf(mk(1, lv), O, part);
  check('형태 단계가 데이터 순서대로 오른다(처음은 +0)', O.forms[0].level === 0 && O.forms.every((f, i) => i === 0 || f.level > O.forms[i - 1].level)
    && new Set(O.forms.map((f) => f.id)).size === O.forms.length);
  check('검: 형태가 데이터의 단계에서 바뀐다', O.forms.every((f, i) => formAt(f.level).index === i && (i === 0 || formAt(f.level - 1).index === i - 1))
    && formAt(1000000).index === Math.min(sword.forms, O.forms.length) - 1,
    O.forms.map((f) => `+${f.level}:${formAt(f.level).name}`).join(' '));
  check('하락해서 단계가 내려가면 형태도 그 단계의 것으로 돌아간다', formAt(O.forms[1].level).index === 1 && formAt(O.forms[1].level - 1).index === 0);
  check('형태 그림이 없는 부위(갑옷류)는 언제나 기본 형태', [0, 10, 20, 30, 999].every((lv) => formAt(lv, helmet).index === 0 && formAt(lv, helmet).count === 1 && formAt(lv, null).index === 0)
    && !lookNames(mk(5, 30, 'iron', 'helmet'), O, { part: helmet }).some((n) => n.includes('형태')));
  check('무기 4종은 모두 네 형태와 3D 모델이 있고, 갑옷 4부위는 기본 형태만 있다(기획서 5-6-1)', Q.parts.filter((p) => p.slot === 'weapon').length === 4
    && Q.parts.every((p) => (p.slot === 'weapon' ? p.forms === O.forms.length && p.models === O.forms.length : p.forms === undefined && p.models === undefined)));
  check('무기마다 형태가 데이터의 단계에서 바뀐다', Q.parts.filter((p) => p.slot === 'weapon').every((p) => O.forms.every((f, i) => formAt(f.level, p).index === i && (i === 0 || formAt(f.level - 1, p).index === i - 1))));
  const asset = (rel) => existsSync(new URL('../assets/' + rel, import.meta.url));
  const missing = Q.parts.flatMap((p) => [
    ...Array.from({ length: p.forms || 1 }, (_, i) => `img/item_${p.id}${i ? '_f' + i : ''}.webp`),
    ...Array.from({ length: p.models || 0 }, (_, i) => `models/${p.id}_f${i}.glb`)]).filter((f) => !asset(f));
  check('데이터에 적힌 형태 그림·3D 모델 파일이 모두 있다', missing.length === 0, missing.join(' '));
  check('형태 수·3D 모델 수가 데이터 범위 안', Q.parts.every((p) => (p.forms === undefined || (Number.isInteger(p.forms) && p.forms >= 1 && p.forms <= O.forms.length))
    && (p.models === undefined || (Number.isInteger(p.models) && p.models >= 0 && p.models <= (p.forms || 1)))));

  // 빛: 단계표대로 더해지고, 이미 있던 빛은 단계가 바뀌어도 그대로다
  const lights = (lv) => { const L = lookOf(mk(4242, lv), O, ctx); return ['rim', 'aura', 'halo', 'circle'].filter((k) => L[k]).length; };
  const expectCount = (lv) => O.steps.filter((s) => lv >= s.level).length;
  check('단계별 빛의 수가 데이터의 단계표와 같다', [0, 4, 5, 9, 10, 19, 20, 56].every((lv) => lights(lv) === expectCount(lv)), [5, 10, 20].map((lv) => `+${lv}:${lights(lv)}`).join(' '));
  let stable = true;
  for (let look = 0; look < 300; look++) {
    const a = lookOf(mk(look, 20), O, ctx), b = lookOf(mk(look, 29), O, ctx);
    if (a.halo.id !== b.halo.id || a.rim.hue !== b.rim.hue || lookOf(mk(look, 5), O, ctx).rim.hue !== b.rim.hue || lookOf(mk(look, 10), O, ctx).aura.hue !== b.aura.hue) stable = false;
  }
  check('이미 있던 빛은 단계가 바뀌어도 그대로(내려갔다 올라와도 같음)', stable);

  // 개성: 번호가 다르면 빛 색과 광륜이 다르다
  const N = 20000; const seen = new Set();
  for (let i = 0; i < N; i++) { const L = lookOf(mk(Math.floor(rnd() * PPM), 20), O, ctx); seen.add(`${L.rim.hue}:${L.aura.hue}:${L.halo.id}`); }
  const combos = O.hueSteps * O.hueSteps * O.halos.length;
  check(`+20 장비의 빛 조합이 ${combos.toLocaleString()}가지 가운데 거의 전부 나온다`, seen.size > combos * 0.9, `${N.toLocaleString()}개에서 서로 다른 조합 ${seen.size.toLocaleString()}개`);
  const NL = 200000; const cnt = { halo: {}, rim: {} };
  for (let i = 0; i < NL; i++) {
    const L = lookOf(mk(Math.floor(rnd() * PPM), 20), O, ctx);
    cnt.halo[L.halo.id] = (cnt.halo[L.halo.id] || 0) + 1;
    cnt.rim[L.rim.hue] = (cnt.rim[L.rim.hue] || 0) + 1;
  }
  check('광륜 종류와 빛 색이 고르게 나온다', O.halos.every((x) => within(cnt.halo[x.id] || 0, 1 / O.halos.length, NL))
    && Object.keys(cnt.rim).length === O.hueSteps && Object.values(cnt.rim).every((c) => within(c, 1 / O.hueSteps, NL)), Object.values(cnt.halo).join(','));

  // 속성 룬: 빛이 속성 색을 따르고, +5 전에도 테두리 빛이 생긴다
  const fire = EL.elements[0], ice = EL.elements[1];
  const withEl = (lv, el) => ({ ...mk(4242, lv), element: el.id });
  const e0 = lookOf(withEl(0, fire), O, ctx), e20 = lookOf(withEl(20, ice), O, ctx), p20 = lookOf(mk(4242, 20), O, ctx);
  check('속성이 붙으면 +0이어도 속성 색 테두리 빛이 생긴다', e0.rim && e0.rim.hue === fire.hue && e0.aura === null && e0.element.id === fire.id && lookOf(mk(4242, 0), O, ctx).rim === null);
  check('속성이 붙으면 테두리 빛과 오라가 속성 색이 되고, 형태와 광륜은 그대로', e20.rim.hue === ice.hue && e20.aura.hue === ice.hue && e20.halo.id === p20.halo.id && e20.form.index === p20.form.index
    && lookNames(withEl(20, ice), O, ctx).includes(`${ice.name} 테두리 빛`));
  check('속성 데이터를 주지 않으면 속성을 보지 않는다', lookOf(withEl(0, fire), O, { part: sword }).rim === null);

  // 옵션 보석: 찬 칸 수만큼 옵션 빛, 전설이 있으면 금빛
  const normal = OP.table.find((t) => !t.legend), legend = OP.table.find((t) => t.legend);
  const withOpt = (opts) => ({ ...mk(4242, 0), options: opts });
  const g1 = lookOf(withOpt([{ id: normal.id, v: normal.min }, null, null]), O, ctx).optionGlow;
  const g3 = lookOf(withOpt([{ id: normal.id, v: normal.min }, { id: normal.id, v: normal.max }, { id: legend.id, v: legend.min }]), O, ctx).optionGlow;
  check('옵션이 없으면 옵션 빛이 없다', lookOf(mk(4242, 50), O, ctx).optionGlow === null && lookOf(withOpt([null, null, null]), O, ctx).optionGlow === null);
  check('옵션 빛은 찬 칸 수를 따르고, 전설 옵션이 있으면 금빛', g1.count === 1 && g1.slots === OP.slots && g1.legend === false && g3.count === 3 && g3.legend === true
    && lookNames(withOpt([{ id: legend.id, v: legend.min }, null, null]), O, ctx).includes('금빛 옵션 빛(1칸)'));

  // 겉모습만: 번호·속성·옵션이 달라도 능력치·확률·판정이 같다
  let same = true;
  for (const lv of [0, 7, 12, 20, 56]) {
    const a = mk(1, lv), b = { ...mk(999999, lv), element: fire.id, options: [{ id: legend.id, v: legend.max }, null, null] };
    if (itemStat(a, M, E) !== itemStat(b, M, E)) same = false;
    if (JSON.stringify(previewAttempt(a, E, M)) !== JSON.stringify(previewAttempt(b, E, M))) same = false;
    const r = { enhance: 123456, awaken: 50000, awakenType: 700000, awakenPick: 1 };
    const ra = attemptEnhance(a, { materials: { stone: 999 } }, E, M, [], r), rb = attemptEnhance(b, { materials: { stone: 999 } }, E, M, [], r);
    if (ra.outcome !== rb.outcome || a.level !== b.level || JSON.stringify(ra.awaken) !== JSON.stringify(rb.awaken)) same = false;
  }
  check('모양 번호·속성·옵션이 달라도 능력치·확률·강화 결과·각성이 똑같다(겉모습만)', same);

  // +30 이후: 상한 없이 색조가 계속 돈다
  const t29 = lookOf(mk(5555, 29), O, ctx), t30 = lookOf(mk(5555, 30), O, ctx), t40 = lookOf(mk(5555, 40), O, ctx);
  check('+30부터 10단계마다 색조가 돈다', t30.tier === 1 && t40.tier === 2 && t30.aura.hue !== t29.aura.hue && t40.aura.hue !== t30.aura.hue);
  let capOk = true;
  for (const lv of [100, 1000, 1000000]) { const L = lookOf(mk(31337, lv), O, ctx); if (!(L.aura.hue >= 0 && L.aura.hue < 360) || L.form.index !== sword.forms - 1) capOk = false; }
  check('+100만에서도 계산된다(형태는 마지막 형태, 색조는 0~359)', capOk);
  check('다음에 모습이 바뀌는 단계 안내(검: 형태 단계 포함, 투구: 빛 단계만)', nextLookLevel(0, O, sword) === 5 && nextLookLevel(5, O, sword) === 10 && nextLookLevel(10, O, sword) === 20
    && nextLookLevel(20, O, sword) === 30 && nextLookLevel(30, O, sword) === 40 && nextLookLevel(1005, O, sword) === 1010
    && nextLookLevel(20, O, helmet) === 30 && nextLookLevel(10, O, helmet) === 20 && nextLookLevel(0, O, null) === 5);
  const st = newState(); st.bag.materials.iron = M.craftCost;
  check('제작할 때 모양 번호가 장비에 저장된다', craft(st, 'iron', 'sword', M, Q, 1, 654321).look === 654321 && parse(serialize(st)).items[0].look === 654321);
}

console.log('\n[11] 강화 아이템 올리기: 차감, 제한, 헛되이 쓰는 것 막기');
{
  const mk = (level, metal = 'iron') => ({ id: 1, slot: 'weapon', part: 'sword', metal, level });
  const R = (enhance) => ({ enhance, awaken: PPM - 1, awakenType: 0, awakenPick: 0 });
  const full = () => ({ materials: { stone: 1e6, blessing_dust: 5, blessing_hammer: 5, divine_ember: 5, genesis_flame: 2, ward_charm: 3, fixing_nail: 3 } });

  // 차감: 결과와 상관없이
  for (const [name, rollV, want] of [['성공', 0, 'success'], ['유지', 450000, 'stay'], ['파괴', PPM - 1, 'destroy']]) {
    const bag = full(); const it = mk(56);
    const r = attemptEnhance(it, bag, E, M, ['divine_ember', 'blessing_hammer'], R(rollV));
    check(`결과가 ${name}이어도 올린 아이템은 1개씩 사라진다`, bag.materials.divine_ember === 4 && bag.materials.blessing_hammer === 4 && bag.materials.blessing_dust === 5
      && r.itemIds.join() === 'divine_ember,blessing_hammer' && r.outcome === want, r.outcome);
  }
  let bag = full(); bag.materials.blessing_dust = 1;
  let threw = false; let it = mk(20);
  try { attemptEnhance(it, bag, E, M, ['blessing_dust', 'blessing_dust'], R(0)); } catch { threw = true; }
  check('가진 것보다 많이 올리면 거부하고 아무것도 바뀌지 않는다', threw && bag.materials.blessing_dust === 1 && bag.materials.stone === 1e6 && it.level === 20 && !it.history);
  bag = full(); attemptEnhance(mk(20), bag, E, M, ['blessing_dust', 'blessing_dust', 'blessing_dust'], R(0));
  check('같은 아이템 3개를 올리면 3개가 줄어든다', bag.materials.blessing_dust === 2);
  bag = { materials: { stone: 100, ward_charm: 1 } }; attemptEnhance(mk(20), bag, E, M, ['ward_charm'], R(0));
  check('마지막 1개를 쓰면 가방에서 항목이 사라진다', !('ward_charm' in bag.materials));

  // 실제 판정이 올린 아이템의 확률을 쓴다
  const p = finalProbs(56, E, ['divine_ember', 'ward_charm', 'fixing_nail']);
  let s = 0, destroyed = 0, down = 0; const n = 200000;
  bag = { materials: { stone: 1e12, divine_ember: n, ward_charm: n, fixing_nail: n } };
  for (let i = 0; i < n; i++) {
    const r = attemptEnhance(mk(56), bag, E, M, ['divine_ember', 'ward_charm', 'fixing_nail'], { enhance: roll(), awaken: PPM - 1, awakenType: 0, awakenPick: 0 });
    if (r.outcome === 'success') s++; if (r.outcome === 'destroy') destroyed++; if (r.outcome === 'down') down++;
  }
  check('+56에 불씨+부적+못 20만 회: 성공률이 표시(31%)와 같고 하락·파괴가 한 번도 없다', within(s, p.success / PPM, n) && destroyed === 0 && down === 0 && !bag.materials.divine_ember,
    `표시 ${pct(p.success / PPM)} 실제 ${pct(s / n)}`);
  let all = true; bag = { materials: { stone: 1e12, genesis_flame: 20000 } };
  for (let i = 0; i < 20000 && all; i++) if (attemptEnhance(mk(9999), bag, E, M, ['genesis_flame'], R(roll())).outcome !== 'success') all = false;
  check('창세의 불꽃: 화면이 쓰는 함수로도 2만 회 모두 성공', all);

  // 올릴 수 있는지
  const can = (lv, ids, id, b = full()) => canAddItem(mk(lv), b, E, ids, id);
  check('+56에 축복의 가루를 올릴 수 있다', can(56, [], 'blessing_dust').ok);
  check('가진 게 없으면 못 올린다', !can(56, [], 'blessing_dust', { materials: { stone: 9 } }).ok);
  check('이미 올린 수만큼은 가진 수에서 뺀다', !can(56, ['genesis_flame'], 'blessing_dust').ok && !can(20, ['ward_charm'], 'ward_charm', { materials: { ward_charm: 1 } }).ok);
  check('4개째는 못 올린다', !can(56, ['blessing_dust', 'blessing_dust', 'blessing_dust'], 'blessing_hammer').ok);
  check('+0(성공 100%)에는 아무것도 못 올린다', Object.keys(E.items).every((id) => !can(0, [], id).ok), can(0, [], 'blessing_dust').reason);
  check('파괴 0%인 단계(+7)에는 보호 부적을 못 올리고 이유를 말한다', !can(7, [], 'ward_charm').ok && can(7, [], 'ward_charm').reason.includes('파괴'));
  check('하락 0%인 단계(+5)에는 고정 못을 못 올린다', !can(5, [], 'fixing_nail').ok && can(7, [], 'fixing_nail').ok);
  check('보호 부적 2개째는 못 올린다(확률이 안 바뀜)', can(20, [], 'ward_charm').ok && !can(20, ['ward_charm'], 'ward_charm').ok);
  check('창세의 불꽃은 올린 것을 모두 대신한다', can(56, ['divine_ember', 'ward_charm', 'fixing_nail'], 'genesis_flame').replace === true && can(56, [], 'genesis_flame').ok);
  check('창세의 불꽃이 올라가 있으면 다른 것은 못 올린다', !can(56, ['genesis_flame'], 'divine_ember').ok && !can(56, ['genesis_flame'], 'genesis_flame').ok);
  // 올릴 수 있다고 한 것은 반드시 확률을 바꾼다(모든 단계·모든 조합)
  let sound = true; const ids = Object.keys(E.items);
  for (const lv of [0, 3, 6, 7, 11, 12, 20, 40, 56, 300]) for (const a of [[], ...ids.map((x) => [x]), ...ids.flatMap((x) => ids.map((y) => [x, y]))]) for (const id of ids) {
    const r = canAddItem(mk(lv), full(), E, a, id);
    const before = finalProbs(lv, E, a), after = finalProbs(lv, E, r.replace ? [id] : a.length < E.maxItemsPerAttempt ? [...a, id] : a);
    const changed = JSON.stringify(before) !== JSON.stringify(after);
    if (r.ok !== changed) sound = false;
  }
  check('올릴 수 있음 = 최종 확률이 바뀜 (10개 단계 × 모든 2개 조합 × 6종)', sound);
}

console.log('\n[12] 기대치 대 실제 통계: 정상 범위 판단과 저장');
{
  const mk = (level, metal = 'iron') => ({ id: 1, slot: 'weapon', part: 'sword', metal, level });
  const R = () => ({ enhance: roll(), awaken: roll(), awakenType: roll(), awakenPick: roll() });
  const st = newStats();
  const n = 200000; const bag = { materials: { stone: 1e12, divine_ember: n, ward_charm: n } };
  let succ = 0, awk = 0;
  for (let i = 0; i < n; i++) {
    const lv = [3, 9, 10, 20, 56][i % 5];
    const r = attemptEnhance(mk(lv, i % 2 ? 'iron' : 'adamantium'), bag, E, M, lv === 56 ? ['divine_ember', 'ward_charm'] : [], R());
    recordEnhance(st, r);
    if (r.outcome === 'success') succ++; if (r.awaken) awk++;
  }
  const { rows, total } = enhanceRows(st);
  check('단계를 10단계씩 묶는다(+0~9, +10~19, +20~29, +50~59)', rows.map((r) => r.label).join(' ') === '+0~9 +10~19 +20~29 +50~59' && bandOf(9) === 0 && bandOf(10) === 1, rows.map((r) => `${r.label}:${r.n}`).join(' '));
  check('묶음별 시도 수의 합 = 전체, 실제 횟수의 합 = 시도 수', total.n === n && rows.reduce((a, r) => a + r.n, 0) === n && OUTCOMES.reduce((a, k) => a + total[k].actual, 0) === n && total.success.actual === succ);
  const p20 = finalProbs(20, E, []), p56 = finalProbs(56, E, ['divine_ember', 'ward_charm']);
  check('기대 횟수 = 그때 보였던 확률의 합(아이템 보정 포함)', Math.abs(rows[2].success.expected - (n / 5) * p20.success / PPM) < 1e-6 && Math.abs(rows[3].success.expected - (n / 5) * p56.success / PPM) < 1e-6 && rows[3].destroy.expected === 0, `+50~59 성공 기대 ${rows[3].success.expected.toFixed(1)} 실제 ${rows[3].success.actual}`);
  check('20만 번: 모든 묶음·모든 결과가 정상 범위(표준편차 4배) 안', [...rows, total].every((r) => OUTCOMES.every((k) => r[k].ok)), OUTCOMES.map((k) => `${k} ${total[k].expected.toFixed(0)}/${total[k].actual}`).join(' '));
  const aw = Object.entries(st.awaken).map(([m, c]) => [m, judge(c)]);
  check('각성: 금속별로 세고(성공한 횟수 기준) 정상 범위 안', aw.length === 2 && aw.every(([, j]) => j.ok) && aw.reduce((a, [, j]) => a + j.n, 0) === succ && aw.reduce((a, [, j]) => a + j.actual, 0) === awk, aw.map(([m, j]) => `${m} ${j.expected.toFixed(0)}/${j.actual}`).join(' '));
  const ironJ = judge(st.awaken.iron);
  check('각성 기대 횟수 = 성공 횟수 × 그 금속의 확률', Math.abs(ironJ.expected - ironJ.n * M.metals[0].awakenPpm / PPM) < 1e-6);
  // 속임수가 있으면 잡아내는가
  check('확률이 41%인데 절반이 성공했다면 "범위 밖"', !judge({ n: 10000, a: 5000, e: 10000 * 410000, v: 10000 * Math.round(410000 * 590000 / PPM) }).ok);
  check('확률 0%인 결과가 한 번이라도 나오면 "범위 밖"', !judge({ n: 50, a: 1, e: 0, v: 0 }).ok && judge({ n: 50, a: 0, e: 0, v: 0 }).ok);
  check('확률 100%인데 한 번이라도 빠지면 "범위 밖"', !judge({ n: 50, a: 49, e: 50 * PPM, v: 0 }).ok && judge({ n: 50, a: 50, e: 50 * PPM, v: 0 }).ok);
  const few = judge({ n: 3, a: 3, e: 3 * 500000, v: 3 * 250000 });
  check('횟수가 적으면 범위가 넓다(3번 중 3번 성공도 정상)', few.ok && few.low === 0 && few.high === 3);
  // 카드
  const cs = newStats(); const cn = 100000;
  for (let i = 0; i < cn; i++) recordCard(cs, C, drawCard(C, roll(), roll()));
  const cj = C.grades.map((g) => judge(cs.cards.grades[g.id]));
  check('카드 10만 장: 등급별 기대 장수 = 확률 × 장수, 실제가 정상 범위 안', cs.cards.n === cn && cj.every((j, i) => j.ok && Math.abs(j.expected - cn * C.grades[i].ppm / PPM) < 1e-6) && cj.reduce((a, j) => a + j.actual, 0) === cn, cj.map((j) => `${j.expected.toFixed(0)}/${j.actual}`).join(' '));
  // 저장
  check('빈 통계·쌓인 통계는 쓸 수 있는 모양', validStats(newStats()) && validStats(st) && validStats(cs));
  check('깨진 통계는 걸러 낸다', !validStats(null) && !validStats({ enhance: {}, awaken: {} }) && !validStats({ ...newStats(), awaken: { iron: { n: 1, a: 2, e: 0, v: 0 } } }) && !validStats({ ...newStats(), enhance: { 0: { success: { n: 1 } } } }));
  const state = newState(); state.items.push(mk(5)); state.bag.materials.stone = 7; state.stats = st;
  const back = parse(serialize(state));
  check('통계를 저장했다 불러와도 그대로', JSON.stringify(back.stats) === JSON.stringify(st));
  const old = JSON.parse(serialize(state)); delete old.stats; delete old.fair.tags;
  const oldBack = parse(JSON.stringify(old));
  check('통계가 없던 예전 저장: 장비·재료는 그대로, 통계만 빈 것으로 채움', oldBack && oldBack.items.length === 1 && oldBack.items[0].level === 5 && oldBack.bag.materials.stone === 7 && JSON.stringify(oldBack.stats) === JSON.stringify(newStats()));
  check('설명서가 생기기 전의 저장: "아직 안 봄"으로 읽고, 본 뒤에는 저장했다 불러와도 그대로', newState().guideSeen === false && oldBack.guideSeen === false && (() => { const o = JSON.parse(serialize(state)); delete o.guideSeen; const b = parse(JSON.stringify(o)); b.guideSeen = true; return parse(serialize(b)).guideSeen === true && b.items.length === 1; })());
  const broken = JSON.parse(serialize(state)); broken.stats = { enhance: 'x' };
  check('통계만 깨진 저장: 나머지는 살리고 통계만 새로', parse(JSON.stringify(broken)).items.length === 1 && validStats(parse(JSON.stringify(broken)).stats));
}

console.log('\n[13] 기록 검증: 공개된 시드로 숫자와 결과를 다시 계산');
{
  const cfgs = { E, M, C };
  const serverSeed = newSeed(), clientSeed = newSeed().slice(0, 16);
  const rec = { serverSeed, clientSeed, commit: await commitOf(serverSeed), nonce: 0, log: [], tags: [dataTag(cfgs)] };
  const rollFor = async (labels) => { const nonce = rec.nonce++; const rolls = {}; for (const l of labels) rolls[l] = await fairRoll(serverSeed, clientSeed, nonce, l); return { nonce, rolls }; };
  const results = new Map();
  const bag = { materials: { stone: 1e9, blessing_hammer: 999, ward_charm: 999, fixing_nail: 999, genesis_flame: 999 } };
  const armor = { id: 2, slot: 'armor', part: 'armor', metal: 'iron', level: 0 };
  let sword = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 0 };
  let awakened = 0, replacedSeen = 0;
  for (let i = 0; i < 700; i++) {
    const it = i % 3 === 2 ? armor : sword;
    const items = it.level >= 20 ? (i % 7 === 0 ? ['genesis_flame'] : ['blessing_hammer', 'ward_charm', 'fixing_nail']) : it.level >= 12 ? ['ward_charm'] : [];
    const { nonce, rolls } = await rollFor(['enhance', 'awaken', 'awakenType', 'awakenPick']);
    const hadMark = !!it.mythicMark;
    const r = attemptEnhance(it, bag, E, M, items, rolls);
    appendLog(rec.log, nonce, rolls, r.usedRolls, r.contexts);
    results.set(nonce, r);
    if (r.awaken) { awakened++; if (hadMark && awakenTypeOf(M, rolls.awakenType) === 'mythic_mark') replacedSeen++; }
    if (r.destroyed) sword = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 0 };
  }
  const cards = new Map(); const cstate = newState(); cstate.cards.left = 60;
  for (let i = 0; i < 60; i++) {
    const { nonce, rolls } = await rollFor(['cardGrade', 'cardItem']);
    const card = drawOne(cstate, C, rolls.cardGrade, rolls.cardItem);
    appendLog(rec.log, nonce, rolls, ['cardGrade', 'cardItem'], cardContexts(card));
    cards.set(nonce, card);
  }
  { const { nonce, rolls } = await rollFor(['look']); appendLog(rec.log, nonce, rolls, ['look']); }

  const v = await verifyDay(rec, cfgs);
  check('하루치(강화 700 + 카드 60 + 모양 1) 검증 통과', v.ok && v.commitOk && v.badRolls.length === 0 && v.badOutcomes.length === 0 && !v.tableChanged && v.skipped === 0, `숫자 ${v.rolls}개, 결과 ${v.outcomes}개 일치, 각성 ${awakened}회`);
  check('기록된 숫자 수 = 다시 계산한 수, 시도 수 = 761', v.rolls === rec.log.length && v.attempts === 761 && v.unknown === 0);
  const again = replayLog(rec.log, cfgs);
  const enh = again.filter((a) => a.kind === 'enhance');
  check('다시 계산한 강화 결과·확률 = 실제 판정 때의 것(700번 전부)', enh.length === 700 && enh.every((a) => { const r = results.get(a.nonce); return a.outcome === r.outcome && JSON.stringify(a.probs) === JSON.stringify(r.probs) && a.level === r.levelBefore && a.roll >= a.range[0] && a.roll < a.range[1]; }));
  check('다시 계산한 각성(일어남·종류·특수 효과) = 실제', enh.every((a) => { const r = results.get(a.nonce); return !!a.awaken === (r.outcome === 'success') && (!a.awaken || a.awaken.happened === !!r.awaken) && (!r.awaken || (a.awakenType.type === r.awaken.type && (r.awaken.type !== 'special' || a.awakenPick.detail === r.awaken.detail))); }) && awakened > 5, `신화 각인 대체 ${replacedSeen}회`);
  check('다시 계산한 카드 = 실제로 받은 카드(60장 전부)', again.filter((a) => a.kind === 'card').every((a) => JSON.stringify(a.card) === JSON.stringify(cards.get(a.nonce))) && again.filter((a) => a.kind === 'card').length === 60);
  check('창세의 불꽃을 올린 시도는 성공 구간이 0~100', enh.some((a) => a.items.includes('genesis_flame')) && enh.filter((a) => a.items.includes('genesis_flame')).every((a) => a.outcome === 'success' && a.range[0] === 0 && a.range[1] === PPM));

  // 고친 기록은 잡아낸다
  const copy = () => JSON.parse(JSON.stringify(rec));
  let t = copy(); t.log[10][2] = (t.log[10][2] + 1) % PPM;
  let tv = await verifyDay(t, cfgs);
  check('숫자를 하나 고치면 잡아낸다', !tv.ok && tv.badRolls.length === 1 && tv.badRolls[0].nonce === t.log[10][0]);
  t = copy(); const fi = t.log.findIndex((e) => e[1] === 'enhance' && e[3].o !== 'success'); t.log[fi][3].o = 'success';
  tv = await verifyDay(t, cfgs);
  check('결과를 "성공"으로 고치면 잡아낸다(숫자는 그대로여도)', !tv.ok && tv.badRolls.length === 0 && tv.badOutcomes.length === 1 && tv.badOutcomes[0] === t.log[fi][0]);
  t = copy(); const ci = t.log.findIndex((e) => e[1] === 'cardGrade'); t.log[ci][3].o = 'legendary' === t.log[ci][3].o ? 'common' : 'legendary';
  check('카드 등급을 고치면 잡아낸다', (await verifyDay(t, cfgs)).badOutcomes.length === 1);
  t = copy(); t.serverSeed = newSeed();
  tv = await verifyDay(t, cfgs);
  check('시드를 바꿔치기하면 해시가 맞지 않는다', !tv.ok && !tv.commitOk);
  t = copy(); t.log.push([...t.log[0]]);
  check('같은 시도를 두 번 적으면 잡아낸다', !(await verifyDay(t, cfgs)).ok);
  t = copy(); t.nonce = 5;
  check('시도 번호가 그날 뽑은 수를 넘으면 잡아낸다', !(await verifyDay(t, cfgs)).ok);
  t = copy(); t.log = t.log.filter((e) => e[0] !== 3);
  tv = await verifyDay(t, cfgs);
  check('기록에서 빠진 시도 번호는 개수로 알려 준다', tv.ok && tv.skipped === 1);

  // 확률표가 바뀐 경우
  const E2 = { ...E, successBase: E.successBase - 0.01 };
  tv = await verifyDay(rec, { E: E2, M, C });
  check('확률표가 바뀌면 결과 비교는 "비교 불가", 숫자 검증은 그대로', tv.tableChanged && tv.ok && tv.badRolls.length === 0 && tv.commitOk, `달라진 결과 ${tv.badOutcomes.length}개`);
  check('확률 데이터의 지문: 같으면 같고, 숫자 하나만 달라도 다르다', dataTag(cfgs) === dataTag({ E: load('enhance.json'), M, C }) && dataTag(cfgs) !== dataTag({ E: E2, M, C }) && /^[0-9a-f]{8}$/.test(dataTag(cfgs)));
  t = copy(); t.tags.push('00000000');
  check('그날 지문이 둘이면(하루 중에 확률표가 바뀜) "비교 불가"', (await verifyDay(t, cfgs)).tableChanged);
  // 결과를 남기지 않던 예전 기록
  t = copy(); delete t.tags; t.log = t.log.map((e) => (e[1] === 'enhance' ? [e[0], e[1], e[2], { lv: e[3].lv, items: e[3].items }] : e.slice(0, 3)));
  tv = await verifyDay(t, cfgs);
  check('결과를 남기지 않던 예전 기록: 숫자만 검증하고 결과는 "비교할 수 없음"으로 센다', tv.ok && tv.badRolls.length === 0 && tv.outcomes === 0 && tv.unknown > 700);
  // 신화 각인이 이미 있을 때
  const mm = Math.floor(PPM * 0.95);
  const a2 = replayLog([[0, 'enhance', 0, { lv: 0, items: [], o: 'success' }], [0, 'awaken', 0, { m: 'iron', o: 1 }], [0, 'awakenType', mm, { o: 'ancient', had: 1 }]], cfgs)[0];
  const a3 = replayLog([[0, 'enhance', 0, { lv: 0, items: [], o: 'success' }], [0, 'awaken', 0, { m: 'iron', o: 1 }], [0, 'awakenType', mm, { o: 'ancient', had: 0 }]], cfgs)[0];
  check('신화 각인을 이미 가진 장비: 다시 나오면 고대의 힘으로 대체된 것이 맞다고 본다', awakenTypeOf(M, mm) === 'mythic_mark' && a2.awakenType.replaced && a2.checks.every((c) => c === 'ok') && a3.checks.includes('diff'));
}

console.log('\n[14] 강화 이펙트: 단계마다 쌓이고, 겉모습만 바꾼다');
{
  const mk = (look, level, extra = {}) => ({ id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level, look, ...extra });
  const fx = (look, level, extra) => effectsOf(mk(look, level, extra), F, O);
  const sig = (look, level, extra) => JSON.stringify(fx(look, level, extra));
  const active = (e) => ['aurora', 'stream', 'bolt', 'rays', 'haze', 'wave'].filter((k) => e[k]).length;
  check('같은 번호·같은 단계면 언제나 같은 이펙트', sig(123456, 55) === sig(123456, 55));
  const first = Math.min(...F.layers.map((l) => l.level));
  check(`+${first - 1}까지는 이펙트가 없다`, [0, 5, first - 1].every((lv) => active(fx(777, lv)) === 0 && effectNames(mk(777, lv), F, O).length === 0));
  const lvs = [7, 8, 14, 15, 19, 20, 24, 25, 29, 30, 49, 50, 1000];
  check('단계별 이펙트 수가 데이터의 단계표와 같다(쌓인다)', lvs.every((lv) => active(fx(4242, lv)) === F.layers.filter((l) => lv >= l.level).length),
    lvs.map((lv) => `+${lv}:${active(fx(4242, lv))}`).join(' '));
  check('색은 그 장비의 오라 색과 같고, +30부터 10단계마다 돈다', [20, 30, 45, 120].every((lv) => fx(5555, lv).hue === lookOf(mk(5555, lv), O).aura.hue)
    && fx(5555, 30).hue !== fx(5555, 29).hue && fx(5555, 40).hue !== fx(5555, 30).hue);
  const NL = 120000; const kinds = {};
  for (let i = 0; i < NL; i++) { const k = fx(Math.floor(rnd() * PPM), 20).stream.kind.id; kinds[k] = (kinds[k] || 0) + 1; }
  check('흐르는 입자 종류(불티·냉기·전기)가 장비마다 고르게 나뉜다', F.streamKinds.every((k) => within(kinds[k.id] || 0, 1 / F.streamKinds.length, NL)), Object.values(kinds).join(','));
  let shapeOk = true; const usedShapes = new Set();
  for (let look = 0; look < 200; look++) {
    if (fx(look, F.shapeFromLevel - 1).stream.shape.id !== F.shapes[0].id) shapeOk = false;
    let prev = F.shapes[0].id;
    for (let lv = F.shapeFromLevel; lv <= F.shapeFromLevel + 300; lv += F.shapeEvery) {
      const a = fx(look, lv).stream.shape.id, b = fx(look, lv + F.shapeEvery - 1).stream.shape.id;
      if (a === prev || a !== b || a === F.shapes[0].id) shapeOk = false;
      prev = a; usedShapes.add(a);
    }
  }
  check(`+${F.shapeFromLevel}부터 ${F.shapeEvery}단계마다 입자 모양이 바뀐다(이웃한 구간은 항상 다름)`, shapeOk && usedShapes.size === F.shapes.length - 1, [...usedShapes].join(','));
  let capOk = true;
  for (const lv of [100, 1000, 1000000]) { const e = fx(31337, lv); if (e.stream.count > F.stream.maxCount || !(e.hue >= 0 && e.hue < 360) || !e.stream.shape) capOk = false; }
  check(`+100만에서도 계산되고 흐르는 입자는 ${F.stream.maxCount}개를 넘지 않는다`, capOk && fx(1, 15).stream.count === F.stream.count && fx(1, 35).stream.count === F.stream.count + 2 * F.stream.countPer10Levels);
  const allSpecials = [...M.specials.weapon, ...M.specials.armor];
  check('각성 특수 효과 8종 모두 고유 이펙트가 있다(서로 다름)', allSpecials.every((n) => F.specials[n]) && new Set(allSpecials.map((n) => F.specials[n].fx)).size === allSpecials.length);
  const sp = fx(9, 3, { specials: ['빙결', '빙결', '화염 폭발', '없는 효과'] });
  check('특수 효과 이펙트는 강화 단계와 상관없이 붙고, 같은 효과는 한 번만', sp.specials.length === 2 && sp.specials[0].fx === 'crystal' && sp.specials[1].fx === 'flare' && !sp.stream
    && effectNames(mk(9, 3, { specials: ['빙결'] }), F, O).join() === '빙결의 서리 결정');
  const most = Math.max(M.specials.weapon.length, M.specials.armor.length);
  const hitSum = F.bursts.hit * F.sequence.hitPower.reduce((a, b) => a + b, 0); // 타격마다 세기가 다르다
  const worst = F.stream.maxCount + most * F.specialCount + F.bursts.heat + hitSum + F.bursts.success + F.bursts.awaken + F.bursts.destroy + Math.max(F.bursts.steam, F.bursts.wisp)
    + Math.ceil(F.embers.perSec * F.embers.lifeSec[1]) + Math.ceil(F.rankFx.glintPerSec) + Math.ceil(F.blessFx.maxPerSec * F.blessFx.lifeSec[1]); // 대장간 불티·별빛 반짝임·축복의 금빛 가루도 같은 상한 안에서 센다
  const Sq = F.sequence;
  check('강화 연출 데이터: 타격 수만큼 세기·멈춤·흔들림 값이 있고, 시간은 모두 0보다 크다', [Sq.hitPower, Sq.stopMs, Sq.shakePx].every((l) => l.length === Sq.hits && l.every((v) => v > 0))
    && [Sq.heatMs, Sq.hitMs, Sq.strikeMs, Sq.hushMs, Sq.crackMs, Sq.tenseMs, Sq.darkMs, Sq.morphMs, Sq.raysMs, Sq.destroySlowMs].every((v) => v > 0) && Sq.strikeMs < Sq.hitMs && Sq.hushSlow > 0 && Sq.hushSlow <= 1 && Sq.destroySlow > 0 && Sq.destroySlow <= 1);
  const Snd = F.sound, sndParts = ['fire', 'hit', 'beat', 'crack', 'tense', 'rumble', 'success', 'morph', 'stay', 'down', 'destroy', 'awaken'];
  check('효과음 데이터: 전체 크기는 0~1, 소리마다 크기가 0보다 크고 1 이하, 음 높이는 사람이 듣는 범위', Snd.volume > 0 && Snd.volume <= 1 && Snd.lessGain > 0 && Snd.lessGain <= 1
    && sndParts.every((k) => Snd[k] && Snd[k].gain > 0 && Snd[k].gain <= 1)
    && [Snd.hit.hz, Snd.success.hz, Snd.down.hz, Snd.awaken.hz, Snd.tense.hz, Snd.morph.upHz, Snd.morph.downHz, [Snd.beat.hz, Snd.rumble.hz]].every((l) => l.every((v) => v >= 30 && v <= 8000)) && Snd.hit.hz.length === F.sequence.hits);
  check(`가장 많이 겹쳐도 입자 상한 ${F.maxParticles}개 안`, worst <= F.maxParticles, `최대 ${worst}개`);
  check('다음 이펙트 단계 안내', nextEffectLevel(0, F) === 8 && nextEffectLevel(8, F) === 15 && nextEffectLevel(15, F) === 20 && nextEffectLevel(20, F) === 25 && nextEffectLevel(30, F) === 45 && nextEffectLevel(45, F) === 50 && nextEffectLevel(50, F) === 60 && nextEffectLevel(64, F) === 70 && nextEffectLevel(1005, F) === 1010);
  check('이펙트 이름 목록', effectNames(mk(4242, 50), F, O).length === 6 && effectNames(mk(4242, 50), F, O)[0].startsWith('흐르는 ') && effectNames(mk(4242, 50), F, O).includes('빛줄기') && effectNames(mk(4242, 50), F, O).includes('오로라(띠 4개)'));
  // 겉모습만: 이펙트가 있든 없든 확률·능력치·결과가 같다(판정 함수는 effects.json을 받지 않는다)
  const a = mk(1, 56), b = mk(999999, 56);
  check('이펙트가 달라도 확률·능력치가 같다(겉모습만)', sig(1, 56) !== sig(999999, 56) && JSON.stringify(previewAttempt(a, E, M)) === JSON.stringify(previewAttempt(b, E, M)) && itemStat(a, M, E) === itemStat(b, M, E));
}

console.log('\n[15] 속성 룬: 확정으로 붙고, 겉모습과 이름표만 바꾼다');
{
  const runes = EL.elements.map((e) => e.rune);
  const cardItems = new Set(C.grades.flatMap((g) => g.pool.map((x) => x.item)));
  check('속성 4종의 룬이 모두 카드에서 나오고 이름이 있다', EL.elements.length === 4 && runes.every((r) => cardItems.has(r) && C.itemNames[r]) && new Set(runes).size === 4
    && EL.elements.every((e) => C.itemNames[e.rune] === `${e.name} 룬`));
  check('속성 색·입자 종류가 서로 다르다', new Set(EL.elements.map((e) => e.hue)).size === 4 && new Set(EL.elements.map((e) => e.stream.id)).size === 4
    && EL.elements.every((e) => Number.isInteger(e.hue) && e.hue >= 0 && e.hue < 360) && Number.isInteger(EL.runeCost) && EL.runeCost >= 1);
  const st = newState();
  const it = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 20, look: 4242, history: { attempts: 3, success: 2, stay: 1, down: 0 } };
  st.items.push(it); st.nextId = 2;
  check('룬이 없으면 바를 수 없다', canApplyRune(it, st.bag, EL, 'rune_fire').ok === false && canApplyRune(it, st.bag, EL, 'stone').ok === false && elementOf(it, EL) === null);
  let threw = false; try { applyRune(st, it, EL, 'rune_fire'); } catch { threw = true; }
  check('룬 없이 바르려 하면 오류가 나고 아무것도 바뀌지 않는다', threw && it.element === undefined && countOf(st.bag, 'rune_fire') === 0);
  addMaterial(st.bag, 'rune_fire', 2); addMaterial(st.bag, 'rune_ice', 1);
  const before = { stat: itemStat(it, M, E), pv: JSON.stringify(previewAttempt(it, E, M)), look: JSON.stringify(lookOf(it, O)) };
  const r1 = applyRune(st, it, EL, 'rune_fire');
  check(`룬 ${EL.runeCost}개를 쓰면 그 룬의 속성이 붙는다(확정)`, r1.element.id === 'fire' && r1.replaced === null && it.element === 'fire' && countOf(st.bag, 'rune_fire') === 2 - EL.runeCost && elementOf(it, EL).name === '화염');
  check('모든 룬이 제 속성을 준다', EL.elements.every((e) => elementOfRune(e.rune, EL) === e));
  check('속성이 붙어도 등급 전 능력치·확률·장식은 그대로(등급 점수만 오른다)', rankPoints(it, R, OP).total === R.points.element && itemStat(it, M, E) === before.stat && JSON.stringify(previewAttempt(it, E, M)) === before.pv && JSON.stringify(lookOf(it, O)) === before.look);
  const same = canApplyRune(it, st.bag, EL, 'rune_fire');
  check('같은 속성의 룬은 다시 바를 수 없다(룬이 남아 있어도)', same.ok === false && countOf(st.bag, 'rune_fire') >= EL.runeCost && same.reason.includes('이미'));
  const can2 = canApplyRune(it, st.bag, EL, 'rune_ice');
  const r2 = applyRune(st, it, EL, 'rune_ice');
  check('다른 룬을 바르면 속성이 바뀌고, 전에 쓴 룬은 돌아오지 않는다', can2.ok && can2.replaces.id === 'fire' && r2.replaced.id === 'fire' && it.element === 'ice' && countOf(st.bag, 'rune_ice') === 0 && countOf(st.bag, 'rune_fire') === 2 - EL.runeCost);
  // 이펙트: 속성이 붙으면 색과 흐르는 입자 종류가 속성을 따른다
  const plain = { ...it, element: undefined };
  const fxPlain = effectsOf(plain, F, O, EL), fxOld = effectsOf(plain, F, O);
  check('속성이 없으면 이펙트는 전과 같다(모양 번호대로)', JSON.stringify({ ...fxPlain, element: undefined }) === JSON.stringify({ ...fxOld, element: undefined }) && fxPlain.element === null);
  check('속성이 붙으면 이펙트 색·입자 종류가 속성을 따르고, 나머지(입자 모양·수·겹)는 그대로', EL.elements.every((e) => {
    const f = effectsOf({ ...it, element: e.id }, F, O, EL);
    return f.hue === e.hue && f.stream.kind.id === e.stream.id && f.element === e.id && f.stream.shape === fxPlain.stream.shape && f.stream.count === fxPlain.stream.count
      && f.bolt === fxPlain.bolt && f.haze === fxPlain.haze && f.wave === fxPlain.wave;
  }));
  check('이펙트가 붙기 전 단계에서는 속성이 있어도 입자가 없다', effectsOf({ ...it, level: 3, element: 'fire' }, F, O, EL).stream === null && effectNames({ ...it, level: 3, element: 'fire' }, F, O, EL).length === 0);
  check('이펙트 이름에 속성의 입자 이름이 나온다', effectNames({ ...it, element: 'poison' }, F, O, EL)[0].startsWith('흐르는 독 방울'));
  check('데이터에 없는 속성이 저장돼 있어도 오류 없이 "속성 없음"으로 본다', elementOf({ ...it, element: 'gone' }, EL) === null && effectsOf({ ...it, element: 'gone' }, F, O, EL).element === null);
  const back = parse(serialize(st));
  check('속성은 저장했다 불러와도 그대로, 속성이 없던 예전 저장도 열린다', back.items[0].element === 'ice' && parse(serialize({ ...newState(), items: [{ id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 0 }], nextId: 2 })).items[0].element === undefined);
  const g = buryItem(st, it, 140, itemStat(it, M, E));
  check('파괴되면 묘지에 속성도 남는다(없던 장비는 null)', g.element === 'ice' && buryItem(st, { id: 9, slot: 'armor', part: 'helmet', metal: 'iron', level: 12 }, 140).element === null);
}

console.log('\n[16] 옵션 보석: 표의 확률대로 나오고, 기록만 된다');
{
  const T = OP.table;
  check('옵션 확률 합계 100%, 확률·범위가 정수, 이름표 중복 없음', optionSum(OP) === PPM && T.every((t) => Number.isInteger(t.ppm) && t.ppm > 0 && Number.isInteger(t.min) && Number.isInteger(t.max) && t.min >= 1 && t.max >= t.min)
    && new Set(T.map((t) => t.id)).size === T.length && Number.isInteger(OP.slots) && OP.slots >= 1 && Number.isInteger(OP.gemCost) && OP.gemCost >= 1);
  const ppmOf = (id) => T.find((t) => t.id === id).ppm;
  const legendSum = T.filter((t) => t.legend).reduce((a, t) => a + t.ppm, 0);
  check('기획서 표와 같다: 치명타 25%, 공격 속도 25%, 흡혈 20%, 방어 관통 20%, 전설 10%(네 가지 각 2.5%)', ppmOf('crit') === 250000 && ppmOf('speed') === 250000 && ppmOf('leech') === 200000 && ppmOf('pierce') === 200000
    && legendSum === 100000 && T.filter((t) => t.legend).length === 4 && T.filter((t) => t.legend).every((t) => t.ppm === 25000));
  check('전설 옵션의 수치는 같은 옵션의 일반 범위 바로 위(겹치지 않음)', T.filter((t) => t.legend).every((t) => { const base = T.find((b) => !b.legend && b.name === t.name); return base && t.min === base.max + 1 && valueCount(t) === valueCount(base); }));
  check('옵션 보석이 카드에서 나오고 이름이 있다', C.grades.some((g) => g.pool.some((x) => x.item === OP.gem)) && !!C.itemNames[OP.gem]);

  // 숫자 100만 개를 전부 넣어 본다: 종류가 나오는 횟수 = 표의 확률 그대로
  const seen = Object.fromEntries(T.map((t) => [t.id, 0]));
  let rangeOk = true;
  for (let roll = 0; roll < PPM; roll++) {
    const t = optionOf(OP, roll);
    seen[t.id]++;
  }
  for (const t of T) { const [a, b] = optionRange(OP, t.id); if (optionOf(OP, a) !== t || optionOf(OP, b - 1) !== t || b - a !== t.ppm) rangeOk = false; }
  check('0~999,999 숫자 전부를 넣으면 옵션마다 표의 확률만큼 정확히 나온다', T.every((t) => seen[t.id] === t.ppm) && rangeOk);
  let valuesOk = true, equalOk = true;
  for (const t of T) {
    const cnt = new Map();
    for (let roll = 0; roll < PPM; roll++) { const v = valueOf(t, roll); cnt.set(v, (cnt.get(v) || 0) + 1); }
    if (cnt.size !== valueCount(t) || Math.min(...cnt.keys()) !== t.min || Math.max(...cnt.keys()) !== t.max) valuesOk = false;
    for (const [v, n] of cnt) { const [a, b] = valueRange(t, v); if (b - a !== n || valueOf(t, a) !== v || valueOf(t, b - 1) !== v) valuesOk = false; }
    const c = valueChances(t);
    if (c.low !== c.high || c.low * valueCount(t) !== PPM) equalOk = false;
  }
  check('수치는 범위 안의 정수만 나오고, 화면에 적는 구간과 실제가 같다', valuesOk);
  check('지금의 표에서는 범위 안의 모든 수치가 정확히 같은 확률', equalOk);

  const st = newState();
  const it = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 20, look: 4242, element: 'fire', history: { attempts: 3, success: 2, stay: 1, down: 0 } };
  st.items.push(it); st.nextId = 2;
  check('예전 장비(옵션 기록 없음)는 빈 칸으로 보인다', optionSlots(it, OP).length === OP.slots && optionSlots(it, OP).every((o) => o === null) && optionTexts(it, OP).length === 0);
  let threw = false; try { socketOption(st, it, OP, 0, { optionType: 0, optionValue: 0 }); } catch { threw = true; }
  check('보석이 없으면 뽑을 수 없고 아무것도 바뀌지 않는다', threw && canSocket(it, st.bag, OP, 0).ok === false && it.options === undefined && countOf(st.bag, OP.gem) === 0);
  addMaterial(st.bag, OP.gem, 10);
  check('없는 칸에는 쓸 수 없다', [-1, OP.slots, 1.5, '0'].every((x) => canSocket(it, st.bag, OP, x).ok === false));
  threw = false; try { socketOption(st, it, OP, 0, { optionType: PPM, optionValue: 0 }); } catch { threw = true; }
  check('범위를 벗어난 숫자는 받지 않는다(보석도 줄지 않음)', threw && countOf(st.bag, OP.gem) === 10 && it.options === undefined);
  const before = { stat: itemStat(it, M, E), pv: JSON.stringify(previewAttempt(it, E, M)), look: JSON.stringify(lookOf(it, O)), fx: JSON.stringify(effectsOf(it, F, O, EL)) };
  const r1 = socketOption(st, it, OP, 1, { optionType: 0, optionValue: 650000 });
  check(`보석 ${OP.gemCost}개를 쓰면 고른 칸에 옵션이 붙는다`, r1.def.id === 'crit' && r1.value === 7 && r1.text === '치명타 확률 +7%' && r1.replaced === null && r1.slot === 1
    && countOf(st.bag, OP.gem) === 10 - OP.gemCost && optionSlots(it, OP)[1].text === '치명타 확률 +7%' && optionSlots(it, OP)[0] === null && optionSlots(it, OP)[2] === null);
  check('옵션이 붙어도 등급 전 능력치·강화 확률·장식·이펙트는 그대로(등급 점수만 오른다)', rankPoints(it, R, OP).total === R.points.element + R.points.option && itemStat(it, M, E) === before.stat && JSON.stringify(previewAttempt(it, E, M)) === before.pv && JSON.stringify(lookOf(it, O)) === before.look && JSON.stringify(effectsOf(it, F, O, EL)) === before.fx && it.element === 'fire');
  const r2 = socketOption(st, it, OP, 1, { optionType: 999999, optionValue: 999999 });
  check('찬 칸을 다시 뽑으면 전의 옵션이 사라지고 새 옵션이 된다(보석은 또 든다)', r2.replaced.text === '치명타 확률 +7%' && r2.def.legend === true && r2.text === '전설 · 방어 관통 +20%' && canSocket(it, st.bag, OP, 1).replaces.text === r2.text
    && countOf(st.bag, OP.gem) === 10 - 2 * OP.gemCost && optionTexts(it, OP).length === 1);
  socketOption(st, it, OP, 0, { optionType: 999999, optionValue: 0 });
  socketOption(st, it, OP, 2, { optionType: 999999, optionValue: 0 });
  check('같은 옵션이 여러 칸에 나올 수 있다(막지 않음)', optionTexts(it, OP).filter((t) => t.startsWith('전설 · 방어 관통')).length === 3);
  const back = parse(serialize(st));
  check('저장했다 불러와도 옵션이 그대로', back && JSON.stringify(back.items[0].options) === JSON.stringify(it.options) && optionTexts(back.items[0], OP).join() === optionTexts(it, OP).join());
  const ghost = { ...it, options: [{ id: 'gone_option', v: 3 }, null, { id: 'crit', v: 2 }] };
  check('표에서 사라진 옵션은 "알 수 없는 옵션"으로 보이고 칸은 찬 것으로 본다', optionSlots(ghost, OP)[0].text === '알 수 없는 옵션' && optionSlots(ghost, OP)[0].def === null && canSocket(ghost, st.bag, OP, 0).replaces !== null && optionSlots(ghost, OP)[2].text === '치명타 확률 +2%');
  const grave = buryItem(st, it, 100, 5);
  check('파괴되면 묘지에 옵션이 남는다', JSON.stringify(grave.options) === JSON.stringify(it.options) && grave.options !== it.options && optionTexts(grave, OP).length === 3);

  // 난수로 20만 번 뽑기: 종류 비율이 표와 맞는가(표준편차 4배 안), 몇 번을 뽑아도 같은 표인가
  const rnd = mulberry32(20270101);
  const N = 200000;
  const st2 = newState();
  const it2 = { id: 1, slot: 'armor', part: 'armor', metal: 'steel', level: 0 };
  st2.items.push(it2); addMaterial(st2.bag, OP.gem, N * OP.gemCost);
  const got = Object.fromEntries(T.map((t) => [t.id, 0]));
  const half = Object.fromEntries(T.map((t) => [t.id, 0]));
  let dry = 0, afterDry = 0, afterDryLegend = 0; // dry = 전설이 연속으로 안 나온 횟수
  for (let i = 0; i < N; i++) {
    const r = socketOption(st2, it2, OP, i % OP.slots, { optionType: Math.floor(rnd() * PPM), optionValue: Math.floor(rnd() * PPM) });
    got[r.def.id]++;
    if (i >= N / 2) half[r.def.id]++;
    if (dry >= 20) { afterDry++; if (r.def.legend) afterDryLegend++; }
    dry = r.def.legend ? 0 : dry + 1;
  }
  check(`${N.toLocaleString('ko-KR')}번 뽑은 비율이 표와 같다(표준편차 4배 안)`, T.every((t) => within(got[t.id], t.ppm / PPM, N)) && countOf(st2.bag, OP.gem) === 0,
    T.map((t) => `${t.legend ? '전설 ' : ''}${t.name} ${(got[t.id] / N * 100).toFixed(2)}%`).join(' · '));
  check('뒤쪽 절반만 봐도 같은 비율(뽑을수록 달라지지 않음)', T.every((t) => within(half[t.id], t.ppm / PPM, N / 2)));
  check('전설이 20번 넘게 안 나온 뒤에도 전설 확률은 그대로(숨은 보정 없음)', afterDry > 5000 && within(afterDryLegend, legendSum / PPM, afterDry), `${afterDry}번 중 ${(afterDryLegend / afterDry * 100).toFixed(2)}%`);
  check('무기와 갑옷이 같은 표를 쓴다', optionSlots(it2, OP).every((o) => o && T.includes(o.def)));

  // 기록과 검증: 실제 난수 방식(fair.js)으로 뽑고 하루 기록을 검증한다
  const serverSeed = newSeed(), clientSeed = 'option-test';
  const rec = { serverSeed, clientSeed, commit: await commitOf(serverSeed), nonce: 0, log: [], tags: [dataTag({ E, M, C })] };
  const st3 = newState();
  const it3 = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 0 };
  st3.items.push(it3); addMaterial(st3.bag, OP.gem, 50);
  for (let i = 0; i < 12; i++) {
    const nonce = rec.nonce++;
    const rolls = {};
    for (const l of OPTION_ROLLS) rolls[l] = await fairRoll(serverSeed, clientSeed, nonce, l);
    const r = socketOption(st3, it3, OP, i % OP.slots, rolls);
    appendLog(rec.log, nonce, rolls, OPTION_ROLLS, optionContexts(r, OP));
  }
  const cf = { E, M, C, OP };
  const v = await verifyDay(rec, cf);
  const attempts = replayLog(rec.log, cf);
  check('옵션 뽑기가 기록에 남고 지난 기록 검증을 통과한다', v.ok && v.rolls === 24 && v.attempts === 12 && v.outcomes === 12 && v.unknown === 0 && !v.tableChanged
    && attempts.every((a) => a.kind === 'option' && a.checks[0] === 'ok' && a.ranges.type[0] <= a.typeRoll && a.typeRoll < a.ranges.type[1] && a.ranges.value[0] <= a.valueRoll && a.valueRoll < a.ranges.value[1]));
  check('기록의 마지막 옵션 3개가 장비에 붙은 옵션과 같다', [0, 1, 2].every((sl) => { const a = attempts.filter((x) => x.slot === sl).pop(); return optionSlots(it3, OP)[sl].text === optionText(a.def, a.value); }));
  const t1 = structuredClone(rec); t1.log[0][3].o = t1.log[0][3].o === 'crit' ? 'speed' : 'crit';
  check('기록의 옵션 종류를 고치면 잡아낸다', (await verifyDay(t1, cf)).badOutcomes.length === 1 && !(await verifyDay(t1, cf)).ok);
  const t2 = structuredClone(rec); t2.log[1][3].o += 1;
  check('기록의 수치를 고치면 잡아낸다', (await verifyDay(t2, cf)).badOutcomes.length === 1);
  const t3 = structuredClone(rec); t3.log[0][2] = (t3.log[0][2] + 1) % PPM;
  check('기록의 숫자를 고치면 잡아낸다', (await verifyDay(t3, cf)).badRolls.length === 1);
  const OP2 = structuredClone(OP); OP2.table[0].ppm -= 10000; OP2.table[1].ppm += 10000;
  const v2 = await verifyDay(rec, { E, M, C, OP: OP2 });
  check('그 뒤에 옵션 확률표가 바뀌면 "다시 계산할 수 없음"으로 센다(틀렸다고 하지 않음)', optionTag(OP2) !== optionTag(OP) && v2.ok && v2.badOutcomes.length === 0 && v2.unknown === 12 && replayLog(rec.log, { E, M, C, OP: OP2 }).every((a) => a.tableChanged && a.recorded));
  check('옵션 기능이 생겨도 그날의 확률표 지문은 그대로(예전 기록이 "표가 바뀜"으로 보이지 않음)', dataTag({ E, M, C, OP }) === dataTag({ E, M, C }));
}

console.log('\n[오로라와 빛 효과] 단계·등급에 따라 붙는다(기획서 5-6, v0.22)');
{
  const mk = (level, extra = {}) => ({ id: 1, slot: 'weapon', part: 'sword', metal: 'steel', level, look: 424242, ...extra });
  const rk = (it) => ({ rank: rankOf(it, R, OP), ranks: R.ranks });
  const fxOf = (it) => effectsOf(it, F, O, EL, rk(it));
  const lv = (kind) => F.layers.find((l) => l.kind === kind).level;
  check('기획서의 단계와 같다: 오로라 +8, 빛줄기 +25, 띠가 늘어나는 단계 +25·+45', lv('aurora') === 8 && lv('rays') === 25 && F.aurora.bandLevels.join() === '25,45' && F.aurora.bands === 2);
  check('오로라는 +8부터, 빛줄기는 +25부터 붙는다', fxOf(mk(7)).aurora === null && !!fxOf(mk(8)).aurora && !fxOf(mk(24)).rays && fxOf(mk(25)).rays);
  check('오로라의 띠는 +25·+45에 하나씩 늘어난다', [8, 24, 25, 44, 45, 900].map((l) => fxOf(mk(l)).aurora.bands).join() === '2,2,3,3,4,4');
  check('오로라 색은 그 장비의 빛 색에서 나오고, 속성이 있으면 속성 색을 따른다', fxOf(mk(12)).aurora.hues[0] === fxOf(mk(12)).hue && fxOf(mk(12, { element: 'ice' })).aurora.hues[0] === EL.elements.find((e) => e.id === 'ice').hue && fxOf(mk(12)).aurora.hues.every((h) => h >= 0 && h < 360));
  const sp = (n) => Array(n).fill('빙결');
  const ranksAt = [0, 1, 2, 3, 4, 6, 7, 9].map((n) => mk(3, { specials: sp(n) })); // F D C B A S SS SSS
  check('빛 구슬은 C 등급부터 1개, 등급이 오를 때마다 1개씩 SSS 6개', ranksAt.map((it) => rankOf(it, R, OP).id).join() === 'F,D,C,B,A,S,SS,SSS' && ranksAt.map((it) => (fxOf(it).orbs ? fxOf(it).orbs.count : 0)).join() === '0,0,1,2,3,4,5,6');
  check('빛 구슬의 색은 등급의 색조', ranksAt.slice(2).every((it) => fxOf(it).orbs.hue === R.ranks.find((r) => r.id === rankOf(it, R, OP).id).hue) && R.ranks.every((r) => Number.isInteger(r.hue) && r.hue >= 0 && r.hue < 360));
  check('별빛 반짝임과 무지개 오로라는 S 등급부터(단계가 낮아도 오로라가 보인다)', ranksAt.map((it) => fxOf(it).glint).join() === 'false,false,false,false,false,true,true,true' && ranksAt.map((it) => !!(fxOf(it).aurora && fxOf(it).aurora.rainbow)).join() === 'false,false,false,false,false,true,true,true' && fxOf(ranksAt[4]).aurora === null);
  check('등급을 주지 않으면 등급 효과가 붙지 않는다(단계 효과만)', effectsOf(ranksAt[7], F, O, EL).orbs === null && effectsOf(ranksAt[7], F, O, EL).glint === false && effectsOf(ranksAt[7], F, O, EL).aurora === null);
  const top = mk(30, { specials: sp(9) });
  const names = effectNames(top, F, O, EL, rk(top));
  check('이름 목록에 무지개 오로라·빛 구슬·별빛 반짝임이 나온다', names.includes('무지개 오로라(띠 3개)') && names.includes('빛 구슬 6개(등급 SSS)') && names.includes('별빛 반짝임') && names.includes('빛줄기') && baseEffectNames(F).join() === '대장간 불티,금속 반사광');
  check('빛 효과가 붙어도 확률·능력치는 그대로(겉모습만)', JSON.stringify(previewAttempt(mk(30), E, M)) === JSON.stringify(previewAttempt(mk(30, { look: 1 }), E, M)) && itemStat(mk(30), M, E) === itemStat(mk(30, { look: 1 }), M, E));
  check('빛 효과 숫자가 쓸 수 있는 범위다', F.embers.perSec > 0 && F.embers.perSec <= 12 && F.sheen.alpha > 0 && F.sheen.alpha <= 1 && F.sheen.everyMs[0] >= 1000 && F.aurora.alpha > 0 && F.aurora.alpha <= 1 && F.aurora.strips >= 12 && F.aurora.strips <= 60 && F.rays.count >= 4 && F.rays.count <= 24 && F.rankFx.orbsMax >= 1 && F.rankFx.orbsMax <= 12 && F.rankFx.glintPerSec > 0 && F.rankFx.glintPerSec <= 6);
}

console.log('\n[장비 등급] F~SSS: 붙은 것을 점수로 세어 등급을 매긴다(기획서 5-8)');
{
  const ids = R.ranks.map((r) => r.id);
  check('등급은 F·E·D·C·B·A·S·SS·SSS 아홉 개이고 가장 낮은 등급은 0점·추가 없음', ids.join() === 'F,E,D,C,B,A,S,SS,SSS' && R.ranks[0].min === 0 && R.ranks[0].bonusPpm === 0);
  check('등급이 오를수록 필요 점수와 능력치 추가가 커진다', R.ranks.every((r, i) => i === 0 || (r.min > R.ranks[i - 1].min && r.bonusPpm > R.ranks[i - 1].bonusPpm)) && R.ranks.every((r) => Number.isInteger(r.min) && Number.isInteger(r.bonusPpm)));
  check('기획서의 등급표와 같다', R.ranks.map((r) => r.min).join() === '0,1,2,4,6,8,11,14,18' && R.ranks.map((r) => r.bonusPpm / 10000).join() === '0,3,6,10,15,22,30,40,55');
  check('기획서의 점수표와 같다', R.points.special === 2 && R.points.option === 1 && R.points.optionLegend === 2 && R.points.element === 1);
  const mk = (extra = {}) => ({ id: 1, slot: 'weapon', part: 'sword', metal: 'steel', level: 12, ...extra });
  const plain = mk();
  check('아무것도 안 붙은 장비는 F 등급이고 능력치가 그대로', rankOf(plain, R, OP).id === 'F' && rankOf(plain, R, OP).points === 0 && rankedStat(plain, M, E, R, OP) === itemStat(plain, M, E));
  check('강화 단계·금속·고대의 힘·신화 각인은 점수를 주지 않는다', rankPoints(mk({ level: 500, metal: 'adamantium', ancient: 3, transcend: 2, mythicMark: true, awakenings: [{}, {}, {}] }), R, OP).total === 0);
  const crit = OP.table.find((t) => !t.legend), leg = OP.table.find((t) => t.legend);
  const full = mk({ specials: ['빙결', '빙결', '흡혈'], element: 'fire', options: [{ id: crit.id, v: crit.min }, null, { id: leg.id, v: leg.max }] });
  const pts = rankPoints(full, R, OP);
  check('특수 효과 3개 + 일반 옵션 1칸 + 전설 옵션 1칸 + 속성 = 6+1+2+1 = 10점(같은 효과도 하나마다 센다)', pts.total === 10 && pts.parts.map((x) => x.id + x.points).join() === 'special6,optionLegend2,option1,element1');
  const rk = rankOf(full, R, OP);
  check('10점은 A 등급(+22%)이고 다음 S까지 1점', rk.id === 'A' && rk.bonusPpm === 220000 && rk.next.id === 'S' && rk.next.need === 1 && !rk.shine);
  check('능력치 = 등급 전 능력치 × (1 + 등급 추가)', Math.abs(rankedStat(full, M, E, R, OP) / itemStat(full, M, E) - 1.22) < 1e-12);
  check('점수마다 등급이 표대로 갈린다(경계 포함)', [[0, 'F'], [1, 'E'], [2, 'D'], [3, 'D'], [4, 'C'], [5, 'C'], [6, 'B'], [7, 'B'], [8, 'A'], [10, 'A'], [11, 'S'], [13, 'S'], [14, 'SS'], [17, 'SS'], [18, 'SSS'], [999, 'SSS']].every(([n, id]) => R.ranks[rankIndexOf(n, R)].id === id));
  const top = rankOf(mk({ specials: Array(9).fill('빙결') }), R, OP);
  check('SSS는 가장 높은 등급(다음 등급 없음)이고 S부터 반짝인다', top.id === 'SSS' && top.next === null && top.shine && rankOf(mk({ specials: Array(6).fill('흡혈') }), R, OP).id === 'S' && rankOf(mk({ specials: Array(6).fill('흡혈') }), R, OP).shine);
  check('등급은 강화·각성 확률을 바꾸지 않는다', JSON.stringify(previewAttempt(full, E, M)) === JSON.stringify(previewAttempt(plain, E, M)));
  check('강화 단계가 달라도 같은 것이 붙었으면 같은 등급', rankOf({ ...full, level: 0 }, R, OP).id === rk.id && rankOf({ ...full, level: 99 }, R, OP).points === rk.points);
  // 전설 옵션을 일반 옵션으로 다시 뽑으면 점수가 줄어 등급이 내려갈 수 있다
  const st = newState(); st.items.push(full); addMaterial(st.bag, OP.gem, 1);
  socketOption(st, full, OP, 2, { optionType: 0, optionValue: 0 });
  check('전설 옵션이 일반 옵션으로 바뀌면 점수가 줄어든다', rankPoints(full, R, OP).total === 9 && rankOf(full, R, OP).id === 'A');
  // 묘지: 파괴 당시 능력치(등급 포함)가 남고, 묘지 기록만으로도 같은 등급이 나온다
  const stat = rankedStat(full, M, E, R, OP), live = rankOf(full, R, OP);
  const g = buryItem(st, full, 150, stat);
  check('묘지에 등급이 반영된 능력치가 남고, 묘지 기록으로도 같은 등급이 나온다', g.stat === stat && rankOf(g, R, OP).id === live.id && rankOf(g, R, OP).points === live.points);
  check('예전 묘지 기록(옵션·특수 효과 기록 없음)은 F 등급으로 오류 없이 나온다', rankOf({ id: 3, part: 'sword', metal: 'iron', level: 14, awakenings: 2 }, R, OP).id === 'F');
  const st2 = parse(serialize(st));
  check('저장했다 불러와도 등급이 같다(등급은 저장하지 않고 매번 계산)', !('rank' in st2.graveyard[0]) && rankOf(st2.graveyard[0], R, OP).id === live.id);
}

console.log('\n[축복받은 재료] 공개된 확률대로 나오고, 등급 점수만 더한다(기획서 5-9)');
{
  const B = load('bless.json');
  const names = Object.keys(C.itemNames);
  const B10 = { ...B, items: B.items.filter((id) => id !== 'stone' && !E.items[id]) }; // 첫 묶음(v0.23)의 대상 — 대상이 아닌 재료가 있을 때의 규칙을 시험한다
  check('축복 데이터: 확률이 0~100% 사이의 정수이고, 대상이 모두 카드에서 나오는 재료다', Number.isInteger(B.chancePpm) && B.chancePpm > 0 && B.chancePpm < PPM && B.items.length > 0 && B.items.every((id) => names.includes(id) && C.grades.some((g) => g.pool.some((e) => e.item === id))) && new Set(B.items).size === B.items.length);
  check('대상은 카드에서 나오는 재료 17가지 전부다(금속 5·룬 4·옵션 보석·강화석·강화 아이템 6)', B.items.length === 17 && names.length === 17 && names.every((id) => B.items.includes(id)) && B10.items.length === 10 && M.metals.every((m) => B10.items.includes(m.id)) && EL.elements.every((e) => B10.items.includes(e.rune)) && B10.items.includes(OP.gem));
  check('기획서의 숫자: 축복 확률 10%, 점수는 금속·룬·보석 모두 1점', B.chancePpm === 100000 && R.points.blessMetal === 1 && R.points.blessElement === 1 && R.points.blessOption === 1);
  check('가방 id: 축복받은 재료는 원래 id와 서로 바뀐다', isBlessedId(blessedId('iron')) && !isBlessedId('iron') && baseId(blessedId('rune_fire')) === 'rune_fire' && baseId('stone') === 'stone' && names.every((id) => !isBlessedId(id)) && blessedName('철', B) === '축복받은 철');
  check('판정 경계: 숫자가 확률보다 작으면 축복, 같거나 크면 아님. 대상이 아닌 재료는 언제나 아님', isBlessedRoll('iron', B, 0) && isBlessedRoll('iron', B, B.chancePpm - 1) && !isBlessedRoll('iron', B, B.chancePpm) && !isBlessedRoll('iron', B, PPM - 1) && !isBlessedRoll('stone', B10, 0) && blessChance('stone', B10) === 0 && isBlessedRoll('stone', B, 0) && blessChance('iron', B) === B.chancePpm && blessChance('iron', null) === 0);
  let threw = 0; for (const bad of [-1, PPM, 1.5, null]) { try { isBlessedRoll('iron', B, bad); } catch { threw++; } }
  check('범위를 벗어난 축복 숫자는 오류', threw === 4);

  // 카드 등급·재료는 축복 숫자와 상관없이 그대로다
  let same = true;
  for (let i = 0; i < 200000; i++) { const g = roll(), it = roll(), b = roll(); const a = drawCard(C, g, it), c = drawCard(C, g, it, B, b); if (a.grade !== c.grade || a.item !== c.item || a.qty !== c.qty || c.blessed !== isBlessedRoll(c.item, B, b) || 'blessed' in a) { same = false; break; } }
  check('카드 20만 장: 축복 숫자가 무엇이든 등급·재료·수량은 그대로이고, 축복 여부만 축복 숫자로 정해진다', same);

  // 100만 장: 재료마다 축복받은 것이 나온 비율 = 공개된 표(blessedChances)
  const NB = 1_000_000, got = {}, all = {};
  for (let i = 0; i < NB; i++) { const c = drawCard(C, roll(), roll(), B, roll()); all[c.item] = (all[c.item] || 0) + 1; if (c.blessed) got[c.item] = (got[c.item] || 0) + 1; }
  const table = blessedChances(C, B), base = itemChances(C);
  let tableOk = true, worst = '';
  const byId = {}; // "강화석", "강화석 x3"처럼 수량이 다른 카드는 재료별로 합쳐서 센다
  for (const [key, ppm] of Object.entries(table)) {
    const id = key.split(' x')[0];
    if (Math.abs(ppm - base[key] * blessChance(id, B) / PPM) > 1e-6) tableOk = false;
    byId[id] = (byId[id] || 0) + ppm;
  }
  for (const [id, ppm] of Object.entries(byId)) {
    if (!within(got[id] || 0, ppm / PPM, NB)) { tableOk = false; worst = `${id} ${got[id] || 0}장 / 기대 ${(ppm / PPM * NB).toFixed(0)}장`; }
  }
  { const t10 = blessedChances(C, B10); if (Object.entries(t10).some(([key, ppm]) => !B10.items.includes(key.split(' x')[0]) && ppm !== 0)) tableOk = false; } // 대상이 아닌 재료는 0
  const blessable = B.items.reduce((a, id) => a + (all[id] || 0), 0), blessedAll = B.items.reduce((a, id) => a + (got[id] || 0), 0);
  check(`카드 100만 장: 재료마다 축복받은 것의 비율이 확률표와 같다(철 ${got.iron}장 · 기대 ${(table.iron / PPM * NB).toFixed(0)}장)`, tableOk, worst);
  check(`카드 100만 장: 대상 재료 ${blessable}장 중 축복 ${blessedAll}장 = ${pct(blessedAll / blessable)} (공개 ${pct(B.chancePpm / PPM)})`, within(blessedAll, B.chancePpm / PPM, blessable) && Object.keys(got).every((id) => B.items.includes(id)));
  // 연속으로 안 나와도 확률이 오르지 않는다: 바로 앞 카드가 축복이 아니었을 때와 축복이었을 때의 비율이 같다
  { let pa = 0, pn = 0, aa = 0, an = 0, prev = null; for (let i = 0; i < NB; i++) { const c = drawCard(C, roll(), roll(), B, roll()); if (!B.items.includes(c.item)) continue; if (prev === false) { pn++; if (c.blessed) pa++; } else if (prev === true) { an++; if (c.blessed) aa++; } prev = c.blessed; }
    check('숨은 보정 없음: 앞 카드가 축복이 아니었어도, 축복이었어도 다음 확률은 같다', within(pa, B.chancePpm / PPM, pn) && within(aa, B.chancePpm / PPM, an), `${pct(pa / pn)} / ${pct(aa / an)}`); }

  // 가방: 축복받은 재료는 따로 쌓인다
  const st = newState(); st.cards.left = 3;
  const ironRoll = 0, steelGrade = 600000; // 일반 등급 첫 재료 = 철, 고급 등급 첫 재료 = 강철
  const c1 = drawOne(st, C, ironRoll, 0, B, 0), c2 = drawOne(st, C, ironRoll, 0, B, PPM - 1), c3 = drawOne(st, C, ironRoll, PPM - 1, B10, 0);
  check('카드 받기: 축복받은 철은 보통 철과 따로 쌓이고, 대상이 아닌 재료는 축복 숫자가 0이어도 보통 것이다', c1.item === 'iron' && c1.blessed && c2.item === 'iron' && !c2.blessed && c3.item === 'stone' && !c3.blessed && countOf(st.bag, blessedId('iron')) === 1 && countOf(st.bag, 'iron') === 1 && countOf(st.bag, 'stone') === 1 && countOf(st.bag, blessedId('stone')) === 0 && st.cards.left === 0);
  check('축복 데이터 없이 받으면 전과 같다(보통 재료)', (() => { const s2 = newState(); s2.cards.left = 1; const c = drawOne(s2, C, ironRoll, 0); return !('blessed' in c) && countOf(s2.bag, 'iron') === 1; })());
  const kit = newState(); grantStarter(kit, C);
  check('시작 선물은 보통 재료다', Object.keys(kit.bag.materials).every((id) => !isBlessedId(id)));
  check('저장했다 불러와도 축복받은 재료가 남는다', countOf(parse(serialize(st)).bag, blessedId('iron')) === 1);

  // 제작: 보통 것과 축복받은 것을 합쳐 5개
  const bag = (n, b) => ({ materials: { ...(n ? { steel: n } : {}), ...(b ? { [blessedId('steel')]: b } : {}) } });
  const pl = (n, b, want = null) => craftPlan(bag(n, b), 'steel', M, want);
  check('제작 계획: 합쳐서 5개가 안 되면 못 만들고 모자란 수를 알려 준다', !pl(2, 2).ok && pl(2, 2).short === 1 && !canCraft(bag(2, 2), 'steel', M) && canCraft(bag(2, 3), 'steel', M) && canCraft(bag(0, 5), 'steel', M) && canCraft(bag(5, 0), 'steel', M));
  check('제작 계획: 처음 값은 가진 만큼, 고르면 가능한 범위 안에서 그대로', pl(5, 3).blessed === 3 && pl(5, 3).normal === 2 && pl(5, 3).min === 0 && pl(5, 3).max === 3 && pl(5, 3, 1).blessed === 1 && pl(5, 3, 1).normal === 4 && pl(5, 3, 0).blessed === 0 && pl(9, 9).blessed === 5 && pl(9, 9).max === 5);
  check('제작 계획: 보통 것이 모자라면 축복받은 것을 그만큼은 넣어야 한다', pl(2, 4).min === 3 && pl(2, 4, 0).blessed === 3 && pl(2, 4, 9).blessed === 4 && pl(0, 5).min === 5 && pl(5, 0).max === 0 && pl(5, 0, 3).blessed === 0);
  const sc = newState(); addMaterial(sc.bag, 'steel', 4); addMaterial(sc.bag, blessedId('steel'), 3);
  const mixed = craft(sc, 'steel', 'sword', M, Q, 100, 7, 2);
  check('제작: 고른 만큼 축복받은 금속이 빠지고 장비에 남는다(보통 3 + 축복 2)', mixed.bless.metal === 2 && countOf(sc.bag, 'steel') === 1 && countOf(sc.bag, blessedId('steel')) === 1 && blessOf(mixed).metal === 2 && !fullyBlessed(mixed, M) && blessCount(mixed) === 2);
  const sf = newState(); addMaterial(sf.bag, blessedId('iron'), 5); addMaterial(sf.bag, 'iron', 5);
  const fullB = craft(sf, 'iron', 'sword', M, Q, 100, 7), plain = craft(sf, 'iron', 'sword', M, Q, 100, 7);
  check('제작: 5개 모두 축복받은 금속이면 "축복받은" 장비, 보통 금속만 쓰면 축복 칸이 없다', fullyBlessed(fullB, M) && fullB.bless.metal === 5 && !('bless' in plain) && !fullyBlessed(plain, M) && blessCount(plain) === 0 && countOf(sf.bag, 'iron') === 0);
  check('축복받은 금속은 등급 점수만 준다: 강화 확률·각성 확률·등급 전 능력치는 같다', JSON.stringify(previewAttempt(fullB, E, M)) === JSON.stringify(previewAttempt(plain, E, M)) && itemStat(fullB, M, E) === itemStat(plain, M, E));
  check('등급 점수: 축복받은 금속 1개마다 1점(5개 = 5점 → C 등급 +10%)', rankPoints(mixed, R, OP).total === 2 && rankOf(mixed, R, OP).id === 'D' && rankPoints(fullB, R, OP).total === 5 && rankOf(fullB, R, OP).id === 'C' && Math.abs(rankedStat(fullB, M, E, R, OP) / rankedStat(plain, M, E, R, OP) - 1.1) < 1e-9 && rankPoints(fullB, R, OP).parts[0].id === 'blessMetal');
  { const up = { ...fullB, metal: 'steel' }; check('재질이 승급해도 축복은 남는다', fullyBlessed(up, M) && rankPoints(up, R, OP).total === 5); }

  // 룬
  const sr = newState(); sr.items.push(plain);
  const fire = 'rune_fire', bFire = blessedId(fire), ice = 'rune_ice';
  addMaterial(sr.bag, fire, 2); addMaterial(sr.bag, bFire, 2); addMaterial(sr.bag, ice, 1);
  const r1 = applyRune(sr, plain, EL, fire);
  check('보통 룬: 속성 1점, 축복 없음', !r1.blessed && plain.element === 'fire' && !('bless' in plain) && rankPoints(plain, R, OP).total === 1 && !canApplyRune(plain, sr.bag, EL, fire).ok);
  const can2 = canApplyRune(plain, sr.bag, EL, bFire);
  const r2 = applyRune(sr, plain, EL, bFire);
  check('축복받은 룬은 같은 속성이 붙은 장비에도 바를 수 있고(지워지는 것 없음), 점수가 2점이 된다', can2.ok && can2.blessed && can2.replaces === null && !can2.losesBless && r2.blessed && plain.element === 'fire' && blessOf(plain).element === 1 && rankPoints(plain, R, OP).total === 2 && countOf(sr.bag, bFire) === 1 && countOf(sr.bag, fire) === 1);
  check('이미 축복받은 속성에는 같은 룬을 다시 바를 수 없다(보통 것도, 축복받은 것도)', !canApplyRune(plain, sr.bag, EL, bFire).ok && !canApplyRune(plain, sr.bag, EL, fire).ok && canApplyRune(plain, sr.bag, EL, bFire).reason.includes('축복받은'));
  const can3 = canApplyRune(plain, sr.bag, EL, ice);
  const r3 = applyRune(sr, plain, EL, ice);
  check('보통 룬으로 다른 속성으로 바꾸면 룬의 축복이 사라지고, 미리 알려 준다', can3.ok && can3.losesBless && can3.replaces.id === 'fire' && r3.lostBless && plain.element === 'ice' && !('bless' in plain) && rankPoints(plain, R, OP).total === 1);
  check('룬이 아닌 것·없는 룬은 바를 수 없다', !canApplyRune(plain, sr.bag, EL, blessedId('iron')).ok && !canApplyRune(plain, sr.bag, EL, blessedId('rune_poison')).ok);
  { const keep = { ...fullB }; const s5 = newState(); s5.items.push(keep); addMaterial(s5.bag, bFire, 1); addMaterial(s5.bag, ice, 1); applyRune(s5, keep, EL, bFire); applyRune(s5, keep, EL, ice);
    check('룬의 축복이 사라져도 금속의 축복은 남는다', keep.bless.metal === 5 && !keep.bless.element && rankPoints(keep, R, OP).total === 6); }

  // 보석
  const so = newState(); const gemItem = craft((addMaterial(so.bag, 'iron', 5), so), 'iron', 'sword', M, Q, 100, 7);
  addMaterial(so.bag, OP.gem, 2); addMaterial(so.bag, gemId(OP, true), 2);
  const rollsA = { optionType: 123456, optionValue: 654321 }, legendRoll = { optionType: PPM - 1, optionValue: 0 };
  const n1 = socketOption(so, gemItem, OP, 0, rollsA), b1 = socketOption(so, gemItem, OP, 1, rollsA, true);
  check('축복받은 보석: 같은 숫자면 보통 보석과 같은 옵션·수치가 나오고, 축복받은 보석이 빠진다', b1.def.id === n1.def.id && b1.value === n1.value && b1.blessed && !n1.blessed && countOf(so.bag, OP.gem) === 1 && countOf(so.bag, gemId(OP, true)) === 1 && gemItem.options[1].b === 1 && !('b' in gemItem.options[0]));
  check('등급 점수: 보통 보석 칸 1점, 축복받은 보석 칸 2점', rankPoints(gemItem, R, OP).total === 3 && optionSlots(gemItem, OP)[1].blessed && !optionSlots(gemItem, OP)[0].blessed && blessCount(gemItem) === 1);
  socketOption(so, gemItem, OP, 2, legendRoll, true);
  check('축복받은 보석으로 전설 옵션이 나오면 그 칸은 3점', optionSlots(gemItem, OP)[2].def.legend && rankPoints(gemItem, R, OP).total === 6 && rankOf(gemItem, R, OP).id === 'B');
  socketOption(so, gemItem, OP, 1, rollsA);
  check('축복받은 칸을 보통 보석으로 다시 뽑으면 그 칸의 축복은 사라진다', !optionSlots(gemItem, OP)[1].blessed && rankPoints(gemItem, R, OP).total === 5 && countOf(so.bag, OP.gem) === 0);
  check('가진 것이 없는 보석은 쓸 수 없다', !canSocket(gemItem, so.bag, OP, 0).ok && !canSocket(gemItem, so.bag, OP, 0, true).ok && canSocket(gemItem, so.bag, OP, 0, true).reason.includes('축복받은'));

  // 가장 많이 붙었을 때와 묘지
  const maxItem = { id: 9, slot: 'weapon', part: 'sword', metal: 'iron', level: 20, look: 5, element: 'fire', bless: { metal: 5, element: 1 }, options: [{ id: 'crit', v: 3, b: 1 }, { id: 'speed', v: 3, b: 1 }, { id: 'crit_legend', v: 15, b: 1 }] };
  check('특수 효과 없이 축복만으로: 금속 5 + 속성 2 + 옵션 2·2·3 = 14점 → SS 등급', rankPoints(maxItem, R, OP).total === 14 && rankOf(maxItem, R, OP).id === 'SS' && blessCount(maxItem) === 9);
  const sg = newState(); sg.items.push(maxItem);
  const grave = buryItem(sg, maxItem, 120, rankedStat(maxItem, M, E, R, OP));
  check('묘지에 축복 내역이 남고, 묘지 기록만으로 같은 등급이 나온다', grave.bless.metal === 5 && grave.bless.element === 1 && grave.options.every((o) => o.b === 1) && rankOf(grave, R, OP).id === 'SS' && rankOf(parse(serialize(sg)).graveyard[0], R, OP).points === 14);
  check('축복이 없던 예전 장비·묘지 기록은 그대로다(점수 변화 없음)', rankPoints({ id: 1, part: 'sword', metal: 'iron', level: 3, element: 'ice', options: [{ id: 'crit', v: 2 }], specials: ['빙결'] }, R, OP).total === 4 && blessCount({ level: 1 }) === 0 && blessOf(null).metal === 0 && blessOf({ bless: 'x', element: 'fire' }).element === 0 && blessOf({ bless: { metal: -2 } }).metal === 0);
  check('축복 점수가 데이터에 없으면 0점으로 센다(예전 등급표)', rankPoints(maxItem, { ...R, points: { special: 2, option: 1, optionLegend: 2, element: 1 } }, OP).total === 5);

  // 겉모습: 금빛 가루
  const fxB = effectsOf(maxItem, F, O, EL), fxP = effectsOf({ ...maxItem, bless: undefined, options: [] }, F, O, EL);
  check('겉모습: 축복이 붙은 장비에만 금빛 가루가 붙고 이름이 목록에 나온다', fxB.bless === 9 && fxP.bless === 0 && effectNames(maxItem, F, O, EL).includes(F.blessFx.name) && !effectNames({ ...maxItem, bless: undefined, options: [] }, F, O, EL).includes(F.blessFx.name));
  check('금빛 가루는 축복이 많을수록 조금 늘고 상한을 넘지 않는다', blessRate(0, F) === 0 && blessRate(1, F) === F.blessFx.perSec && blessRate(2, F) > blessRate(1, F) && blessRate(99, F) === F.blessFx.maxPerSec && F.blessFx.maxPerSec <= 12);

  // 기록과 검증
  const log = [];
  const cb = drawCard(C, ironRoll, 0, B, 5), cn = drawCard(C, ironRoll, 0, B, 500000), cs = drawCard(C, ironRoll, PPM - 1, B10, 5);
  check('기록할 숫자: 축복 대상 재료가 나온 카드만 축복 숫자를 남긴다', cardLabels(cb, B).join() === 'cardGrade,cardItem,cardBless' && cardLabels(cs, B10).join() === 'cardGrade,cardItem' && cardLabels(cb).join() === 'cardGrade,cardItem' && cardContexts(cb, B).cardBless.o === 1 && cardContexts(cn, B).cardBless.o === 0 && cardContexts(cb, B).cardBless.t === blessTag(B) && !('cardBless' in cardContexts(cs, B10)) && !('cardBless' in cardContexts(cb)));
  appendLog(log, 0, { cardGrade: ironRoll, cardItem: 0, cardBless: 5 }, cardLabels(cb, B), cardContexts(cb, B));
  appendLog(log, 1, { cardGrade: ironRoll, cardItem: 0, cardBless: 500000 }, cardLabels(cn, B), cardContexts(cn, B));
  appendLog(log, 2, { cardGrade: ironRoll, cardItem: PPM - 1, cardBless: 5 }, cardLabels(cs, B10), cardContexts(cs, B10));
  appendLog(log, 3, { cardGrade: ironRoll, cardItem: 0 }, ['cardGrade', 'cardItem'], cardContexts(drawCard(C, ironRoll, 0))); // 축복 기능 전의 기록
  const rp = replayLog(log, { E, M, C, OP, B });
  check('다시 계산: 축복 여부가 기록과 같고 구간(0~10%)이 나온다', rp[0].bless.happened === true && rp[0].bless.ppm === B.chancePpm && rp[0].checks.join() === 'ok,ok' && rp[1].bless.happened === false && rp[1].checks.join() === 'ok,ok' && !rp[2].bless && rp[2].checks.join() === 'ok');
  check('축복 기능 전의 카드 기록은 전처럼 검증된다(축복 칸 없음)', !rp[3].bless && rp[3].checks.join() === 'ok' && dataTag({ E, M, C }) === dataTag({ E, M, C, B }));
  const forged = JSON.parse(JSON.stringify(log)); forged[5][3].o = 1; // 축복이 아니었던 카드를 축복으로 고친 기록
  check('기록을 고치면(축복 아님 → 축복) 다시 계산에서 다르다고 나온다', replayLog(forged, { E, M, C, OP, B })[1].checks.includes('diff'));
  const B2 = { ...B, chancePpm: 200000 };
  const rp2 = replayLog(log, { E, M, C, OP, B: B2 });
  check('축복 확률이 바뀐 뒤에는 축복만 "비교할 수 없음"이고 등급·재료는 그대로 검증된다', rp2[0].bless.tableChanged && rp2[0].checks.join() === 'ok,none' && blessTag(B2) !== blessTag(B) && replayLog(log, { E, M, C, OP })[0].checks.join() === 'ok,none');
  { const oc = optionContexts(b1, OP), on = optionContexts(n1, OP); check('옵션 기록: 축복받은 보석을 썼는지 남는다(확률과 무관)', oc.optionType.b === 1 && !('b' in on.optionType) && oc.optionType.t === on.optionType.t); }

  // 통계
  const stt = newStats();
  for (let i = 0; i < 2000; i++) recordCard(stt, C, drawCard(C, roll(), roll(), B, roll()), B);
  const jb = judge(stt.cards.bless);
  check(`통계: 축복 칸은 대상 재료가 나온 카드를 세고 정상 범위 안이다(대상 ${jb.n}장 중 ${jb.actual}장, 기대 ${jb.expected.toFixed(1)})`, jb.ok && jb.n === 2000 && stt.cards.n === 2000 && Math.abs(jb.expected - jb.n * B.chancePpm / PPM) < 1e-9 && validStats(stt) && validStats(JSON.parse(JSON.stringify(stt))));
  { const s10 = newStats(); for (let i = 0; i < 2000; i++) recordCard(s10, C, drawCard(C, roll(), roll(), B10, roll()), B10); check('통계: 대상이 아닌 재료가 나온 카드는 축복 칸에 세지 않는다', s10.cards.bless.n > 500 && s10.cards.bless.n < 2000 && s10.cards.n === 2000); }
  const old = newStats(); recordCard(old, C, drawCard(C, 0, 0));
  check('축복 칸이 없는 예전 통계도 쓸 수 있고, 깨진 축복 칸은 거른다', !('bless' in old.cards) && validStats(old) && !validStats({ ...stt, cards: { ...stt.cards, bless: { n: 1, a: 2, e: 0, v: 0 } } }));
  const rig = newStats(); for (let i = 0; i < 300; i++) recordCard(rig, C, { grade: 'common', item: 'iron', qty: 1, blessed: true }, B);
  check('축복이 확률보다 훨씬 자주 나오면 통계가 "범위 밖"으로 알려 준다', !judge(rig.cards.bless).ok);
}

console.log('\n[축복받은 강화 재료] 강화석·강화 아이템의 축복은 쓴 그 한 번의 확률만 바꾼다(기획서 5-9, v0.24)');
{
  const B = load('bless.json');
  const X = B.enhance, bl = (stone = false) => ({ cfg: B, stone });
  const ids = Object.keys(E.items), b = blessedId;
  const boosts = ids.filter((id) => E.items[id].kind === 'boost');
  check('데이터: 축복 효과가 강화 아이템 6종 모두에 있고 숫자가 정수다', Number.isInteger(X.stoneBoostPpm) && X.stoneBoostPpm > 0 && X.stoneBoostPpm < PPM && Object.keys(X.items).sort().join() === [...ids].sort().join() && boosts.every((id) => Number.isInteger(X.items[id].boostPpm)) && ids.every((id) => B.items.includes(id)) && B.items.includes('stone'));
  check('기획서의 숫자: 강화석 +3%p, 가루 +6%p, 망치 +20%p, 불씨 +60%p(보통의 2배), 창세의 불꽃 각성 100%, 부적은 하락도, 못은 파괴도', X.stoneBoostPpm === 30000 && X.items.blessing_dust.boostPpm === 60000 && X.items.blessing_hammer.boostPpm === 200000 && X.items.divine_ember.boostPpm === 600000 && boosts.every((id) => X.items[id].boostPpm === 2 * E.items[id].boostPpm) && X.items.genesis_flame.awakenPpm === PPM && X.items.ward_charm.alsoPin === true && X.items.fixing_nail.alsoProtect === true);
  check('효과 읽기: 축복받은 것은 보통 효과 위에 덮어쓰고, 모르는 것은 오류', itemEffect('blessing_dust', E, B).boostPpm === 30000 && !itemEffect('blessing_dust', E, B).blessed && itemEffect(b('blessing_dust'), E, B).boostPpm === 60000 && itemEffect(b('ward_charm'), E, B).kind === 'protect' && itemEffect(b('ward_charm'), E, B).alsoPin === true
    && [() => itemEffect(b('blessing_dust'), E), () => itemEffect(b('iron'), E, B), () => itemEffect(b('stone'), E, B), () => finalProbs(20, E, [b('blessing_dust')]), () => finalProbs(20, E, [], { stone: true })].every((f) => { try { f(); return false; } catch { return true; } }));

  // 축복받은 것을 쓰지 않으면 전과 한 자리도 다르지 않다
  const item = (level, metal = 'iron') => ({ id: 1, slot: 'weapon', part: 'sword', metal, level });
  const combos = [[], ['blessing_dust'], ['blessing_hammer', 'blessing_dust'], ['divine_ember', 'ward_charm', 'fixing_nail'], ['genesis_flame'], ['ward_charm'], ['fixing_nail', 'blessing_hammer']];
  let sameOld = true, sumOk = true;
  for (let lv = 0; lv <= 120; lv++) for (const c of combos) {
    const a = JSON.stringify(finalProbs(lv, E, c));
    if (a !== JSON.stringify(finalProbs(lv, E, c, null)) || a !== JSON.stringify(finalProbs(lv, E, c, bl(false))) || JSON.stringify(previewAttempt(item(lv), E, M, c)) !== JSON.stringify(previewAttempt(item(lv), E, M, c, bl(false)))) sameOld = false;
  }
  check('축복받은 것을 쓰지 않으면 확률 네 개·각성 확률·비용이 전과 똑같다(+0 ~ +120, 아이템 조합 7가지)', sameOld);
  const bCombos = [[b('blessing_dust')], [b('blessing_hammer'), 'blessing_dust'], [b('divine_ember'), b('divine_ember')], [b('ward_charm')], [b('fixing_nail')], [b('ward_charm'), b('blessing_dust'), 'fixing_nail'], [b('genesis_flame')], []];
  let mono = true;
  for (let lv = 0; lv <= 120; lv++) for (const c of bCombos) for (const stone of [false, true]) {
    const p = finalProbs(lv, E, c, bl(stone));
    if (p.success + p.stay + p.down + p.destroy !== PPM || Object.values(p).some((v) => !Number.isInteger(v) || v < 0)) sumOk = false;
    const plain = finalProbs(lv, E, c.map(baseId), null); // 같은 아이템의 보통 것
    if (p.success < plain.success || p.destroy > plain.destroy || p.down > plain.down) mono = false;
  }
  check('축복받은 것을 어떻게 섞어도 네 확률은 0 이상의 정수이고 합이 100%다', sumOk);
  check('축복받은 것은 같은 보통 것보다 나쁘지 않다(성공은 같거나 높고, 하락·파괴는 같거나 낮다)', mono);

  // 기획서의 표
  const p20 = baseProbs(20, E), s20 = finalProbs(20, E, [], bl(true)), d20 = finalProbs(20, E, [b('blessing_dust')], bl(true));
  check(`+20: 성공 ${pct(p20.success / PPM)} → 축복받은 강화석 ${pct(s20.success / PPM)} → 축복받은 가루까지 ${pct(d20.success / PPM)}`, s20.success === p20.success + 30000 && s20.stay === p20.stay - 30000 && s20.down === p20.down && s20.destroy === p20.destroy && d20.success === p20.success + 90000);
  const p56 = baseProbs(56, E);
  const e1 = finalProbs(56, E, [b('divine_ember')], bl()), e2 = finalProbs(56, E, [b('divine_ember'), b('divine_ember')], bl());
  check('+56(1 / 54 / 20 / 25): 축복받은 불씨 1개 = 61 / 0 / 14 / 25, 2개면 100%에서 멈춘다', p56.success === 10000 && e1.success === 610000 && e1.stay === 0 && e1.down === 140000 && e1.destroy === 250000 && e2.success === PPM && e2.destroy === 0);
  const w = finalProbs(56, E, [b('ward_charm')], bl()), n = finalProbs(56, E, [b('fixing_nail')], bl()), wn = finalProbs(56, E, ['ward_charm', 'fixing_nail']);
  check('+56: 축복받은 보호 부적 하나 = 축복받은 고정 못 하나 = 보통 부적 + 보통 못 (1 / 99 / 0 / 0)', JSON.stringify(w) === JSON.stringify(wn) && JSON.stringify(n) === JSON.stringify(wn) && w.success === 10000 && w.stay === 990000);
  check('보통 부적은 파괴만, 보통 못은 하락만 막는다(전과 같음)', finalProbs(56, E, ['ward_charm']).down === 200000 && finalProbs(56, E, ['ward_charm']).destroy === 0 && finalProbs(56, E, ['fixing_nail']).destroy === 250000 && finalProbs(56, E, ['fixing_nail']).down === 0);
  const g = previewAttempt(item(56), E, M, [b('genesis_flame')], bl()), gn = previewAttempt(item(56), E, M, ['genesis_flame'], bl());
  check('축복받은 창세의 불꽃: 성공 100% + 각성 100%. 보통 것은 각성 확률이 금속 그대로', g.probs.success === PPM && g.awakenPpm === PPM && gn.probs.success === PPM && gn.awakenPpm === M.metals[0].awakenPpm && awakenPpmFor(item(3, 'steel'), E, M, [], bl(true)) === M.metals[1].awakenPpm);
  check('창세의 불꽃을 올리면 축복받은 강화석은 더 올릴 것이 없다(100% 그대로)', finalProbs(56, E, ['genesis_flame'], bl(true)).success === PPM && finalProbs(0, E, [], bl(true)).success === PPM);

  // 올릴 수 있는지
  const bagOf = (m) => ({ materials: { ...m } });
  const all = bagOf({ stone: 99, [b('stone')]: 99 }); for (const id of ids) { all.materials[id] = 3; all.materials[b(id)] = 3; }
  const can = (lv, cur, id, bag = all, stone = false) => canAddItem(item(lv), bag, E, cur, id, bl(stone));
  check('축복받은 보호 부적: 하락만 있는 단계(+7)에도 올릴 수 있다(보통 부적은 안 됨). 하락도 파괴도 없으면 못 올린다', can(7, [], b('ward_charm')).ok && !can(7, [], 'ward_charm').ok && !can(3, [], b('ward_charm')).ok && can(3, [], b('ward_charm')).reason.includes('0%'));
  check('축복받은 부적을 올린 뒤에는 고정 못(보통·축복)을 올릴 수 없다(바뀌는 것이 없음)', !can(56, [b('ward_charm')], 'fixing_nail').ok && !can(56, [b('ward_charm')], b('fixing_nail')).ok && can(56, ['ward_charm'], b('fixing_nail')).ok && can(56, [b('ward_charm')], b('blessing_dust')).ok);
  check('축복받은 창세의 불꽃: 성공이 이미 100%인 +0에도 올릴 수 있고(각성이 바뀜), 두 번은 못 올린다. 보통 것은 +0에 못 올린다', can(0, [], b('genesis_flame')).ok && !can(0, [], 'genesis_flame').ok && !can(0, [b('genesis_flame')], b('genesis_flame')).ok && can(30, ['blessing_dust'], b('genesis_flame')).replace === true && !can(30, [b('genesis_flame')], 'blessing_dust').ok && !can(30, [b('genesis_flame')], 'genesis_flame').ok);
  check('보통 것과 축복받은 것은 따로 센다: 하나씩 가졌으면 둘 다 올릴 수 있고, 같은 것을 가진 수보다 많이는 못 올린다', (() => { const bag = bagOf({ blessing_dust: 1, [b('blessing_dust')]: 1 }); return can(30, [], 'blessing_dust', bag).ok && can(30, ['blessing_dust'], b('blessing_dust'), bag).ok && !can(30, [b('blessing_dust')], b('blessing_dust'), bag).ok && !can(30, [], b('blessing_hammer'), bag).ok; })());
  check('칸은 보통 것·축복받은 것을 합쳐 3개까지', !can(56, [b('blessing_dust'), 'blessing_dust', b('blessing_hammer')], 'blessing_hammer').ok && (() => { try { finalProbs(56, E, [b('blessing_dust'), b('blessing_dust'), b('blessing_dust'), 'blessing_dust'], bl()); return false; } catch { return true; } })());
  check('축복받은 강화석을 골라 성공이 100%가 되면 가루를 더 올릴 수 없다', baseProbs(1, E).success + 30000 < PPM && can(1, [], 'blessing_dust', all, true).ok && (() => { let lv = 1; while (baseProbs(lv, E).success + 30000 >= PPM) lv++; return baseProbs(0, E).success === PPM && !can(0, [], 'blessing_dust', all, true).ok; })());

  // 축복받은 강화석으로 낼 수 있는지
  const cs = (lv, m, cur = []) => canUseBlessedStone(item(lv), bagOf(m), E, cur, B);
  const cost20 = previewAttempt(item(20), E, M).cost;
  check(`축복받은 강화석: 필요한 수(+20은 ${cost20}개)만큼 있어야 하고, 오르는 확률을 알려 준다`, cost20 > 1 && !cs(20, { stone: 99, [b('stone')]: cost20 - 1 }).ok && cs(20, { stone: 99, [b('stone')]: cost20 }).ok && cs(20, { stone: 99, [b('stone')]: cost20 }).gainPpm === 30000 && cs(20, { stone: 99, [b('stone')]: cost20 }).cost === cost20 && !cs(20, { stone: 99 }).ok);
  check('축복받은 강화석: 내도 바뀌는 것이 없으면(+0, 창세의 불꽃) 낼 수 없다', !cs(0, { stone: 9, [b('stone')]: 9 }).ok && cs(0, { stone: 9, [b('stone')]: 9 }).reason.includes('100%') && !cs(30, { stone: 9, [b('stone')]: 9, genesis_flame: 1 }, ['genesis_flame']).ok);
  check('다만 보통 강화석이 모자라면 효과가 없어도 낼 수 있다(강화가 막히지 않게)', cs(0, { [b('stone')]: 1 }).ok && cs(0, { [b('stone')]: 1 }).noEffect === true && cs(0, { [b('stone')]: 1 }).gainPpm === 0 && !cs(20, { stone: 99, [b('stone')]: cost20 }).noEffect);
  { const lv = 1, base = baseProbs(lv, E).success; check('성공이 100%에 가까우면 오르는 만큼만 알려 준다', cs(lv, { stone: 9, [b('stone')]: 9 }).gainPpm === Math.min(30000, PPM - base)); }

  // 강화 한 번
  const run = (lv, m, used, rolls, stone, metal = 'iron') => { const it = item(lv, metal), bag = bagOf(m); const r = attemptEnhance(it, bag, E, M, used, { enhance: 0, awaken: PPM - 1, awakenType: 0, awakenPick: 0, ...rolls }, stone === null ? null : bl(stone)); return { r, it, bag }; };
  const a1 = run(20, { stone: 10, [b('stone')]: 10 }, [], { enhance: p20.success + 10 }, true);
  check('축복받은 강화석으로 내면: 축복받은 것만 줄고, 보통 것은 그대로, 기록에 남는다', a1.r.outcome === 'success' && countOf(a1.bag, b('stone')) === 10 - cost20 && countOf(a1.bag, 'stone') === 10 && a1.r.blessedStone === true && a1.r.contexts.enhance.bs === 1 && a1.r.contexts.enhance.bt === blessUseTag(B) && a1.r.probs.success === p20.success + 30000);
  const a2 = run(20, { stone: 10, [b('stone')]: 10 }, [], { enhance: p20.success + 10 }, false);
  check('같은 숫자라도 보통 강화석으로 내면 유지다(축복받은 강화석의 +3%p 구간에 떨어진 숫자)', a2.r.outcome === 'stay' && countOf(a2.bag, 'stone') === 10 - cost20 && countOf(a2.bag, b('stone')) === 10 && a2.r.blessedStone === false);
  check('축복받은 것을 쓰지 않은 시도의 기록은 전과 똑같다(새 칸 없음)', JSON.stringify(a2.r.contexts) === JSON.stringify(run(20, { stone: 10 }, [], { enhance: p20.success + 10 }, null).r.contexts) && !('bs' in a2.r.contexts.enhance) && !('bt' in a2.r.contexts.enhance));
  check('축복받은 강화석이 모자라면 오류이고 가방은 그대로다', (() => { const bag = bagOf({ stone: 10, [b('stone')]: cost20 - 1 }); try { attemptEnhance(item(20), bag, E, M, [], { enhance: 0, awaken: 0, awakenType: 0, awakenPick: 0 }, bl(true)); return false; } catch (e) { return e.message.includes('축복받은 강화석') && countOf(bag, 'stone') === 10 && countOf(bag, b('stone')) === cost20 - 1; } })());
  const a3 = run(30, { stone: 10, blessing_dust: 2, [b('blessing_dust')]: 2 }, [b('blessing_dust'), 'blessing_dust'], {}, false);
  check('축복받은 아이템을 올리면 그것이 빠지고 기록에 그대로 남는다(보통 1 + 축복 1 = +9%p)', countOf(a3.bag, b('blessing_dust')) === 1 && countOf(a3.bag, 'blessing_dust') === 1 && a3.r.probs.success === baseProbs(30, E).success + 90000 && a3.r.contexts.enhance.items.join() === [b('blessing_dust'), 'blessing_dust'].join() && a3.r.contexts.enhance.bt === blessUseTag(B) && !('bs' in a3.r.contexts.enhance));
  check('축복 데이터 없이 축복받은 아이템을 넣으면 오류다', (() => { try { attemptEnhance(item(30), bagOf({ stone: 9, [b('blessing_dust')]: 1 }), E, M, [b('blessing_dust')], { enhance: 0, awaken: 0, awakenType: 0, awakenPick: 0 }); return false; } catch { return true; } })());
  const a4 = run(40, { stone: 10, [b('genesis_flame')]: 1 }, [b('genesis_flame')], { enhance: PPM - 1, awaken: PPM - 1 }, false);
  const a5 = run(40, { stone: 10, genesis_flame: 1 }, ['genesis_flame'], { enhance: PPM - 1, awaken: PPM - 1 }, false);
  check('축복받은 창세의 불꽃: 어떤 숫자가 나와도 성공하고 각성한다. 보통 것은 성공만 확정이다', a4.r.outcome === 'success' && !!a4.r.awaken && a4.r.awakenPpm === PPM && a4.r.contexts.awaken.f === 1 && a4.r.contexts.awaken.o === 1 && a4.r.usedRolls.includes('awakenType') && a5.r.outcome === 'success' && a5.r.awaken === null && !('f' in a5.r.contexts.awaken));
  check('쓴 뒤 장비에는 축복이 남지 않고 등급 점수도 그대로다', !('bless' in a1.it) && !('bless' in a4.it) && rankPoints(a1.it, R, OP).total === 0);

  // 시뮬레이션: 화면에 보이는 확률(finalProbs)대로 나오는가
  const NS = 250000;
  const sims = [
    ['+20 · 축복받은 강화석', 20, [], true],
    ['+30 · 축복받은 가루 + 축복받은 망치', 30, [b('blessing_dust'), b('blessing_hammer')], false],
    ['+56 · 축복받은 불씨 + 축복받은 강화석', 56, [b('divine_ember')], true],
    ['+15 · 축복받은 보호 부적', 15, [b('ward_charm')], false],
    ['+40 · 축복받은 고정 못 + 보통 가루', 40, [b('fixing_nail'), 'blessing_dust'], false],
  ];
  for (const [name, lv, used, stone] of sims) {
    const p = finalProbs(lv, E, used, bl(stone)), n = { success: 0, stay: 0, down: 0, destroy: 0 };
    for (let i = 0; i < NS; i++) n[resolve(p, roll())]++;
    check(`${NS.toLocaleString('ko-KR')}회 · ${name}: 성공 ${pct(n.success / NS)} (공개 ${pct(p.success / PPM)}) · 파괴 ${pct(n.destroy / NS)} (공개 ${pct(p.destroy / PPM)})`, OUTCOMES.every((k) => within(n[k], p[k] / PPM, NS) && (p[k] > 0 || n[k] === 0)));
  }
  { let aw = 0, ok = 0; const N2 = 50000; for (let i = 0; i < N2; i++) { const it = item(25, 'adamantium'); const r = attemptEnhance(it, bagOf({ stone: 99, [b('genesis_flame')]: 1 }), E, M, [b('genesis_flame')], { enhance: roll(), awaken: roll(), awakenType: roll(), awakenPick: roll() }, bl()); if (r.outcome === 'success') ok++; if (r.awaken) aw++; }
    check(`축복받은 창세의 불꽃 ${N2.toLocaleString('ko-KR')}회(각성 확률이 가장 낮은 금속): 전부 성공하고 전부 각성한다`, ok === N2 && aw === N2); }
  { let aw = 0; const N3 = 200000, ppm = M.metals[0].awakenPpm; for (let i = 0; i < N3; i++) { const r = attemptEnhance(item(3), bagOf({ [b('stone')]: 9 }), E, M, [], { enhance: 0, awaken: roll(), awakenType: roll(), awakenPick: roll() }, bl(true)); if (r.awaken) aw++; }
    check(`축복받은 강화석은 각성 확률을 바꾸지 않는다(${N3.toLocaleString('ko-KR')}회 중 각성 ${pct(aw / N3)}, 공개 ${pct(ppm / PPM)})`, within(aw, ppm / PPM, N3)); }

  // 기록을 다시 계산
  const log = [];
  const put = (nonce, x, rolls) => appendLog(log, nonce, { awaken: PPM - 1, awakenType: 0, awakenPick: 0, ...rolls }, x.r.usedRolls, x.r.contexts);
  put(0, a1, { enhance: p20.success + 10 }); put(1, a2, { enhance: p20.success + 10 }); put(2, a3, { enhance: 0 }); put(3, a4, { enhance: PPM - 1 }); put(4, a5, { enhance: PPM - 1 });
  const cf = { E, M, C, OP, B };
  const rp = replayLog(log, cf);
  check('다시 계산: 축복받은 강화석·아이템을 쓴 시도도 같은 확률로 다시 계산되어 전부 맞는다', rp.length === 5 && rp.every((x) => x.checks.length > 0 && x.checks.every((c) => c === 'ok')) && rp[0].blessedStone && rp[0].probs.success === p20.success + 30000 && !rp[1].blessedStone && rp[1].outcome === 'stay' && rp[3].awaken.forced && rp[3].awaken.ppm === PPM && !rp[4].awaken.forced);
  { const f1 = JSON.parse(JSON.stringify(log)); delete f1[0][3].bs; // 축복받은 강화석을 썼다는 표시를 지운 기록
    const f2 = JSON.parse(JSON.stringify(log)); f2.find((e) => e[0] === 1 && e[1] === 'enhance')[3].o = 'success'; // 보통 강화석 시도의 결과를 성공으로 고친 기록
    const f3 = JSON.parse(JSON.stringify(log)); const e4 = f3.find((e) => e[0] === 4 && e[1] === 'awaken'); e4[3].f = 1; e4[3].o = 1; // 보통 창세의 불꽃 시도를 "각성 100%"로 고친 기록
    check('기록을 고치면 다시 계산에서 걸린다(강화석 표시 지움 / 결과 바꿈 / 각성 100%라고 꾸밈)', replayLog(f1, cf)[0].checks.includes('diff') && replayLog(f2, cf)[1].checks.includes('diff') && replayLog(f3, cf)[4].checks.includes('diff')); }
  { const B3 = { ...B, enhance: { ...X, stoneBoostPpm: 50000 } }; const r3 = replayLog(log, { ...cf, B: B3 }), r0 = replayLog(log, { E, M, C, OP });
    check('축복 효과 숫자가 바뀐 뒤에는 그것을 쓴 시도만 "비교할 수 없음"이고, 안 쓴 시도는 그대로 검증된다', blessUseTag(B3) !== blessUseTag(B) && r3[0].blessChanged && r3[0].checks[0] === 'none' && r3[2].blessChanged && r3[3].checks.every((c) => c !== 'diff') && r3[3].checks.includes('none') && r3[1].checks.join() === 'ok' && r3[4].checks.every((c) => c === 'ok') && r0[0].blessChanged && r0[1].checks.join() === 'ok'); }
  check('확률표의 지문은 그대로다(강화 데이터 파일은 바뀌지 않았고, 축복 효과는 따로 남긴다)', dataTag({ E, M, C }) === dataTag({ E, M, C, B }) && !JSON.stringify(E).includes('alsoPin') && blessUseTag(B) !== blessTag(B));

  // 카드: 강화석과 강화 아이템도 축복받아 나온다
  const st = newState(); st.cards.left = 40;
  let stoneB = 0, stoneN = 0, qtyOk = true;
  for (let i = 0; i < 40; i++) { const c = drawOne(st, C, 0, PPM - 1 - i, B, i % 2 ? 0 : PPM - 1); if (c.item === 'stone') { if (c.blessed) stoneB += c.qty; else stoneN += c.qty; } else qtyOk = qtyOk && true; }
  check('카드: 축복받은 강화석 카드는 수량 그대로 축복받은 강화석으로 쌓인다', stoneB > 0 && countOf(st.bag, b('stone')) === stoneB && countOf(st.bag, 'stone') === stoneN);
  const tb = blessedChances(C, B), ti = itemChances(C);
  check('확률표: 재료 17가지 모두 "그중 축복" 값이 있고 나올 확률의 10%다', Object.keys(ti).length > 0 && Object.entries(ti).every(([k, v]) => v > 0 && Math.abs(tb[k] - v * B.chancePpm / PPM) < 1e-6));
  { const g = C.grades.find((x) => x.pool.some((e) => e.item === 'ward_charm')); let got = null; for (let gr = 0; gr < PPM && !got; gr += 1000) for (let ir = 0; ir < PPM && !got; ir += 5000) { const c = drawCard(C, gr, ir, B, 0); if (c.item === 'ward_charm') got = c; }
    check('카드: 강화 아이템도 축복받아 나온다(보호 부적)', !!g && !!got && got.blessed === true); }
}

console.log('\n[갑옷 숨김] 갑옷 4부위는 가려 두되 지우지 않는다(기획서 5-2, v0.25)');
{
  const armorIds = ['helmet', 'armor', 'gloves', 'boots'];
  const QA = { ...Q, parts: Q.parts.map((p) => { const { hidden, ...rest } = p; return rest; }) }; // 숨김 표시를 뗀 데이터
  check('데이터: 갑옷 4부위에만 숨김 표시가 있고, 부위 8개는 그대로 남아 있다', Q.parts.length === 8 && Q.parts.filter((p) => p.hidden).map((p) => p.id).join() === armorIds.join() && Q.parts.filter((p) => p.slot === 'armor').every((p) => p.hidden === true) && Q.parts.filter((p) => p.slot === 'weapon').every((p) => !p.hidden));
  check('지금 만들 수 있는 부위는 무기 4종이다', openParts(Q).map((p) => p.id).join() === 'sword,spear,bow,staff' && armorIds.every((id) => isHiddenPart(Q, id)) && !isHiddenPart(Q, 'sword') && !isHiddenPart(Q, '모르는부위'));
  const st = newState(); addMaterial(st.bag, 'iron', 20);
  let blocked = 0; for (const id of armorIds) { try { craft(st, 'iron', id, M, Q, 1); } catch (e) { if (e.message.includes('지금 만들 수 없습니다')) blocked++; } }
  check('숨긴 부위는 만들 수 없고, 막혔을 때 금속이 줄지 않는다', blocked === 4 && countOf(st.bag, 'iron') === 20 && st.items.length === 0);
  const sword = craft(st, 'iron', 'sword', M, Q, 1);
  check('무기는 전과 같이 만들어진다', sword.part === 'sword' && sword.slot === 'weapon' && countOf(st.bag, 'iron') === 15);
  // 이미 만든 갑옷: 저장에는 남고 화면 목록에서만 빠진다
  const helmet = { id: st.nextId++, slot: 'armor', part: 'helmet', metal: 'steel', level: 7, look: 5 };
  st.items.push(helmet); st.anvilId = helmet.id;
  check('이미 만든 갑옷은 보이는 목록에서 빠지지만 저장에는 남는다', shownItems(st, Q).length === 1 && shownItems(st, Q)[0].id === sword.id && st.items.length === 2);
  const back = parse(serialize(st));
  check('저장했다 불러와도 갑옷과 모루 표시가 그대로 남는다(지우지 않음)', back.items.length === 2 && back.items.some((x) => x.part === 'helmet' && x.level === 7) && back.anvilId === helmet.id);
  check('숨김 표시를 떼면 갑옷이 다시 보이고 만들 수 있다', shownItems(back, QA).length === 2 && openParts(QA).length === 8 && craft(back, 'iron', 'boots', M, QA, 2).part === 'boots');
  // 묘지
  const gs = newState();
  buryItem(gs, { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 15 }, 10); buryItem(gs, { id: 2, slot: 'armor', part: 'armor', metal: 'iron', level: 30 }, 11);
  const gv = graveView(gs, 'new', Q), gAll = graveView(gs, 'new'), gBack = graveView(gs, 'level', QA);
  check('묘지: 숨긴 부위의 기록은 빠지고(요약도 무기만), 저장에는 남아 숨김을 떼면 돌아온다', gv.count === 1 && gv.best === 15 && gv.list[0].part === 'sword' && gAll.count === 2 && gBack.count === 2 && gBack.best === 30 && gs.graveyard.length === 2);
  check('숨김은 확률과 무관하다: 갑옷의 강화 확률·각성 판정 코드는 그대로다', JSON.stringify(previewAttempt({ ...helmet }, E, M)) === JSON.stringify(previewAttempt({ ...helmet, slot: 'weapon', part: 'sword' }, E, M)) && M.specials.armor.length > 0);
}

console.log('\n[카드 연출] 오로라가 붙는 카드와 카드 더미는 데이터대로이고, 확률과 무관하다(기획서 5-1-1, v0.26)');
{
  const K = F.card, ids = C.grades.map((g) => g.id);
  check('데이터: 특수 등급은 실제 카드 등급이고, 그 등급마다 오로라 색과 띠 수가 있다', K.special.grades.length > 0 && K.special.grades.every((g) => ids.includes(g) && K.aurora.kinds[g] && K.aurora.kinds[g].bands >= 1 && K.aurora.kinds[g].colors.length >= 1)
    && K.aurora.kinds.blessed && K.special.grades.join() === 'heroic,legendary,mythic' && K.special.blessed === true);
  check('보통 카드(일반·고급·희귀)는 오로라가 없다', ['common', 'uncommon', 'rare'].every((g) => cardAurora({ grade: g, blessed: false }, K) === null));
  check('영웅·전설·신화 카드는 오로라가 있고, 등급이 높을수록 띠가 많다', K.special.grades.every((g) => { const a = cardAurora({ grade: g, blessed: false }, K); return a && a.kinds.join() === g && a.bands === K.aurora.kinds[g].bands && a.colors.join() === K.aurora.kinds[g].colors.join(); })
    && K.aurora.kinds.heroic.bands < K.aurora.kinds.legendary.bands && K.aurora.kinds.legendary.bands < K.aurora.kinds.mythic.bands);
  const b0 = cardAurora({ grade: 'common', blessed: true }, K), b1 = cardAurora({ grade: 'legendary', blessed: true }, K);
  check('축복받은 재료의 카드는 등급과 상관없이 금빛 오로라가 있다', b0 && b0.kinds.join() === 'blessed' && b0.bands === K.aurora.kinds.blessed.bands);
  check('등급과 축복이 겹치면: 띠 수는 큰 쪽, 색은 등급 색 뒤에 금빛', b1 && b1.kinds.join() === 'legendary,blessed' && b1.bands === Math.max(K.aurora.kinds.legendary.bands, K.aurora.kinds.blessed.bands)
    && b1.colors.join() === [...K.aurora.kinds.legendary.colors, ...K.aurora.kinds.blessed.colors].join());
  check('데이터에서 끄면 꺼진다(축복 제외, 등급 목록 비움)', cardAurora({ grade: 'common', blessed: true }, { ...K, special: { grades: [], blessed: false } }) === null && cardAurora({ grade: 'mythic', blessed: false }, { ...K, special: { grades: [], blessed: true } }) === null);
  check('연출 숫자가 모두 0보다 큰 수다', [K.discardMs, K.riseMs, K.chargeMs, K.flipMs, K.flashMs, K.specialHoldMs, K.table.size, K.table.cols, K.table.dealEveryMs, K.table.dealMs, K.table.liftMs, K.table.waveMs, K.table.hintSpinSec].every((n) => Number.isFinite(n) && n > 0));
  // 연출 데이터는 판정에 쓰이지 않는다: 같은 숫자면 카드 결과가 같다
  const r1 = drawCard(C, 123456, 654321), r2 = drawCard(C, 123456, 654321);
  check('카드 판정은 연출 데이터를 쓰지 않는다(같은 숫자 → 같은 카드, 판정 함수가 받는 것은 카드 데이터뿐)', JSON.stringify(r1) === JSON.stringify(r2) && drawCard.length <= 5);
}

console.log('\n[카드 펼치기] 결과는 펼쳐질 때 정해지고, 재료는 열 때 들어온다 (기획서 5-1-1, v0.28)');
{
  const K = F.card, SIZE = K.table.size, B = load('bless.json');
  const mk = (left) => { const st = newState(); st.cards.left = left; return st; };
  const rollsOf = (n, seed) => Array.from({ length: n }, (_, i) => ({ grade: (seed * 7919 + i * 104729) % PPM, item: (seed * 31337 + i * 7001) % PPM, bless: (seed * 613 + i * 99991) % PPM }));
  const total = (st) => Object.values(st.bag.materials).reduce((a, b) => a + b, 0);

  const st = mk(25);
  check('펼칠 수 있는 장수: 한 번에 정해진 장수까지, 남은 카드가 적으면 남은 만큼, 없으면 0', dealCount(st.cards, SIZE) === SIZE && dealCount(mk(3).cards, SIZE) === 3 && dealCount(mk(0).cards, SIZE) === 0);
  const rolls = rollsOf(SIZE, 5);
  const table = dealTable(st, C, rolls, B, SIZE);
  check('펼치면 자리마다 결과가 정해진다(판정 함수와 같은 카드, 자리 순서 = 숫자 순서)', table.length === SIZE && table.every((c, i) => { const d = drawCard(C, rolls[i].grade, rolls[i].item, B, rolls[i].bless); return c.grade === d.grade && c.item === d.item && c.qty === d.qty && c.blessed === d.blessed && c.open === false; }));
  check('펼치는 것만으로는 재료도 남은 장수도 바뀌지 않는다', total(st) === 0 && st.cards.left === 25 && unopenedCount(st.cards) === SIZE && waitingCount(st.cards) === 25 - SIZE);
  check('펼쳐 놓은 카드를 다 열기 전에는 다음 묶음을 펼칠 수 없다', dealCount(st.cards, SIZE) === 0 && (() => { try { dealTable(st, C, rollsOf(SIZE, 9), B, SIZE); return false; } catch { return true; } })() && st.cards.table === table);
  check('난수의 수가 장수와 다르면 펼치지 않는다', (() => { const s2 = mk(25); try { dealTable(s2, C, rollsOf(SIZE - 1, 1), B, SIZE); return false; } catch { return tableOf(s2.cards).length === 0 && !s2.cards.dealNo; } })());

  // 저장했다 불러와도 그대로, 여는 순서와 상관없이 같은 결과
  const snap = JSON.stringify(table);
  const back = parse(serialize(st));
  check('저장했다 불러와도 펼쳐 놓은 카드가 그대로다(결과가 다시 정해지지 않는다)', JSON.stringify(back.cards.table) === snap && back.cards.left === 25 && back.cards.dealNo === 1);
  const a = parse(serialize(st)), b = parse(serialize(st));
  for (let i = 0; i < SIZE; i++) openCard(a, i);
  for (let i = SIZE - 1; i >= 0; i--) openCard(b, i);
  check('어느 카드를 먼저 열어도 받는 재료는 같다(앞에서부터 / 뒤에서부터)', JSON.stringify(Object.entries(a.bag.materials).sort()) === JSON.stringify(Object.entries(b.bag.materials).sort()) && a.cards.left === 15 && b.cards.left === 15);

  // 한 장 열기
  const c3 = openCard(st, 3);
  const id3 = c3.blessed ? blessedId(c3.item) : c3.item;
  check('카드를 열면 그 카드의 재료만 들어오고 남은 장수가 1 준다', c3 === table[3] && c3.open && countOf(st.bag, id3) === c3.qty && total(st) === c3.qty && st.cards.left === 24 && unopenedCount(st.cards) === SIZE - 1);
  const before = JSON.stringify(st);
  check('이미 연 카드·없는 자리는 아무것도 바꾸지 않는다', openCard(st, 3) === null && openCard(st, 99) === null && openCard(st, -1) === null && JSON.stringify(st) === before);

  // 모두 열기
  const opened = openAll(st);
  const want = {};
  for (const c of table) { const id = c.blessed ? blessedId(c.item) : c.item; want[id] = (want[id] || 0) + c.qty; }
  check('모두 열기: 남은 카드가 전부 열리고 재료는 카드에 적힌 그대로다', opened.length === SIZE - 1 && !opened.includes(3) && unopenedCount(st.cards) === 0 && st.cards.left === 15 && JSON.stringify(Object.entries(st.bag.materials).sort()) === JSON.stringify(Object.entries(want).sort()));
  check('다 열면 다음 묶음을 펼칠 수 있다(묶음 번호가 오른다)', dealCount(st.cards, SIZE) === SIZE && dealTable(st, C, rollsOf(SIZE, 11), B, SIZE).length === SIZE && st.cards.dealNo === 2 && st.cards.left === 15);
  openAll(st);
  const last = dealTable(st, C, rollsOf(5, 13), B, SIZE);
  openAll(st);
  check('남은 카드가 적으면 남은 만큼만 펼치고, 다 열면 더 펼칠 것이 없다', last.length === 5 && st.cards.left === 0 && dealCount(st.cards, SIZE) === 0 && openAll(st).length === 0);

  // 한 장씩 바로 뽑는 것과 같은 결과
  const x = mk(SIZE), y = mk(SIZE), rs = rollsOf(SIZE, 21);
  dealTable(x, C, rs, B, SIZE); openAll(x);
  for (const r of rs) drawOne(y, C, r.grade, r.item, B, r.bless);
  check('펼쳐서 여는 것과 한 장씩 바로 뽑는 것은 같은 숫자면 같은 결과다', JSON.stringify(x.bag) === JSON.stringify(y.bag) && x.cards.left === 0 && y.cards.left === 0);

  // 확률: 펼치기로 뽑아도 등급 비율은 확률표 그대로
  { const N = 200000, cnt = {};
    const s2 = mk(N);
    for (let d = 0; d < N / SIZE; d++) { for (const c of dealTable(s2, C, Array.from({ length: SIZE }, () => ({ grade: roll(), item: roll(), bless: roll() })), B, SIZE)) cnt[c.grade] = (cnt[c.grade] || 0) + 1; openAll(s2); }
    const worst = Math.max(...C.grades.map((g) => Math.abs((cnt[g.id] || 0) / N - g.ppm / PPM)));
    check(`펼치기로 ${N.toLocaleString('ko-KR')}장: 등급 비율이 확률표와 맞는다(가장 큰 차이 ${(worst * 100).toFixed(3)}%p)`, worst < 0.004 && s2.cards.left === 0);
  }

  // 충전: 남은 장수는 펼쳐 놓은 카드를 포함해 센다(상한을 넘지 않는다)
  { const s3 = newState(); const t0 = Date.parse('2027-01-01T03:00:00Z'); refreshCards(s3.cards, t0, C);
    dealTable(s3, C, rollsOf(Math.min(SIZE, s3.cards.left), 3), B, SIZE);
    const cap = C.dailyCards * C.maxStoredDays, tbl = JSON.stringify(s3.cards.table);
    refreshCards(s3.cards, t0 + 400 * 86400000, C);
    check('충전돼도 펼쳐 놓은 카드는 그대로이고, 남은 장수(펼쳐 놓은 것 포함)는 상한을 넘지 않는다', JSON.stringify(s3.cards.table) === tbl && s3.cards.left === cap && unopenedCount(s3.cards) <= s3.cards.left && waitingCount(s3.cards) === cap - unopenedCount(s3.cards));
  }

  // 저장 읽기
  const old = parse(JSON.stringify({ ...JSON.parse(serialize(newState())), cards: { left: 7, day: 100 } }));
  check('카드 펼치기가 생기기 전의 저장: 남은 장수는 그대로, 펼쳐 놓은 카드는 없음', old && old.cards.left === 7 && Array.isArray(old.cards.table) && old.cards.table.length === 0 && dealCount(old.cards, SIZE) === 7);
  const bad1 = parse(JSON.stringify({ ...JSON.parse(serialize(newState())), cards: { left: 1, day: 100, table: [{ grade: 'common', item: 'iron', qty: 1, open: false }, { grade: 'common', item: 'iron', qty: 1, open: false }] } }));
  const bad2 = parse(JSON.stringify({ ...JSON.parse(serialize(newState())), cards: { left: 5, day: 100, table: [{ grade: 'common', item: 'iron', qty: 0, open: false }] } }));
  check('깨진 목록(안 연 카드가 남은 장수보다 많음, 수량 0)은 비운다 — 남은 장수는 그대로', bad1 && bad1.cards.table.length === 0 && bad1.cards.left === 1 && bad2 && bad2.cards.table.length === 0 && bad2.cards.left === 5);
  const g0 = C.grades[0];
  check('카드 데이터에 없는 등급·재료가 적힌 목록은 쓸 수 없다고 본다', validTable({ left: 1, table: [{ grade: g0.id, item: g0.pool[0].item, qty: g0.pool[0].qty, open: false }] }, C)
    && !validTable({ left: 1, table: [{ grade: g0.id, item: 'no_such_item', qty: 1, open: false }] }, C) && !validTable({ left: 1, table: [{ grade: 'no_grade', item: g0.pool[0].item, qty: 1, open: false }] }, C));

  // 뒷면의 아우라
  const hinted = K.table.hintGrades;
  check('뒷면의 아우라: 정해진 등급의 안 연 카드에만, 그 등급의 색으로', C.grades.every((g) => { const h = cardHint({ grade: g.id, item: g.pool[0].item, qty: 1, open: false }, K); return hinted.includes(g.id) ? h && h.grade === g.id && h.colors.join() === K.aurora.kinds[g.id].colors.join() : h === null; }) && hinted.length > 0);
  check('아우라는 등급만 보여 준다: 재료·축복 여부가 달라도 같고, 연 카드에는 없다', hinted.every((id) => { const g = C.grades.find((x) => x.id === id); const hs = g.pool.flatMap((e) => [false, true].map((bl) => JSON.stringify(cardHint({ grade: id, item: e.item, qty: e.qty, blessed: bl, open: false }, K)))); return new Set(hs).size === 1 && cardHint({ grade: id, item: g.pool[0].item, qty: 1, open: true }, K) === null; }));
  check('보통 등급의 축복받은 카드는 뒷면에서 드러나지 않는다', C.grades.filter((g) => !hinted.includes(g.id)).every((g) => cardHint({ grade: g.id, item: g.pool[0].item, qty: 1, blessed: true, open: false }, K) === null));
  check('아우라 대상은 카드 등급 데이터에 있는 등급이고 색이 정해져 있다', hinted.every((id) => C.grades.some((g) => g.id === id) && K.aurora.kinds[id] && K.aurora.kinds[id].colors.length >= 2));
  check('아우라 데이터는 판정에 쓰이지 않는다(판정 함수가 받는 것은 카드·축복 데이터와 숫자, 장수뿐)', (() => { const p = mk(SIZE), q = mk(SIZE), r = rollsOf(SIZE, 33); return JSON.stringify(dealTable(p, C, r, B, SIZE)) === JSON.stringify(dealTable(q, C, r, B, SIZE)) && dealTable.length === 5; })());
}

console.log('\n[장비 폐기] 그 장비만 없어지고, 재료·묘지·기록은 그대로 (기획서 5-2-1, v0.27)');
{
  const st = newState();
  st.bag.materials.iron = M.craftCost * 3; st.bag.materials.stone = 50;
  const a = craft(st, 'iron', 'sword', M, Q, 200, 11), b = craft(st, 'iron', 'spear', M, Q, 200, 12), c = craft(st, 'iron', 'bow', M, Q, 200, 13);
  b.level = 15; st.anvilId = b.id;
  st.graveyard = [{ id: 900, part: 'sword', metal: 'iron', level: 7, day: 199 }];
  const bagBefore = JSON.stringify(st.bag), gravesBefore = JSON.stringify(st.graveyard), statsBefore = JSON.stringify(st.stats), nextBefore = st.nextId;
  const gone = discardItem(st, b.id);
  check('폐기하면 그 장비만 없어진다(돌려받는 값은 없앤 장비)', gone === b && st.items.length === 2 && st.items[0] === a && st.items[1] === c);
  check('재료는 돌아오지 않는다(가방이 그대로)', JSON.stringify(st.bag) === bagBefore);
  check('묘지에 남지 않고, 통계·다음 장비 번호도 그대로', JSON.stringify(st.graveyard) === gravesBefore && JSON.stringify(st.stats) === statsBefore && st.nextId === nextBefore && Number.isInteger(nextBefore) && st.graveyard.length === 1);
  check('모루 위의 장비를 폐기하면 모루가 비워진다', st.anvilId === null);
  st.anvilId = a.id;
  discardItem(st, c.id);
  check('다른 장비를 폐기하면 모루는 그대로', st.anvilId === a.id && st.items.length === 1);
  const snap = JSON.stringify(st);
  check('없는 장비 번호는 아무것도 바꾸지 않는다(null)', discardItem(st, 99999) === null && discardItem(st, b.id) === null && JSON.stringify(st) === snap);
  const back = parse(serialize(st));
  check('저장했다 불러와도 폐기한 장비는 없다', back.items.length === 1 && back.items[0].id === a.id && back.anvilId === a.id);
  discardItem(st, a.id);
  check('마지막 장비까지 폐기할 수 있다', st.items.length === 0 && st.anvilId === null);
}

{
  console.log('\n[카드 소리] 겉소리만 정한다 — 결과·확률과 무관 (기획서 5-1-1 "소리", v0.29)');
  const F = load('effects.json'), C = load('cards.json'), E = load('enhance.json'), M = load('metals.json');
  const SC = F.sound.card, ids = C.grades.map((g) => g.id), Q = SC.chime;
  const hzOk = (l) => l.every((v) => v >= 30 && v <= 8000), g01 = (v) => v > 0 && v <= 1;
  check('카드 소리 데이터: 크기는 0보다 크고 1 이하, 음 높이는 사람이 듣는 범위, 시간은 0보다 크다',
    [SC.deal.gain, SC.hint.gain, SC.flip.gain, Q.gain, SC.bless.gain, SC.waveFlipGain, SC.waveChimeGain].every(g01) && hzOk(SC.deal.hz) && hzOk(SC.flip.hz) && hzOk(SC.bless.hz)
    && SC.deal.landAt > 0 && SC.deal.landAt <= 1 && SC.hint.sec > 0 && SC.flip.sec > 0 && Q.gapSec > 0 && SC.bless.gapSec > 0 && SC.bless.ringSec > 0);
  check('등급마다 울림이 있다(카드 등급 6개 전부, 그 밖의 이름은 없음)', ids.every((id) => Q.grades[id] && hzOk(Q.grades[id].hz) && Q.grades[id].ringSec > 0 && g01(Q.grades[id].gain)) && Object.keys(Q.grades).every((id) => ids.includes(id)));
  const size = (G) => G.hz.length * 10 + G.ringSec;
  check('등급이 높을수록 울림이 길고 음이 많다(낮은 등급이 더 화려하지 않다)', ids.every((id, i) => i === 0 || (Q.grades[id].ringSec >= Q.grades[ids[i - 1]].ringSec && Q.grades[id].hz.length >= Q.grades[ids[i - 1]].hz.length && size(Q.grades[id]) > size(Q.grades[ids[i - 1]]))),
    ids.map((id) => `${Q.grades[id].hz.length}음 ${Q.grades[id].ringSec}초`).join(' · '));
  check('가장 큰 울림도 강화 성공 소리보다 크지 않다', Math.max(...ids.map((id) => Q.gain * Q.grades[id].gain)) <= F.sound.success.gain, `${Math.max(...ids.map((id) => Q.gain * Q.grades[id].gain))} ≤ ${F.sound.success.gain}`);
  check('모두 열기에서 울림을 내는 등급은 실제 카드 등급이고, 뒷면에서 빛나는 등급과 같다', SC.waveChimeGrades.every((id) => ids.includes(id)) && JSON.stringify(SC.waveChimeGrades) === JSON.stringify(F.card.table.hintGrades));
  const card = (grade, blessed = false) => ({ grade, item: C.grades.find((g) => g.id === grade).pool[0].item, qty: 1, blessed, open: true });
  check('한 장 열기: 어느 등급이든 제 등급의 울림, 뒤집히는 소리는 제 크기', ids.every((id) => { const s = cardSound(card(id), SC); return s.chime === id && s.bless === false && s.flipGain === 1 && s.chimeGain === 1; }));
  check('축복받은 재료: 반짝임이 더해진다(등급 울림은 그대로)', ids.every((id) => { const s = cardSound(card(id, true), SC); return s.chime === id && s.bless === true; }));
  check('모두 열기: 뒤집히는 소리는 작게, 울림은 좋은 등급만 조금 작게', SC.waveFlipGain < 1 && SC.waveChimeGain < 1 && ids.every((id) => { const s = cardSound(card(id), SC, true); return s.flipGain === SC.waveFlipGain && s.chimeGain === SC.waveChimeGain && s.chime === (SC.waveChimeGrades.includes(id) ? id : null); }));
  check('모두 열기에서도 축복받은 재료의 반짝임은 난다', cardSound(card('common', true), SC, true).bless === true && cardSound(card('common', true), SC, true).chime === null);
  const mix = [card('common'), card('rare'), card('heroic'), card('uncommon', true), card('common')];
  check('한꺼번에 열릴 때: 가장 좋은 등급의 소리 한 번(축복이 하나라도 있으면 반짝임)', JSON.stringify(bestCardSound(mix, ids)) === JSON.stringify({ chime: 'heroic', bless: true, flipGain: 1, chimeGain: 1 })
    && bestCardSound([card('common'), card('common')], ids).chime === 'common' && bestCardSound([card('common')], ids).bless === false && bestCardSound([card('mythic'), card('legendary')], ids).chime === 'mythic' && bestCardSound([], ids) === null);
  const c0 = card('legendary', true), snap = JSON.stringify(c0);
  cardSound(c0, SC); cardSound(c0, SC, true); bestCardSound([c0], ids);
  check('소리를 정하는 함수는 카드를 바꾸지 않는다', JSON.stringify(c0) === snap);
  // 소리 데이터는 판정에 쓰이지 않는다: 카드 판정 함수는 cards.json과 bless.json만 받고, 그날의 확률표 지문도 effects.json을 넣지 않는다
  const B = load('bless.json'), before = JSON.stringify(drawCard(C, 123456, 654321, B, 50000)), tag = dataTag({ E, M, C });
  const F2 = JSON.parse(JSON.stringify(F)); F2.sound.card.chime.gain = 0.9; F2.sound.card.waveChimeGrades = [];
  check('소리 숫자를 바꿔도 카드 결과와 확률표 지문은 같다', JSON.stringify(drawCard(C, 123456, 654321, B, 50000)) === before && dataTag({ E, M, C }) === tag && cardSound(card('mythic'), F2.sound.card, true).chime === null);
}

{
  console.log('\n[속성 룬·옵션 보석 소리] 겉소리만 정한다 — 결과·확률과 무관 (기획서 5-5 "소리", v0.30)');
  const F = load('effects.json'), C = load('cards.json'), EL = load('elements.json'), OP = load('options.json'), B = load('bless.json');
  const SR = F.sound.rune, SO = F.sound.option, ids = EL.elements.map((e) => e.id);
  const hzOk = (l) => l.every((v) => v >= 30 && v <= 8000), g01 = (v) => v > 0 && v <= 1;
  check('룬 소리 데이터: 속성마다 소리가 있다(속성 4개 전부, 그 밖의 이름은 없음)', ids.every((id) => SR.elements[id]) && Object.keys(SR.elements).every((id) => ids.includes(id)), Object.keys(SR.elements).join(', '));
  check('룬 소리 데이터: 크기는 0보다 크고 1 이하, 음 높이는 사람이 듣는 범위, 길이는 0~1.5초', g01(SR.etch.gain) && hzOk([SR.etch.hz]) && SR.gapSec >= 0 && SR.gapSec < 0.3
    && ids.every((id) => { const P = SR.elements[id]; return g01(P.gain) && hzOk(P.hz) && P.sec > 0 && P.sec <= 1.5; }) && hzOk([SR.elements.lightning.boomHz]));
  check('옵션 소리 데이터: 크기·음 높이·길이가 범위 안', [SO.set.gain, SO.normal.gain, SO.legend.gain].every(g01) && hzOk([SO.set.hz]) && hzOk(SO.normal.hz) && hzOk(SO.legend.hz) && SO.gapSec >= 0 && SO.gapSec < 0.3 && SO.normal.ringSec > 0 && SO.legend.ringSec > 0 && SO.legend.gapSec > 0);
  check('전설 옵션의 울림이 일반보다 음이 많고 길다', SO.legend.hz.length > SO.normal.hz.length && SO.legend.ringSec > SO.normal.ringSec && SO.legend.sparkle > 0, `${SO.normal.hz.length}음 ${SO.normal.ringSec}초 → ${SO.legend.hz.length}음 ${SO.legend.ringSec}초`);
  // 룬: 바른 결과의 속성대로(확정), 축복받은 룬이면 반짝임
  const mkItem = () => { const st = newState(); const it = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 0, look: 1 }; st.items.push(it); return { st, it }; };
  check('룬 소리는 바른 룬의 속성과 같다(4가지 모두)', EL.elements.every((e) => { const { st, it } = mkItem(); st.bag.materials[e.rune] = 1; const r = applyRune(st, it, EL, e.rune); const w = runeSound(r); return w.element === e.id && w.bless === false && it.element === e.id; }));
  check('축복받은 룬이면 반짝임이 더해진다', EL.elements.every((e) => { const { st, it } = mkItem(); st.bag.materials[e.rune + '+'] = 1; const r = applyRune(st, it, EL, e.rune + '+'); const w = runeSound(r); return w.element === e.id && w.bless === true; }));
  // 옵션: 일반/전설만 가른다 — 종류·수치와 무관
  const kinds = new Set(), perDef = new Map();
  for (let t = 0; t < PPM; t += 2500) for (const v of [0, 499999, 999999]) {
    const { st, it } = mkItem(); st.bag.materials[OP.gem] = 1;
    const r = socketOption(st, it, OP, 0, { optionType: t, optionValue: v }, false), w = optionSound(r, false);
    kinds.add(JSON.stringify(w));
    if (w.legend !== !!r.def.legend || w.bless !== false) perDef.set('틀림', 1);
    perDef.set(r.def.id + ':' + w.legend, 1);
  }
  check('옵션 소리는 일반·전설 두 가지뿐이고, 표의 전설 여부와 같다(옵션 8종 × 수치 3가지)', kinds.size === 2 && !perDef.has('틀림') && perDef.size === OP.table.length, [...kinds].join(' '));
  check('축복받은 보석이면 반짝임이 더해진다(결과는 그대로)', (() => { const a = mkItem(), b = mkItem(); a.st.bag.materials[OP.gem] = 1; b.st.bag.materials[gemId(OP, true)] = 1;
    const ra = socketOption(a.st, a.it, OP, 0, { optionType: 960000, optionValue: 123456 }, false), rb = socketOption(b.st, b.it, OP, 0, { optionType: 960000, optionValue: 123456 }, true);
    return ra.def.id === rb.def.id && ra.value === rb.value && optionSound(ra, false).bless === false && optionSound(rb, true).bless === true && optionSound(rb, true).legend === optionSound(ra, false).legend; })());
  // 소리 숫자를 바꿔도 판정은 같다(판정 함수는 effects.json을 받지 않는다)
  const one = () => { const { st, it } = mkItem(); st.bag.materials[OP.gem] = 1; const r = socketOption(st, it, OP, 1, { optionType: 777777, optionValue: 333333 }, false); return JSON.stringify([r.def.id, r.value, it.options]); };
  const before = one(); F.sound.option.legend.gain = 0.99; F.sound.rune.elements.fire.sec = 1.4;
  check('소리 숫자를 바꿔도 옵션 결과는 같다', one() === before);
}

console.log('\n[무기 합성] 표의 확률 = 실제 판정, 재료는 반드시 사라지고 확률로 둘 다 파괴 (기획서 5-10, v0.35)');
{
  const B2 = load('bless.json');
  const mk = (levels, extra = {}) => { const st = newState(); st.items = levels.map((lv, i) => ({ id: i + 1, slot: 'weapon', part: i % 2 ? 'bow' : 'sword', metal: 'iron', level: lv, look: i, ...(extra[i + 1] || {}) })); st.nextId = levels.length + 1; return st; };
  const R_OK = { fusion: 0, fusionType: 0, fusionValue: 0 }, R_FAIL = { fusion: FU.outcomes.success, fusionType: 0, fusionValue: 0 }, R_BOTH = { fusion: PPM - 1, fusionType: 0, fusionValue: 0 };
  const statFn = (it) => rankedStat(it, M, E, R, OP);

  // 데이터
  check('결과 확률의 합계 = 100%', fusionSum(FU) === PPM && FUSION_OUTCOMES.every((k) => Number.isInteger(FU.outcomes[k]) && FU.outcomes[k] > 0), Object.values(FU.outcomes).join(' + '));
  check('합성 옵션 표의 합계 = 100%', optionSum(FU) === PPM && FU.table.every((t) => Number.isInteger(t.ppm) && Number.isInteger(t.min) && t.max >= t.min));
  check('결과마다 이름이 있고, 최소 단계는 0 이상의 정수', FUSION_OUTCOMES.every((k) => typeof FU.outcomeNames[k] === 'string') && Number.isInteger(FU.minLevel) && FU.minLevel >= 0, `+${FU.minLevel}`);
  check('합성 옵션은 같은 이름의 전설 옵션보다 수치가 높다', FU.table.every((t) => { const lg = OP.table.find((o) => o.legend && o.name === t.name); return lg && t.min > lg.max; }), FU.table.map((t) => `${t.name} ${t.min}~${t.max}`).join(', '));
  check('합성 옵션 id는 옵션 보석의 id와 겹치지 않는다', FU.table.every((t) => !OP.table.some((o) => o.id === t.id)) && new Set(FU.table.map((t) => t.id)).size === FU.table.length);
  check('등급 점수: 합성 옵션이 전설 옵션보다 높다', Number.isInteger(R.points.fusion) && R.points.fusion > R.points.optionLegend, `${R.points.fusion}점`);

  // 구간
  let edges = true, start = 0;
  for (const k of FUSION_OUTCOMES) { const [a, b] = fusionRange(FU, k); edges = edges && a === start && b === start + FU.outcomes[k] && fusionOutcome(FU, a) === k && fusionOutcome(FU, b - 1) === k; start = b; }
  check('구간의 처음과 끝 숫자가 그 결과로 판정된다(성공 → 실패 → 대실패 순서)', edges && start === PPM);

  // 통계: 실제 판정을 100만 번
  const N = 1000000, seen = { success: 0, fail: 0, both: 0 }, types = {}, values = {};
  const st0 = mk([FU.minLevel, FU.minLevel]);
  for (let i = 0; i < N; i++) {
    const st = { items: [{ ...st0.items[0] }, { ...st0.items[1] }], anvilId: null, graveyard: [] };
    const r = fuse(st, 1, 2, FU, Q, { fusion: roll(), fusionType: roll(), fusionValue: roll() });
    seen[r.outcome]++;
    if (r.option) { types[r.option.def.id] = (types[r.option.def.id] || 0) + 1; values[r.option.def.id + ':' + r.option.value] = (values[r.option.def.id + ':' + r.option.value] || 0) + 1; }
  }
  check('100만 번 합성: 결과 비율이 표와 같다(오차 범위 안)', FUSION_OUTCOMES.every((k) => within(seen[k], FU.outcomes[k] / PPM, N)), FUSION_OUTCOMES.map((k) => `${FU.outcomeNames[k]} ${(seen[k] / N * 100).toFixed(3)}%`).join(' · '));
  check('성공한 것 가운데 옵션 종류의 비율이 표와 같다', FU.table.every((t) => within(types[t.id] || 0, t.ppm / PPM, seen.success)), FU.table.map((t) => `${t.name} ${((types[t.id] || 0) / seen.success * 100).toFixed(2)}%`).join(' · '));
  check('수치는 범위 안의 정수가 같은 확률로 나온다(범위 밖은 없음)', FU.table.every((t) => { const n = valueCount(t); let ok = true; for (let v = t.min; v <= t.max; v++) ok = ok && within(values[t.id + ':' + v] || 0, 1 / n, types[t.id]); return ok; })
    && Object.keys(values).every((key) => { const [id, v] = key.split(':'); const t = FU.table.find((x) => x.id === id); return +v >= t.min && +v <= t.max; }));

  // 조건
  const L = FU.minLevel;
  check('강화 단계가 다르면 합칠 수 없다', !canFuse(mk([L, L + 1]), 1, 2, FU, Q).ok && /강화 단계/.test(canFuse(mk([L, L + 1]), 1, 2, FU, Q).reason));
  check(`+${L} 미만은 합칠 수 없다(같은 단계여도)`, L === 0 || (!canFuse(mk([L - 1, L - 1]), 1, 2, FU, Q).ok && canFuse(mk([L, L]), 1, 2, FU, Q).ok));
  check('같은 무기를 두 칸에 올릴 수 없다, 없는 무기도 안 된다', !canFuse(mk([L, L]), 1, 1, FU, Q).ok && !canFuse(mk([L, L]), 1, 9, FU, Q).ok && !canFuse(mk([L, L]), null, 2, FU, Q).ok);
  check('숨긴 부위(갑옷류)는 합칠 수 없다', (() => { const st = mk([L, L]); st.items[1].slot = 'armor'; st.items[1].part = 'helmet'; return !canFuse(st, 1, 2, FU, Q).ok && !isFusable(st.items[1], Q) && isFusable(st.items[0], Q); })());
  check('무기 종류·금속이 달라도 단계만 같으면 된다', (() => { const st = mk([L, L]); st.items[1].metal = 'steel'; st.items[1].part = 'staff'; return canFuse(st, 1, 2, FU, Q).ok; })());
  check('조건이 안 맞으면 합성 함수가 아무것도 바꾸지 않고 거절한다', (() => { const st = mk([L, L + 1]); const before = JSON.stringify(st); try { fuse(st, 1, 2, FU, Q, R_OK); return false; } catch { return JSON.stringify(st) === before; } })());
  check('난수가 범위를 벗어나면 거절하고 아무것도 바꾸지 않는다', [{ fusion: PPM }, { fusion: -1 }, { fusion: 0.5 }, { fusion: 0, fusionType: PPM, fusionValue: 0 }].every((bad) => { const st = mk([L, L]); const before = JSON.stringify(st); try { fuse(st, 1, 2, FU, Q, bad); return false; } catch { return JSON.stringify(st) === before; } }));

  // 성공
  {
    const st = mk([L, L]); st.anvilId = 2; st.bag.materials.stone = 7; const statsBefore = JSON.stringify(st.stats), baseBefore = { ...st.items[0] };
    const r = fuse(st, 1, 2, FU, Q, R_OK, { dayIdx: 100, statOf: statFn });
    const base = st.items[0];
    check('성공: 재료 무기가 사라지고 바탕 무기에 합성 옵션이 붙는다', r.outcome === 'success' && st.items.length === 1 && base.id === 1 && base.fusion.id === FU.table[0].id && base.fusion.v === FU.table[0].min && fusionOf(base, FU).text === fusionText(FU.table[0], FU.table[0].min), fusionOf(base, FU).text);
    check('성공: 바탕 무기의 단계·금속·옵션은 그대로, 재료의 것은 옮겨지지 않는다', base.level === baseBefore.level && base.metal === baseBefore.metal && base.part === baseBefore.part && !base.options && !base.element);
    check('성공: 재료 무기는 묘지에 "합성의 재료"로 남고, 모루 위에 있었으면 모루가 빈다', st.graveyard.length === 1 && st.graveyard[0].id === 2 && st.graveyard[0].cause === 'fusion' && st.graveyard[0].day === 100 && st.graveyard[0].stat === statFn({ id: 2, slot: 'weapon', part: 'bow', metal: 'iron', level: L, look: 1 }) && st.anvilId === null);
    check('성공: 강화석·통계는 그대로(추가 비용 없음), 쓴 숫자는 3개', st.bag.materials.stone === 7 && JSON.stringify(st.stats) === statsBefore && r.usedRolls.join() === FUSION_ROLLS.join() && r.destroyed.join() === '2');
  }
  // 실패
  {
    const st = mk([L, L], { 1: { element: 'fire', options: [{ id: 'crit', v: 3 }], fusion: { id: FU.table[1].id, v: FU.table[1].min } } }); st.anvilId = 1;
    const before = JSON.stringify(st.items[0]);
    const r = fuse(st, 1, 2, FU, Q, R_FAIL);
    check('실패: 재료 무기만 사라지고 바탕 무기는 그대로(있던 합성 옵션도 그대로)', r.outcome === 'fail' && st.items.length === 1 && JSON.stringify(st.items[0]) === before && r.option === null && r.replaced === null && st.graveyard.length === 1 && st.graveyard[0].cause === 'fusion' && st.anvilId === 1);
    check('실패: 쓴 숫자는 결과 숫자 1개뿐', r.usedRolls.join() === 'fusion');
  }
  // 대실패
  {
    const st = mk([L, L, L], { 1: { fusion: { id: FU.table[2].id, v: FU.table[2].max } } }); st.anvilId = 1;
    const r = fuse(st, 1, 2, FU, Q, R_BOTH, { dayIdx: 7, statOf: statFn });
    check('대실패: 두 무기가 모두 사라지고 묘지에 둘 다 남는다(다른 무기는 그대로)', r.outcome === 'both' && st.items.length === 1 && st.items[0].id === 3 && st.graveyard.length === 2 && st.graveyard.find((g) => g.id === 2).cause === 'fusion' && st.graveyard.find((g) => g.id === 1).cause === 'fusionBoth' && st.anvilId === null && r.destroyed.length === 2);
    check('대실패: 묘지 기록에 합성 옵션이 남고 등급 점수도 같이 센다', (() => { const g = st.graveyard.find((x) => x.id === 1); return g.fusion.id === FU.table[2].id && fusionOf(g, FU).text === fusionText(FU.table[2], FU.table[2].max) && rankPoints(g, R, OP).total === R.points.fusion; })());
  }
  // 다시 합성
  {
    const st = mk([L, L], { 1: { fusion: { id: FU.table[0].id, v: FU.table[0].max } } });
    const can = canFuse(st, 1, 2, FU, Q);
    const r = fuse(st, 1, 2, FU, Q, { fusion: 0, fusionType: PPM - 1, fusionValue: 0 });
    const last = FU.table[FU.table.length - 1];
    check('이미 합성 옵션이 있으면 성공 때 새로 뽑은 것으로 바뀐다(미리 알 수 있다)', can.ok && can.replaces.text === fusionText(FU.table[0], FU.table[0].max) && r.replaced.text === can.replaces.text && st.items[0].fusion.id === last.id && st.items[0].fusion.v === last.min);
  }
  // 숨은 보정 없음
  {
    let same = true; const want = fusionOutcome(FU, 777777);
    for (let i = 0; i < 300; i++) { const lv = L + (i % 40); const st = mk([lv, lv], i % 3 === 0 ? { 1: { fusion: { id: FU.table[0].id, v: FU.table[0].min } } } : {}); st.graveyard = Array.from({ length: i }, (_, k) => ({ id: 900 + k, cause: 'fusion', level: lv })); same = same && fuse(st, 1, 2, FU, Q, { fusion: 777777, fusionType: 1, fusionValue: 1 }).outcome === want; }
    check('숨은 보정 없음: 단계·합성 횟수·지난 실패가 달라도 같은 숫자는 같은 결과', same, FU.outcomeNames[want]);
  }
  // 등급
  {
    const a = { id: 1, slot: 'weapon', part: 'sword', metal: 'iron', level: 9 }, b = { ...a, fusion: { id: FU.table[0].id, v: FU.table[0].min } };
    const pa = rankPoints(a, R, OP), pb = rankPoints(b, R, OP);
    check('합성 옵션은 등급 점수를 주고, 등급이 오르면 능력치가 오른다', pa.total === 0 && pb.total === R.points.fusion && pb.parts.length === 1 && pb.parts[0].id === 'fusion' && rankedStat(b, M, E, R, OP) > rankedStat(a, M, E, R, OP), `${rankOf(a, R, OP).id} → ${rankOf(b, R, OP).id}`);
    check('합성 옵션은 강화 확률을 바꾸지 않는다', JSON.stringify(previewAttempt(a, E, M, [], { cfg: B2, stone: false }).probs) === JSON.stringify(previewAttempt(b, E, M, [], { cfg: B2, stone: false }).probs) && previewAttempt(a, E, M, [], { cfg: B2, stone: false }).awakenPpm === previewAttempt(b, E, M, [], { cfg: B2, stone: false }).awakenPpm);
    check('표에 없는 합성 옵션(데이터가 바뀜)도 붙어 있는 것으로 본다', fusionOf({ fusion: { id: 'gone', v: 5 } }, FU).text === '알 수 없는 옵션' && fusionOf({}, FU) === null && fusionOf({ fusion: { v: 3 } }, FU) === null);
  }
  // 저장
  {
    const st = mk([L, L]); fuse(st, 1, 2, FU, Q, R_OK, { dayIdx: 3, statOf: statFn });
    const back = parse(serialize(st));
    check('저장했다 읽어도 합성 옵션과 묘지 기록이 그대로', !!back && JSON.stringify(back.items) === JSON.stringify(st.items) && JSON.stringify(back.graveyard) === JSON.stringify(st.graveyard));
    check('합성 기능이 생기기 전의 저장(합성 옵션 없음)도 그대로 열린다', (() => { const old = mk([3, 9]); const b = parse(serialize(old)); return !!b && b.items.length === 2 && fusionOf(b.items[0], FU) === null; })());
  }
  // 기록·검증
  {
    const cfgs = { E, M, C, OP, B: B2, FU };
    const log = [], got = [];
    [R_OK, R_FAIL, R_BOTH, { fusion: 123456, fusionType: 654321, fusionValue: 999999 }].forEach((rolls, i) => { const st = mk([L + i, L + i]); const r = fuse(st, 1, 2, FU, Q, rolls); appendLog(log, i, rolls, r.usedRolls, fusionContexts(r, FU)); got.push(r); });
    const again = replayLog(log, cfgs);
    check('기록을 다시 계산하면 실제 결과와 같다(성공·실패·대실패·성공)', again.length === 4 && again.every((a, i) => a.kind === 'fusion' && a.outcome === got[i].outcome && a.level === L + i && a.checks.every((c) => c === 'ok') && JSON.stringify(a.range) === JSON.stringify(got[i].range)
      && (got[i].option ? a.def.id === got[i].option.def.id && a.value === got[i].option.value : a.def === undefined)), again.map((a) => FU.outcomeNames[a.outcome]).join(' · '));
    check('기록에 남는 숫자: 성공은 3개, 실패·대실패는 1개', log.filter((e) => e[0] === 0).length === 3 && log.filter((e) => e[0] === 1).length === 1 && log.filter((e) => e[0] === 2).length === 1);
    const t1 = JSON.parse(JSON.stringify(log)); t1.find((e) => e[0] === 1 && e[1] === 'fusion')[3].o = 'success';
    check('결과를 "성공"으로 고치면 잡아낸다', replayLog(t1, cfgs)[1].checks.includes('diff'));
    const t2 = JSON.parse(JSON.stringify(log)); t2.find((e) => e[0] === 0 && e[1] === 'fusionValue')[3].o += 1;
    check('나온 수치를 고치면 잡아낸다', replayLog(t2, cfgs)[0].checks.includes('diff'));
    const t3 = JSON.parse(JSON.stringify(log)).filter((e) => !(e[0] === 0 && e[1] !== 'fusion'));
    check('성공인데 옵션 숫자가 빠져 있으면 잡아낸다', replayLog(t3, cfgs)[0].checks.includes('diff'));
    const FU2 = JSON.parse(JSON.stringify(FU)); FU2.outcomes.success -= 10000; FU2.outcomes.fail += 10000;
    check('합성 확률이 바뀐 뒤에는 "다시 계산할 수 없음"으로 본다(틀렸다고 하지 않음)', fusionTag(FU2) !== fusionTag(FU) && replayLog(log, { ...cfgs, FU: FU2 }).every((a) => a.tableChanged && a.checks.join() === 'none') && replayLog(log, { E, M, C }).every((a) => a.tableChanged));

    // 실제 시드로 하루치 검증
    const serverSeed = newSeed(), clientSeed = newSeed().slice(0, 16);
    const rec = { serverSeed, clientSeed, commit: await commitOf(serverSeed), nonce: 0, log: [], tags: [dataTag(cfgs)] };
    const outs = new Set();
    for (let i = 0; i < 60; i++) {
      const nonce = rec.nonce++, rolls = {};
      for (const l of FUSION_ROLLS) rolls[l] = await fairRoll(serverSeed, clientSeed, nonce, l);
      const r = fuse(mk([L, L]), 1, 2, FU, Q, rolls);
      appendLog(rec.log, nonce, rolls, r.usedRolls, fusionContexts(r, FU));
      outs.add(r.outcome);
    }
    const v = await verifyDay(rec, cfgs);
    check('실제 시드로 합성 60번: 하루치 검증 통과', v.ok && v.commitOk && v.badRolls.length === 0 && v.badOutcomes.length === 0 && v.unknown === 0 && v.attempts === 60 && outs.size === 3, `숫자 ${v.rolls}개, 결과 ${v.outcomes}개`);
    const bad = JSON.parse(JSON.stringify(rec)); const bi = bad.log.findIndex((e) => e[1] === 'fusion' && e[3].o !== 'success'); bad.log[bi][3].o = 'success';
    const bv = await verifyDay(bad, cfgs);
    check('하루치 검증이 고친 합성 결과를 잡아낸다', !bv.ok && bv.badOutcomes.length === 1 && bv.badOutcomes[0] === bad.log[bi][0]);
  }
  // 소리
  {
    const S = F.sound.fusion;
    const X = F.fusion;
    check('합성 소리: 결과마다 강화의 결과 소리 이름이 정해져 있다', FUSION_OUTCOMES.every((k) => ['success', 'stay', 'down', 'destroy'].includes(S[k]) && F.sound[S[k]]) && fusionSound({ outcome: 'success' }, S).outcome === S.success && fusionSound({ outcome: 'both' }, S).outcome === S.both);
    const ss = fusionSequenceSound(S, X);
    check('합성 연출의 소리(울림·망치)는 결과를 받지 않는다 — 어떤 결과든 같다', fusionSequenceSound.length === 2 && ss.rumbleSec === X.pullMs / 1000 && Number.isInteger(ss.hit.index) && ss.hit.index >= 0 && ss.hit.index < F.sound.hit.hz.length && ss.hit.power > 0 && ss.hit.power <= 1.5, `울림 ${ss.rumbleSec}초 · 망치 ${ss.hit.index}번 음`);
    const total = X.riseMs + X.pullMs + X.hitMs + X.outMs;
    check('합성 연출 숫자: 네 장면의 시간이 양의 정수이고 합쳐서 4초를 넘지 않는다', ['riseMs', 'pullMs', 'hitMs', 'outMs', 'newGlowMs'].every((k) => Number.isInteger(X[k]) && X[k] > 0) && total <= 4000, `${X.riseMs} + ${X.pullMs} + ${X.hitMs} + ${X.outMs} = ${total}ms`);
    const most = Math.max(X.burst.success, X.burst.fail, X.burst.both) + X.burst.hit + Math.ceil(X.motesPerSec * X.pullMs / 1000);
    check('합성 연출 숫자: 알갱이 상한이 있고, 한 번에 나오는 수가 상한 안이다', Number.isInteger(X.maxParticles) && X.maxParticles <= F.maxParticles && most <= X.maxParticles && ['hit', 'success', 'fail', 'both'].every((k) => Number.isInteger(X.burst[k]) && X.burst[k] > 0), `많아야 ${most}개 / 상한 ${X.maxParticles}`);
    check('합성 연출 숫자: 색이 다 있다(결과 셋·끌려감·부딪힘)', ['pull', 'hit', 'success', 'fail', 'both'].every((k) => Array.isArray(X.colors[k]) && X.colors[k].length > 0 && X.colors[k].every((c) => /^#[0-9a-f]{6}$/i.test(c))) && ['base', 'mat', 'fused'].every((k) => /^#[0-9a-f]{6}$/i.test(X.colors[k])));
    const one = () => JSON.stringify(fuse(mk([L, L]), 1, 2, FU, Q, { fusion: 432100, fusionType: 555555, fusionValue: 222222 }).option);
    const before = one(); X.pullMs = 9; X.outMs = 1; X.burst.success = 0; S.hitPower = 0; S.success = 'stay';
    check('소리·연출 숫자를 바꿔도 합성 결과는 같다', one() === before);
  }
}

console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
