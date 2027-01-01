// 강화 아이템 칸(3개)과 고르는 목록. 올릴 수 있는지·확률은 전부 src/logic 함수에 묻는다.
import { formatPpm } from '../logic/enhance.js';
import { previewAttempt, canAddItem } from '../logic/attempt.js';
import { countOf } from '../logic/bag.js';
import { app } from './store.js';
import { itemIcon } from './art.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

let slots = [];        // 이번 시도에 올린 아이템 id
let slotsKey = null;   // 어느 장비·어느 단계에 올린 것인지(바뀌면 비운다)
let getItem = () => null;
let isBusy = () => false;

/** 아이템 효과를 데이터에서 읽어 글로 만든다 */
export function effectText(id) {
  const def = app.E.items[id];
  if (def.kind === 'boost') return `성공 +${formatPpm(def.boostPpm)}p`;
  if (def.kind === 'guarantee') return '이번 시도 성공 100% 확정';
  if (def.kind === 'protect') return '이번 시도의 파괴를 유지로';
  if (def.kind === 'pin') return '이번 시도의 하락을 유지로';
  return '';
}

/** 지금 올려 둔 아이템. 장비나 단계가 바뀌었거나 가진 수보다 많으면 비운다. */
export function currentSlots(item) {
  const key = item ? `${item.id}:${item.level}` : null;
  if (key !== slotsKey) { slots = []; slotsKey = key; }
  if (slots.some((id) => countOf(app.state.bag, id) < slots.filter((x) => x === id).length)) slots = [];
  return slots;
}

export function clearSlots() { slots = []; }

function add(id) {
  const item = getItem();
  if (!item || isBusy()) return;
  const cur = currentSlots(item);
  const can = canAddItem(item, app.state.bag, app.E, cur, id);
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
    const name = app.E.items[id].name;
    b.appendChild(itemIcon(id, name));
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
  const p = previewAttempt(item, app.E, app.M, ids).probs;
  return `성공 ${formatPpm(p.success)} · 유지 ${formatPpm(p.stay)} · 하락 ${formatPpm(p.down)} · 파괴 ${formatPpm(p.destroy)}`;
}

function renderSheet(item, cur) {
  const sheet = $('itemSheet');
  if (sheet.hidden) return;
  if (!item) { sheet.hidden = true; return; }
  const max = app.E.maxItemsPerAttempt;
  $('sheetSlots').replaceChildren(...Array.from({ length: max }, (_, i) => slotButton(cur[i] || null, i, true)));
  $('sheetProbs').textContent = probLine(item, cur);
  $('sheetList').replaceChildren(...Object.keys(app.E.items).map((id) => {
    const def = app.E.items[id];
    const have = countOf(app.state.bag, id);
    const used = cur.filter((x) => x === id).length;
    const can = canAddItem(item, app.state.bag, app.E, cur, id);
    const li = document.createElement('li');
    li.classList.toggle('none', have === 0);
    const text = document.createElement('span');
    text.className = 'sheet-text';
    const name = document.createElement('b');
    name.textContent = def.name;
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
    li.append(itemIcon(id, def.name), text, btn);
    return li;
  }));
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
  const owned = Object.keys(app.E.items).reduce((a, id) => a + countOf(app.state.bag, id), 0);
  $('slotHint').textContent = cur.length
    ? cur.map((id) => app.E.items[id].name).join(' + ')
    : owned ? `가진 아이템 ${num(owned)}개 · 칸을 눌러 올리기` : '가진 아이템 없음 · 카드에서 드물게 나옵니다';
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
