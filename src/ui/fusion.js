// 합성 화면(기획서 5-10): 강화 단계가 같은 무기 2개(바탕·재료)를 합쳐 바탕 무기에 합성 옵션을 붙인다.
// 합칠 수 있는지·확률·결과는 전부 src/logic/fusion.js에 묻는다(화면의 확률과 실제 판정이 같은 함수).
// 결과는 검증 가능한 난수(결과 1개, 성공이면 종류·수치 2개 더)로 정하고 기록에 남긴다.
// 결과는 누르는 순간 정해져 저장된다. 합쳐지는 연출은 보여 주는 순서일 뿐이다.
import { PPM, formatPpm, formatRoll } from '../logic/enhance.js';
import { FUSION_OUTCOMES, FUSION_ROLLS, fusionSum, fusionOf, isFusable, fuseBlock, canFuse, fuse } from '../logic/fusion.js';
import { fusionContexts } from '../logic/record.js';
import { fusionSound, fusionSequenceSound } from '../logic/look.js';
import { shownItems } from '../logic/bag.js';
import { app, save, today, ensureToday, rollFor, logRolls, settings, saveSettings } from './store.js';
import { unlockSound, sfxResult, sfxRumble, sfxHit, sfxStopSequence } from './sfx.js';
import { musicDuck } from './music.js';
import { motionOff } from './fx.js';
import { playFusion } from './fusionfx.js';
import { IMG, loaded } from './art.js';
import { itemTitle, statOf, forgeBusy, rangeText, applyProbsOpen } from './forge.js';
import { itemThumb, itemText } from './bagview.js';
import { fillFusionTable } from './tables.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

/** 합성 결과를 강화 결과의 색·꾸밈 이름에 맞춘 것(성공 = 초록, 실패 = 회색, 대실패 = 빨강) */
export const FUSION_KIND = { success: 'success', fail: 'stay', both: 'destroy' };
/** 결과마다 일어나는 일(글). 확률 숫자는 data/fusion.json에서 읽는다 */
export const FUSION_WHAT = { success: '재료 무기가 사라지고 바탕 무기에 합성 옵션', fail: '재료 무기만 사라짐 · 바탕 무기는 그대로', both: '두 무기가 모두 파괴' };

const pick = { base: null, mat: null }; // 칸에 올린 무기의 id(저장하지 않는다)
let picking = null;     // 고르는 목록이 열린 칸: 'base' | 'mat' | null
let confirming = false; // 확인 창이 열려 있는가
let busy = false;       // 합치는 중(숫자 뽑기 + 연출). 이때는 화면을 다시 그리지 않는다
let last = null;        // 마지막 결과 { r, rolls } 또는 { error }
let notice = '';        // 칸을 저절로 비웠을 때의 알림
let seq = null;         // 돌고 있는 합성 연출({ done, skip }) — 제단을 누르면 건너뛴다
let helpOpen = false;   // 제단 위 "?"로 펼친 규칙 설명
const IDLE_TEXT = '합성 결과가 여기에 나옵니다.';

/** 합성 중인가(가방의 폐기 단추 등이 묻는다) */
export const fusionBusy = () => busy;

const weapons = () => shownItems(app.state, app.Q).filter((it) => isFusable(it, app.Q));
const find = (id) => weapons().find((it) => it.id === id) || null;
const label = (it) => `${itemTitle(it)} +${num(it.level)}`;

/** 목록에 붙이는 작은 이름표("합성"). 합성 옵션이 없으면 null */
export function fusTag(item) {
  if (!fusionOf(item, app.FU)) return null;
  const tag = document.createElement('span');
  tag.className = 'fus-tag';
  tag.textContent = '합성';
  return tag;
}

function drawBar(el) {
  el.querySelectorAll('.seg').forEach((s) => s.remove());
  for (const key of FUSION_OUTCOMES) {
    const seg = document.createElement('span');
    seg.className = 'seg ' + FUSION_KIND[key];
    seg.style.width = (app.FU.outcomes[key] / PPM) * 100 + '%';
    el.appendChild(seg);
  }
}

