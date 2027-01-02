// 가방 화면: 가진 장비, 묘지(파괴된 장비 기록), 장비 만들기, 재료 목록. 제작 비용·능력치는 data와 src/logic에서 가져온다.
import { countOf, canCraft, craft, craftPlan, materialGrades, graveView, openParts, shownItems, discardItem } from '../logic/bag.js';
import { blessedId, isBlessedId, baseId, blessedName, blessOf, fullyBlessed } from '../logic/bless.js';
import { dayLabel } from '../logic/daily.js';
import { lookOf } from '../logic/look.js';
import { app, save, today, rollLook } from './store.js';
import { METAL_COLOR, GRADE_COLOR, partArt, materialIcon } from './art.js';
import { itemTitle, statText, fmtStat, rankChip, itemRank, blessTag, forgeBusy } from './forge.js';
import { elemTag } from './elements.js';
import { optTag } from './options.js';
import { optionTexts, optionSlots } from '../logic/option.js';
import { usageLines } from './usage.js';
import { bagInfoRows } from './iteminfo.js';
import { fusionOf } from '../logic/fusion.js';
import { fusTag, fusionBusy } from './fusion.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');
const pick = { metal: null, part: null, blessed: null }; // 만들기 칸에서 고른 것. blessed = 넣을 축복받은 금속 수(null이면 가진 만큼)
let notice = '';
const GRAVE_PAGE = 20; // 묘지를 한 번에 보여 주는 줄 수
let graveOrder = 'new', graveShown = GRAVE_PAGE;
const graveOpen = new Set(); // 자세히 펼쳐 둔 줄(화면을 다시 그려도 유지)
const matOpen = new Set();   // 용도 설명을 펼쳐 둔 재료
let discardId = null;        // 폐기 확인 창에 올라 있는 장비(없으면 null)
let infoOpenId = null;       // 설명을 펼쳐 둔 장비(한 번에 하나 — 기획서 5-2-2)

/** 작은 장비 그림. look(장비의 모습)을 주면 그 형태의 그림에 테두리 빛·오라 색만 간단히 보여 준다. */
function thumb(partId, metalId, partName, look = null) {
  const box = document.createElement('span');
  box.className = 'thumb';
  box.appendChild(partArt(partId, metalId, partName, look));
  if (look && look.aura) { box.classList.add('aura'); box.style.setProperty('--h', look.aura.hue); }
  return box;
}

function renderItems() {
  const { state } = app;
  const items = shownItems(state, app.Q); // 숨긴 부위(갑옷류)의 장비는 보이지 않는다(기획서 5-2)
  $('itemCount').textContent = items.length ? `${items.length}개` : '';
  $('itemEmpty').hidden = items.length > 0;
  $('itemHint').hidden = items.length === 0;
  if (!items.some((x) => x.id === infoOpenId)) infoOpenId = null; // 그 사이 장비가 없어졌으면(파괴·폐기) 접는다
  $('itemList').replaceChildren(...items.map((it) => {
    const li = document.createElement('li');
    const text = itemText(it);
    // 그림과 이름을 누르면 설명이 그 줄 아래에 펼쳐진다(기획서 5-2-2). 보기 전용: 아무것도 바꾸지 않는다
    const isOpen = infoOpenId === it.id;
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'item-open';
    head.setAttribute('aria-expanded', String(isOpen));
    head.setAttribute('aria-controls', `itemMore${it.id}`);
    head.append(itemThumb(it), text);
    head.addEventListener('click', () => { infoOpenId = isOpen ? null : it.id; renderItems(); });
    const more = document.createElement('div');
    more.className = 'item-more';
    more.id = `itemMore${it.id}`;
    more.hidden = !isOpen;
    if (isOpen) more.append(...bagInfoRows(it)); // 펼친 것만 만든다
    const btn = document.createElement('button');
    btn.type = 'button';
    const onAnvil = state.anvilId === it.id;
    btn.textContent = onAnvil ? '모루 위 · 보기' : '모루에 올리기';
    btn.classList.toggle('on', onAnvil);
    btn.addEventListener('click', () => { state.anvilId = it.id; save(); app.go('forge'); });
    // 폐기: 바로 없애지 않고 확인 창을 연다(기획서 5-2-1)
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'discard';
    del.textContent = '폐기';
    del.setAttribute('aria-label', `${itemTitle(it)} +${num(it.level)} 폐기`);
    del.disabled = forgeBusy() || fusionBusy();
    del.addEventListener('click', () => openDiscard(it.id));
    li.dataset.item = it.id;
    const acts = document.createElement('span'); // 단추 둘을 세로로: 이름 글 자리를 줄이지 않는다
    acts.className = 'item-acts';
    acts.append(btn, del);
    li.classList.toggle('open', isOpen);
    li.append(head, acts, more);
    return li;
  }));
  renderDiscard();
}

