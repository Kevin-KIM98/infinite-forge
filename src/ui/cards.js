// 카드 화면(기획서 5-1-1). 등급·재료 확률은 data/cards.json과 src/logic/cards.js에서만 가져온다.
// 카드는 10장씩 펼쳐 놓고 연다: 결과는 펼쳐지는 순간 검증 가능한 난수로 정해 기록·저장하고(src/logic/table.js),
// 카드를 열 때 재료가 가방에 들어온다. 좋은 등급의 카드는 뒷면에서 아우라로 미리 보인다(등급만).
// 연출과 소리는 겉모습일 뿐이다: 여는 순간 저장한 뒤에 보여 주고 들려준다. 이 파일의 Math.random은 불티가 튀는 방향·크기 같은 잔떨림에만 쓴다.
import { msUntilNextRefill, refillIndex } from '../logic/daily.js';
import { tableOf, unopenedCount, waitingCount, dealCount, dealTable, openCard, openAll, validTable } from '../logic/table.js';
import { recordCard } from '../logic/stats.js';
import { cardContexts, cardLabels } from '../logic/record.js';
import { blessedName } from '../logic/bless.js';
import { cardAurora, cardHint, cardSound, bestCardSound } from '../logic/look.js';
import { app, save, ensureToday, rollFor, logRolls, settings, saveSettings } from './store.js';
import { IMG, loaded, METAL_COLOR, GRADE_COLOR, cardFrontUrl, materialIcon } from './art.js';
import { fillGradeTable, fillItemChanceTable, blessNoteText, refillWords } from './tables.js';
import { motionOff } from './fx.js';
import { unlockSound, sfxCardDeal, sfxCardFlip, sfxCardOpen, sfxCardPreview, sfxMute } from './sfx.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG_MAX = 30;
const BLESS_COLOR = '#ffd76a';

let dealing = false;      // 새 묶음을 펼치는 중(난수를 뽑고 저장하는 동안)
let zoomBusy = false;     // 크게 보기의 연출 중
let shownKey = '';        // 화면에 그려 둔 묶음(묶음 번호:장수). 달라지면 새로 그린다
let freshDeal = false;    // 방금 펼친 묶음이라 날아오는 연출을 보여 줄 차례
let dealError = '';       // 펼치다 난 오류(다시 시도는 단추로만 — 저절로 되풀이하지 않는다)
const opening = new Set(); // 뒤집히는 연출이 진행 중인 자리
const recent = []; // 이번 접속에서 연 카드(화면 표시용, 최근 것이 앞)

const gradeOf = (id) => app.C.grades.find((g) => g.id === id);
const nameOf = (card) => (card.blessed ? blessedName(app.C.itemNames[card.item], app.B) : app.C.itemNames[card.item]);
const qtyText = (card) => `${nameOf(card)} ×${card.qty}`;
const K = () => app.F.card;
const T = () => app.F.card.table;
const fxOff = () => settings.lessFx || motionOff();
const rnd = (a, b) => a + Math.random() * (b - a);
/** 움직임 하나를 끝까지 기다린다(브라우저가 못 하면 그냥 지나간다) */
const play = (el, frames, opts) => { try { return el.animate(frames, opts).finished.catch(() => {}); } catch { return Promise.resolve(); } };

