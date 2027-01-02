// 축복받은 재료(기획서 5-9). 화면 코드 없이 규칙만 다룬다.
// 카드에서 대상 재료가 나올 때 공개된 확률로 축복받은 것이 된다. 화면의 확률표와 실제 판정이 이 파일의 같은 함수를 쓴다.
// 장비에 남는 축복(금속·룬·보석)은 장비 등급 점수만 올린다. 강화·각성·옵션 판정은 그 축복을 보지 않는다.
// 강화할 때 쓰는 축복받은 재료(강화석·강화 아이템)의 효과는 enhance.js의 finalProbs와 attempt.js가 cfg.enhance의 숫자로 계산한다(v0.24).
import { PPM } from './enhance.js';

const MARK = '+'; // 가방에서 축복받은 재료의 id = 원래 id 뒤에 이 글자 (예: 'iron+')

export const blessedId = (id) => id + MARK;
export const isBlessedId = (id) => typeof id === 'string' && id.endsWith(MARK);
export const baseId = (id) => (isBlessedId(id) ? id.slice(0, -MARK.length) : id);

/** 이 재료가 카드에서 나올 때 축복받을 확률(ppm). 대상이 아니면 0 */
export const blessChance = (itemId, cfg) => (cfg && cfg.items.includes(itemId) ? cfg.chancePpm : 0);

/** 축복용 숫자(0~999,999)로 판정한다. 확률표와 같은 값(blessChance)을 쓴다. */
export function isBlessedRoll(itemId, cfg, roll) {
  const ppm = blessChance(itemId, cfg);
  if (!ppm) return false;
  if (!Number.isInteger(roll) || roll < 0 || roll >= PPM) throw new Error('난수가 범위를 벗어났습니다');
  return roll < ppm;
}

/** 강화에 쓰는 축복 효과 숫자의 지문(짧은 해시). 축복받은 강화석·아이템을 쓴 시도의 기록에 함께 남겨, 나중에 숫자가 바뀌었는지 알아본다. */
export function blessUseTag(cfg) {
  const text = JSON.stringify(cfg.enhance);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** "철" → "축복받은 철" */
export const blessedName = (name, cfg) => `${cfg.prefix} ${name}`;

/**
 * 장비(또는 묘지 기록)에 붙은 축복.
 * metal = 만들 때 넣은 축복받은 금속 수, element = 축복받은 룬으로 붙인 속성이면 1
 * (옵션 칸의 축복은 칸마다 따로 있다 — option.js의 optionSlots가 알려 준다)
 */
export function blessOf(item) {
  const b = item && item.bless && typeof item.bless === 'object' ? item.bless : {};
  return {
    metal: Number.isInteger(b.metal) && b.metal > 0 ? b.metal : 0,
    element: item && item.element && b.element ? 1 : 0,
  };
}

/** 장비에 붙은 축복의 수(금속 수 + 룬 + 축복받은 보석으로 뽑은 칸 수). 겉모습(금빛 가루·이름표)이 쓴다. */
export function blessCount(item) {
  const b = blessOf(item);
  return b.metal + b.element + (Array.isArray(item.options) ? item.options.filter((o) => o && typeof o.id === 'string' && o.b).length : 0);
}

/** 장비의 축복 표시를 바꾼다. 남은 것이 없으면 bless 칸을 지운다. */
export function setBless(item, key, value) {
  const b = { ...(item.bless && typeof item.bless === 'object' ? item.bless : {}) };
  if (value) b[key] = value; else delete b[key];
  if (Object.keys(b).length) item.bless = b; else delete item.bless;
}

/** 만들 때 넣은 금속이 전부 축복받은 것인가(이름 앞에 "축복받은"이 붙는다) */
export const fullyBlessed = (item, metalCfg) => blessOf(item).metal >= metalCfg.craftCost;
