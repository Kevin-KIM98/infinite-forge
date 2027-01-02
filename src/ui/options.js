// 옵션 보석 쓰기: 모루 칸의 "옵션" 버튼과 칸을 골라 뽑는 목록.
// 무엇이 나오는지·쓸 수 있는지는 전부 src/logic/option.js에 묻는다(화면의 확률표도 같은 함수).
// 결과는 검증 가능한 난수 2개(종류·수치)로 정하고 기록에 남긴다.
import { OPTION_ROLLS, optionSlots, canSocket, socketOption, gemId } from '../logic/option.js';
import { blessedName } from '../logic/bless.js';
import { optionContexts } from '../logic/record.js';
import { formatRoll } from '../logic/enhance.js';
import { countOf, materialGrades } from '../logic/bag.js';
import { optionSound } from '../logic/look.js';
import { app, save, ensureToday, rollFor, logRolls, settings } from './store.js';
import { unlockSound, sfxOption } from './sfx.js';
import { fillOptionTable } from './tables.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

let getItem = () => null;
let isBusy = () => false;
let titleOf = () => '';
let rangeText = () => '';
let confirmSlot = null; // 이미 옵션이 있는 칸을 다시 뽑을 때 한 번 더 눌러야 하는 칸
let rolling = false;    // 숫자를 뽑는 중(그동안 다른 칸을 누르지 못한다)
let useBlessed = false; // 축복받은 보석을 쓸 것인가(가진 것이 있을 때만 고를 수 있다 — 기획서 5-9)
let last = null;        // 방금 뽑은 결과 { itemId, r, rolls } — 목록을 다시 열거나 다른 장비를 올리면 지운다

/** 목록에 붙이는 작은 이름표("옵션 2/3"). 옵션이 없으면 null */
export function optTag(item) {
  const slots = optionSlots(item, app.OP);
  const n = slots.filter(Boolean).length;
  if (!n) return null;
  const tag = document.createElement('span');
  tag.className = 'opt-tag' + (slots.some((o) => o && o.def && o.def.legend) ? ' legend' : '');
  tag.textContent = `옵션 ${n}/${app.OP.slots}`;
  return tag;
}

/** 칸의 글자. 축복받은 보석으로 뽑은 칸은 뒤에 표시가 붙는다 */
const slotText = (o) => o.text + (o.blessed ? ` (${app.B.prefix} 보석)` : '');
const gemName = (blessed) => (blessed ? blessedName(app.C.itemNames[app.OP.gem], app.B) : app.C.itemNames[app.OP.gem]);

/** 장비 정보에 적는 옵션 한 줄 */
export function optionInfoText(item) {
  const texts = optionSlots(item, app.OP).filter(Boolean).map(slotText);
  return texts.length
    ? `옵션 ${texts.length}/${app.OP.slots}: ${texts.join(', ')} — 칸마다 장비 등급 점수를 줍니다(일반 ${app.R.points.option}점, 전설 ${app.R.points.optionLegend}점, ${app.B.prefix} 보석으로 뽑은 칸은 ${app.R.points.blessOption}점 더). 수치는 전투가 생기면 작동합니다.`
    : '옵션: 없음 — 모루 칸의 "옵션" 버튼에서 옵션 보석으로 붙입니다.';
}

function resultLine(r, rolls) {
  return `종류 숫자 ${formatRoll(rolls.optionType)} · ${r.def.legend ? '전설 · ' : ''}${r.def.name} 구간 ${rangeText(r.ranges.type)} / `
    + `수치 숫자 ${formatRoll(rolls.optionValue)} · +${r.value}${r.def.unit || ''} 구간 ${rangeText(r.ranges.value)}`;
}

