// 속성 룬(기획서 5-5): 룬을 바르면 그 룬의 속성이 확정으로 붙는다. 난수를 쓰지 않는다.
// 속성은 겉모습과 이름표만 바꾼다. 능력치·확률 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
import { countOf, addMaterial } from './bag.js';

/** 장비의 속성(없으면 null) */
export const elementOf = (item, cfg) => cfg.elements.find((e) => e.id === item.element) || null;

/** 룬 id → 그 룬이 주는 속성(룬이 아니면 null) */
export const elementOfRune = (runeId, cfg) => cfg.elements.find((e) => e.rune === runeId) || null;

/**
 * 이 룬을 이 장비에 바를 수 있는가.
 * 돌려주는 값: { ok, reason, element(붙을 속성), replaces(지워질 지금 속성 또는 null) }
 */
export function canApplyRune(item, bag, cfg, runeId) {
  const element = elementOfRune(runeId, cfg);
  if (!element) return { ok: false, reason: '속성 룬이 아닙니다' };
  if (item.element === element.id) return { ok: false, reason: `이미 ${element.name} 속성입니다`, element };
  if (countOf(bag, runeId) < cfg.runeCost) return { ok: false, reason: '룬이 없습니다', element };
  return { ok: true, element, replaces: elementOf(item, cfg) };
}

/** 룬을 써서 속성을 붙인다(100% 확정). 전에 있던 속성은 지워지고 그때 쓴 룬은 돌아오지 않는다. */
export function applyRune(state, item, cfg, runeId) {
  const can = canApplyRune(item, state.bag, cfg, runeId);
  if (!can.ok) throw new Error(can.reason);
  addMaterial(state.bag, runeId, -cfg.runeCost);
  item.element = can.element.id;
  return { element: can.element, replaced: can.replaces };
}
