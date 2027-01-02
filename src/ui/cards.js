// 카드 뽑기 화면. 등급·재료 확률은 data/cards.json과 src/logic/cards.js에서만 가져온다.
// 연출(기획서 5-1-1)은 겉모습일 뿐이다: 누르는 순간 판정하고 저장한 뒤에 보여 주며, 뒤집히기 전에는 어떤 카드든 똑같이 보인다.
// 이 파일의 Math.random은 불티가 튀는 방향·크기 같은 잔떨림에만 쓴다.
import { msUntilNextRefill, refillIndex } from '../logic/daily.js';
import { drawOne } from '../logic/bag.js';
import { recordCard } from '../logic/stats.js';
import { cardContexts, cardLabels } from '../logic/record.js';
import { blessedName } from '../logic/bless.js';
import { cardAurora, deckLayers } from '../logic/look.js';
import { app, save, ensureToday, rollFor, logRolls, settings } from './store.js';
import { IMG, loaded, METAL_COLOR, GRADE_COLOR, cardFrontUrl, hasItemIcon, itemIcon } from './art.js';
import { fillGradeTable, fillItemChanceTable, blessNoteText, refillWords } from './tables.js';
import { motionOff } from './fx.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG_MAX = 30;
const BLESS_COLOR = '#ffd76a';

let busy = false;
let playingAll = false, skipAll = false; // 모두 뽑기를 보여 주는 중 / 눌러서 건너뜀
let hidden = 0;   // 방금 뽑았지만 아직 화면에 보여 주지 않은 카드 수(목록에서 가린다)
let dealRun = 0;  // 카드 생성 연출의 번호(새 연출이나 뽑기가 시작되면 앞의 것은 그만둔다)
const recent = []; // 이번 접속에서 뽑은 카드(화면 표시용, 최근 것이 앞)

const gradeOf = (id) => app.C.grades.find((g) => g.id === id);
const nameOf = (card) => (card.blessed ? blessedName(app.C.itemNames[card.item], app.B) : app.C.itemNames[card.item]);
const qtyText = (card) => `${nameOf(card)} ×${card.qty}`;
const K = () => app.F.card;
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
  let icon;
  if (hasItemIcon(card.item) && loaded.items) { // 강화 아이템 6종은 그림 아이콘
    icon = itemIcon(card.item, app.C.itemNames[card.item]);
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
  const el = $('card'), k = K(), off = fxOff();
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
  if (!off) await wait(k.flipMs * 0.45);
  burst(card);
  if (!off) await wait(k.flipMs * 0.55 + (cardAurora(card, k) ? k.specialHoldMs : 0));
}

/** 모두 뽑기에서 한 장 넘기기: 앞면인 채로 빠르게 바뀐다. 특수 카드에서만 잠깐 멈춘다 */
async function presentQuick(card) {
  const el = $('card'), inner = el.querySelector('.card-inner'), k = K(), off = fxOff(), special = !!cardAurora(card, k);
  if (!el.classList.contains('flipped')) {
    showFront(card);
    el.classList.add('flipped');
    if (!off) await wait(k.flipMs * 0.5);
  } else {
    if (!off) await play(inner, [{ transform: 'rotateY(180deg) translateX(0)', opacity: 1 }, { transform: 'rotateY(180deg) translateX(-45%)', opacity: 0 }], { duration: k.all.swapMs / 2, easing: 'ease-in' });
    showFront(card);
    if (!off) play(inner, [{ transform: 'rotateY(180deg) translateX(45%)', opacity: 0 }, { transform: 'rotateY(180deg) translateX(0)', opacity: 1 }], { duration: k.all.swapMs / 2, easing: 'ease-out' });
  }
  burst(card, !special);
  await wait(off ? (special ? k.all.stepMs : k.all.stepMs / 2) : special ? k.all.specialHoldMs : k.all.stepMs);
}

const stopDeal = () => { dealRun++; $('cardWrap').classList.remove('dealt'); };

