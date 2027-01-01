// 강화 한 번의 전체 처리. 화면 코드 없이 숫자만 다룬다(나중에 서버로 그대로 옮긴다).
// 화면에 미리 보여 주는 확률(previewAttempt)과 실제 판정(attemptEnhance)이 같은 함수를 쓴다.
import { finalProbs, resolve, stoneCost } from './enhance.js';
import { awakenChance, rollAwaken } from './awaken.js';
import { STONE, countOf, addMaterial } from './bag.js';

/** 강화 버튼을 누르기 전에 보여 줄 값: 최종 확률 4개, 성공 시 각성 확률, 강화석 비용 */
export function previewAttempt(item, enhanceCfg, metalCfg, itemIds = []) {
  return {
    probs: finalProbs(item.level, enhanceCfg, itemIds),
    awakenPpm: awakenChance(item, metalCfg),
    cost: stoneCost(item.level, enhanceCfg),
  };
}

/**
 * 강화 한 번을 실행한다. item과 bag을 직접 바꾼다.
 * bag = { materials: { stone: 수량, ... } }, rolls = { enhance, awaken, awakenType, awakenPick } (각각 0 이상 1,000,000 미만 정수)
 * 돌려주는 값의 usedRolls = 이번 판정에 실제로 쓰인 난수 이름(검증 기록용).
 */
export function attemptEnhance(item, bag, enhanceCfg, metalCfg, itemIds, rolls) {
  const { probs, awakenPpm, cost } = previewAttempt(item, enhanceCfg, metalCfg, itemIds);
  if (countOf(bag, STONE) < cost) throw new Error('강화석이 부족합니다');
  addMaterial(bag, STONE, -cost);

  const levelBefore = item.level;
  const outcome = resolve(probs, rolls.enhance);
  const usedRolls = ['enhance'];
  let awaken = null;

  item.history ||= { attempts: 0, success: 0, stay: 0, down: 0 };
  item.history.attempts += 1;
  if (outcome !== 'destroy') item.history[outcome] += 1;

  if (outcome === 'success') {
    item.level += 1;
    usedRolls.push('awaken');
    awaken = rollAwaken(item, metalCfg, rolls.awaken, rolls.awakenType, rolls.awakenPick);
    if (awaken) {
      usedRolls.push('awakenType');
      if (awaken.type === 'special') usedRolls.push('awakenPick');
    }
  } else if (outcome === 'down') {
    item.level -= 1;
  }

  return {
    outcome, probs, awakenPpm, cost, awaken, usedRolls,
    roll: rolls.enhance, levelBefore, levelAfter: item.level,
    destroyed: outcome === 'destroy',
  };
}
