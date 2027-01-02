// 무기 합성(기획서 5-10): 강화 단계가 같은 무기 2개(바탕·재료)를 합쳐 바탕 무기에 합성 옵션을 붙인다.
// 재료 무기는 결과와 상관없이 사라지고, 확률로 둘 다 파괴된다.
// 숫자를 최대 3개 쓴다 — fusion이 결과(성공·실패·대실패), 성공했을 때만 fusionType이 옵션 종류, fusionValue가 수치.
// 화면의 확률과 실제 판정이 이 파일의 같은 함수를 쓴다. 숨은 보정은 없다(몇 번을 합쳐도 같은 확률).
import { PPM } from './enhance.js';
import { optionOf, valueOf, optionRange, valueRange } from './option.js';
import { buryItem, isHiddenPart } from './bag.js';

export const FUSION_OUTCOMES = ['success', 'fail', 'both']; // 구간을 나누는 순서
export const FUSION_ROLLS = ['fusion', 'fusionType', 'fusionValue']; // 숫자의 용도 이름

/** 결과 확률의 합계(ppm). 1,000,000이어야 한다. */
export const fusionSum = (cfg) => FUSION_OUTCOMES.reduce((a, k) => a + cfg.outcomes[k], 0);

/** 결과 하나가 차지하는 구간 [시작, 끝) (ppm) */
export function fusionRange(cfg, outcome) {
  let start = 0;
  for (const k of FUSION_OUTCOMES) {
    if (k === outcome) return [start, start + cfg.outcomes[k]];
    start += cfg.outcomes[k];
  }
  return null;
}

/** 숫자(0~999,999) → 결과 */
export function fusionOutcome(cfg, roll) {
  let acc = 0;
  for (const k of FUSION_OUTCOMES) {
    acc += cfg.outcomes[k];
    if (roll < acc) return k;
  }
  throw new Error('합성 확률의 합계가 100%가 아닙니다');
}

/** "치명타 확률 +25%" */
export const fusionText = (def, value) => `${def.name} +${value}${def.unit || ''}`;

/**
 * 장비(또는 묘지 기록)의 합성 옵션. 없으면 null.
 * 지금의 표에 없는 옵션(데이터가 바뀜)은 def가 null이고 text가 "알 수 없는 옵션"이다(붙어 있는 것으로 본다).
 */
export function fusionOf(item, cfg) {
  const f = item && item.fusion;
  if (!f || typeof f.id !== 'string') return null;
  const def = cfg.table.find((t) => t.id === f.id) || null;
  return { def, value: f.v, text: def ? fusionText(def, f.v) : '알 수 없는 옵션' };
}

/** 합성에 쓸 수 있는 장비인가: 숨기지 않은 무기 */
export const isFusable = (item, equipCfg) => !!item && item.slot === 'weapon' && !isHiddenPart(equipCfg, item.part);

/**
 * 이 장비를 (상대가 other일 때) 합성 칸에 올릴 수 없는 까닭. 올릴 수 있으면 null.
 * other = 다른 칸에 이미 올린 장비(없으면 null).
 */
export function fuseBlock(item, other, cfg, equipCfg) {
  if (!isFusable(item, equipCfg)) return '무기만 합성할 수 있습니다';
  if (item.level < cfg.minLevel) return `+${cfg.minLevel} 이상부터 합성할 수 있습니다`;
  if (other && other.id === item.id) return '다른 칸에 올린 무기입니다';
  if (other && other.level !== item.level) return `강화 단계가 달라 합칠 수 없습니다(+${other.level}끼리만)`;
  return null;
}

/**
 * 두 장비를 합성할 수 있는가. 돌려주는 값: { ok, reason, base, material, replaces(바뀔 지금의 합성 옵션 또는 null) }
 */
export function canFuse(state, baseId, materialId, cfg, equipCfg) {
  const base = state.items.find((it) => it.id === baseId) || null;
  const material = state.items.find((it) => it.id === materialId) || null;
  if (!base) return { ok: false, reason: '바탕 무기를 고르세요', base, material };
  if (!material) return { ok: false, reason: '재료 무기를 고르세요', base, material };
  const reason = fuseBlock(base, null, cfg, equipCfg) || fuseBlock(material, base, cfg, equipCfg);
  const replaces = fusionOf(base, cfg);
  return reason ? { ok: false, reason, base, material, replaces } : { ok: true, base, material, replaces };
}

/**
 * 합성한다. rolls = { fusion, fusionType, fusionValue } (각 0~999,999. 뒤의 둘은 성공했을 때만 쓴다)
 * 재료 무기는 항상 목록에서 빠져 묘지에 남고, 대실패면 바탕 무기도 그렇게 된다. 모루 위에 있던 것이 사라지면 모루가 빈다.
 * opts.dayIdx = 오늘(묘지 기록용), opts.statOf = 사라지는 장비의 능력치를 계산하는 함수(묘지 기록용, 없으면 남기지 않는다)
 * 돌려주는 값: { outcome, level, base, material, range, option({ def, value, text, ranges }) 또는 null, replaced, destroyed(사라진 장비 id들), usedRolls }
 */
export function fuse(state, baseId, materialId, cfg, equipCfg, rolls, opts = {}) {
  const can = canFuse(state, baseId, materialId, cfg, equipCfg);
  if (!can.ok) throw new Error(can.reason);
  const inRange = (n) => Number.isInteger(n) && n >= 0 && n < PPM;
  if (!inRange(rolls.fusion)) throw new Error('난수가 범위를 벗어났습니다');
  const outcome = fusionOutcome(cfg, rolls.fusion);
  if (outcome === 'success' && !(inRange(rolls.fusionType) && inRange(rolls.fusionValue))) throw new Error('난수가 범위를 벗어났습니다');
  const { base, material } = can;
  const { dayIdx = null, statOf = null } = opts;
  const level = base.level;
  const destroyed = [material.id];
  buryItem(state, material, dayIdx, statOf ? statOf(material) : null, 'fusion');
  let option = null;
  if (outcome === 'both') {
    buryItem(state, base, dayIdx, statOf ? statOf(base) : null, 'fusionBoth');
    destroyed.push(base.id);
  } else if (outcome === 'success') {
    const def = optionOf(cfg, rolls.fusionType);
    const value = valueOf(def, rolls.fusionValue);
    base.fusion = { id: def.id, v: value };
    option = { def, value, text: fusionText(def, value), ranges: { type: optionRange(cfg, def.id), value: valueRange(def, value) } };
  }
  return {
    outcome, level, base, material, range: fusionRange(cfg, outcome), option,
    replaced: outcome === 'success' ? can.replaces : null, destroyed,
    usedRolls: outcome === 'success' ? FUSION_ROLLS : ['fusion'],
  };
}