/** 카드 생성: 충전된 카드가 더미 위로 차례로 내려앉고 남은 장수가 올라간다 */
function playDeal(gained) {
  const run = ++dealRun, k = K().deal, left = app.state.cards.left, wrap = $('cardWrap');
  if (fxOff() || gained <= 0) return;
  const n = Math.min(gained, k.maxCards), total = (n - 1) * k.everyMs + k.ms;
  for (let i = 0; i < n; i++) {
    const g = document.createElement('span');
    g.className = 'card-ghost';
    wrap.appendChild(g);
    play(g, [{ transform: 'translateY(-85%) rotate(-7deg) scale(1.12)', opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1, offset: 0.85 }, { transform: 'none', opacity: 0 }],
      { duration: k.ms, delay: i * k.everyMs, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'backwards' }).then(() => g.remove());
  }
  wrap.classList.add('dealt');
  setTimeout(() => { if (run === dealRun) { wrap.classList.remove('dealt'); renderCount(); } }, total + 80);
  const t0 = performance.now(), from = Math.max(0, left - gained), num = $('cardsLeft');
  const step = (now) => { // 남은 장수가 올라가는 숫자
    if (run !== dealRun) return;
    const t = Math.min(1, (now - t0) / total);
    num.textContent = Math.round(from + (app.state.cards.left - from) * t);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** 카드 한 장: 난수 3개(등급용·재료용·축복용)를 뽑아 판정 함수에 넘긴다. 축복용 숫자는 축복 대상 재료가 나왔을 때만 쓰이고 기록된다. */
async function drawCardNow() {
  const { nonce, rolls } = await rollFor(['cardGrade', 'cardItem', 'cardBless']);
  const card = drawOne(app.state, app.C, rolls.cardGrade, rolls.cardItem, app.B, rolls.cardBless);
  logRolls(nonce, rolls, cardLabels(card, app.B), cardContexts(card, app.B));
  recordCard(app.state.stats, app.C, card, app.B);
  recent.unshift(card);
  recent.length = Math.min(recent.length, LOG_MAX);
  return card;
}

async function onCardTap() {
  if (playingAll) { skipAll = true; return; } // 모두 뽑기를 보는 중에 누르면 건너뛴다
  if (busy || !app.canRoll) return;
  busy = true;
  stopDeal();
  const el = $('card');
  el.classList.add('drawing');
  try {
    await ensureToday();
    if (app.state.cards.left <= 0) return;
    const card = await drawCardNow(); // 판정과 저장이 먼저, 연출은 그다음
    hidden = 1;
    save();
    renderCount();
    await present(card);
  } catch (err) {
    $('cardHint').textContent = '오류: ' + err.message;
  } finally {
    hidden = 0;
    busy = false;
    el.classList.remove('drawing');
    app.refresh();
  }
}

async function onDrawAll() {
  if (busy || !app.canRoll) return;
  busy = true;
  stopDeal();
  const el = $('card');
  el.classList.add('drawing');
  try {
    await ensureToday();
    const cards = [];
    while (app.state.cards.left > 0) cards.push(await drawCardNow()); // 전부 판정하고 저장한 뒤에 보여 준다
    save();
    if (!cards.length) return;
    hidden = cards.length;
    playingAll = true; skipAll = false;
    renderCards();
    await resetToBack();
    for (const c of cards) {
      if (skipAll) break;
      await presentQuick(c);
      hidden -= 1;
      renderLog();
    }
    if (skipAll || hidden > 0) { hidden = 0; showFront(cards[cards.length - 1]); el.classList.add('flipped'); setAurora(cards[cards.length - 1]); }
  } catch (err) {
    $('cardHint').textContent = '오류: ' + err.message;
  } finally {
    hidden = 0;
    playingAll = false;
    busy = false;
    el.classList.remove('drawing');
    app.refresh();
  }
}

function renderCount(keepNumber = false) {
  const left = app.state.cards.left;
  if (!keepNumber) $('cardsLeft').textContent = left;
  const badge = $('tabCards');
  badge.hidden = left <= 0;
  badge.textContent = left;
  const layers = deckLayers(left, K());
  [...$('cardDeck').children].forEach((d, i) => { d.hidden = i >= layers; });
}

function renderLog() {
  const shown = recent.slice(hidden);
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
  const { C, state } = app, left = state.cards.left, rw = refillWords(C);
  $('cardsTitle').textContent = rw.daily ? '오늘의 카드' : '카드 뽑기';
  $('cardsRule').textContent = `${rw.when} ${C.dailyCards}장${rw.daily ? '' : '(테스트 설정)'} · 안 뽑은 카드는 ${C.dailyCards * C.maxStoredDays}장까지 쌓입니다 · 다음 충전까지 ${timeLeftText()}`;
  $('cardHint').textContent = playingAll ? '카드를 누르면 건너뜁니다' : left > 0
    ? '카드를 누르면 한 장 뽑습니다'
    : `${rw.daily ? '오늘 ' : ''}카드를 다 뽑았습니다 · 다음 충전까지 ${timeLeftText()}`;
}

export function renderCards() {
  const { C, state } = app;
  const left = state.cards.left;
  renderCount($('cardWrap').classList.contains('dealt')); // 장수가 올라가는 연출 중에는 숫자를 덮어쓰지 않는다
  renderTexts();

  const card = $('card'), wrap = $('cardWrap');
  card.disabled = !app.canRoll || (!playingAll && (left <= 0 || busy));
  wrap.classList.toggle('has-img', loaded.cardBack);
  if (loaded.cardBack) wrap.style.setProperty('--back-img', `url("${IMG.cardBack}")`);
  wrap.style.setProperty('--flip-ms', `${K().flipMs}ms`);
  wrap.classList.toggle('still', fxOff());
  $('drawAll').disabled = left <= 1 || busy || !app.canRoll;
  $('drawAll').textContent = left > 1 ? `남은 ${left}장 모두 뽑기` : '남은 카드 모두 뽑기';
  renderLog();

  const kit = Object.entries(C.starterKit).map(([id, n]) => `${C.itemNames[id]} ${n}개`).join(', ');
  $('starterNote').textContent = state.starterGiven ? `시작 선물로 ${kit}를 받았습니다(첫 실행 때 한 번만).` : '';

  // 카드 생성 연출: 충전된 카드가 있으면 카드 화면을 볼 때 한 번 보여 준다
  if (app.refilled > 0 && !$('screenCards').hidden && !busy) { const n = app.refilled; app.refilled = 0; playDeal(n); }
}

/** 시험 도구(?test=1): 등급별 연출 미리 보기. 판정도 저장도 하지 않는다 — 화면에만 보인다 */
async function onPreview(card) {
  if (busy) return;
  busy = true;
  stopDeal();
  $('card').classList.add('drawing');
  try { await present(card); } finally { busy = false; $('card').classList.remove('drawing'); $('cardHint').textContent = '미리 보기입니다(재료는 들어오지 않았습니다)'; }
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
  initPreviewTools();
  fillGradeTable($('gradeTable'));
  fillItemChanceTable($('itemTable'));
  $('blessNote').textContent = blessNoteText();
  $('card').addEventListener('click', onCardTap);
  $('drawAll').addEventListener('click', onDrawAll);
  // 다음 충전까지 남은 시간을 1초마다 고쳐 쓰고, 충전 시각이 되면 바로 충전한다(카드 화면을 보고 있을 때만)
  setInterval(async () => {
    if ($('screenCards').hidden || document.hidden) return;
    if (!busy && refillIndex(Date.now(), app.C) > (app.state.cards.day ?? -Infinity)) { await ensureToday(); app.refresh(); } else renderTexts();
  }, 1000);
}