/** 장비 한 줄의 글: 등급·이름·강화 단계와 능력치·속성·옵션·축복. 목록과 폐기 확인 창이 같이 쓴다. */
export function itemText(it) {
  const text = document.createElement('span');
  text.className = 'item-text';
  const name = document.createElement('b');
  name.append(rankChip(it), ` ${itemTitle(it)} +${num(it.level)}`);
  const sub = document.createElement('small');
  sub.textContent = statText(it);
  for (const tag of [elemTag(it), optTag(it), fusTag(it), blessTag(it)]) if (tag) sub.append(' · ', tag);
  text.append(name, sub);
  return text;
}

export function itemThumb(it) {
  const part = app.Q.parts.find((p) => p.id === it.part);
  return thumb(it.part, it.metal, part.name, lookOf(it, app.O, { part, elemCfg: app.EL, optCfg: app.OP }));
}

// ───────────── 장비 폐기 확인 창 (기획서 5-2-1) ─────────────
function openDiscard(id) {
  if (forgeBusy()) return;
  discardId = id;
  renderDiscard();
  $('discardNo').focus({ preventScroll: true }); // 처음 눌리는 것이 "취소"가 되도록
}

function closeDiscard() { discardId = null; $('discardSheet').hidden = true; }

function renderDiscard() {
  const sheet = $('discardSheet');
  const it = discardId == null ? null : shownItems(app.state, app.Q).find((x) => x.id === discardId);
  if (!it) { discardId = null; sheet.hidden = true; return; } // 그 사이 장비가 없어졌으면(파괴 등) 창을 닫는다
  sheet.hidden = false;
  $('discardItem').replaceChildren(itemThumb(it), itemText(it));
  $('discardWarn').textContent = (app.state.anvilId === it.id ? '지금 모루 위에 있는 장비입니다. ' : '')
    + '폐기하면 되돌릴 수 없습니다. 만들 때와 강화할 때 쓴 재료는 돌아오지 않고, 묘지에도 남지 않습니다.';
  $('discardYes').disabled = forgeBusy();
}

function onDiscard() {
  if (discardId == null || forgeBusy() || fusionBusy()) return;
  const gone = discardItem(app.state, discardId);
  closeDiscard();
  if (!gone) return;
  save();
  notice = '';
  app.refresh();
}

