// 가방(재료)·카드 받기·장비 제작. 화면 코드 없이 상태만 바꾼다(나중에 서버로 옮긴다).
// 재료는 bag.materials = { 재료id: 수량 }. 강화석 id는 'stone'.
import { drawCard } from './cards.js';

export const STONE = 'stone';

export function countOf(bag, id) {
  return bag.materials[id] || 0;
}

/** 수량을 더한다(빼려면 음수). 모자라면 오류. */
export function addMaterial(bag, id, qty) {
  const next = countOf(bag, id) + qty;
  if (next < 0) throw new Error('재료가 부족합니다');
  if (next === 0) delete bag.materials[id];
  else bag.materials[id] = next;
}

/** 재료 id → 그 재료가 나오는 카드 등급 id (가방 화면 표시용) */
export function materialGrades(cardCfg) {
  const out = {};
  for (const g of cardCfg.grades) for (const e of g.pool) out[e.item] ??= g.id;
  return out;
}

/** 첫 실행 때 한 번만 주는 시작 선물. 준 내용을 돌려준다(이미 줬으면 null). */
export function grantStarter(state, cardCfg) {
  if (state.starterGiven) return null;
  for (const [id, qty] of Object.entries(cardCfg.starterKit)) addMaterial(state.bag, id, qty);
  state.starterGiven = true;
  return { ...cardCfg.starterKit };
}

/** 카드 한 장을 뽑아 가방에 넣는다. 남은 카드가 없으면 오류. */
export function drawOne(state, cardCfg, gradeRoll, itemRoll) {
  if (state.cards.left <= 0) throw new Error('오늘 뽑을 카드가 없습니다');
  state.cards.left -= 1;
  const card = drawCard(cardCfg, gradeRoll, itemRoll);
  addMaterial(state.bag, card.item, card.qty);
  return card;
}

export function canCraft(bag, metalId, metalCfg) {
  return countOf(bag, metalId) >= metalCfg.craftCost;
}

/**
 * 금속 craftCost개로 장비 하나를 만든다. 만든 장비를 돌려준다.
 * lookRoll(0~999,999) = 이 장비의 모양 번호. 강화 장식 조합을 정하며 능력치·확률과는 무관하다.
 */
export function craft(state, metalId, partId, metalCfg, equipCfg, dayIdx = null, lookRoll = null) {
  const metal = metalCfg.metals.find((m) => m.id === metalId);
  const part = equipCfg.parts.find((p) => p.id === partId);
  if (!metal) throw new Error('알 수 없는 금속: ' + metalId);
  if (!part) throw new Error('알 수 없는 부위: ' + partId);
  if (!canCraft(state.bag, metalId, metalCfg)) throw new Error(`${metal.name}이(가) 부족합니다`);
  addMaterial(state.bag, metalId, -metalCfg.craftCost);
  const item = { id: state.nextId++, slot: part.slot, part: part.id, metal: metal.id, level: 0, madeDay: dayIdx };
  if (lookRoll != null) item.look = lookRoll;
  state.items.push(item);
  return item;
}

/** 파괴된 장비를 목록에서 빼고 묘지에 기록한다. */
export function buryItem(state, item, dayIdx = null) {
  state.items = state.items.filter((it) => it.id !== item.id);
  if (state.anvilId === item.id) state.anvilId = null;
  state.graveyard.push({
    id: item.id, part: item.part, metal: item.metal, level: item.level, day: dayIdx,
    look: item.look ?? null, awakenings: (item.awakenings || []).length, attempts: item.history ? item.history.attempts : 0,
  });
}