function timeLeftText() {
  const sec = Math.max(0, Math.ceil(msUntilNextRefill(Date.now(), app.C) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h) return `${h}시간 ${m}분`;
  return sec >= 600 && refillWords(app.C).daily ? `${Math.ceil(sec / 60)}분` : m ? `${m}분 ${sec % 60}초` : `${sec}초`;
}

function showFront(card) {
  const g = gradeOf(card.grade);
  const front = $('cardFront');
  front.style.setProperty('--grade', GRADE_COLOR[g.id]);
  front.dataset.grade = g.id;
  front.classList.toggle('blessed', !!card.blessed); // 축복받은 재료는 금빛으로(기획서 5-9)
  const hasImg = !!loaded.cardFront[g.id]; // 등급별 실사 그림. 없으면 도형 카드 그대로
  front.classList.toggle('has-img', hasImg);
  front.style.setProperty('--front-img', hasImg ? `url("${cardFrontUrl(g.id)}")` : 'none');
  $('cfGrade').textContent = g.name;
  const old = $('cfIcon');
  let icon = materialIcon(card.item, app.C.itemNames[card.item]); // 재료 그림 아이콘. 없으면 색 도형
  if (icon) {
    icon.classList.add('cf-icon', 'photo');
  } else {
    icon = document.createElement('span');
    icon.className = 'cf-icon ' + (METAL_COLOR[card.item] ? 'ingot' : card.item === 'stone' ? 'gemstone' : 'orb');
    icon.style.setProperty('--tone', METAL_COLOR[card.item] || (card.item === 'stone' ? '#7fd6e8' : GRADE_COLOR[g.id]));
  }
  icon.id = 'cfIcon';
  icon.setAttribute('aria-hidden', 'true');
  old.replaceWith(icon);
  const name = nameOf(card);
  $('cfName').textContent = name;
  $('cfName').classList.toggle('long', name.length > 7);
  $('cfQty').textContent = '×' + card.qty;
}

// ───────────── 연출 ─────────────

/** 오로라를 켠다(특수 카드). 띠 수와 색은 src/logic/look.js의 cardAurora가 데이터에서 정한다 */
function setAurora(card) {
  const box = $('cardAurora'), A = K().aurora, au = card ? cardAurora(card, K()) : null;
  $('cardWrap').classList.toggle('special', !!au);
  if (!au) { box.classList.remove('on'); box.dataset.kinds = ''; return; }
  box.dataset.kinds = au.kinds.join(' ');
  box.style.setProperty('--aurora-a', A.alpha);
  box.replaceChildren(...Array.from({ length: au.bands }, (_, i) => {
    const b = document.createElement('i'), t = au.bands > 1 ? i / (au.bands - 1) : 0.5;
    b.style.setProperty('--c', au.colors[i % au.colors.length]);
    b.style.setProperty('--c2', au.colors[(i + 1) % au.colors.length]);
    b.style.left = `${-18 + t * 86}%`;
    b.style.height = `${96 + ((i * 37) % 30)}%`;
    b.style.filter = `blur(${A.blurPx}px)`;
    b.style.animationDuration = `${(A.swaySec[0] + ((i * 0.37) % 1) * (A.swaySec[1] - A.swaySec[0])).toFixed(2)}s`;
    b.style.animationDelay = `${(-i * 0.83).toFixed(2)}s`;
    return b;
  }));
  box.classList.add('on');
}

/** 뒤집히는 순간의 빛과 불티. 색은 등급 색(축복받은 재료는 금빛) */
function burst(card, small = false) {
  const k = K(), au = cardAurora(card, k), color = card.blessed ? BLESS_COLOR : GRADE_COLOR[card.grade];
  setAurora(card);
  if (fxOff()) return;
  const flash = $('cardFlash');
  flash.style.setProperty('--c', color);
  play(flash, [{ opacity: small ? 0.55 : 0.95, transform: 'scale(0.55)' }, { opacity: 0, transform: `scale(${au ? 2.1 : 1.6})` }], { duration: k.flashMs * (au ? 1.35 : 1) * (small ? 0.7 : 1), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
  const box = $('cardFxBox'), w = $('cardWrap').clientWidth / 100, n = Math.round((au ? k.sparks.special : k.sparks.normal) * (small ? 0.5 : 1));
  for (let i = 0; i < n; i++) {
    const sp = document.createElement('i'), ang = (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), far = rnd(k.sparks.spreadPct[0], k.sparks.spreadPct[1]);
    sp.style.setProperty('--c', au && i % 3 === 0 ? '#ffffff' : color);
    sp.style.width = sp.style.height = `${rnd(3, au ? 8 : 6).toFixed(1)}px`;
    box.appendChild(sp);
    play(sp, [{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${(Math.cos(ang) * far * w).toFixed(1)}px), calc(-50% + ${(Math.sin(ang) * far * 1.2 * w).toFixed(1)}px)) scale(0.2)`, opacity: 0 }],
      { duration: rnd(k.sparks.ms[0], k.sparks.ms[1]), easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }).then(() => sp.remove());
  }
}

/** 보이던 앞면을 치우고 뒷면으로 돌려놓는다. 연출이 켜져 있으면 뽑은 카드가 옆으로 빠지고 더미에서 새 카드가 올라온다 */
async function resetToBack() {
  const el = $('card'), inner = el.querySelector('.card-inner'), k = K();
  setAurora(null);
  if (!el.classList.contains('flipped')) return;
  if (!fxOff()) await play(inner, [{ transform: 'rotateY(180deg) translateX(0)', opacity: 1 }, { transform: 'rotateY(180deg) translateX(-70%) rotate(9deg)', opacity: 0 }], { duration: k.discardMs, easing: 'ease-in' });
  el.classList.add('no-tr');
  el.classList.remove('flipped');
  void inner.offsetWidth; // 돌려놓기를 바로 적용한다(뒤집히는 움직임 없이)
  el.classList.remove('no-tr');
  if (!fxOff()) await play(inner, [{ transform: 'translate(2%, 5%) scale(0.95)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: k.riseMs, easing: 'ease-out' });
}

/** 한 장 뽑기의 연출: (앞 카드 치우기 →) 떨리며 빛이 모임 → 뒤집히며 빛이 터짐 → 특수 카드면 오로라 */
async function present(card) {
  const el = $('card'), k = K(), off = fxOff(), snd = cardSound(card, app.F.sound.card);
  await resetToBack();
  showFront(card);
  if (!off) {
    const flash = $('cardFlash'), d = k.shakeDeg, lift = `translateY(-${k.liftPct}%)`;
    flash.style.setProperty('--c', '#fff1d0'); // 모이는 빛은 어떤 카드든 같은 색이다
    play(flash, [{ opacity: 0, transform: 'scale(0.7)' }, { opacity: 0.5, transform: 'scale(1.05)' }, { opacity: 0.1, transform: 'scale(0.9)' }], { duration: k.chargeMs, easing: 'ease-in' });
    await play(el, [
      { transform: 'none' }, { transform: `${lift} rotate(-${d}deg)` }, { transform: `${lift} rotate(${d}deg)` }, { transform: `${lift} rotate(-${d}deg)` },
      { transform: `${lift} rotate(${d}deg)` }, { transform: `${lift} rotate(-${d * 0.6}deg)` }, { transform: `${lift} scale(1.05)` },
    ], { duration: k.chargeMs, easing: 'ease-in-out' });
    play(el, [{ transform: `${lift} scale(1.05)` }, { transform: 'scale(1.09)', offset: 0.5 }, { transform: 'none' }], { duration: k.flipMs, easing: 'ease-out' });
  }
  el.classList.add('flipped');
  if (!off) { sfxCardFlip(snd.flipGain); await wait(k.flipMs * 0.45); }
  sfxCardOpen(snd, settings.lessFx);
  burst(card);
  if (!off) await wait(k.flipMs * 0.55 + (cardAurora(card, k) ? k.specialHoldMs : 0));
}

// ───────────── 크게 보기 ─────────────

function openZoom() {
  const wrap = $('cardWrap');
  wrap.classList.toggle('has-img', loaded.cardBack);
  if (loaded.cardBack) wrap.style.setProperty('--back-img', `url("${IMG.cardBack}")`);
  wrap.style.setProperty('--flip-ms', `${K().flipMs}ms`);
  wrap.classList.toggle('still', fxOff());
  $('cardZoom').hidden = false;
}

function closeZoom() {
  if (zoomBusy) return;
  $('cardZoom').hidden = true;
  setAurora(null);
}

/** 연 카드를 큰 카드로 보여 준다(앞면 그대로, 가벼운 빛) */
function zoomCard(card) {
  if (zoomBusy) return;
  openZoom();
  const el = $('card');
  el.classList.add('no-tr');
  showFront(card);
  el.classList.add('flipped');
  void el.offsetWidth;
  el.classList.remove('no-tr');
  $('zoomNote').textContent = '아무 곳이나 누르면 닫힙니다';
  burst(card, true);
  $('card').focus({ preventScroll: true });
}

// ───────────── 펼쳐 놓은 카드 ─────────────

const cellOf = (i) => $('cardTable').children[i];
const labelOf = (card, i) => (card.open ? `${gradeOf(card.grade).name} ${qtyText(card)} · 크게 보기`
  : `${i + 1}번째 카드 열기` + (cardHint(card, K()) ? ` · ${gradeOf(card.grade).name} 등급의 빛` : ''));

/** 작은 카드의 앞면을 채운다(등급 그림 + 재료 아이콘 + 개수). 이름은 카드 아래에 적는다 */
function fillFront(cell, card) {
  const g = gradeOf(card.grade), front = cell.querySelector('.tc-front');
  const hasImg = !!loaded.cardFront[g.id];
  front.dataset.grade = g.id;
  front.style.setProperty('--grade', GRADE_COLOR[g.id]);
  front.classList.toggle('has-img', hasImg);
  front.style.setProperty('--front-img', hasImg ? `url("${cardFrontUrl(g.id)}")` : 'none');
  front.classList.toggle('blessed', !!card.blessed);
  let icon = materialIcon(card.item, app.C.itemNames[card.item]);
  if (icon) icon.classList.add('tc-icon', 'photo');
  else {
    icon = document.createElement('span');
    icon.className = 'tc-icon ' + (METAL_COLOR[card.item] ? 'ingot' : card.item === 'stone' ? 'gemstone' : 'orb');
    icon.style.setProperty('--tone', METAL_COLOR[card.item] || (card.item === 'stone' ? '#7fd6e8' : GRADE_COLOR[g.id]));
  }
  const qty = document.createElement('b');
  qty.className = 'tc-qty';
  qty.textContent = '×' + card.qty;
  front.replaceChildren(icon, qty);
  const name = cell.querySelector('.tc-name');
  name.textContent = (card.blessed ? '✦' : '') + app.C.itemNames[card.item];
  name.style.color = card.blessed ? BLESS_COLOR : GRADE_COLOR[g.id];
  cell.classList.toggle('special', !!cardAurora(card, K()));
  if (cardAurora(card, K())) cell.style.setProperty('--glow', card.blessed && !K().special.grades.includes(card.grade) ? BLESS_COLOR : GRADE_COLOR[g.id]);
}

/** 한 자리의 모습을 상태에 맞춘다: 뒷면(좋은 등급이면 아우라) 또는 앞면 */
function syncCell(cell, card, i) {
  const btn = cell.querySelector('.tc'), hint = cardHint(card, K());
  btn.setAttribute('aria-label', labelOf(card, i));
  cell.classList.toggle('hint', !!hint);
  cell.dataset.hint = hint ? hint.grade : '';
  if (hint) hint.colors.slice(0, 3).forEach((c, n) => cell.style.setProperty(`--c${n + 1}`, c));
  if (card.open && !cell.classList.contains('open')) { fillFront(cell, card); cell.classList.add('open'); }
}

function buildCell(card, i) {
  const cell = document.createElement('div');
  cell.className = 'tc-cell';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tc';
  btn.dataset.i = i;
  const hint = document.createElement('span');
  hint.className = 'tc-hint';
  hint.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('span');
  inner.className = 'tc-inner';
  const back = document.createElement('span'), front = document.createElement('span');
  back.className = 'tc-face tc-back';
  front.className = 'tc-face tc-front';
  inner.append(back, front);
  btn.append(hint, inner);
  btn.addEventListener('click', () => onCellTap(i));
  const name = document.createElement('small');
  name.className = 'tc-name';
  cell.append(btn, name);
  cell.classList.add('no-tr'); // 처음 그릴 때는 뒤집히는 움직임 없이
  syncCell(cell, card, i);
  return cell;
}

/** 새 묶음이 날아와 자리에 놓이는 연출. 좋은 등급의 아우라는 놓인 뒤에 켜진다 */
function playDealIn() {
  const box = $('cardTable'), t = T(), r0 = box.getBoundingClientRect();
  [...box.children].forEach((cell, i) => {
    const r = cell.getBoundingClientRect();
    const dx = r0.left + r0.width / 2 - (r.left + r.width / 2), dy = r0.top - r.height * 0.9 - r.top;
    play(cell.querySelector('.tc-inner'), [{ transform: `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px) rotate(${i % 2 ? 9 : -9}deg) scale(0.8)`, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }],
      { duration: t.dealMs, delay: i * t.dealEveryMs, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'backwards' });
    play(cell.querySelector('.tc-hint'), [{ opacity: 0 }, { opacity: 0 }], { duration: t.dealMs + i * t.dealEveryMs }); // 놓일 때까지 아우라를 가린다
  });
}

function renderTable() {
  const box = $('cardTable'), { cards } = app.state, table = tableOf(cards);
  box.style.setProperty('--cols', T().cols);
  box.style.setProperty('--flip-ms', `${K().flipMs}ms`);
  box.style.setProperty('--hint-spin', `${T().hintSpinSec}s`);
  box.classList.toggle('has-img', loaded.cardBack);
  if (loaded.cardBack) box.style.setProperty('--back-img', `url("${IMG.cardBack}")`);
  box.classList.toggle('still', fxOff());
  const key = `${cards.dealNo || 0}:${table.length}`;
  if (!table.length) { // 펼쳐 놓은 카드가 없다: 빈 자리를 보여 준다
    shownKey = key;
    opening.clear();
    if (box.querySelectorAll('.tc-empty').length !== T().size) box.replaceChildren(...Array.from({ length: T().size }, () => {
      const e = document.createElement('div'), slot = document.createElement('span'), pad = document.createElement('small');
      e.className = 'tc-cell tc-empty';
      pad.className = 'tc-name';
      e.append(slot, pad);
      return e;
    }));
    return;
  }
  if (key !== shownKey || box.children.length !== table.length || box.querySelector('.tc-empty')) {
    shownKey = key;
    opening.clear();
    box.replaceChildren(...table.map(buildCell));
    void box.offsetWidth;
    for (const c of box.children) c.classList.remove('no-tr');
    if (freshDeal && !fxOff() && !$('screenCards').hidden) {
      playDealIn();
      const t = T(), hints = table.map((c, i) => ({ i, hint: cardHint(c, K()) })).filter((h) => h.hint).map((h) => ({ i: h.i, grade: h.hint.grade }));
      sfxCardDeal(table.length, t.dealEveryMs / 1000, (t.dealMs * app.F.sound.card.deal.landAt) / 1000, hints); // 놓이는 때에 맞춘 소리
    }
    freshDeal = false;
    return;
  }
  table.forEach((card, i) => { if (!opening.has(i)) syncCell(cellOf(i), card, i); else cellOf(i).querySelector('.tc').setAttribute('aria-label', labelOf(card, i)); });
  for (const cell of box.children) if (cell.classList.contains('open')) { const i = +cell.querySelector('.tc').dataset.i; if (!opening.has(i)) fillFront(cell, table[i]); } // 그림이 늦게 불러와졌을 때 앞면을 다시 채운다
}

/** 작은 카드가 뒤집히는 순간의 빛과 불티(카드 자리에서 터진다) */
function burstAt(cell, card) {
  if (fxOff()) return;
  const k = K(), fx = $('tableFx'), special = !!cardAurora(card, k), color = card.blessed ? BLESS_COLOR : GRADE_COLOR[card.grade];
  const r = cell.querySelector('.tc').getBoundingClientRect(), r0 = fx.getBoundingClientRect();
  const x = r.left + r.width / 2 - r0.left, y = r.top + r.height / 2 - r0.top, w = r.width / 100;
  const flash = document.createElement('i');
  flash.className = 'tf-flash';
  flash.style.cssText = `left:${x}px;top:${y}px;width:${r.width * 2.2}px;height:${r.width * 2.2}px;--c:${color}`;
  fx.appendChild(flash);
  play(flash, [{ opacity: 0.9, transform: 'translate(-50%, -50%) scale(0.4)' }, { opacity: 0, transform: `translate(-50%, -50%) scale(${special ? 1.5 : 1})` }], { duration: k.flashMs * (special ? 1.3 : 0.8), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }).then(() => flash.remove());
  const n = Math.round((special ? k.sparks.special : k.sparks.normal) * 0.6);
  for (let s = 0; s < n; s++) {
    const sp = document.createElement('i'), ang = (s / n) * Math.PI * 2 + rnd(-0.3, 0.3), far = rnd(k.sparks.spreadPct[0], k.sparks.spreadPct[1]) * (special ? 1.15 : 0.85);
    sp.className = 'tf-spark';
    sp.style.cssText = `left:${x}px;top:${y}px;width:${rnd(2.5, special ? 6 : 4.5).toFixed(1)}px;--c:${special && s % 3 === 0 ? '#ffffff' : color}`;
    fx.appendChild(sp);
    play(sp, [{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${(Math.cos(ang) * far * w).toFixed(1)}px), calc(-50% + ${(Math.sin(ang) * far * 1.2 * w).toFixed(1)}px)) scale(0.2)`, opacity: 0 }],
      { duration: rnd(k.sparks.ms[0], k.sparks.ms[1]) * 0.8, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }).then(() => sp.remove());
  }
}