/** 칸에서 사라진 무기나 단계가 달라진 짝을 비운다 */
function tidy() {
  if (pick.base != null && !find(pick.base)) pick.base = null;
  if (pick.mat != null && !find(pick.mat)) pick.mat = null;
  const base = find(pick.base), mat = find(pick.mat);
  if (base && fuseBlock(base, null, app.FU, app.Q)) pick.base = null;
  if (mat && fuseBlock(mat, find(pick.base), app.FU, app.Q)) { pick.mat = null; notice = '강화 단계가 달라져 재료 무기 칸을 비웠습니다.'; }
}

function slotButton(role) {
  const btn = $(role === 'base' ? 'fusBase' : 'fusMat');
  const it = find(pick[role]);
  const head = document.createElement('span');
  head.className = 'fus-role';
  head.textContent = role === 'base' ? '바탕 무기 · 남는 쪽' : '재료 무기 · 사라지는 쪽';
  btn.classList.toggle('filled', !!it);
  if (!it) {
    const plus = document.createElement('span');
    plus.className = 'fus-empty';
    plus.textContent = '+';
    const hint = document.createElement('small');
    hint.textContent = '눌러서 고르기';
    btn.replaceChildren(head, plus, hint);
    btn.setAttribute('aria-label', `${head.textContent} 고르기`);
    return;
  }
  const body = document.createElement('span');
  body.className = 'fus-item';
  body.append(itemThumb(it), itemText(it));
  const f = fusionOf(it, app.FU);
  const foot = document.createElement('small');
  foot.className = 'fus-has' + (f ? ' on' : '');
  foot.textContent = f ? `합성 옵션: ${f.text}` : '합성 옵션 없음';
  btn.replaceChildren(head, body, foot);
  btn.setAttribute('aria-label', `${head.textContent}: ${label(it)} · 눌러서 바꾸기`);
}

function resultLines(r, rolls) {
  const names = app.FU.outcomeNames, out = [];
  out.push(`결과 숫자 ${formatRoll(rolls.fusion)} · ${names[r.outcome]} 구간 ${rangeText(r.range)}`);
  if (r.option) out.push(`종류 숫자 ${formatRoll(rolls.fusionType)} · ${r.option.def.name} 구간 ${rangeText(r.option.ranges.type)} / `
    + `수치 숫자 ${formatRoll(rolls.fusionValue)} · +${r.option.value}${r.option.def.unit || ''} 구간 ${rangeText(r.option.ranges.value)}`);
  return out;
}

function renderResult() {
  const box = $('fusResult'), text = $('fusResultText'), bar = $('fusResultBar');
  delete box.dataset.outcome;
  bar.hidden = true;
  if (!last) { text.textContent = IDLE_TEXT; return; }
  if (last.error) { text.textContent = '오류: ' + last.error; return; }
  const { r, rolls } = last, names = app.FU.outcomeNames;
  box.dataset.outcome = FUSION_KIND[r.outcome];
  const strong = document.createElement('strong');
  strong.textContent = names[r.outcome];
  if (!settings.probsOpen) { // 한 줄 요약(기획서 5-10 "화면 구성"). 나온 숫자·구간은 "자세히"에
    text.replaceChildren(strong, r.outcome === 'success' ? ` · 합성 옵션 "${r.option.text}" 부여`
      : r.outcome === 'fail' ? ` · 재료 ${label(r.material)}만 사라짐` : ' · 두 무기 모두 파괴');
    return;
  }
  const what = r.outcome === 'success'
    ? ` · 바탕 ${label(r.base)}에 합성 옵션 "${r.option.text}" 부여` + (r.replaced ? ` (전의 "${r.replaced.text}" 사라짐)` : '') + ` · 재료 ${label(r.material)} 사라짐`
    : r.outcome === 'fail' ? ` · 재료 ${label(r.material)}만 사라짐 · 바탕 ${label(r.base)} 그대로`
    : ` · 바탕 ${label(r.base)}, 재료 ${label(r.material)} 모두 파괴`;
  text.replaceChildren(strong, what, ...resultLines(r, rolls).flatMap((t) => [document.createElement('br'), t]));
  bar.hidden = false;
  drawBar(bar);
  $('fusResultMark').style.left = ((rolls.fusion + 0.5) / PPM) * 100 + '%';
}

