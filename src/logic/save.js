// 저장 내용의 모양. 실제로 기기에 쓰고 읽는 일(localStorage)은 화면 쪽(src/ui/store.js)이 한다.
export const SAVE_VERSION = 1;

export function newState() {
  return {
    version: SAVE_VERSION,
    nextId: 1,
    bag: { materials: {} },
    items: [],
    anvilId: null,
    cards: { left: 0, day: null },
    starterGiven: false,
    graveyard: [],
    // 검증 가능한 난수: 하루 단위 시드와 그날의 기록. prev = 어제 것(검증 화면은 5단계)
    fair: { day: null, serverSeed: '', clientSeed: '', commit: '', nonce: 0, log: [], prev: null },
  };
}

export function serialize(state) {
  return JSON.stringify(state);
}

/** 저장 글자를 읽어 상태로 돌려준다. 모양이 맞지 않으면 null(새로 시작). */
export function parse(text) {
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  const isCount = (n) => Number.isInteger(n) && n >= 0;
  const ok = s && s.version === SAVE_VERSION
    && isCount(s.nextId) && s.nextId >= 1
    && s.bag && s.bag.materials && typeof s.bag.materials === 'object'
    && Object.values(s.bag.materials).every(isCount)
    && Array.isArray(s.items) && s.items.every((it) => it && isCount(it.id) && isCount(it.level)
      && typeof it.metal === 'string' && typeof it.part === 'string' && typeof it.slot === 'string'
      && (it.look === undefined || isCount(it.look)))
    && s.cards && isCount(s.cards.left) && (s.cards.day === null || Number.isInteger(s.cards.day))
    && Array.isArray(s.graveyard) && typeof s.starterGiven === 'boolean'
    && s.fair && Array.isArray(s.fair.log) && isCount(s.fair.nonce);
  if (!ok) return null;
  if (!s.items.some((it) => it.id === s.anvilId)) s.anvilId = null;
  return s;
}