/** 한 자리가 열리는 연출: 살짝 떠올랐다가 뒤집히며 빛이 터진다. 저장은 이미 끝난 뒤다 */
async function playOpen(i, card, delay = 0, wave = false) {
  const cell = cellOf(i);
  if (!cell) return;
  opening.add(i);
  try {
    const off = fxOff(), k = K(), btn = cell.querySelector('.tc'), snd = cardSound(card, app.F.sound.card, wave);
    if (!off && delay) await wait(delay);
    fillFront(cell, card);
    cell.classList.remove('hint');
    if (!off) await play(btn, [{ transform: 'none' }, { transform: 'translateY(-7%) scale(1.07)' }], { duration: T().liftMs, easing: 'ease-out' });
    if (!off) { sfxCardFlip(snd.flipGain); play(btn, [{ transform: 'translateY(-7%) scale(1.07)' }, { transform: 'scale(1.1)', offset: 0.5 }, { transform: 'none' }], { duration: k.flipMs, easing: 'ease-out' }); }
    if (off) cell.classList.add('no-tr');
    cell.classList.add('open');
    if (!off) { await wait(k.flipMs * 0.45); sfxCardOpen(snd); burstAt(cell, card); await wait(k.flipMs * 0.55); }
    cell.classList.remove('no-tr');
  } finally {
    opening.delete(i);
    const now = tableOf(app.state.cards)[i];
    if (now && cellOf(i) === cell) syncCell(cell, now, i);
  }
}

