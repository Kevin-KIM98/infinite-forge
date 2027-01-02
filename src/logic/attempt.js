// 강화 한 번의 전체 처리. 화면 코드 없이 숫자만 다룬다(나중에 서버로 그대로 옮긴다).
// 화면에 미리 보여 주는 확률(previewAttempt)과 실제 판정(attemptEnhance)이 같은 함수를 쓴다.
import { PPM, finalProbs, resolve, stoneCost, itemEffect } from './enhance.js';
import { awakenChance, rollAwaken, specialGroup } from './awaken.js';
import { STONE, countOf, addMaterial } from './bag.js';
import { blessedId, isBlessedId, blessUseTag } from './bless.js';

const KEYS = ['success', 'stay', 'down', 'destroy'];
const sameProbs = (a, b) => KEYS.every((k) => a[k] === b[k]);
const blessCfgOf = (bless) => (bless && bless.cfg ? bless.cfg : null);

/**
 * 이번 시도에서 성공했을 때의 각성 확률(ppm).
 * 보통은 금속의 각성 확률. 축복받은 창세의 불꽃을 올렸으면 bless.json의 값(기획서 5-9).
 */
export function awakenPpmFor(item, enhanceCfg, metalCfg, itemIds = [], bless = null) {
  const forced = itemIds.map((id) => itemEffect(id, enhanceCfg, blessCfgOf(bless))).find((k) => k.blessed && Number.isInteger(k.awakenPpm));
  return forced ? forced.awakenPpm : awakenChance(item, metalCfg);
}

/**
 * 강화 버튼을 누르기 전에 보여 줄 값: 최종 확률 4개, 성공 시 각성 확률, 강화석 비용.
 * bless = { cfg: 축복 데이터, stone: 축복받은 강화석으로 내는가 } (없으면 축복 없이)
 */
export function previewAttempt(item, enhanceCfg, metalCfg, itemIds = [], bless = null) {
  return {
    probs: finalProbs(item.level, enhanceCfg, itemIds, bless),
    awakenPpm: awakenPpmFor(item, enhanceCfg, metalCfg, itemIds, bless),
    cost: stoneCost(item.level, enhanceCfg),
  };
}

/** 가방에 있는 강화 아이템 수에서 이미 올린 수를 뺀 것 */
function spare(bag, itemIds, id) {
  return countOf(bag, id) - itemIds.filter((x) => x === id).length;
}

/**
 * 아이템 하나를 더 올릴 수 있는지. 돌려주는 값: { ok, reason, replace }
 * - 올려도 최종 확률이 하나도 바뀌지 않으면 올릴 수 없다(귀한 아이템이 헛되이 나가는 것을 막는다).
 * - replace가 true면(성공 확정 아이템) 이미 올린 것을 모두 내리고 이것만 올린다.
 * 판단에 쓰는 확률은 실제 판정과 같은 finalProbs다. newId는 축복받은 것(id 끝 '+')일 수 있다.
 */
export function canAddItem(item, bag, enhanceCfg, itemIds, newId, bless = null) {
  let def;
  try { def = itemEffect(newId, enhanceCfg, blessCfgOf(bless)); } catch { return { ok: false, reason: '알 수 없는 아이템입니다' }; }
  if (countOf(bag, newId) <= 0) return { ok: false, reason: '가진 것이 없습니다' };
  if (spare(bag, itemIds, newId) <= 0) return { ok: false, reason: '가진 것을 모두 올렸습니다' };
  const before = finalProbs(item.level, enhanceCfg, itemIds, bless);
  if (def.kind === 'guarantee') {
    // 축복받은 창세의 불꽃은 각성 확률도 바꾸므로, 성공이 이미 100%여도 올릴 수 있다(같은 것을 이미 올렸으면 바뀌는 것이 없다)
    const forcesAwaken = def.blessed && Number.isInteger(def.awakenPpm);
    if (forcesAwaken && itemIds.some((id) => id === newId)) return { ok: false, reason: '이미 올렸습니다' };
    if (before.success === PPM && !forcesAwaken) return { ok: false, reason: '이미 성공 100%입니다' };
    return { ok: true, reason: '', replace: itemIds.length > 0 };
  }
  if (itemIds.length >= enhanceCfg.maxItemsPerAttempt) return { ok: false, reason: `한 번에 ${enhanceCfg.maxItemsPerAttempt}개까지 올릴 수 있습니다` };
  const after = finalProbs(item.level, enhanceCfg, [...itemIds, newId], bless);
  if (!sameProbs(before, after)) return { ok: true, reason: '' };
  if (before.success === PPM) return { ok: false, reason: '이미 성공 100%입니다' };
  if (def.kind === 'protect') return { ok: false, reason: before.destroy === 0 && def.alsoPin && before.down === 0 ? '지금은 파괴·하락 확률이 0%입니다' : '지금은 파괴 확률이 0%입니다' };
  if (def.kind === 'pin') return { ok: false, reason: before.down === 0 && def.alsoProtect && before.destroy === 0 ? '지금은 하락·파괴 확률이 0%입니다' : '지금은 하락 확률이 0%입니다' };
  return { ok: false, reason: '올려도 확률이 바뀌지 않습니다' };
}

