// 강화 아이템 칸(3개)과 고르는 목록. 올릴 수 있는지·확률은 전부 src/logic 함수에 묻는다.
import { formatPpm, itemEffect } from '../logic/enhance.js';
import { previewAttempt, canAddItem, canUseBlessedStone } from '../logic/attempt.js';
import { STONE, countOf } from '../logic/bag.js';
import { blessedId, isBlessedId, baseId, blessedName } from '../logic/bless.js';
import { app } from './store.js';
import { itemIcon, materialIcon } from './art.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

let slots = [];        // 이번 시도에 올린 아이템 id (축복받은 것은 id 끝 '+')
let slotsKey = null;   // 어느 장비·어느 단계에 올린 것인지(바뀌면 비운다)
let blessedStone = false; // 강화석을 축복받은 것으로 낼지(기획서 5-9). 끌 때까지 이어지고, 낼 수 없게 되면 저절로 꺼진다
let getItem = () => null;
let isBusy = () => false;

/** 아이템 효과를 데이터에서 읽어 글로 만든다. 축복받은 것(id 끝 '+')은 축복받은 효과로 */
export function effectText(id) {
  const def = itemEffect(id, app.E, app.B);
  if (def.kind === 'boost') return `성공 +${formatPpm(def.boostPpm)}p`;
  if (def.kind === 'guarantee') return '이번 시도 성공 100% 확정' + (def.blessed && def.awakenPpm ? ` + 그 성공의 각성 ${formatPpm(def.awakenPpm)}` : '');
  if (def.kind === 'protect') return def.alsoPin ? '이번 시도의 파괴와 하락을 유지로' : '이번 시도의 파괴를 유지로';
  if (def.kind === 'pin') return def.alsoProtect ? '이번 시도의 하락과 파괴를 유지로' : '이번 시도의 하락을 유지로';
  return '';
}

/** 강화 아이템의 이름. 축복받은 것은 "축복받은 ○○" */
export const enhanceItemName = (id) => (isBlessedId(id) ? blessedName(app.E.items[baseId(id)].name, app.B) : app.E.items[id].name);

function icon(id) {
  const ico = itemIcon(baseId(id), app.E.items[baseId(id)].name);
  if (isBlessedId(id)) ico.classList.add('blessed-ico');
  return ico;
}

/** 지금 올려 둔 아이템. 장비나 단계가 바뀌었거나 가진 수보다 많으면 비운다. */
export function currentSlots(item) {
  const key = item ? `${item.id}:${item.level}` : null;
  if (key !== slotsKey) { slots = []; slotsKey = key; }
  if (slots.some((id) => countOf(app.state.bag, id) < slots.filter((x) => x === id).length)) slots = [];
  return slots;
}

/**
 * 이번 시도에 적용할 축복: { cfg: 축복 데이터, stone: 강화석을 축복받은 것으로 내는가 }.
 * 확률 표시(previewAttempt)와 실제 판정(attemptEnhance)에 같은 값을 넘긴다.
 * 축복받은 강화석으로 낼 수 없게 되면(모자람, 내도 바뀌는 것이 없음) 저절로 보통 강화석으로 돌아간다.
 */
export function blessFor(item) {
  if (blessedStone && !(item && canUseBlessedStone(item, app.state.bag, app.E, currentSlots(item), app.B).ok)) blessedStone = false;
  return { cfg: app.B, stone: blessedStone };
}

function toggleStone() {
  const item = getItem();
  if (!item || isBusy()) return;
  if (blessedStone) blessedStone = false;
  else if (canUseBlessedStone(item, app.state.bag, app.E, currentSlots(item), app.B).ok) blessedStone = true;
  app.refresh();
}

export function clearSlots() { slots = []; }

function add(id) {
  const item = getItem();
  if (!item || isBusy()) return;
  const cur = currentSlots(item);
  const can = canAddItem(item, app.state.bag, app.E, cur, id, blessFor(item));
  if (!can.ok) return;
  slots = can.replace ? [id] : [...cur, id];
  app.refresh();
}