const remember = (card) => { recent.unshift(card); recent.length = Math.min(recent.length, LOG_MAX); };

/** 카드 자리를 누름: 안 연 카드면 연다(재료를 넣고 저장한 뒤 연출), 연 카드면 크게 보여 준다 */
function onCellTap(i) {
  const before = tableOf(app.state.cards)[i];
  if (!before) return;
  if (before.open) { if (!opening.has(i)) zoomCard(before); return; }
  const card = openCard(app.state, i);
  if (!card) return;
  save(); // 저장이 먼저, 연출은 그다음
  remember(card);
  opening.add(i);
  app.refresh();
  if (fxOff()) sfxCardOpen(cardSound(card, app.F.sound.card), settings.lessFx); // 움직임 없이 바로 열릴 때도 소리는 난다
  playOpen(i, card).then(() => renderCards());
}

/** 새 묶음을 펼친다: 카드마다 난수 3개(등급용·재료용·축복용)를 뽑아 자리 순서대로 결과를 정하고 기록·저장한다 */
async function deal() {
  if (dealing || !app.canRoll) return;
  dealing = true;
  dealError = '';
  try {
    await ensureToday();
    const { state, C, B } = app, n = dealCount(state.cards, T().size);
    if (n <= 0) return;
    const drawn = [];
    for (let i = 0; i < n; i++) drawn.push(await rollFor(['cardGrade', 'cardItem', 'cardBless']));
    const table = dealTable(state, C, drawn.map((d) => ({ grade: d.rolls.cardGrade, item: d.rolls.cardItem, bless: d.rolls.cardBless })), B, T().size);
    table.forEach((card, i) => { // 축복용 숫자는 축복 대상 재료가 나왔을 때만 쓰이고 기록된다
      logRolls(drawn[i].nonce, drawn[i].rolls, cardLabels(card, B), cardContexts(card, B));
      recordCard(state.stats, C, card, B);
    });
    save();
    freshDeal = true;
  } catch (err) {
    dealError = '오류: ' + err.message;
  } finally {
    dealing = false;
    app.refresh();
  }
}

