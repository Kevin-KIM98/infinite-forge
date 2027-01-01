// 카드 뽑기 화면. 등급·재료 확률은 data/cards.json과 src/logic/cards.js에서만 가져온다.
import { formatPpm } from '../logic/enhance.js';
import { itemChances } from '../logic/cards.js';
import { msUntilNextDay } from '../logic/daily.js';
import { drawOne, materialGrades } from '../logic/bag.js';
import { recordCard } from '../logic/stats.js';
import { cardContexts } from '../logic/record.js';
import { app, save, ensureToday, rollFor, logRolls } from './store.js';
import { IMG, loaded, METAL_COLOR, GRADE_COLOR } from './art.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG_MAX = 30;

let busy = false;
const recent = []; // 이번 접속에서 뽑은 카드(화면 표시용)

const gradeOf = (id) => app.C.grades.find((g) => g.id === id);
const qtyText = (card) => `${app.C.itemNames[card.item]} ×${card.qty}`;

function timeLeftText() {
  const min = Math.ceil(msUntilNextDay(Date.now()) / 60000);
  const h = Math.floor(min / 60);
  return h ? `${h}시간 ${min % 60}분` : `${min}분`;
}

function showFront(card) {
  const g = gradeOf(card.grade);
  const front = $('cardFront');
  front.style.setProperty('--grade', GRADE_COLOR[g.id]);
  $('cfGrade').textContent = g.name;
  const icon = $('cfIcon');
  icon.className = 'cf-icon ' + (METAL_COLOR[card.item] ? 'ingot' : card.item === 'stone' ? 'gemstone' : 'orb');
  icon.style.setProperty('--tone', METAL_COLOR[card.item] || (card.item === 'stone' ? '#7fd6e8' : GRADE_COLOR[g.id]));
  $('cfName').textContent = app.C.itemNames[card.item];
  $('cfQty').textContent = '×' + card.qty;
}

/** 카드 한 장: 난수 2개(등급용·재료용)를 뽑아 판정 함수에 넘긴다. */
async function drawCardNow() {
  const { nonce, rolls } = await rollFor(['cardGrade', 'cardItem']);
  const card = drawOne(app.state, app.C, rolls.cardGrade, rolls.cardItem);
  logRolls(nonce, rolls, ['cardGrade', 'cardItem'], cardContexts(card));
  recordCard(app.state.stats, app.C, card);
  recent.unshift(card);
  recent.length = Math.min(recent.length, LOG_MAX);
  return card;
}

async function onCardTap() {
  if (busy || !app.canRoll) return;
  busy = true;
  try {
    await ensureToday();
    if (app.state.cards.left <= 0) return;
    const el = $('card');
    if (el.classList.contains('flipped')) { el.classList.remove('flipped'); await wait(230); }
    const card = await drawCardNow();
    save();
    showFront(card);
    el.classList.add('flipped');
  } catch (err) {
    $('cardHint').textContent = '오류: ' + err.message;
  } finally {
    busy = false;
    app.refresh();
  }
}

async function onDrawAll() {
  if (busy || !app.canRoll) return;
  busy = true;
  try {
    await ensureToday();
    let last = null;
    while (app.state.cards.left > 0) last = await drawCardNow();
    save();
    if (last) { showFront(last); $('card').classList.add('flipped'); }
  } catch (err) {
    $('cardHint').textContent = '오류: ' + err.message;
  } finally {
    busy = false;
    app.refresh();
  }
}

export function renderCards() {
  const { C, state } = app;
  const left = state.cards.left;
  $('cardsLeft').textContent = left;
  $('cardsRule').textContent = `매일 자정(한국 시간)에 ${C.dailyCards}장 · 안 뽑은 카드는 ${C.dailyCards * C.maxStoredDays}장까지 쌓입니다 · 다음 충전까지 ${timeLeftText()}`;
  const badge = $('tabCards');
  badge.hidden = left <= 0;
  badge.textContent = left;

  const card = $('card');
  card.disabled = left <= 0 || busy || !app.canRoll;
  card.classList.toggle('has-img', loaded.cardBack);
  if (loaded.cardBack) card.style.setProperty('--back-img', `url("${IMG.cardBack}")`);
  $('drawAll').disabled = left <= 1 || busy || !app.canRoll;
  $('drawAll').textContent = left > 1 ? `남은 ${left}장 모두 뽑기` : '남은 카드 모두 뽑기';
  $('cardHint').textContent = left > 0
    ? '카드를 누르면 한 장 뽑습니다'
    : `오늘 카드를 다 뽑았습니다 · 다음 충전까지 ${timeLeftText()}`;

  $('drawLogPanel').hidden = recent.length === 0;
  const log = $('drawLog');
  log.replaceChildren(...recent.map((c) => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = GRADE_COLOR[c.grade];
    const grade = document.createElement('small');
    grade.textContent = gradeOf(c.grade).name;
    li.append(dot, qtyText(c), grade);
    return li;
  }));

  const kit = Object.entries(C.starterKit).map(([id, n]) => `${C.itemNames[id]} ${n}개`).join(', ');
  $('starterNote').textContent = state.starterGiven ? `시작 선물로 ${kit}를 받았습니다(첫 실행 때 한 번만).` : '';
}

/** 카드 확률표를 채운다(카드 화면과 기록 화면이 함께 쓴다). */
export function fillCardTables(gradeTable, itemTable) {
  const { C } = app;
  const row = (cells) => {
    const tr = document.createElement('tr');
    for (const c of cells) { const td = document.createElement('td'); td.append(c); tr.appendChild(td); }
    return tr;
  };
  const gradeName = (gid) => {
    const s = document.createElement('span');
    s.textContent = gradeOf(gid).name;
    s.style.color = GRADE_COLOR[gid];
    return s;
  };
  const gBody = gradeTable.querySelector('tbody');
  for (const g of C.grades) gBody.appendChild(row([gradeName(g.id), formatPpm(g.ppm)]));

  const grades = materialGrades(C);
  const iBody = itemTable.querySelector('tbody');
  for (const [key, ppm] of Object.entries(itemChances(C))) {
    const [id, qty] = key.split(' x');
    iBody.appendChild(row([C.itemNames[id] + (qty ? ` ${qty}개` : ''), gradeName(grades[id]), formatPpm(Math.round(ppm))]));
  }
}

export function initCards() {
  fillCardTables($('gradeTable'), $('itemTable'));
  $('card').addEventListener('click', onCardTap);
  $('drawAll').addEventListener('click', onDrawAll);
}
