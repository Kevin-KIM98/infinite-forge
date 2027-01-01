// 게임 상태를 기기에 저장·불러오기, 하루가 바뀔 때 할 일, 검증 가능한 난수 뽑기.
// 규칙(숫자·판정)은 src/logic에 있고, 여기는 기기(localStorage, 시계)와 잇는 일만 한다.
import { newState, serialize, parse } from '../logic/save.js';
import { dayIndex, refreshCards } from '../logic/daily.js';
import { newSeed, commitOf, fairRoll } from '../logic/fair.js';

const KEY = 'infinite-forge-save-v1';

/** 화면들이 함께 쓰는 것: 데이터 5개, 상태, 화면 갱신·이동 함수 */
export const app = {
  E: null, M: null, C: null, Q: null, O: null, // data/enhance·metals·cards·equipment·ornaments.json
  state: null,
  testMode: new URLSearchParams(location.search).get('test') === '1',
  canRoll: !!globalThis.crypto?.subtle, // https(또는 localhost)에서만 난수를 만들 수 있다
  saveFailed: false,
  refresh: () => {}, // 모든 화면 다시 그리기 (app.js가 채운다)
  go: () => {},      // 화면 이동 (app.js가 채운다)
};

export function loadState() {
  try {
    const text = localStorage.getItem(KEY);
    return (text && parse(text)) || newState();
  } catch {
    return newState();
  }
}

export function save() {
  try {
    localStorage.setItem(KEY, serialize(app.state));
    app.saveFailed = false;
  } catch {
    app.saveFailed = true;
  }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch { /* 저장이 막힌 브라우저 */ }
}

export const today = () => dayIndex(Date.now());

let dayJob = null;
/** 날이 바뀌었으면 카드를 충전하고 그날의 시드를 새로 만든다(시드 해시를 먼저 정해 둔다). */
export function ensureToday() {
  dayJob ||= (async () => {
    const s = app.state;
    let changed = refreshCards(s.cards, Date.now(), app.C) > 0;
    if (app.canRoll && (s.fair.day !== today() || !s.fair.serverSeed)) {
      const { prev: _dropped, ...yesterday } = s.fair;
      const serverSeed = newSeed();
      s.fair = {
        day: today(), serverSeed, clientSeed: newSeed().slice(0, 16), commit: await commitOf(serverSeed),
        nonce: 0, log: [], prev: yesterday.serverSeed ? yesterday : null,
      };
      changed = true;
    }
    if (changed) save();
    return changed;
  })().finally(() => { dayJob = null; });
  return dayJob;
}

/** 이름표(label)마다 0~999,999 숫자를 하나씩 뽑는다. 같은 시도는 같은 번호(nonce)를 쓴다. */
export async function rollFor(labels) {
  const f = app.state.fair;
  const nonce = f.nonce++;
  const values = await Promise.all(labels.map((l) => fairRoll(f.serverSeed, f.clientSeed, nonce, l)));
  return { nonce, rolls: Object.fromEntries(labels.map((l, i) => [l, values[i]])) };
}

/** 실제로 판정에 쓰인 숫자만 기록한다(5단계 검증 화면에서 다시 계산해 본다). */
/** context = 강화 판정 때의 단계와 올린 아이템. 확률 구간을 다시 계산할 수 있게 함께 남긴다. */
export function logRolls(nonce, rolls, usedLabels, context = null) {
  for (const label of usedLabels) {
    const entry = [nonce, label, rolls[label]];
    if (context && label === 'enhance') entry.push(context);
    app.state.fair.log.push(entry);
  }
}

/** 장비의 모양 번호(강화 장식 조합)를 하나 뽑는다. 난수를 못 만드는 주소에서는 null(나중에 채운다). */
export async function rollLook() {
  if (!app.canRoll) return null;
  const { nonce, rolls } = await rollFor(['look']);
  logRolls(nonce, rolls, ['look']);
  return rolls.look;
}

/** 모양 번호가 없는 장비(예전에 만든 것)에 번호를 준다. 바뀐 게 있으면 true. */
export async function assignLooks() {
  let changed = false;
  for (const it of app.state.items) {
    if (it.look != null || !app.canRoll) continue;
    it.look = await rollLook();
    changed = true;
  }
  if (changed) save();
  return changed;
}