function renderPicker() {
  const sheet = $('fusPickSheet');
  if (!picking || busy) { sheet.hidden = true; picking = null; return; }
  sheet.hidden = false;
  const role = picking, other = role === 'base' ? null : find(pick.base);
  $('fusPickTitle').textContent = role === 'base' ? '바탕 무기 고르기 (남는 쪽)' : '재료 무기 고르기 (사라지는 쪽)';
  const rows = weapons().map((it) => ({ it, block: fuseBlock(it, other, app.FU, app.Q), chosen: pick[role] === it.id }));
  rows.sort((a, b) => (a.block ? 1 : 0) - (b.block ? 1 : 0) || b.it.level - a.it.level || a.it.id - b.it.id);
  $('fusPickNote').textContent = role === 'mat' && other
    ? `바탕 무기와 강화 단계가 같은(+${num(other.level)}) 무기만 고를 수 있습니다. 재료 무기는 결과와 상관없이 사라집니다.`
    : role === 'mat' ? `재료 무기는 결과와 상관없이 사라집니다. +${num(app.FU.minLevel)} 이상만 고를 수 있습니다.`
    : `합성 옵션이 붙을 무기입니다. +${num(app.FU.minLevel)} 이상만 고를 수 있습니다.`;
  $('fusPickEmpty').hidden = rows.length > 0;
  $('fusPickList').replaceChildren(...rows.map(({ it, block, chosen }) => {
    const li = document.createElement('li');
    li.dataset.item = it.id;
    if (block) li.className = 'none';
    const text = itemText(it);
    const why = document.createElement('small');
    why.className = 'own';
    const swap = !block && role === 'base' && pick.mat === it.id;
    why.textContent = [app.state.anvilId === it.id && '모루 위', block, swap && '재료 칸에 올린 무기 — 고르면 이쪽으로 옮깁니다'].filter(Boolean).join(' · ');
    if (why.textContent) text.append(why);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-add' + (chosen ? ' on' : '');
    btn.textContent = chosen ? '빼기' : '고르기';
    btn.disabled = !!block && !chosen;
    btn.setAttribute('aria-label', `${label(it)} ${chosen ? '빼기' : '고르기'}`);
    btn.addEventListener('click', () => choose(role, chosen ? null : it.id));
    li.append(itemThumb(it), text, btn);
    return li;
  }));
}

function choose(role, id) {
  notice = '';
  pick[role] = id;
  if (role === 'base' && id != null && pick.mat === id) pick.mat = null; // 재료 칸에 있던 것을 바탕으로 옮김
  last = null;
  picking = null;
  tidy();
  app.refresh();
}

function renderConfirm() {
  const sheet = $('fusConfirmSheet');
  const can = canFuse(app.state, pick.base, pick.mat, app.FU, app.Q);
  if (!confirming || busy || !can.ok) { confirming = false; sheet.hidden = true; return; }
  sheet.hidden = false;
  const row = (it, role) => {
    const box = document.createElement('div');
    box.className = 'discard-item';
    const tag = document.createElement('span');
    tag.className = 'fus-role';
    tag.textContent = role;
    const text = itemText(it);
    text.prepend(tag);
    box.append(itemThumb(it), text);
    return box;
  };
  $('fusConfirmItems').replaceChildren(row(can.base, '바탕 · 남는 쪽'), row(can.material, '재료 · 반드시 사라짐'));
  const P = app.FU.outcomes, N = app.FU.outcomeNames;
  const onAnvil = [can.base, can.material].some((it) => it.id === app.state.anvilId);
  const lines = [
    `재료 무기(${label(can.material)})는 결과와 상관없이 사라집니다.`,
    `${N.both}(${formatPpm(P.both)})면 바탕 무기(${label(can.base)})도 함께 파괴됩니다.`,
    can.replaces && `${N.success}하면 지금의 합성 옵션 "${can.replaces.text}"이 새로 뽑은 것으로 바뀝니다(더 낮은 수치가 나올 수도 있습니다).`,
    onAnvil && '모루 위에 있는 무기가 들어 있습니다.',
    '되돌릴 수 없습니다. 사라진 무기의 기록은 묘지에 남습니다.',
  ].filter(Boolean);
  $('fusConfirmWarn').replaceChildren(...lines.map((t) => { const p = document.createElement('span'); p.textContent = t; return p; }));
  $('fusConfirmYes').disabled = forgeBusy() || !app.canRoll;
}

