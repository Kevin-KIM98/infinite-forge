// 대장간 화면. 확률·비용·능력치는 전부 src/logic 함수와 data/*.json에서 가져온다.
// 이 파일에는 확률 숫자를 적지 않는다(표시와 판정이 같은 함수를 쓰게 하기 위해).
import { PPM, baseProbs, formatPpm, formatRoll } from '../logic/enhance.js';
import { previewAttempt, attemptEnhance } from '../logic/attempt.js';
import { itemStat, metalOf } from '../logic/awaken.js';
import { newSeed, commitOf, fairRoll } from '../logic/fair.js';

const $ = (id) => document.getElementById(id);
const loadJson = async (name) => (await fetch(new URL('../../data/' + name, import.meta.url))).json();

// ── 이미지(Higgsfield로 만든 실사풍). 안 불러와지면 아래 도형 자리표시로 그린다. ──
const IMG = {
  bg: new URL('../../assets/img/bg_forge.webp', import.meta.url).href,
  hit: new URL('../../assets/img/scene_hammer.webp', import.meta.url).href,
  sword: new URL('../../assets/img/item_sword.webp', import.meta.url).href,
};
// 검 이미지는 1장이고, 금속 5종은 색조만 바꿔 구분한다(전용 이미지는 나중에).
const METAL_FILTER = {
  iron: 'brightness(0.78) contrast(1.05)',
  steel: 'brightness(1.08)',
  mithril: 'sepia(1) saturate(2.6) hue-rotate(140deg) brightness(1.05)',
  orichalcum: 'sepia(1) saturate(3) hue-rotate(-12deg) brightness(1.05)',
  adamantium: 'sepia(1) saturate(2.8) hue-rotate(215deg) brightness(1.02)',
};
const loaded = { sword: false };

// ── 자리표시(그림 대신 쓰는 색·이름). 확률이나 능력치가 아니다. ──
const METAL_COLOR = { iron: '#8a8f98', steel: '#c3ccd6', mithril: '#7fd6e8', orichalcum: '#e0a44a', adamantium: '#b98af2' };
const PART_NAME = { sword: '검' };
const OUTCOME = {
  success: { name: '성공', color: '#62cf8b' },
  stay: { name: '유지', color: '#9a9185' },
  down: { name: '하락', color: '#5aa2e0' },
  destroy: { name: '파괴', color: '#e5564c' },
};
const ORDER = ['success', 'stay', 'down', 'destroy'];
const SWORD_SVG = '<svg viewBox="0 0 40 140"><polygon class="blade" points="20,0 28,14 28,96 12,96 12,14"/>'
  + '<polygon class="edge" points="20,0 20,96 12,96 12,14"/><rect class="guard" x="2" y="96" width="36" height="8" rx="3"/>'
  + '<rect class="grip" x="16" y="104" width="8" height="26"/><circle class="guard" cx="20" cy="134" r="6"/></svg>';

// ── 시험용 값(임시). 카드·제작이 생기면 없어진다. ──
const TEST_START_STONES = 100;
const TEST_LEVELS = [0, 7, 12, 20, 30, 56, 100, 1000];

let E, M; // data/enhance.json, data/metals.json
const state = { item: null, bag: { stones: TEST_START_STONES }, nextId: 1, busy: false, lockUntil: 0 };
const fair = { serverSeed: '', clientSeed: '', commit: '', nonce: 0, log: [] };

function newItem(metalId) {
  return { id: state.nextId++, slot: 'weapon', part: 'sword', metal: metalId, level: 0 };
}

function fmtStat(x) {
  if (!Number.isFinite(x)) return '셀 수 없이 큼';
  if (x < 1000) return (Math.round(x * 10) / 10).toLocaleString('ko-KR');
  if (x < 1e15) return Math.round(x).toLocaleString('ko-KR');
  return x.toExponential(2);
}

function awakenSummary(item) {
  const n = (item.awakenings || []).length;
  if (!n) return '각성 없음';
  const parts = [...(item.specials || [])];
  if (item.ancient) parts.push('고대의 힘 ×' + item.ancient);
  if (item.transcend) parts.push('초월 ×' + item.transcend);
  if (item.mythicMark) parts.push('신화 각인');
  return `각성 ${n}회` + (parts.length ? ': ' + parts.join(', ') : '');
}

/** [성공][유지][하락][파괴] 막대를 그린다. 폭은 ppm 값 그대로. */
function drawBar(el, probs) {
  el.querySelectorAll('.seg').forEach((s) => s.remove());
  for (const key of ORDER) {
    const seg = document.createElement('span');
    seg.className = 'seg ' + key;
    seg.style.width = (probs[key] / PPM) * 100 + '%';
    el.appendChild(seg);
  }
}

