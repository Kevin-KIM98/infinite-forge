// 가방(재료)·카드 받기·장비 제작. 화면 코드 없이 상태만 바꾼다(나중에 서버로 옮긴다).
// 재료는 bag.materials = { 재료id: 수량 }. 강화석 id는 'stone'.
import { drawCard } from './cards.js';
import { blessedId } from './bless.js';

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

/**
 * 카드 한 장을 바로 판정해 가방에 넣는다. 남은 카드가 없으면 오류. 축복받은 재료는 가방에 따로 쌓인다(기획서 5-9).
 * 화면은 펼치기(table.js: 펼칠 때 판정, 열 때 받기)를 쓴다. 같은 숫자면 이 함수와 같은 카드·같은 재료가 된다(시험이 확인).
 */
export function drawOne(state, cardCfg, gradeRoll, itemRoll, blessCfg = null, blessRoll = null) {
  if (state.cards.left <= 0) throw new Error('오늘 뽑을 카드가 없습니다');
  const card = drawCard(cardCfg, gradeRoll, itemRoll, blessCfg, blessRoll);
  state.cards.left -= 1;
  addMaterial(state.bag, card.blessed ? blessedId(card.item) : card.item, card.qty);
  return card;
}

/**
 * 이 금속으로 장비 하나를 만들 때 보통 것과 축복받은 것을 몇 개씩 쓰는가.
 * want = 넣고 싶은 축복받은 금속 수(null이면 가진 만큼). 가능한 범위(min~max) 안으로 맞춘다.
 * 돌려주는 값: { ok, normal, blessed, min, max, short(모자란 수) }
 */
export function craftPlan(bag, metalId, metalCfg, want = null) {
  const cost = metalCfg.craftCost, haveN = countOf(bag, metalId), haveB = countOf(bag, blessedId(metalId));
  if (haveN + haveB < cost) return { ok: false, normal: 0, blessed: 0, min: 0, max: 0, short: cost - haveN - haveB };
  const min = Math.max(0, cost - haveN), max = Math.min(cost, haveB);
  const blessed = Math.min(max, Math.max(min, Number.isInteger(want) ? want : max));
  return { ok: true, normal: cost - blessed, blessed, min, max, short: 0 };
}

export function canCraft(bag, metalId, metalCfg) {
  return craftPlan(bag, metalId, metalCfg).ok;
}

/**
 * 금속 craftCost개로 장비 하나를 만든다. 만든 장비를 돌려준다.
 * lookRoll(0~999,999) = 이 장비의 모양 번호. 강화 장식 조합을 정하며 능력치·확률과는 무관하다.
 * blessedWant = 넣을 축복받은 금속 수(null이면 가진 만큼). 넣은 수는 item.bless.metal에 남는다(등급 점수 — 기획서 5-9).
 */
/** 지금 쓰는 부위(숨김 표시가 없는 것). 만들기 화면과 설명 글이 쓴다(기획서 5-2) */
export const openParts = (equipCfg) => equipCfg.parts.filter((p) => !p.hidden);

/** 숨긴 부위인가. 모르는 부위는 숨김이 아니다(예전 저장을 가리지 않는다) */
export function isHiddenPart(equipCfg, partId) {
  const p = equipCfg.parts.find((x) => x.id === partId);
  return !!(p && p.hidden);
}

/** 화면에 보일 장비. 숨긴 부위의 장비는 저장에는 남지만 보이지 않는다(숨김 표시를 떼면 돌아온다) */
export const shownItems = (state, equipCfg) => state.items.filter((it) => !isHiddenPart(equipCfg, it.part));

export function craft(state, metalId, partId, metalCfg, equipCfg, dayIdx = null, lookRoll = null, blessedWant = null) {
  const metal = metalCfg.metals.find((m) => m.id === metalId);
  const part = equipCfg.parts.find((p) => p.id === partId);
  if (!metal) throw new Error('알 수 없는 금속: ' + metalId);
  if (!part) throw new Error('알 수 없는 부위: ' + partId);
  if (part.hidden) throw new Error(`${part.name}은(는) 지금 만들 수 없습니다`); // 숨긴 부위(기획서 5-2)
  const plan = craftPlan(state.bag, metalId, metalCfg, blessedWant);
  if (!plan.ok) throw new Error(`${metal.name}이(가) 부족합니다`);
  if (plan.normal) addMaterial(state.bag, metalId, -plan.normal);
  if (plan.blessed) addMaterial(state.bag, blessedId(metalId), -plan.blessed);
  const item = { id: state.nextId++, slot: part.slot, part: part.id, metal: metal.id, level: 0, madeDay: dayIdx };
  if (plan.blessed) item.bless = { metal: plan.blessed };
  if (lookRoll != null) item.look = lookRoll;
  state.items.push(item);
  return item;
}