async function onSocket(slot) {
  const item = getItem();
  if (!item || isBusy() || rolling || !app.canRoll) return;
  const blessed = useBlessed;
  const can = canSocket(item, app.state.bag, app.OP, slot, blessed);
  if (!can.ok) return;
  if (can.replaces && confirmSlot !== slot) { confirmSlot = slot; app.refresh(); return; } // 다시 뽑을 때는 한 번 더
  unlockSound(); // 브라우저는 누르는 순간에만 소리를 허락한다(숫자를 뽑은 뒤에는 늦다)
  rolling = true;
  confirmSlot = null;
  app.refresh();
  try {
    await ensureToday();
    const { nonce, rolls } = await rollFor(OPTION_ROLLS);
    const r = socketOption(app.state, item, app.OP, slot, rolls, blessed);
    logRolls(nonce, rolls, OPTION_ROLLS, optionContexts(r, app.OP));
    save();
    sfxOption(optionSound(r, blessed), settings.lessFx); // 저장이 먼저, 소리는 그다음(겉소리)
    last = { itemId: item.id, r, rolls };
    // 대장간의 결과 칸에도 남긴다(목록을 닫은 뒤에도 보이게)
    delete $('result').dataset.outcome;
    $('resultBar').hidden = true;
    $('resultText').textContent = `${gemName(blessed)} ${num(app.OP.gemCost)}개 사용 · ${titleOf(item)} ${slot + 1}번 칸: ${r.text}`
      + (blessed ? ` · 장비 등급 점수 +${app.R.points.blessOption}점` : '')
      + (r.replaced ? ` (전의 옵션 "${slotText(r.replaced)}"은 사라졌습니다)` : '') + ` · ${resultLine(r, rolls)}`;
    const stage = $('stage');
    stage.style.setProperty('--flash', r.def.legend ? '#ffd76a' : '#b9a7ff');
    stage.classList.remove('flash', 'hit');
    void stage.offsetWidth; // 애니메이션 다시 시작
    stage.classList.add('flash');
  } catch (err) {
    last = null;
    $('resultText').textContent = '오류: ' + err.message;
  } finally {
    rolling = false;
    app.refresh();
  }
}

function renderSheet(item) {
  const sheet = $('optSheet');
  if (sheet.hidden) return;
  if (!item) { sheet.hidden = true; return; }
  const { OP, C, state } = app;
  if (last && last.itemId !== item.id) last = null;
  const haveN = countOf(state.bag, OP.gem), haveB = countOf(state.bag, gemId(OP, true));
  if (haveB < OP.gemCost) useBlessed = false; // 축복받은 보석이 없으면 보통 보석으로
  else if (haveN < OP.gemCost) useBlessed = true; // 축복받은 보석만 있으면 그것으로
  const have = useBlessed ? haveB : haveN;
  const slots = optionSlots(item, OP);
  const grade = C.grades.find((g) => g.id === materialGrades(C)[OP.gem]);
  $('optNow').textContent = `${titleOf(item)} +${num(item.level)} · 가진 ${gemName(useBlessed)} ${num(have)}개 · 한 번에 ${num(OP.gemCost)}개 사용`
    + (have < OP.gemCost ? ` · ${grade ? grade.name + ' ' : ''}카드에서 나옵니다` : '');
  // 쓸 보석 고르기: 축복받은 보석을 가지고 있을 때만 보인다
  const pickBox = $('optGemPick');
  pickBox.hidden = haveB < OP.gemCost;
  if (!pickBox.hidden) {
    pickBox.replaceChildren(...[false, true].map((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (b) btn.className = 'bless';
      btn.dataset.gem = b ? 'blessed' : 'normal';
      btn.textContent = `${gemName(b)} ${num(b ? haveB : haveN)}개` + (b ? ` · 점수 +${app.R.points.blessOption}` : '');
      btn.classList.toggle('on', useBlessed === b);
      btn.setAttribute('aria-pressed', useBlessed === b);
      btn.disabled = rolling || (b ? haveB : haveN) < OP.gemCost;
      btn.addEventListener('click', () => { useBlessed = b; confirmSlot = null; app.refresh(); });
      return btn;
    }));
  }
  $('optList').replaceChildren(...slots.map((o, i) => {
    const can = canSocket(item, state.bag, OP, i, useBlessed);
    const asking = can.ok && confirmSlot === i;
    const fresh = !!last && last.r.slot === i;
    const li = document.createElement('li');
    li.className = (o ? '' : 'none') + (fresh ? ' fresh' : '') + (o && o.def && o.def.legend ? ' legend' : '') + (o && o.blessed ? ' blessed' : '');
    li.dataset.slot = i;
    const ico = document.createElement('span');
    ico.className = 'elem-ico opt-no';
    ico.textContent = i + 1;
    const text = document.createElement('span');
    text.className = 'sheet-text';
    const name = document.createElement('b');
    name.textContent = o ? slotText(o) : '비어 있음';
    const sub = document.createElement('small');
    sub.className = 'own';
    sub.textContent = `${i + 1}번 칸` + (asking ? ' · 지금의 옵션이 사라집니다(더 나쁜 것이 나올 수도 있음). 한 번 더 누르면 뽑습니다'
      : fresh ? ' · 방금 뽑았습니다' : o ? ' · 다시 뽑으면 지금의 옵션은 사라집니다' : '');
    text.append(name, sub);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-add' + (asking ? ' ask' : '');
    btn.textContent = asking ? '정말 다시 뽑기' : o ? '다시 뽑기' : '뽑기';
    btn.disabled = !can.ok || isBusy() || rolling || !app.canRoll;
    btn.addEventListener('click', () => onSocket(i));
    li.append(ico, text, btn);
    return li;
  }));
  const res = $('optResult');
  res.hidden = !last;
  if (last) {
    const head = document.createElement('strong');
    head.textContent = `${last.r.slot + 1}번 칸: ${slotText(last.r)}`;
    res.className = 'opt-result' + (last.r.def.legend ? ' legend' : '');
    res.replaceChildren(head, document.createElement('br'), resultLine(last.r, last.rolls),
      ...(last.r.replaced ? [document.createElement('br'), `전의 옵션 "${slotText(last.r.replaced)}"은 사라졌습니다.`] : []));
  }
}

