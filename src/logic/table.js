// 카드 펼치기(기획서 5-1-1). 카드의 결과는 펼쳐지는 순간에 정해지고, 재료는 카드를 열 때 가방에 들어온다.
// cards.table = 펼쳐 놓은 카드 [{ grade, item, qty, blessed, open }] (자리 순서 = 판정 순서)
// cards.left  = 아직 열지 않은 카드 전부(펼쳐 놓은 것 + 아직 펼치지 않은 것). 충전·상한은 이 수를 기준으로 한다(daily.js).
// 화면 코드 없이 상태만 바꾼다(나중에 서버로 옮긴다).
import { drawCard } from './cards.js';
import { addMaterial } from './bag.js';
import { blessedId } from './bless.js';

export const tableOf = (cards) => (Array.isArray(cards.table) ? cards.table : []);

/** 펼쳐 놓았지만 아직 열지 않은 카드 수 */
export const unopenedCount = (cards) => tableOf(cards).filter((c) => !c.open).length;

/** 아직 펼치지 않은(결과가 정해지지 않은) 카드 수 */
export const waitingCount = (cards) => Math.max(0, cards.left - unopenedCount(cards));

/** 지금 새로 펼칠 수 있는 장수. 펼쳐 놓은 카드를 다 열어야 다음 묶음을 펼칠 수 있다. size = 한 번에 펼치는 장수 */
export function dealCount(cards, size) {
  return unopenedCount(cards) > 0 ? 0 : Math.max(0, Math.min(size, cards.left));
}

/**
 * 새 묶음을 펼친다: 자리 순서대로 카드의 결과를 정한다(재료는 아직 주지 않는다).
 * rolls = [{ grade, item, bless }] — 카드마다 난수 3개(0 이상 1,000,000 미만). 장수는 dealCount와 같아야 한다.
 * 판정은 한 장씩 뽑을 때와 같은 함수(drawCard)·같은 확률표다. 펼친 카드 목록을 돌려준다.
 */
export function dealTable(state, cardCfg, rolls, blessCfg, size) {
  const n = dealCount(state.cards, size);
  if (n <= 0) throw new Error('지금은 펼칠 카드가 없습니다');
  if (!Array.isArray(rolls) || rolls.length !== n) throw new Error('카드 장수와 난수의 수가 다릅니다');
  state.cards.table = rolls.map((r) => ({ ...drawCard(cardCfg, r.grade, r.item, blessCfg, r.bless), open: false }));
  state.cards.dealNo = (state.cards.dealNo || 0) + 1; // 몇 번째 묶음인가(화면이 새 묶음을 알아보는 데 쓴다)
  return state.cards.table;
}

/** 펼쳐 놓은 카드 한 장을 연다: 재료가 가방에 들어온다. 없는 자리거나 이미 연 카드면 null(아무것도 바뀌지 않는다). */
export function openCard(state, index) {
  const card = tableOf(state.cards)[index];
  if (!card || card.open || state.cards.left <= 0) return null;
  card.open = true;
  state.cards.left -= 1;
  addMaterial(state.bag, card.blessed ? blessedId(card.item) : card.item, card.qty);
  return card;
}

/** 펼쳐 놓은 카드를 모두 연다. 이번에 연 카드의 자리 번호 목록을 돌려준다. */
export function openAll(state) {
  const opened = [];
  tableOf(state.cards).forEach((c, i) => { if (openCard(state, i)) opened.push(i); });
  return opened;
}

/** 저장에서 읽은 펼친 카드가 쓸 수 있는 모양인가(카드 데이터에 있는 등급·재료, 안 연 카드 수가 남은 장수를 넘지 않음) */
export function validTable(cards, cardCfg = null) {
  const t = cards.table;
  if (!Array.isArray(t)) return false;
  const shape = t.every((c) => c && typeof c.grade === 'string' && typeof c.item === 'string' && Number.isInteger(c.qty) && c.qty >= 1
    && typeof c.open === 'boolean' && (c.blessed === undefined || typeof c.blessed === 'boolean'));
  if (!shape || unopenedCount(cards) > cards.left) return false;
  if (!cardCfg) return true;
  return t.every((c) => { const g = cardCfg.grades.find((x) => x.id === c.grade); return !!g && g.pool.some((e) => e.item === c.item && e.qty === c.qty); });
}