/** 아래 단추: 펼쳐 놓은 카드가 남아 있으면 모두 열고, 다 열었으면 다음 묶음을 펼친다 */
function onMainButton() {
  const { cards } = app.state;
  if (unopenedCount(cards) > 0) {
    const table = tableOf(cards), idx = openAll(app.state);
    if (!idx.length) return;
    save();
    for (const i of idx) { remember(table[i]); opening.add(i); }
    app.refresh();
    if (fxOff()) sfxCardOpen(bestCardSound(idx.map((i) => table[i]), app.C.grades.map((g) => g.id)), settings.lessFx); // 한꺼번에 열리면 가장 좋은 등급의 소리 한 번만
    Promise.all(idx.map((i, n) => playOpen(i, table[i], n * T().waveMs, idx.length > 1))).then(() => renderCards());
  } else deal();
}

function renderCount(keepNumber = false) {
  const left = app.state.cards.left;
  if (!keepNumber) $('cardsLeft').textContent = left;
  const badge = $('tabCards');
  badge.hidden = left <= 0;
  badge.textContent = left;
}

let countRun = 0;
/** 카드가 충전되면 남은 장수가 올라가는 숫자를 잠깐 보여 준다 */
function playCountUp(gained) {
  const run = ++countRun, num = $('cardsLeft'), to = app.state.cards.left, from = Math.max(0, to - gained), t0 = performance.now();
  if (fxOff() || gained <= 0) return;
  const step = (now) => {
    if (run !== countRun) return;
    const t = Math.min(1, (now - t0) / 600);
    num.textContent = Math.round(from + (app.state.cards.left - from) * t);
    if (t < 1) requestAnimationFrame(step); else num.classList.remove('counting');
  };
  num.classList.add('counting');
  requestAnimationFrame(step);
}