function render() {
  const { item, bag } = state;
  $('stones').textContent = bag.stones.toLocaleString('ko-KR');
  const art = $('itemArt');
  const btn = $('enhance');

  if (!item) {
    art.className = 'item-art empty';
    art.textContent = '모루가 비어 있습니다';
    delete art.dataset.kind;
    $('itemName').textContent = '장비 없음';
    $('itemSub').textContent = '';
    $('level').textContent = '';
    for (const id of ['pSuccess', 'pStay', 'pDown', 'pDestroy', 'pSum', 'pAwaken']) $(id).textContent = '-';
    $('awakenMetal').textContent = '';
    drawBar($('probBar'), { success: 0, stay: 0, down: 0, destroy: 0 });
    btn.disabled = state.busy;
    btn.dataset.mode = 'new';
    $('enhanceMain').textContent = '새 철 검 받기';
    $('enhanceSub').textContent = '시험용 — 나중에는 직접 제작합니다';
    return;
  }

  const metal = metalOf(item, M);
  $('stage').style.setProperty('--metal', METAL_COLOR[metal.id] || '#8a8f98');
  const kind = item.part + (loaded.sword ? ':img' : ':shape');
  if (art.dataset.kind !== kind) {
    if (loaded.sword) {
      const img = document.createElement('img');
      img.src = IMG.sword;
      img.alt = '';
      art.replaceChildren(img);
    } else {
      art.innerHTML = SWORD_SVG;
    }
    art.dataset.kind = kind;
  }
  art.className = 'item-art' + (loaded.sword ? ' photo' : '');
  $('stage').style.setProperty('--metal-filter', METAL_FILTER[metal.id] || 'none');

  const name = $('itemName');
  name.textContent = `${metal.name} ${PART_NAME[item.part]} `;
  const lv = document.createElement('span');
  lv.className = 'lv';
  lv.textContent = '+' + item.level.toLocaleString('ko-KR');
  name.appendChild(lv);
  $('itemSub').textContent = `공격력 ${fmtStat(itemStat(item, M, E))} · ${awakenSummary(item)}`;

  // 화면에 보이는 확률 = 판정 함수가 쓰는 확률(같은 previewAttempt)
  const pv = previewAttempt(item, E, M, []);
  const p = pv.probs;
  $('level').textContent = '지금 +' + item.level.toLocaleString('ko-KR');
  const cell = { success: 'pSuccess', stay: 'pStay', down: 'pDown', destroy: 'pDestroy' };
  for (const key of ORDER) {
    $(cell[key]).textContent = formatPpm(p[key]);
    $(cell[key]).parentElement.classList.toggle('zero', p[key] === 0);
  }
  const sum = p.success + p.stay + p.down + p.destroy;
  $('pSum').textContent = formatPpm(sum);
  $('pSum').classList.toggle('bad', sum !== PPM);
  $('pAwaken').textContent = formatPpm(pv.awakenPpm);
  $('awakenMetal').textContent = `(${metal.name})`;
  drawBar($('probBar'), p);

  const enough = bag.stones >= pv.cost;
  btn.dataset.mode = 'enhance';
  btn.disabled = state.busy || !enough || !fair.commit;
  $('enhanceMain').textContent = enough ? '강화하기' : '강화석 부족';
  $('enhanceSub').textContent = enough
    ? `강화석 ${pv.cost.toLocaleString('ko-KR')}개 사용`
    : `${pv.cost.toLocaleString('ko-KR')}개 필요 — 아래 시험 도구에서 채우세요`;
}

function showResult(r) {
  const o = OUTCOME[r.outcome];
  let start = 0;
  for (const key of ORDER) { if (key === r.outcome) break; start += r.probs[key]; }
  const end = start + r.probs[r.outcome];
  const range = `${formatPpm(start).slice(0, -1)} ~ ${formatPpm(end).slice(0, -1)}`;
  const move = r.destroyed ? `+${r.levelBefore} 장비가 사라졌습니다` : `+${r.levelBefore} → +${r.levelAfter}`;

  const box = $('result');
  box.dataset.outcome = r.outcome;
  const text = $('resultText');
  text.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = o.name;
  text.append(strong, ` · ${move}`, document.createElement('br'),
    `나온 숫자 ${formatRoll(r.roll)} · ${o.name} 구간 ${range}`);

  const bar = $('resultBar');
  bar.hidden = false;
  drawBar(bar, r.probs);
  $('resultMark').style.left = ((r.roll + 0.5) / PPM) * 100 + '%';

  const aw = $('resultAwaken');
  aw.hidden = !r.awaken;
  if (r.awaken) {
    const type = M.awakenTypes.find((t) => t.id === r.awaken.type);
    aw.textContent = `각성! ${type.name}` + (r.awaken.detail ? ` → ${r.awaken.detail}` : '');
  }

  const stage = $('stage');
  stage.style.setProperty('--flash', r.awaken ? '#ffe9a8' : o.color);
  stage.classList.remove('flash', 'hit');
  void stage.offsetWidth; // 애니메이션 다시 시작
  stage.classList.add('flash', 'hit');
}

