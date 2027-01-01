// 강화 한 번의 전체 처리. 화면 코드 없이 숫자만 다룬다(나중에 서버로 그대로 옮긴다).
// 화면에 미리 보여 주는 확률(previewAttempt)과 실제 판정(attemptEnhance)이 같은 함수를 쓴다.
import { PPM, finalProbs, resolve, stoneCost } from './enhance.js';
import { awakenChance, rollAwaken, specialGroup } from './awaken.js';
import { STONE, countOf, addMaterial } from './bag.js';

/** 강화 버튼을 누르기 전에 보여 줄 값: 최종 확률 4개, 성공 시 각성 확률, 강화석 비용 */
export function previewAttempt(item, enhanceCfg, metalCfg, itemIds = []) {
  return {
    probs: finalProbs(item.level, enhanceCfg, itemIds),
    awakenPpm: awakenChance(item, metalCfg),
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
 * 판단에 쓰는 확률은 실제 판정과 같은 finalProbs다.
 */
export function canAddItem(item, bag, enhanceCfg, itemIds, newId) {
  const def = enhanceCfg.items[newId];
  if (!def) return { ok: false, reason: '알 수 없는 아이템입니다' };
  if (countOf(bag, newId) <= 0) return { ok: false, reason: '가진 것이 없습니다' };
  if (spare(bag, itemIds, newId) <= 0) return { ok: false, reason: '가진 것을 모두 올렸습니다' };
  const before = finalProbs(item.level, enhanceCfg, itemIds);
  if (def.kind === 'guarantee') {
    if (before.success === PPM) return { ok: false, reason: '이미 성공 100%입니다' };
    return { ok: true, reason: '', replace: itemIds.length > 0 };
  }
  if (itemIds.length >= enhanceCfg.maxItemsPerAttempt) return { ok: false, reason: `한 번에 ${enhanceCfg.maxItemsPerAttempt}개까지 올릴 수 있습니다` };
  const after = finalProbs(item.level, enhanceCfg, [...itemIds, newId]);
  const same = ['success', 'stay', 'down', 'destroy'].every((k) => before[k] === after[k]);
  if (!same) return { ok: true, reason: '' };
  if (before.success === PPM) return { ok: false, reason: '이미 성공 100%입니다' };
  if (def.kind === 'protect') return { ok: false, reason: '지금은 파괴 확률이 0%입니다' };
  if (def.kind === 'pin') return { ok: false, reason: '지금은 하락 확률이 0%입니다' };
  return { ok: false, reason: '올려도 확률이 바뀌지 않습니다' };
}

/**
 * 강화 한 번을 실행한다. item과 bag을 직접 바꾼다.
 * itemIds = 이번 시도에 올린 강화 아이템. 결과와 상관없이 가방에서 빠진다.
 * bag = { materials: { stone: 수량, ... } }, rolls = { enhance, awaken, awakenType, awakenPick } (각각 0 이상 1,000,000 미만 정수)
 * 돌려주는 값의 usedRolls = 이번 판정에 실제로 쓰인 난수 이름(검증 기록용).
 * contexts = 난수 이름마다 기록에 함께 남길 내용(그때의 단계·아이템·금속과 결과). 검증 화면이 이것으로 다시 계산한다.
 */
export function attemptEnhance(item, bag, enhanceCfg, metalCfg, itemIds, rolls) {
  const { probs, awakenPpm, cost } = previewAttempt(item, enhanceCfg, metalCfg, itemIds);
  if (countOf(bag, STONE) < cost) throw new Error('강화석이 부족합니다');
  for (const id of new Set(itemIds)) {
    if (spare(bag, itemIds, id) < 0) throw new Error(enhanceCfg.items[id].name + '이(가) 부족합니다');
  }
  addMaterial(bag, STONE, -cost);
  for (const id of itemIds) addMaterial(bag, id, -1);

  const levelBefore = item.level;
  const metalBefore = item.metal;
  const hadMark = !!item.mythicMark;
  const outcome = resolve(probs, rolls.enhance);
  const usedRolls = ['enhance'];
  const contexts = { enhance: { lv: levelBefore, items: [...itemIds], o: outcome } };
  let awaken = null;

  item.history ||= { attempts: 0, success: 0, stay: 0, down: 0 };
  item.history.attempts += 1;
  if (outcome !== 'destroy') item.history[outcome] += 1;

  if (outcome === 'success') {
    item.level += 1;
    usedRolls.push('awaken');
    awaken = rollAwaken(item, metalCfg, rolls.awaken, rolls.awakenType, rolls.awakenPick);
    contexts.awaken = { m: metalBefore, o: awaken ? 1 : 0 };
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
    outcome, probs, awakenPpm, cost, awaken, usedRolls, contexts, itemIds: [...itemIds],
    roll: rolls.enhance, levelBefore, levelAfter: item.level, metalBefore,
    destroyed: outcome === 'destroy',
  };
}
