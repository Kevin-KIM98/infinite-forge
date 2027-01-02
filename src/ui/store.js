// 게임 상태를 기기에 저장·불러오기, 하루가 바뀔 때 할 일, 검증 가능한 난수 뽑기.
// 규칙(숫자·판정)은 src/logic에 있고, 여기는 기기(localStorage, 시계)와 잇는 일만 한다.
import { newState, serialize, parse } from '../logic/save.js';
import { dayIndex, refreshCards } from '../logic/daily.js';
import { newSeed, commitOf, fairRoll } from '../logic/fair.js';
import { appendLog, dataTag } from '../logic/record.js';

const KEY = 'infinite-forge-save-v1';

/** 화면들이 함께 쓰는 것: 데이터 5개, 상태, 화면 갱신·이동 함수 */
export const app = {
  E: null, M: null, C: null, Q: null, O: null, F: null, EL: null, OP: null, R: null, B: null, FU: null, // FU = fusion.json(무기 합성)
  // B = bless.json(축복받은 재료) · data/enhance·metals·cards·equipment·ornaments·effects·elements·options·ranks.json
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

// 화면 설정(연출 줄이기). 게임 진행이 아니라 이 기기의 보기 설정이라 저장과 따로 둔다.
const SETTINGS_KEY = 'infinite-forge-settings';
export const settings = { lessFx: false, probsOpen: false, sound: true, music: true }; // probsOpen = 대장간의 확률 칸을 자세히 펼쳐 두었는가
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* 저장이 막힌 브라우저 */ }
settings.lessFx = settings.lessFx === true;
settings.probsOpen = settings.probsOpen === true;
settings.sound = settings.sound !== false; // 소리는 기본 켬(기획서 5-6 "강화 효과음")
settings.music = settings.music !== false; // 배경 음악도 기본 켬(기획서 5-6-0). 효과음과 따로 켜고 끈다
export function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* 저장이 막힌 브라우저 */ }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch { /* 저장이 막힌 브라우저 */ }
}

export const today = () => dayIndex(Date.now());

/** 확률 판정에 쓰는 데이터 묶음(기록을 다시 계산할 때 넘긴다) */
export const cfgs = () => ({ E: app.E, M: app.M, C: app.C, OP: app.OP, B: app.B, FU: app.FU });

/** 새 시드로 하루를 시작한다. 지금까지의 시드와 기록은 "지난 기록"이 되어 검증 화면에서 공개된다. */
async function startDay() {
  const s = app.state;
  const { prev: _dropped, ...last } = s.fair;
  const serverSeed = newSeed();
  s.fair = {
    day: today(), serverSeed, clientSeed: newSeed().slice(0, 16), commit: await commitOf(serverSeed),
    nonce: 0, log: [], tags: [dataTag(cfgs())], prev: last.serverSeed ? last : null,
  };
}

/** 시험 도구: 날이 바뀐 것처럼 시드를 넘긴다(검증 화면을 바로 써 볼 수 있게). 카드는 충전하지 않는다. */
export async function passDayForTest() {
  if (!app.canRoll) return;
  await startDay();
  save();
}

let dayJob = null;
/** 날이 바뀌었으면 카드를 충전하고 그날의 시드를 새로 만든다(시드 해시를 먼저 정해 둔다). */
export function ensureToday() {
  dayJob ||= (async () => {
    const s = app.state;
    const gained = refreshCards(s.cards, Date.now(), app.C);
    if (gained > 0) app.refilled = (app.refilled || 0) + gained; // 카드 화면이 "카드 생성" 연출에 쓴다(기획서 5-1-1)
    let changed = gained > 0;
    if (app.canRoll && (s.fair.day !== today() || !s.fair.serverSeed)) {
      await startDay();
      changed = true;
    } else if (app.canRoll) {
      // 하루 중에 확률 데이터가 바뀌었으면(게임 업데이트) 지문을 하나 더 남긴다
      const tag = dataTag(cfgs());
      s.fair.tags ||= [];
      if (s.fair.tags[s.fair.tags.length - 1] !== tag) { s.fair.tags.push(tag); changed = true; }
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

/** 실제로 판정에 쓰인 숫자만 기록한다(검증 화면에서 다시 계산해 본다). */
/** contexts = 용도마다 함께 남길 내용(그때의 단계·아이템·결과 등). 확률 구간과 결과를 다시 계산할 수 있게 한다. */
export function logRolls(nonce, rolls, usedLabels, contexts = {}) {
  appendLog(app.state.fair.log, nonce, rolls, usedLabels, contexts);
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