/** 요약/자세히: 대장간의 "자세히"와 같은 설정을 쓴다. 같은 값을 보여 주는 두 가지 모양일 뿐이다 */
function applyOpen() {
  const open = settings.probsOpen;
  $('fusProbs').classList.toggle('open', open);
  $('fusResult').classList.toggle('open', open);
  $('fusToggle').setAttribute('aria-expanded', open);
  $('fusToggleText').textContent = open ? '접기' : '자세히';
  $('fusRule').hidden = !helpOpen;
  $('fusHelp').setAttribute('aria-expanded', helpOpen);
}

export function renderFusion() {
  applyOpen();
  if (busy) return; // 연출이 끝난 뒤에 한꺼번에 다시 그린다(결과가 먼저 보이지 않게)
  const { FU } = app;
  tidy();
  const list = weapons();
  const levels = new Map();
  for (const it of list) if (it.level >= FU.minLevel) levels.set(it.level, (levels.get(it.level) || 0) + 1);
  const hasPair = [...levels.values()].some((n) => n >= 2);
  $('fusRule').textContent = `강화 단계가 같은 무기 2개를 합칩니다(+${num(FU.minLevel)} 이상). 바탕 무기에 합성 옵션이 붙고, 재료 무기는 결과와 상관없이 사라집니다.`;
  const stage = $('fusSlots'); // 합성 제단 그림(없으면 단색 칸 그대로)
  stage.classList.toggle('has-bg', loaded.fusion);
  if (loaded.fusion) stage.style.setProperty('--fus-bg', `url("${IMG.fusion}")`);
  slotButton('base');
  slotButton('mat');
  $('fusBase').disabled = $('fusMat').disabled = forgeBusy();
  const sum = fusionSum(FU);
  drawBar($('fusBar'));
  $('fusRows').replaceChildren(...FUSION_OUTCOMES.map((key) => {
    const li = document.createElement('li');
    li.className = FUSION_KIND[key];
    li.dataset.outcome = key;
    const dot = document.createElement('span');
    dot.className = 'dot';
    const name = document.createElement('span');
    name.className = 'label';
    const small = document.createElement('small');
    small.textContent = FUSION_WHAT[key];
    name.append(FU.outcomeNames[key] + ' ', small);
    const b = document.createElement('b');
    b.textContent = formatPpm(FU.outcomes[key]);
    li.append(dot, name, b);
    return li;
  }));
  $('fusSum').textContent = sum === PPM ? '' : `합계가 ${formatPpm(sum)}입니다(100%가 아님) — 합성을 막았습니다`;
  $('fusSum').hidden = sum === PPM;
  const can = canFuse(app.state, pick.base, pick.mat, FU, app.Q);
  const btn = $('fusBtn');
  btn.disabled = !can.ok || forgeBusy() || !app.canRoll || sum !== PPM;
  $('fusBtnMain').textContent = '합성하기';
  $('fusBtnSub').textContent = !app.canRoll ? 'https 주소에서만 합성할 수 있습니다'
    : can.ok ? `재료 무기는 사라집니다 · 누르면 확인 창이 뜹니다`
    : !hasPair && pick.base == null && pick.mat == null ? `강화 단계가 같은 +${num(FU.minLevel)} 이상 무기 2개가 필요합니다` : can.reason;
  $('fusNotice').textContent = notice;
  $('fusNotice').hidden = !notice;
  renderResult();
  renderPicker();
  renderConfirm();
}