function renderLog() {
  const shown = recent;
  $('drawLogPanel').hidden = shown.length === 0;
  $('drawLog').replaceChildren(...shown.map((c) => {
    const li = document.createElement('li');
    if (c.blessed) li.className = 'blessed';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = GRADE_COLOR[c.grade];
    const grade = document.createElement('small');
    grade.textContent = gradeOf(c.grade).name;
    li.append(dot, qtyText(c), grade);
    return li;
  }));
}

function renderTexts() {
  const { C, state } = app, { cards } = state, rw = refillWords(C);
  const un = unopenedCount(cards), waitN = waitingCount(cards), hintNames = T().hintGrades.map((id) => gradeOf(id)).filter(Boolean).map((g) => g.name).join('·');
  $('cardsTitle').textContent = rw.daily ? '오늘의 카드' : '카드 뽑기';
  $('cardsRule').textContent = `${rw.when} ${C.dailyCards}장${rw.daily ? '' : '(테스트 설정)'} · 안 연 카드는 ${C.dailyCards * C.maxStoredDays}장까지 쌓입니다 · 다음 충전까지 ${timeLeftText()}`;
  $('cardHint').textContent = dealError ? dealError : !app.canRoll ? '이 주소에서는 카드를 펼칠 수 없습니다(https 또는 localhost에서 열어 주세요)'
    : un > 0 ? `카드를 눌러 여세요${hintNames ? ` · 빛나는 카드는 ${hintNames} 등급` : ''}${waitN > 0 ? ` · 안 펼친 카드 ${waitN}장` : ''}`
      : cards.left > 0 ? (dealing ? '카드를 펼치는 중…' : `안 펼친 카드가 ${cards.left}장 있습니다`)
        : `${rw.daily ? '오늘 ' : ''}카드를 다 열었습니다 · 다음 충전까지 ${timeLeftText()}`;
}