/** 묘지 한 줄을 펼쳤을 때 보이는 글. 묘지 화면이 생기기 전에 파괴된 장비에는 일부 기록이 없다. */
function graveLines(g, part) {
  const statName = part ? app.Q.statNames[part.slot] : '능력치';
  const fused = g.cause === 'fusion' || g.cause === 'fusionBoth'; // 합성으로 사라진 것(기획서 5-10)
  const out = [];
  if (fused) out.push(g.cause === 'fusion' ? '사라진 까닭: 합성의 재료로 사라짐' : '사라진 까닭: 합성 대실패로 파괴');
  out.push(`${fused ? '사라질' : '파괴'} 당시 ${statName}: ` + (g.statBig ? '셀 수 없이 큼' : g.stat != null ? fmtStat(g.stat) : '기록 없음'));
  const rank = itemRank(g);
  out.push(`등급 ${rank.id} (${rank.points}점)`);
  const element = app.EL.elements.find((e) => e.id === g.element);
  out.push(`속성: ${element ? element.name : '없음'}`);
  if (g.options) { // 옵션 기능이 생긴 뒤에 파괴된 장비만
    const opts = optionTexts(g, app.OP);
    out.push(`옵션: ${opts.length ? opts.join(', ') : '없음'}`);
  }
  const gf = fusionOf(g, app.FU);
  if (gf) out.push(`합성 옵션: ${gf.text}`);
  const bl = blessOf(g), blOpt = g.options ? optionSlots(g, app.OP).filter((o) => o && o.blessed).length : 0;
  if (bl.metal || bl.element || blOpt) out.push(`축복: ${[bl.metal && `${app.B.prefix} 금속 ${bl.metal}개`, bl.element && `${app.B.prefix} 룬`, blOpt && `${app.B.prefix} 보석 ${blOpt}칸`].filter(Boolean).join(', ')}`);
  if (g.specials) {
    const got = [...g.specials];
    if (g.ancient) got.push('고대의 힘 ×' + g.ancient);
    if (g.transcend) got.push('초월 ×' + g.transcend);
    if (g.mythicMark) got.push('신화 각인');
    const tierUps = g.awakenings - g.specials.length - g.ancient - g.transcend - (g.mythicMark ? 1 : 0);
    if (tierUps > 0) got.push('재질 승급 ' + tierUps + '회');
    out.push(g.awakenings ? `각성 ${g.awakenings}회: ${got.join(', ')}` : '각성 없음');
  } else out.push(g.awakenings ? `각성 ${g.awakenings}회 (내용 기록 없음)` : '각성 없음');
  out.push(g.history
    ? `강화 ${num(g.attempts)}회: 성공 ${num(g.history.success)} · 유지 ${num(g.history.stay)} · 하락 ${num(g.history.down)}` + (fused ? '' : ' · 파괴 1')
    : `강화 ${num(g.attempts)}회 (성공·유지·하락 기록 없음)`);
  if (g.madeDay != null) out.push(`만든 날 ${dayLabel(g.madeDay)}` + (g.day != null && g.day >= g.madeDay ? ` · ${num(g.day - g.madeDay + 1)}일째에 ${fused ? '사라짐' : '파괴'}` : ''));
  out.push(`모양 번호 ${g.look ?? '없음'}`);
  return out;
}

function renderGraves() {
  const { state, E, M, Q } = app;
  const v = graveView(state, graveOrder, Q);
  $('graveSummary').textContent = v.count ? `묘지 · 파괴된 장비 ${num(v.count)}개 · 가장 높았던 것 +${num(v.best)}` : '묘지 · 아직 파괴된 장비가 없습니다';
  $('graveNote').textContent = v.count
    ? '파괴된 장비(합성으로 사라진 무기 포함)의 마지막 모습과 기록입니다. 줄을 누르면 자세히 보입니다.'
    : `강화 +${E.destroyFromLevel}부터 파괴가 생깁니다. 파괴된 장비는 사라지고 여기에 기록이 남습니다.`;
  $('graveSort').hidden = v.count < 2;
  for (const b of $('graveSort').children) { b.classList.toggle('on', b.dataset.order === graveOrder); b.setAttribute('aria-pressed', b.dataset.order === graveOrder); }
  $('graveList').replaceChildren(...v.list.slice(0, graveShown).map((g) => {
    const part = Q.parts.find((p) => p.id === g.part), metal = M.metals.find((m) => m.id === g.metal);
    const partName = part ? part.name : g.part;
    const li = document.createElement('li');
    const box = document.createElement('details');
    box.open = graveOpen.has(g.id);
    box.addEventListener('toggle', () => { if (box.open) graveOpen.add(g.id); else graveOpen.delete(g.id); });
    const row = document.createElement('summary');
    // 마지막 모습: 그 단계의 형태 그림을 흑백으로
    const th = thumb(g.part, g.metal, partName, g.look != null ? lookOf({ look: g.look, level: g.level }, app.O, { part: app.Q.parts.find((p) => p.id === g.part) }) : null);
    th.classList.add('dead');
    const text = document.createElement('span');
    text.className = 'item-text';
    const name = document.createElement('b');
    name.append(rankChip(g), ` ${fullyBlessed(g, M) ? app.B.prefix + ' ' : ''}${metal ? metal.name : g.metal} ${partName} +${num(g.level)}`);
    const sub = document.createElement('small');
    sub.textContent = `${g.day != null ? dayLabel(g.day) : '날짜 기록 없음'} · 시도 ${num(g.attempts)}회 · 각성 ${num(g.awakenings)}회` + (g.cause === 'fusion' ? ' · 합성 재료' : g.cause === 'fusionBoth' ? ' · 합성 대실패' : '');
    text.append(name, sub);
    row.append(th, text);
    const more = document.createElement('ul');
    more.className = 'grave-more';
    more.append(...graveLines(g, part).map((t) => { const x = document.createElement('li'); x.textContent = t; return x; }));
    box.append(row, more);
    li.appendChild(box);
    return li;
  }));
  const left = v.count - graveShown;
  $('graveMore').hidden = left <= 0;
  $('graveMore').textContent = `더 보기 (${num(Math.min(GRAVE_PAGE, left))}개)`;
}