async function onFuse() {
  if (busy || forgeBusy() || !app.canRoll) return;
  if (!canFuse(app.state, pick.base, pick.mat, app.FU, app.Q).ok) return;
  unlockSound(); // 브라우저는 누르는 순간에만 소리를 허락한다(숫자를 뽑은 뒤에는 늦다)
  confirming = false;
  $('fusConfirmSheet').hidden = true;
  busy = true;
  $('fusBtn').disabled = true; // 합치는 동안은 잠근다(끝나면 다시 그리면서 풀린다)
  notice = '';
  const less = settings.lessFx || motionOff();
  const stage = $('fusSlots');
  let ducked = false, glowNew = false;
  try {
    await ensureToday();
    const { nonce, rolls } = await rollFor(FUSION_ROLLS);
    const r = fuse(app.state, pick.base, pick.mat, app.FU, app.Q, rolls, { dayIdx: today(), statOf });
    logRolls(nonce, rolls, r.usedRolls, fusionContexts(r, app.FU));
    save(); // 결과는 여기서 정해지고 저장된다. 아래는 보여 주는 순서일 뿐이다
    last = { r, rolls };
    pick.mat = null;
    if (r.outcome === 'both') pick.base = null;
    const snd = fusionSound(r, app.F.sound.fusion); // 저장이 먼저, 소리는 그다음(겉소리)
    let sounded = false;
    const resultSound = () => { if (!sounded) { sounded = true; if (snd.outcome && settings.sound) sfxResult({ outcome: snd.outcome, less }); } };
    if (!less) { // 떠오름 → 끌려감 → 부딪힘 → 결과(기획서 5-10 "그림과 연출"). 부딪힘까지는 어떤 결과든 같다
      $('fusResultText').textContent = settings.probsOpen ? '합치는 중… 결과는 이미 정해져 저장되었습니다. 제단을 누르면 건너뜁니다.' : '합치는 중… 제단을 누르면 건너뜁니다.';
      const ss = fusionSequenceSound(app.F.sound.fusion, app.F.fusion);
      musicDuck(true); ducked = true;
      seq = playFusion({ stage, outcome: r.outcome, onPhase: (name) => {
        if (name === 'pull') sfxRumble(ss.rumbleSec);
        else if (name === 'hit') sfxHit(ss.hit.index, ss.hit.power);
        else if (name === 'out') resultSound(); // 결과가 드러나는 순간
      } });
      const end = await seq.done;
      seq = null;
      if (end.skipped) sfxStopSequence();
      glowNew = r.outcome === 'success';
    }
    resultSound();
    const stamp = $('fusStamp');
    stamp.textContent = app.FU.outcomeNames[r.outcome];
    stamp.dataset.outcome = FUSION_KIND[r.outcome];
    stamp.classList.remove('show');
    void stamp.offsetWidth; // 애니메이션 다시 시작
    stamp.classList.add('show');
  } catch (err) {
    last = { error: err.message };
  } finally {
    seq = null;
    if (ducked) musicDuck(false); // 결과 소리가 지나간 뒤에 음악이 돌아온다
    busy = false;
    app.refresh();
    if (glowNew) { // 새 합성 옵션이 붙은 바탕 무기 칸이 잠깐 빛난다
      const slot = $('fusBase');
      slot.style.setProperty('--ms', app.F.fusion.newGlowMs + 'ms');
      slot.classList.remove('fus-new');
      void slot.offsetWidth;
      slot.classList.add('fus-new');
    }
  }
}

export function initFusion() {
  fillFusionTable($('fusTable'));
  $('fusBase').addEventListener('click', () => { if (!busy && !forgeBusy()) { picking = 'base'; renderFusion(); $('fusPickClose').focus({ preventScroll: true }); } });
  $('fusMat').addEventListener('click', () => { if (!busy && !forgeBusy()) { picking = 'mat'; renderFusion(); $('fusPickClose').focus({ preventScroll: true }); } });
  $('fusSlots').addEventListener('click', () => { if (busy && seq) seq.skip(); }); // 연출 중에 제단을 누르면 건너뛴다
  $('fusToggle').addEventListener('click', () => { settings.probsOpen = !settings.probsOpen; saveSettings(); applyProbsOpen(); renderFusion(); });
  $('fusHelp').addEventListener('click', () => { helpOpen = !helpOpen; applyOpen(); });
  $('fusPickClose').addEventListener('click', () => { picking = null; renderFusion(); });
  $('fusPickSheet').addEventListener('click', (e) => { if (e.target === $('fusPickSheet')) { picking = null; renderFusion(); } });
  $('fusBtn').addEventListener('click', () => {
    if (busy || !canFuse(app.state, pick.base, pick.mat, app.FU, app.Q).ok) return;
    confirming = true;
    renderFusion();
    $('fusConfirmNo').focus({ preventScroll: true }); // 처음 눌리는 것이 "취소"가 되도록
  });
  const closeConfirm = () => { confirming = false; renderFusion(); };
  $('fusConfirmNo').addEventListener('click', closeConfirm);
  $('fusConfirmClose').addEventListener('click', closeConfirm);
  $('fusConfirmSheet').addEventListener('click', (e) => { if (e.target === $('fusConfirmSheet')) closeConfirm(); });
  $('fusConfirmYes').addEventListener('click', onFuse);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !busy && (picking || confirming)) { picking = null; confirming = false; renderFusion(); } });
}