export function renderCards() {
  const { C, state } = app, { cards } = state;
  renderCount($('cardsLeft').classList.contains('counting')); // 장수가 올라가는 연출 중에는 숫자를 덮어쓰지 않는다
  renderTable();
  renderTexts();

  const un = unopenedCount(cards), next = dealCount(cards, T().size), btn = $('drawAll');
  btn.textContent = un > 0 ? `모두 열기 (${un}장)` : next > 0 ? `다음 카드 ${next}장 펼치기` : '카드를 다 열었습니다';
  btn.disabled = !app.canRoll || dealing || (un === 0 && next === 0) || (un === 0 && opening.size > 0);
  renderLog();

  const kit = Object.entries(C.starterKit).map(([id, n]) => `${C.itemNames[id]} ${n}개`).join(', ');
  $('starterNote').textContent = state.starterGiven ? `시작 선물로 ${kit}를 받았습니다(첫 실행 때 한 번만).` : '';

  if ($('screenCards').hidden) return;
  if (app.refilled > 0) { const n = app.refilled; app.refilled = 0; playCountUp(n); }
  // 펼쳐 놓은 카드가 하나도 없으면(처음, 저장을 지운 뒤) 바로 펼친다. 다 연 묶음이 보이는 동안에는 단추를 눌러야 다음 묶음이 펼쳐진다
  if (app.canRoll && !dealing && !dealError && tableOf(cards).length === 0 && cards.left > 0) deal();
}