function renderCraft() {
  const { M, Q, E, state } = app;
  pick.metal ||= (M.metals.find((m) => canCraft(state.bag, m.id, M)) || M.metals[0]).id;
  const parts = openParts(Q); // 지금 만들 수 있는 부위(숨긴 부위 제외)
  if (!parts.some((p) => p.id === pick.part)) pick.part = parts[0].id;
  $('craftCostNote').textContent = `(${M.craftCost}개 필요)`;

  $('craftMetals').replaceChildren(...M.metals.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    let sw = materialIcon(m.id, m.name); // 금속 그림 아이콘. 없으면 색 점
    if (sw) sw.classList.add('sw-ico');
    else { sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = METAL_COLOR[m.id]; }
    const have = document.createElement('small');
    have.textContent = ` ${num(countOf(state.bag, m.id))}개`;
    b.append(sw, m.name, have);
    const hb = countOf(state.bag, blessedId(m.id));
    if (hb) { const x = document.createElement('small'); x.className = 'bless-tag'; x.textContent = `축복 ${num(hb)}`; b.appendChild(x); }
    b.classList.toggle('on', pick.metal === m.id);
    b.classList.toggle('short', !canCraft(state.bag, m.id, M));
    b.setAttribute('aria-pressed', pick.metal === m.id);
    b.addEventListener('click', () => { pick.metal = m.id; pick.blessed = null; notice = ''; renderBag(); });
    return b;
  }));

  // 축복받은 금속을 몇 개 넣을지(기획서 5-9). 가진 것이 없으면 이 줄은 숨긴다
  const plan = craftPlan(state.bag, pick.metal, M, pick.blessed);
  const metalName = M.metals.find((m) => m.id === pick.metal).name;
  const showBless = plan.ok && plan.max > 0;
  $('craftBlessLabel').hidden = !showBless;
  $('craftBless').hidden = !showBless;
  if (showBless) {
    $('craftBlessLabel').textContent = `${blessedName(metalName, app.B)} 넣기 (1개마다 등급 점수 +${app.R.points.blessMetal}점)`;
    $('craftBless').replaceChildren(...Array.from({ length: plan.max - plan.min + 1 }, (_, k) => {
      const n = plan.min + k;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bless';
      b.textContent = `${n}개`;
      b.dataset.n = n;
      b.classList.toggle('on', plan.blessed === n);
      b.setAttribute('aria-pressed', plan.blessed === n);
      b.addEventListener('click', () => { pick.blessed = n; notice = ''; renderBag(); });
      return b;
    }));
  }

  $('craftParts').replaceChildren(...parts.map((p) => {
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
  const ok = plan.ok;
  const sample = { slot: part.slot, part: part.id, metal: metal.id, level: 0, ...(plan.blessed ? { bless: { metal: plan.blessed } } : {}) };
  const used = [plan.normal && `${metal.name} ${plan.normal}개`, plan.blessed && `${blessedName(metal.name, app.B)} ${plan.blessed}개`].filter(Boolean).join(' + ');
  $('craftPreview').textContent = notice || (ok
    ? `${used} 사용 → ${itemTitle(sample)} +0 · ${statText(sample)} · 등급 ${itemRank(sample).id}`
    : `${metal.name}이(가) ${plan.short}개 모자랍니다. 카드에서 모아 보세요.`);
  $('craftBtn').disabled = !ok;
  $('craftBtn').textContent = ok ? `${itemTitle(sample)} 만들기` : '만들기';
}

function renderMaterials() {
  const { C, state } = app;
  const grades = materialGrades(C);
  const owned = Object.keys(C.itemNames).flatMap((id) => [id, blessedId(id)]).filter((id) => countOf(state.bag, id) > 0); // 축복받은 재료는 바로 아랫줄에 따로
  $('matEmpty').hidden = owned.length > 0;
  $('matList').replaceChildren(...owned.map((fullId) => {
    const li = document.createElement('li');
    const blessed = isBlessedId(fullId), id = baseId(fullId);
    const label = blessed ? blessedName(C.itemNames[id], app.B) : C.itemNames[id];
    if (blessed) li.className = 'blessed';
    const g = C.grades.find((x) => x.id === grades[id]);
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = METAL_COLOR[id] || GRADE_COLOR[g.id];
    const name = document.createElement('span');
    name.className = 'mat-name';
    name.textContent = label;
    const grade = document.createElement('small');
    grade.textContent = g.name;
    grade.style.color = GRADE_COLOR[g.id];
    const qty = document.createElement('b');
    qty.textContent = num(countOf(state.bag, fullId));
    // 줄을 누르면 용도 설명(무엇에 쓰는지·쓰는 곳·나오는 곳)이 펼쳐진다
    const box = document.createElement('details');
    box.open = matOpen.has(fullId);
    box.addEventListener('toggle', () => { if (box.open) matOpen.add(fullId); else matOpen.delete(fullId); });
    const row = document.createElement('summary');
    row.append(materialIcon(id, label) || dot, name, grade, qty);
    const more = document.createElement('ul');
    more.className = 'grave-more';
    more.append(...usageLines(fullId).map((t) => { const x = document.createElement('li'); x.textContent = t; return x; }));
    box.append(row, more);
    li.dataset.mat = fullId;
    li.appendChild(box);
    return li;
  }));
}

export function renderBag() {
  renderItems();
  renderGraves();
  renderCraft();
  renderMaterials();
}

let crafting = false;
async function onCraft() {
  const { state } = app;
  if (crafting || !canCraft(state.bag, pick.metal, app.M)) return;
  crafting = true;
  try {
    // 모양 번호: 빛 색과 광륜 모양을 정한다(겉모습만). 검증 가능한 난수로 뽑아 기록에 남긴다.
    const item = craft(state, pick.metal, pick.part, app.M, app.Q, today(), await rollLook(), pick.blessed);
    pick.blessed = null;
    if (!shownItems(state, app.Q).some((it) => it.id === state.anvilId)) state.anvilId = item.id; // 모루가 비었거나 숨긴 장비가 올라 있으면 새 장비를 올린다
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
  for (const b of $('graveSort').children) b.addEventListener('click', () => { graveOrder = b.dataset.order; graveShown = GRAVE_PAGE; renderGraves(); });
  $('graveMore').addEventListener('click', () => { graveShown += GRAVE_PAGE; renderGraves(); });
  // 폐기 확인 창: "폐기"를 눌러야만 없어진다. 취소·닫기·창 바깥·Esc는 아무것도 바꾸지 않는다
  $('discardYes').addEventListener('click', onDiscard);
  $('discardNo').addEventListener('click', closeDiscard);
  $('discardClose').addEventListener('click', closeDiscard);
  $('discardSheet').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeDiscard(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDiscard(); });
}