/**
 * 장비 폐기(기획서 5-2-1): 가진 장비 목록에서 없앤다. 없앤 장비를 돌려주고, 그런 장비가 없으면 null.
 * 재료는 돌려주지 않고 묘지에도 남기지 않는다. 모루 위의 장비였으면 모루를 비운다. 난수를 쓰지 않는다.
 * 확인 창은 화면 쪽의 일이다 — 이 함수는 부르면 바로 없앤다.
 */
export function discardItem(state, itemId) {
  const item = state.items.find((it) => it.id === itemId);
  if (!item) return null;
  state.items = state.items.filter((it) => it.id !== itemId);
  if (state.anvilId === itemId) state.anvilId = null;
  return item;
}

/**
 * 파괴된 장비를 목록에서 빼고 묘지에 기록한다.
 * stat = 파괴 당시 능력치(부르는 쪽이 itemStat으로 계산해 넘긴다). 너무 커서 숫자로 못 남기면 statBig만 남긴다.
 * cause = 사라진 까닭. 없으면 강화로 파괴된 것, 'fusion' = 합성의 재료로 사라짐, 'fusionBoth' = 합성 대실패로 파괴(기획서 5-10)
 */
export function buryItem(state, item, dayIdx = null, stat = null, cause = null) {
  state.items = state.items.filter((it) => it.id !== item.id);
  if (state.anvilId === item.id) state.anvilId = null;
  const h = item.history || { attempts: 0, success: 0, stay: 0, down: 0 };
  const grave = {
    id: item.id, part: item.part, metal: item.metal, level: item.level, day: dayIdx,
    look: item.look ?? null, awakenings: (item.awakenings || []).length, attempts: h.attempts,
    // 여기부터는 묘지 화면이 생기면서 더 남기는 것(그 전에 파괴된 장비에는 없다)
    madeDay: item.madeDay ?? null, element: item.element ?? null,
    options: Array.isArray(item.options) ? item.options.map((o) => (o ? { id: o.id, v: o.v, ...(o.b ? { b: 1 } : {}) } : null)) : [], // 옵션 보석으로 붙인 옵션(옵션 기능 전에 파괴된 장비에는 없다). b = 축복받은 보석
    history: { success: h.success, stay: h.stay, down: h.down },
    specials: [...(item.specials || [])], ancient: item.ancient || 0, transcend: item.transcend || 0, mythicMark: !!item.mythicMark,
  };
  if (item.bless && typeof item.bless === 'object') grave.bless = { ...item.bless }; // 축복 내역(기획서 5-9)
  if (item.fusion && typeof item.fusion.id === 'string') grave.fusion = { id: item.fusion.id, v: item.fusion.v }; // 합성 옵션(기획서 5-10)
  if (cause) grave.cause = cause;
  if (stat != null) { if (Number.isFinite(stat)) grave.stat = stat; else grave.statBig = true; }
  state.graveyard.push(grave);
  return grave;
}

/**
 * 묘지 요약과 정렬된 목록. order = 'new'(최신순) | 'level'(단계 높은 순, 같으면 최신순)
 * equipCfg를 주면 숨긴 부위의 기록은 뺀다(저장에는 남는다).
 */
export function graveView(state, order = 'new', equipCfg = null) {
  const list = state.graveyard.map((g, i) => ({ g, i })).filter((x) => !(equipCfg && isHiddenPart(equipCfg, x.g.part)));
  list.sort((a, b) => (order === 'level' ? b.g.level - a.g.level : 0) || b.i - a.i);
  return { count: list.length, best: list.reduce((m, x) => Math.max(m, x.g.level), 0), list: list.map((x) => x.g) };
}