/** 시험 도구(?test=1): 등급별 큰 카드 연출 미리 보기. 판정도 저장도 하지 않는다 — 화면에만 보인다 */
async function onPreview(card) {
  if (zoomBusy) return;
  openZoom();
  zoomBusy = true;
  $('zoomNote').textContent = '미리 보기입니다(재료는 들어오지 않았습니다)';
  try { await present(card); } finally { zoomBusy = false; }
}
function initPreviewTools() {
  $('cardTools').hidden = !app.testMode;
  if (!app.testMode) return;
  const sample = (g) => ({ grade: g.id, item: g.pool[0].item, qty: g.pool[0].qty, blessed: false });
  const list = app.C.grades.map((g) => [g.name, sample(g)]);
  list.push(['축복(일반)', { ...sample(app.C.grades[0]), blessed: true }], ['축복(전설)', { ...sample(app.C.grades.find((g) => g.id === 'legendary') || app.C.grades[0]), blessed: true }]);
  $('cardPreview').replaceChildren(...list.map(([label, card]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => onPreview(card));
    return b;
  }));
}

export function initCards() {
  if (!validTable(app.state.cards, app.C)) app.state.cards.table = []; // 카드 데이터에 없는 재료가 적힌 저장이면 펼친 카드를 비운다(남은 장수는 그대로)
  initPreviewTools();
  fillGradeTable($('gradeTable'));
  fillItemChanceTable($('itemTable'));
  $('blessNote').textContent = blessNoteText();
  $('drawAll').addEventListener('click', onMainButton);
  // 소리: 브라우저는 누른 뒤에만 소리를 허락한다. 카드 메뉴나 카드 화면을 누르는 순간 소리 장치를 준비해 둔다
  document.querySelector('.tabs [data-tab="cards"]')?.addEventListener('click', unlockSound);
  $('screenCards').addEventListener('click', unlockSound, true);
  const sw = $('soundOnCards'); // 대장간의 소리 스위치와 같은 설정이다
  sw.checked = settings.sound;
  sw.addEventListener('change', () => { settings.sound = sw.checked; saveSettings(); $('soundOn').checked = sw.checked; if (sw.checked) sfxCardPreview(); else sfxMute(); });
  $('cardZoom').addEventListener('click', closeZoom);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeZoom(); });
  // 다음 충전까지 남은 시간을 1초마다 고쳐 쓰고, 충전 시각이 되면 바로 충전한다(카드 화면을 보고 있을 때만)
  setInterval(async () => {
    if ($('screenCards').hidden || document.hidden) return;
    if (!dealing && refillIndex(Date.now(), app.C) > (app.state.cards.day ?? -Infinity)) { await ensureToday(); app.refresh(); } else renderTexts();
  }, 1000);
}