function removeAt(index) {
  if (isBusy()) return;
  slots = slots.filter((_, i) => i !== index);
  app.refresh();
}

function slotButton(id, index, inSheet) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'slot' + (id ? ' full' : '');
  if (id) {
    const name = enhanceItemName(id);
    b.appendChild(icon(id));
    if (isBlessedId(id)) b.classList.add('blessed');
    b.setAttribute('aria-label', `${name} 내리기`);
    b.addEventListener('click', () => removeAt(index));
  } else {
    b.textContent = '+';
    b.setAttribute('aria-label', '강화 아이템 올리기');
    b.addEventListener('click', () => { if (!inSheet) openSheet(); });
  }
  return b;
}

function probLine(item, ids) {
  const p = previewAttempt(item, app.E, app.M, ids, blessFor(item)).probs;
  return `성공 ${formatPpm(p.success)} · 유지 ${formatPpm(p.stay)} · 하락 ${formatPpm(p.down)} · 파괴 ${formatPpm(p.destroy)}`;
}

function renderSheet(item, cur) {
  const sheet = $('itemSheet');
  if (sheet.hidden) return;
  if (!item) { sheet.hidden = true; return; }
  const max = app.E.maxItemsPerAttempt;
  $('sheetSlots').replaceChildren(...Array.from({ length: max }, (_, i) => slotButton(cur[i] || null, i, true)));
  $('sheetProbs').textContent = probLine(item, cur);
  const bless = blessFor(item);
  // 가진(또는 올려 둔) 축복받은 아이템은 보통 것 바로 아랫줄에 따로 나온다
  const rows = Object.keys(app.E.items).flatMap((id) => [id, blessedId(id)]).filter((id) => !isBlessedId(id) || countOf(app.state.bag, id) > 0 || cur.includes(id));
  $('sheetList').replaceChildren(...[stoneRow(item, cur)].filter(Boolean), ...rows.map((id) => {
    const have = countOf(app.state.bag, id);
    const used = cur.filter((x) => x === id).length;
    const can = canAddItem(item, app.state.bag, app.E, cur, id, bless);
    const li = document.createElement('li');
    li.classList.toggle('none', have === 0);
    if (isBlessedId(id)) li.classList.add('blessed');
    const text = document.createElement('span');
    text.className = 'sheet-text';
    const name = document.createElement('b');
    name.textContent = enhanceItemName(id);
    const eff = document.createElement('small');
    eff.textContent = effectText(id);
    const own = document.createElement('small');
    own.className = 'own';
    own.textContent = `가진 것 ${num(have)}개` + (used ? ` · 올린 것 ${used}개` : '')
      + (can.ok ? (can.replace ? ' · 올려 둔 것은 가방으로 돌아갑니다' : '') : (have ? ` · ${can.reason}` : ' · 카드에서 나옵니다'));
    text.append(name, eff, own);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-add';
    btn.textContent = '올리기';
    btn.disabled = !can.ok || isBusy();
    btn.dataset.item = id;
    btn.addEventListener('click', () => add(id));
    li.append(icon(id), text, btn);
    return li;
  }));
}

