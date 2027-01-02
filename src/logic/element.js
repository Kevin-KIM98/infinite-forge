// 속성 룬(기획서 5-5): 룬을 바르면 그 룬의 속성이 확정으로 붙는다. 난수를 쓰지 않는다.
// 속성은 겉모습과 이름표만 바꾼다. 능력치·확률 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
import { countOf, addMaterial } from './bag.js';
import { isBlessedId, baseId, blessOf, setBless } from './bless.js';

/** 장비의 속성(없으면 null) */
export const elementOf = (item, cfg) => cfg.elements.find((e) => e.id === item.element) || null;

/** 룬 id → 그 룬이 주는 속성(룬이 아니면 null) */
export const elementOfRune = (runeId, cfg) => cfg.elements.find((e) => e.rune === runeId) || null;

/**
 * 이 룬을 이 장비에 바를 수 있는가.
 * runeId는 축복받은 룬(가방의 id)일 수도 있다(기획서 5-9). 축복받은 룬은 같은 속성이 이미 붙은 장비에도 바를 수 있다(축복만 더해진다).
 * 돌려주는 값: { ok, reason, element(붙을 속성), blessed(축복받은 룬인가), replaces(지워질 지금 속성 또는 null), losesBless(지금 속성의 축복이 사라지는가) }
 */
export function canApplyRune(item, bag, cfg, runeId) {
  const blessed = isBlessedId(runeId);
  const element = elementOfRune(baseId(runeId), cfg);
  if (!element) return { ok: false, reason: '속성 룬이 아닙니다' };
  const has = blessOf(item).element === 1; // 지금 속성이 축복받은 룬으로 붙인 것인가
  const same = item.element === element.id;
  if (same && (!blessed || has)) return { ok: false, reason: `이미 ${has ? '축복받은 ' : ''}${element.name} 속성입니다`, element, blessed };
  if (countOf(bag, runeId) < cfg.runeCost) return { ok: false, reason: '룬이 없습니다', element, blessed };
  return { ok: true, element, blessed, replaces: same ? null : elementOf(item, cfg), losesBless: has && !blessed };
}

/** 룬을 써서 속성을 붙인다(100% 확정). 전에 있던 속성은 지워지고 그때 쓴 룬은 돌아오지 않는다. */
export function applyRune(state, item, cfg, runeId) {
  const can = canApplyRune(item, state.bag, cfg, runeId);
  if (!can.ok) throw new Error(can.reason);
  addMaterial(state.bag, runeId, -cfg.runeCost);
  item.element = can.element.id;
  setBless(item, 'element', can.blessed ? 1 : 0);
  return { element: can.element, replaced: can.replaces, blessed: can.blessed, lostBless: can.losesBless };
}