async function onEnhance() {
  if (state.busy || Date.now() < state.lockUntil) return;
  if (!state.item) { state.item = newItem(M.metals[0].id); render(); return; }
  state.busy = true;
  render();
  try {
    const nonce = fair.nonce++;
    const labels = ['enhance', 'awaken', 'awakenType', 'awakenPick'];
    const values = await Promise.all(labels.map((l) => fairRoll(fair.serverSeed, fair.clientSeed, nonce, l)));
    const rolls = Object.fromEntries(labels.map((l, i) => [l, values[i]]));
    const r = attemptEnhance(state.item, state.bag, E, M, [], rolls);
    for (const label of r.usedRolls) fair.log.push({ nonce, label, roll: rolls[label] });
    if (r.destroyed) { state.item = null; state.lockUntil = Date.now() + 800; }
    showResult(r);
    updateSeedLine();
  } catch (err) {
    $('resultText').textContent = '오류: ' + err.message;
  } finally {
    state.busy = false;
    render();
  }
}

function updateSeedLine() {
  $('seedLine').textContent = `난수 시드 해시(뽑기 전에 공개) ${fair.commit.slice(0, 16)}… · 이번 접속 시도 ${fair.nonce}회 · 검증 화면은 5단계에서 만듭니다`;
}

function buildTools() {
  const metals = $('metalChips');
  for (const m of M.metals) {
    const b = document.createElement('button');
    b.type = 'button';
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = METAL_COLOR[m.id];
    b.append(sw, m.name);
    b.addEventListener('click', () => { state.item = newItem(m.id); render(); });
    metals.appendChild(b);
  }
  const levels = $('levelChips');
  for (const lv of TEST_LEVELS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '+' + lv;
    b.addEventListener('click', () => {
      if (!state.item) state.item = newItem(M.metals[0].id);
      state.item.level = lv;
      render();
    });
    levels.appendChild(b);
  }
  for (const b of document.querySelectorAll('[data-stones]')) {
    b.addEventListener('click', () => { state.bag.stones += Number(b.dataset.stones); render(); });
  }
}

function buildTable() {
  const body = $('table').querySelector('tbody');
  for (const lv of [0, 3, 5, 7, 10, 12, 15, 20, 25, 30, 40, 50, 56, 100, 1000, 9999]) {
    const p = baseProbs(lv, E);
    const tr = document.createElement('tr');
    for (const v of ['+' + lv, formatPpm(p.success), formatPpm(p.stay), formatPpm(p.down), formatPpm(p.destroy)]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

/** 이미지를 미리 불러온다. 성공한 것만 화면에 쓴다(실패하면 도형 그대로). */
function loadImages() {
  const stage = $('stage');
  const load = (src, done) => { const im = new Image(); im.onload = done; im.src = src; };
  load(IMG.bg, () => { stage.style.setProperty('--bg-img', `url("${IMG.bg}")`); stage.classList.add('has-bg'); });
  load(IMG.hit, () => { stage.style.setProperty('--hit-img', `url("${IMG.hit}")`); stage.classList.add('has-hit'); });
  load(IMG.sword, () => { loaded.sword = true; if (E && M) render(); });
}

async function start() {
  loadImages();
  try {
    [E, M] = await Promise.all([loadJson('enhance.json'), loadJson('metals.json')]);
  } catch {
    $('itemName').textContent = '데이터를 불러오지 못했습니다';
    return;
  }
  state.item = newItem(M.metals[0].id);
  buildTools();
  buildTable();
  $('enhance').addEventListener('click', onEnhance);
  render();

  if (!globalThis.crypto?.subtle) {
    $('resultText').textContent = '이 주소에서는 검증 가능한 난수를 만들 수 없어 강화가 잠겨 있습니다. https 주소(테스트 주소)로 열어 주세요.';
    return;
  }
  fair.serverSeed = newSeed();
  fair.clientSeed = newSeed().slice(0, 16);
  fair.commit = await commitOf(fair.serverSeed);
  updateSeedLine();
  render();
}

start();