export function openOptSheet() {
  if (!getItem() || isBusy()) return;
  confirmSlot = null;
  last = null;
  $('optSheet').hidden = false;
  app.refresh();
  $('optClose').focus({ preventScroll: true });
}

export function closeOptSheet() {
  if (rolling) return; // 뽑는 중에는 닫지 않는다(결과를 보여 준 뒤에 닫을 수 있다)
  $('optSheet').hidden = true;
  confirmSlot = null;
}

/** 모루 칸의 옵션 버튼을 그린다 */
export function renderOption(item) {
  const btn = $('optBtn');
  btn.hidden = !item;
  if (!item) { $('optSheet').hidden = true; confirmSlot = null; return; }
  const { OP } = app;
  const slots = optionSlots(item, OP);
  const n = slots.filter(Boolean).length;
  const legend = slots.some((o) => o && o.def && o.def.legend);
  const dot = document.createElement('span');
  dot.className = 'elem-dot opt-dot' + (n ? (legend ? ' legend' : '') : ' none');
  dot.textContent = `${n}/${OP.slots}`;
  const label = document.createElement('span');
  label.textContent = '옵션';
  btn.replaceChildren(dot, label);
  btn.disabled = isBusy();
  const gems = countOf(app.state.bag, OP.gem) + countOf(app.state.bag, gemId(OP, true));
  btn.setAttribute('aria-label', `옵션 ${n}/${OP.slots} · 가진 옵션 보석 ${num(gems)}개 · 눌러서 옵션 뽑기`);
  btn.classList.toggle('has-rune', n < OP.slots && gems >= OP.gemCost); // 빈 칸이 있고 보석이 있으면 살짝 강조
  renderSheet(item);
}

export function initOptions(getAnvilItem, busyCheck, itemTitle, rangeTextOf) {
  getItem = getAnvilItem;
  isBusy = busyCheck;
  titleOf = itemTitle;
  rangeText = rangeTextOf;
  fillOptionTable($('optTable'));
  $('optBtn').addEventListener('click', (e) => { e.stopPropagation(); openOptSheet(); });
  // 시험 도구(?test=1): 결과별 소리만 들어 본다. 보석은 줄지 않고 아무것도 뽑지 않는다
  $('optTools').hidden = !app.testMode;
  if (app.testMode) $('optPreview').replaceChildren(...[['일반 옵션', { legend: false, bless: false }], ['전설 옵션', { legend: true, bless: false }], [`${app.B.prefix} 보석(전설)`, { legend: true, bless: true }]].map(([label, what]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => { unlockSound(); sfxOption(what, settings.lessFx); });
    return b;
  }));
  $('optClose').addEventListener('click', closeOptSheet);
  $('optSheet').addEventListener('click', (e) => { if (e.target === $('optSheet')) closeOptSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOptSheet(); });
}
