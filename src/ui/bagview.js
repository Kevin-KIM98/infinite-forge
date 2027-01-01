// 가방 화면: 가진 장비, 장비 만들기, 재료 목록. 제작 비용·능력치는 data와 src/logic에서 가져온다.
import { countOf, canCraft, craft, materialGrades } from '../logic/bag.js';
import { lookOf } from '../logic/look.js';
import { app, save, today, rollLook } from './store.js';
import { METAL_COLOR, GRADE_COLOR, partArt, gemBadge, hasItemIcon, itemIcon } from './art.js';
import { itemTitle, statText } from './forge.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');
const pick = { metal: null, part: null }; // 만들기 칸에서 고른 것
let notice = '';

/** 작은 장비 그림. look(강화 장식)을 주면 테두리 빛·오라 색·첫 보석만 간단히 보여 준다. */
function thumb(partId, metalId, partName, look = null) {
  const box = document.createElement('span');
  box.className = 'thumb';
  box.appendChild(partArt(partId, metalId, partName, look && look.rim ? look.rim.hue : null));
  if (look && look.aura) { box.classList.add('aura'); box.style.setProperty('--h', look.aura.hue); }
  if (look && look.gems[0]) box.appendChild(gemBadge(look.gems[0], app.O));
  return box;
}

function renderItems() {
  const { state } = app;
  $('itemCount').textContent = state.items.length ? `${state.items.length}개` : '';
  $('itemEmpty').hidden = state.items.length > 0;
  $('itemList').replaceChildren(...state.items.map((it) => {
    const li = document.createElement('li');
    const part = app.Q.parts.find((p) => p.id === it.part);
    const text = document.createElement('span');
    text.className = 'item-text';
    const name = document.createElement('b');
    name.textContent = `${itemTitle(it)} +${num(it.level)}`;
    const sub = document.createElement('small');
    sub.textContent = statText(it);
    text.append(name, sub);
    const btn = document.createElement('button');
    btn.type = 'button';
    const onAnvil = state.anvilId === it.id;
    btn.textContent = onAnvil ? '모루 위 · 보기' : '모루에 올리기';
    btn.classList.toggle('on', onAnvil);
    btn.addEventListener('click', () => { state.anvilId = it.id; save(); app.go('forge'); });
    li.append(thumb(it.part, it.metal, part.name, lookOf(it, app.O)), text, btn);
    return li;
  }));
}

function renderCraft() {
  const { M, Q, E, state } = app;
  pick.metal ||= (M.metals.find((m) => canCraft(state.bag, m.id, M)) || M.metals[0]).id;
  pick.part ||= Q.parts[0].id;
  $('craftCostNote').textContent = `(${M.craftCost}개 필요)`;

  $('craftMetals').replaceChildren(...M.metals.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = METAL_COLOR[m.id];
    const have = document.createElement('small');
    have.textContent = ` ${num(countOf(state.bag, m.id))}개`;
    b.append(sw, m.name, have);
    b.classList.toggle('on', pick.metal === m.id);
    b.classList.toggle('short', !canCraft(state.bag, m.id, M));
    b.setAttribute('aria-pressed', pick.metal === m.id);
    b.addEventListener('click', () => { pick.metal = m.id; notice = ''; renderBag(); });
    return b;
  }));

  $('craftParts').replaceChildren(...Q.parts.map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    const label = document.createElement('span');
    label.textContent = p.name;
    b.append(thumb(p.id, pick.metal, p.name), label);
    b.classList.toggle('on', pick.part === p.id);
    b.setAttribute('aria-pressed', pick.part === p.id);
    b.addEventListener('click', () => { pick.part = p.id; notice = ''; renderBag(); });
    return b;
  }));

  const metal = M.metals.find((m) => m.id === pick.metal);
  const part = Q.parts.find((p) => p.id === pick.part);
  const ok = canCraft(state.bag, metal.id, M);
  const sample = { slot: part.slot, part: part.id, metal: metal.id, level: 0 };
  $('craftPreview').textContent = notice || (ok
    ? `${metal.name} ${M.craftCost}개 사용 → ${itemTitle(sample)} +0 · ${statText(sample)}`
    : `${metal.name}이(가) ${M.craftCost - countOf(state.bag, metal.id)}개 모자랍니다. 카드에서 모아 보세요.`);
  $('craftBtn').disabled = !ok;
  $('craftBtn').textContent = ok ? `${itemTitle(sample)} 만들기` : '만들기';
}

function renderMaterials() {
  const { C, state } = app;
  const grades = materialGrades(C);
  const owned = Object.keys(C.itemNames).filter((id) => countOf(state.bag, id) > 0);
  $('matEmpty').hidden = owned.length > 0;
  $('matList').replaceChildren(...owned.map((id) => {
    const li = document.createElement('li');
    const g = C.grades.find((x) => x.id === grades[id]);
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = METAL_COLOR[id] || GRADE_COLOR[g.id];
    const name = document.createElement('span');
    name.className = 'mat-name';
    name.textContent = C.itemNames[id];
    const grade = document.createElement('small');
    grade.textContent = g.name;
    grade.style.color = GRADE_COLOR[g.id];
    const qty = document.createElement('b');
    qty.textContent = num(countOf(state.bag, id));
    li.append(hasItemIcon(id) ? itemIcon(id, C.itemNames[id]) : dot, name, grade, qty);
    return li;
  }));
}

export function renderBag() {
  renderItems();
  renderCraft();
  renderMaterials();
}

let crafting = false;
async function onCraft() {
  const { state } = app;
  if (crafting || !canCraft(state.bag, pick.metal, app.M)) return;
  crafting = true;
  try {
    // 모양 번호: 강화 장식 조합을 정한다(겉모습만). 검증 가능한 난수로 뽑아 기록에 남긴다.
    const item = craft(state, pick.metal, pick.part, app.M, app.Q, today(), await rollLook());
    if (state.anvilId == null) state.anvilId = item.id;
    save();
    notice = `${itemTitle(item)}을(를) 만들었습니다.` + (state.anvilId === item.id ? ' 모루에 올려 두었습니다.' : '');
  } catch (err) {
    notice = err.message;
  } finally {
    crafting = false;
  }
  app.refresh();
}

export function initBag() {
  $('craftBtn').addEventListener('click', onCraft);
}
