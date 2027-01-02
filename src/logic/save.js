// 저장 내용의 모양. 실제로 기기에 쓰고 읽는 일(localStorage)은 화면 쪽(src/ui/store.js)이 한다.
import { newStats, validStats } from './stats.js';
import { validTable } from './table.js';

export const SAVE_VERSION = 1;

export function newState() {
  return {
    version: SAVE_VERSION,
    nextId: 1,
    bag: { materials: {} },
    items: [],
    anvilId: null,
    cards: { left: 0, day: null, table: [] }, // table = 펼쳐 놓은 카드(기획서 5-1-1)
    starterGiven: false,
    guideSeen: false, // 게임 설명서가 자동으로 한 번 열렸는가
    graveyard: [],
    // 검증 가능한 난수: 하루 단위 시드와 그날의 기록. prev = 지난 플레이 날의 것(검증 화면에서 시드를 공개)
    // tags = 그날 쓰인 확률 데이터의 지문. 둘 이상이면 그날 확률표가 바뀐 것
    fair: { day: null, serverSeed: '', clientSeed: '', commit: '', nonce: 0, log: [], tags: [], prev: null },
    // 기대치 대 실제 통계(확률·검증 화면)
    stats: newStats(),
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
  if (!validTable(s.cards)) s.cards.table = []; // 카드 펼치기가 생기기 전의 저장(남은 장수는 그대로 이어받는다), 또는 깨진 목록
  if (typeof s.guideSeen !== 'boolean') s.guideSeen = false; // 설명서가 생기기 전의 저장
  if (!validStats(s.stats)) s.stats = newStats(); // 통계가 없던 예전 저장, 또는 통계만 깨진 저장
  if (!s.items.some((it) => it.id === s.anvilId)) s.anvilId = null;
  return s;
}