/**
 * 이번 시도의 강화석을 축복받은 것으로 낼 수 있는지(기획서 5-9). 돌려주는 값: { ok, reason, cost, have, gainPpm, noEffect }
 * - 필요한 수만큼 축복받은 강화석이 있어야 한다(보통 것과 섞지 않는다).
 * - 내도 확률이 하나도 바뀌지 않으면 낼 수 없다. 다만 보통 강화석이 모자라면 낼 수 있다(noEffect = true, 강화가 막히지 않게).
 * gainPpm = 축복받은 강화석으로 냈을 때 실제로 오르는 성공 확률(100%에서 멈춘 뒤의 값).
 */
export function canUseBlessedStone(item, bag, enhanceCfg, itemIds, blessCfg) {
  const cost = stoneCost(item.level, enhanceCfg), have = countOf(bag, blessedId(STONE));
  const out = { ok: false, reason: '', cost, have, gainPpm: 0, noEffect: false };
  if (!blessCfg || !blessCfg.enhance) return { ...out, reason: '축복 데이터가 없습니다' };
  if (have < cost) return { ...out, reason: have ? `${cost}개가 필요합니다` : '가진 것이 없습니다' };
  const before = finalProbs(item.level, enhanceCfg, itemIds, { cfg: blessCfg, stone: false });
  const after = finalProbs(item.level, enhanceCfg, itemIds, { cfg: blessCfg, stone: true });
  out.gainPpm = after.success - before.success;
  if (!sameProbs(before, after)) return { ...out, ok: true };
  if (countOf(bag, STONE) < cost) return { ...out, ok: true, noEffect: true };
  return { ...out, reason: before.success === PPM ? '이미 성공 100%입니다' : '내도 확률이 바뀌지 않습니다' };
}

/**
 * 강화 한 번을 실행한다. item과 bag을 직접 바꾼다.
 * itemIds = 이번 시도에 올린 강화 아이템(축복받은 것은 id 끝 '+'). 결과와 상관없이 가방에서 빠진다.
 * bag = { materials: { stone: 수량, ... } }, rolls = { enhance, awaken, awakenType, awakenPick } (각각 0 이상 1,000,000 미만 정수)
 * bless = { cfg: 축복 데이터, stone: true면 강화석을 축복받은 것으로 낸다 } (없으면 축복 없이. 그때는 전과 똑같이 동작한다)
 * 돌려주는 값의 usedRolls = 이번 판정에 실제로 쓰인 난수 이름(검증 기록용).
 * contexts = 난수 이름마다 기록에 함께 남길 내용(그때의 단계·아이템·금속과 결과). 검증 화면이 이것으로 다시 계산한다.
 */
export function attemptEnhance(item, bag, enhanceCfg, metalCfg, itemIds, rolls, bless = null) {
  const { probs, awakenPpm, cost } = previewAttempt(item, enhanceCfg, metalCfg, itemIds, bless);
  const blessedStone = !!(bless && bless.stone);
  const stoneId = blessedStone ? blessedId(STONE) : STONE;
  if (countOf(bag, stoneId) < cost) throw new Error(blessedStone ? '축복받은 강화석이 부족합니다' : '강화석이 부족합니다');
  for (const id of new Set(itemIds)) {
    if (spare(bag, itemIds, id) < 0) throw new Error(itemEffect(id, enhanceCfg, blessCfgOf(bless)).name + '이(가) 부족합니다');
  }
  addMaterial(bag, stoneId, -cost);
  for (const id of itemIds) addMaterial(bag, id, -1);
  const usedBless = blessedStone || itemIds.some(isBlessedId); // 축복받은 것을 하나라도 썼는가(기록에 남긴다)
  const awakenForced = awakenPpm !== awakenChance(item, metalCfg);

  const levelBefore = item.level;
  const metalBefore = item.metal;
  const hadMark = !!item.mythicMark;
  const outcome = resolve(probs, rolls.enhance);
  const usedRolls = ['enhance'];
  const contexts = { enhance: { lv: levelBefore, items: [...itemIds], o: outcome, ...(blessedStone ? { bs: 1 } : {}), ...(usedBless ? { bt: blessUseTag(bless.cfg) } : {}) } }; // bs = 축복받은 강화석, bt = 그때의 축복 효과 숫자 지문
  let awaken = null;

  item.history ||= { attempts: 0, success: 0, stay: 0, down: 0 };
  item.history.attempts += 1;
  if (outcome !== 'destroy') item.history[outcome] += 1;

  if (outcome === 'success') {
    item.level += 1;
    usedRolls.push('awaken');
    awaken = rollAwaken(item, metalCfg, rolls.awaken, rolls.awakenType, rolls.awakenPick, awakenPpm); // 화면에 보인 각성 확률 그대로
    contexts.awaken = { m: metalBefore, o: awaken ? 1 : 0, ...(awakenForced ? { f: 1 } : {}) }; // f = 축복받은 창세의 불꽃으로 각성 확률이 바뀐 시도
    if (awaken) {
      usedRolls.push('awakenType');
      contexts.awakenType = { o: awaken.type, had: hadMark ? 1 : 0 };
      if (awaken.type === 'special') {
        usedRolls.push('awakenPick');
        contexts.awakenPick = { s: specialGroup(item), o: awaken.detail };
      }
    }
  } else if (outcome === 'down') {
    item.level -= 1;
  }

  return {
    outcome, probs, awakenPpm, cost, awaken, usedRolls, contexts, itemIds: [...itemIds], blessedStone,
    roll: rolls.enhance, levelBefore, levelAfter: item.level, metalBefore,
    destroyed: outcome === 'destroy',
  };
}
