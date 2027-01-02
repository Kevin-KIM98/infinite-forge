// 옵션 보석(기획서 5-5): 보석 1개로 장비의 칸 하나에 옵션을 무작위로 붙인다.
// 숫자 2개를 쓴다 — typeRoll이 옵션 종류(확률표의 구간), valueRoll이 수치(범위 안의 정수, 같은 확률).
// 화면의 확률표와 실제 판정이 이 파일의 같은 함수를 쓴다. 숨은 보정은 없다(몇 번을 뽑아도 같은 표).
// 옵션은 기록만 된다. 능력치·강화·각성 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
import { PPM } from './enhance.js';
import { countOf, addMaterial } from './bag.js';
import { blessedId } from './bless.js';

export const OPTION_ROLLS = ['optionType', 'optionValue']; // 뽑기 한 번에 쓰는 숫자의 용도 이름

/** 확률표의 합계(ppm). 1,000,000이어야 한다. */
export const optionSum = (cfg) => cfg.table.reduce((a, t) => a + t.ppm, 0);

/** 옵션 하나가 차지하는 구간 [시작, 끝) (ppm). 표에 없으면 null */
export function optionRange(cfg, id) {
  let start = 0;
  for (const t of cfg.table) {
    if (t.id === id) return [start, start + t.ppm];
    start += t.ppm;
  }
  return null;
}

/** 숫자(0~999,999) → 옵션 종류. 표의 순서대로 구간을 나눈다. */
export function optionOf(cfg, typeRoll) {
  let acc = 0;
  for (const t of cfg.table) {
    acc += t.ppm;
    if (typeRoll < acc) return t;
  }
  throw new Error('옵션 확률표의 합계가 100%가 아닙니다');
}

/** 이 옵션에서 나올 수 있는 수치의 개수 */
export const valueCount = (def) => def.max - def.min + 1;

/** 숫자(0~999,999) → 수치. 범위 안의 정수를 같은 폭으로 나눈다. */
export const valueOf = (def, valueRoll) => def.min + Math.floor((valueRoll * valueCount(def)) / PPM);

/** 수치 하나가 차지하는 구간 [시작, 끝) (ppm) — 끝 - 시작이 그 수치가 나올 확률 */
export function valueRange(def, value) {
  const n = valueCount(def), k = value - def.min;
  return [Math.ceil((k * PPM) / n), Math.ceil(((k + 1) * PPM) / n)];
}

/** 수치 하나가 나올 확률(ppm). 범위 안의 값이 모두 같으면 그 값, 다르면(나누어떨어지지 않으면) 가장 작은 값과 큰 값 */
export function valueChances(def) {
  let low = PPM, high = 0;
  for (let v = def.min; v <= def.max; v++) {
    const [a, b] = valueRange(def, v);
    low = Math.min(low, b - a);
    high = Math.max(high, b - a);
  }
  return { low, high };
}

/** "치명타 확률 +7%" / "전설 · 치명타 확률 +15%" */
export const optionText = (def, value) => `${def.legend ? '전설 · ' : ''}${def.name} +${value}${def.unit || ''}`;

/**
 * 장비의 옵션 칸(칸 수만큼). 칸 하나 = null(비어 있음) 또는 { def, value, text, blessed(축복받은 보석으로 뽑았는가) }.
 * 지금의 표에 없는 옵션(데이터가 바뀜)은 def가 null이고 text가 "알 수 없는 옵션"이다(칸은 찬 것으로 본다).
 */
export function optionSlots(item, cfg) {
  const saved = Array.isArray(item.options) ? item.options : [];
  return Array.from({ length: cfg.slots }, (_, i) => {
    const o = saved[i];
    if (!o || typeof o.id !== 'string') return null;
    const def = cfg.table.find((t) => t.id === o.id) || null;
    return { def, value: o.v, text: def ? optionText(def, o.v) : '알 수 없는 옵션', blessed: !!o.b };
  });
}

/** 찬 칸의 글자만 모은다(목록·묘지용) */
export const optionTexts = (item, cfg) => optionSlots(item, cfg).filter(Boolean).map((o) => o.text);

/**
 * 이 칸에 보석을 쓸 수 있는가.
 * blessed = 축복받은 보석을 쓰는가(기획서 5-9).
 * 돌려주는 값: { ok, reason, replaces(지워질 지금 옵션 또는 null) }
 */
export function canSocket(item, bag, cfg, slot, blessed = false) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= cfg.slots) return { ok: false, reason: '없는 칸입니다' };
  const replaces = optionSlots(item, cfg)[slot];
  if (countOf(bag, gemId(cfg, blessed)) < cfg.gemCost) return { ok: false, reason: blessed ? '축복받은 옵션 보석이 없습니다' : '옵션 보석이 없습니다', replaces };
  return { ok: true, replaces };
}

/** 쓰는 보석의 가방 id */
export const gemId = (cfg, blessed = false) => (blessed ? blessedId(cfg.gem) : cfg.gem);

/**
 * 보석을 써서 칸 하나의 옵션을 정한다. rolls = { optionType, optionValue } (각 0~999,999)
 * 전에 있던 옵션은 지워지고 보석은 돌아오지 않는다.
 * blessed = 축복받은 보석을 쓴다. 종류와 수치는 보통 보석과 같은 표·같은 숫자로 정하고, 그 칸에 축복 표시(b)만 남는다.
 * 돌려주는 값: { slot, def, value, text, blessed, replaced, ranges: { type, value } }
 */
export function socketOption(state, item, cfg, slot, rolls, blessed = false) {
  const can = canSocket(item, state.bag, cfg, slot, blessed);
  if (!can.ok) throw new Error(can.reason);
  for (const l of OPTION_ROLLS) {
    if (!Number.isInteger(rolls[l]) || rolls[l] < 0 || rolls[l] >= PPM) throw new Error('난수가 범위를 벗어났습니다');
  }
  const def = optionOf(cfg, rolls.optionType);
  const value = valueOf(def, rolls.optionValue);
  addMaterial(state.bag, gemId(cfg, blessed), -cfg.gemCost);
  const saved = Array.from({ length: cfg.slots }, (_, i) => (Array.isArray(item.options) && item.options[i]) || null);
  saved[slot] = blessed ? { id: def.id, v: value, b: 1 } : { id: def.id, v: value };
  item.options = saved;
  return { slot, def, value, text: optionText(def, value), blessed: !!blessed, replaced: can.replaces, ranges: { type: optionRange(cfg, def.id), value: valueRange(def, value) } };
}