/** 목록 맨 위의 "축복받은 강화석으로 내기" 줄(기획서 5-9). 낼 수 있는지·오르는 확률은 canUseBlessedStone에 묻는다. 가진 것이 없으면 null */
function stoneRow(item, cur) {
  const B = app.B, on = blessFor(item).stone;
  const can = canUseBlessedStone(item, app.state.bag, app.E, cur, B);
  if (can.have === 0) return null; // 축복받은 강화석이 하나도 없으면 줄을 만들지 않는다
  const li = document.createElement('li');
  li.className = 'blessed stone-row';
  let ico = materialIcon('stone'); // 강화석 그림에 금빛 테. 없으면 금빛 도형
  if (ico) ico.classList.add('blessed-ico');
  else { ico = document.createElement('span'); ico.className = 'item-ico stone-ico'; }
  ico.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'sheet-text';
  const name = document.createElement('b');
  name.textContent = `${blessedName(app.C.itemNames[STONE], B)}으로 내기`;
  const eff = document.createElement('small');
  eff.textContent = `이번 시도의 강화석 ${num(can.cost)}개를 전부 ${B.prefix} 것으로 · 성공 +${formatPpm(B.enhance.stoneBoostPpm)}p`;
  const own = document.createElement('small');
  own.className = 'own';
  own.textContent = `가진 것 ${num(can.have)}개`
    + (on ? (can.noEffect ? ' · 보통 강화석이 모자라 대신 냅니다(지금은 확률이 오르지 않음)' : ` · 켜짐: 성공 +${formatPpm(can.gainPpm)}p` + (can.gainPpm < B.enhance.stoneBoostPpm ? ' (100%까지만)' : ''))
      : can.ok ? (can.noEffect ? ' · 보통 강화석이 모자랄 때 대신 낼 수 있습니다(지금은 확률이 오르지 않음)' : can.gainPpm < B.enhance.stoneBoostPpm ? ` · 지금은 +${formatPpm(can.gainPpm)}p만 오릅니다(100%까지)` : '') : ` · ${can.reason}`);
  text.append(name, eff, own);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sheet-add' + (on ? ' on' : '');
  btn.id = 'stoneToggle';
  btn.textContent = on ? '끄기' : '켜기';
  btn.setAttribute('aria-pressed', on);
  btn.disabled = (!on && !can.ok) || isBusy();
  btn.addEventListener('click', toggleStone);
  li.append(ico, text, btn);
  return li;
}

export function openSheet() {
  if (!getItem() || isBusy()) return;
  $('itemSheet').hidden = false;
  app.refresh();
  $('sheetClose').focus({ preventScroll: true });
}

export function closeSheet() { $('itemSheet').hidden = true; }

/** 대장간 화면의 아이템 칸을 그린다. 올려 둔 아이템 목록을 돌려준다. */
export function renderSlots(item) {
  const cur = currentSlots(item);
  const max = app.E.maxItemsPerAttempt;
  const row = $('slotRow');
  row.replaceChildren(...Array.from({ length: max }, (_, i) => {
    const b = slotButton(cur[i] || null, i, false);
    b.disabled = !item || isBusy();
    return b;
  }));
  $('slotCount').textContent = `${cur.length}/${max}`;
  const owned = Object.keys(app.E.items).reduce((a, id) => a + countOf(app.state.bag, id) + countOf(app.state.bag, blessedId(id)), 0);
  const bStones = countOf(app.state.bag, blessedId(STONE));
  const stoneOn = !!item && blessFor(item).stone;
  // 올려 둔 것의 짧은 이름: 축복받은 것은 앞에 ✦(좁은 화면에서 줄이 길어지지 않게), 같은 것은 ×n으로 묶는다
  const short = (id) => (isBlessedId(id) ? '✦' : '') + app.E.items[baseId(id)].name;
  const names = [stoneOn && '✦' + app.C.itemNames[STONE], ...[...new Set(cur)].map((id) => { const n = cur.filter((x) => x === id).length; return short(id) + (n > 1 ? ` ×${n}` : ''); })].filter(Boolean);
  const hint = $('slotHint');
  hint.classList.toggle('blessed', stoneOn || cur.some(isBlessedId));
  hint.textContent = names.length
    ? names.join(' + ')
    : owned || bStones ? [owned && `가진 아이템 ${num(owned)}개`, bStones && `${blessedName(app.C.itemNames[STONE], app.B)} ${num(bStones)}개`].filter(Boolean).join(' · ') + ' · 칸을 눌러 올리기'
      : '가진 아이템 없음 · 카드에서 드물게 나옵니다';
  renderSheet(item, cur);
  return cur;
}

export function initItems(getAnvilItem, busyCheck) {
  getItem = getAnvilItem;
  isBusy = busyCheck;
  $('sheetClose').addEventListener('click', closeSheet);
  $('itemSheet').addEventListener('click', (e) => { if (e.target === $('itemSheet')) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
}
