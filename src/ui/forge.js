// 대장간 화면. 확률·비용·능력치는 전부 src/logic 함수와 data/*.json에서 가져온다.
// 이 파일에는 확률 숫자를 적지 않는다(표시와 판정이 같은 함수를 쓰게 하기 위해).
import { PPM, baseProbs, formatPpm, formatRoll } from '../logic/enhance.js';
import { previewAttempt, attemptEnhance } from '../logic/attempt.js';
import { itemStat, metalOf } from '../logic/awaken.js';
import { STONE, countOf, addMaterial, buryItem } from '../logic/bag.js';
import { lookOf, ornamentNames, nextOrnamentLevel } from '../logic/look.js';
import { app, save, resetSave, today, ensureToday, rollFor, logRolls, rollLook } from './store.js';
import { IMG, loaded, METAL_COLOR, hasPartImage, stageArt } from './art.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

const OUTCOME = {
  success: { name: '성공', color: '#62cf8b' },
  stay: { name: '유지', color: '#9a9185' },
  down: { name: '하락', color: '#5aa2e0' },
  destroy: { name: '파괴', color: '#e5564c' },
};
const ORDER = ['success', 'stay', 'down', 'destroy'];
const TEST_LEVELS = [0, 7, 12, 20, 30, 56, 100, 1000]; // 시험 도구용(임시)

let busy = false;
let lockUntil = 0;

export const partOf = (item) => app.Q.parts.find((p) => p.id === item.part);
export const anvilItem = () => app.state.items.find((it) => it.id === app.state.anvilId) || null;

export function fmtStat(x) {
  if (!Number.isFinite(x)) return '셀 수 없이 큼';
  if (x < 1000) return num(Math.round(x * 10) / 10);
  if (x < 1e15) return num(Math.round(x));
  return x.toExponential(2);
}

/** "철 검" 같은 장비 이름(강화 단계 제외) */
export function itemTitle(item) {
  return `${metalOf(item, app.M).name} ${partOf(item).name}`;
}

/** "공격력 19.5" 같은 능력치 글자 */
export function statText(item) {
  return `${app.Q.statNames[item.slot]} ${fmtStat(itemStat(item, app.M, app.E))}`;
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

export function renderForge() {
  const { E, M } = app;
  const item = anvilItem();
  const stones = countOf(app.state.bag, STONE);
  const stage = $('stage');
  const art = $('itemArt');
  const btn = $('enhance');

  stage.classList.toggle('has-bg', loaded.bg);
  stage.classList.toggle('has-hit', loaded.hit);
  if (loaded.bg) stage.style.setProperty('--bg-img', `url("${IMG.bg}")`);
  if (loaded.hit) stage.style.setProperty('--hit-img', `url("${IMG.hit}")`);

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
    btn.disabled = busy;
    $('enhanceMain').textContent = '가방에서 장비 고르기';
    $('enhanceSub').textContent = app.state.items.length ? '가진 장비를 모루에 올립니다' : '금속 5개로 장비를 만들 수 있습니다';
    $('decoFold').hidden = true;
    return;
  }

  const metal = metalOf(item, M);
  stage.style.setProperty('--metal', METAL_COLOR[metal.id] || '#8a8f98');
  const photo = hasPartImage(item.part);
  // 강화 장식: 무엇이 붙는지는 look.js가 정하고(겉모습만), 장식이 달라졌을 때만 다시 그린다
  const look = lookOf(item, app.O);
  const kind = `${item.id}:${item.part}:${metal.id}:${photo}:${loaded.gems}:${loaded.crests}:${JSON.stringify(look)}`;
  if (art.dataset.kind !== kind) {
    art.replaceChildren(...stageArt(item.part, metal.id, partOf(item).name, look, partOf(item).deco, app.O));
    art.dataset.kind = kind;
  }
  const names = ornamentNames(item, app.O);
  $('decoFold').hidden = false;
  $('decoSummary').textContent = `이 장비의 장식 ${names.length}개 · 다음 장식 +${num(nextOrnamentLevel(item.level, app.O))}`;
  $('decoList').replaceChildren(...names.map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));
  $('decoNext').textContent = names.length ? `모양 번호 ${item.look ?? '없음'} · 하락하면 마지막 장식이 빠지고, 다시 오르면 같은 장식이 돌아옵니다.` : `아직 장식이 없습니다. +${num(nextOrnamentLevel(item.level, app.O))}에 첫 장식이 붙습니다. 모양 번호 ${item.look ?? '없음'}`;
  art.className = 'item-art' + (photo ? ' photo' : '');

  const name = $('itemName');
  name.textContent = itemTitle(item) + ' ';
  const lv = document.createElement('span');
  lv.className = 'lv';
  lv.textContent = '+' + num(item.level);
  name.appendChild(lv);
  $('itemSub').textContent = `${statText(item)} · ${awakenSummary(item)}`;

  // 화면에 보이는 확률 = 판정 함수가 쓰는 확률(같은 previewAttempt)
  const pv = previewAttempt(item, E, M, []);
  const p = pv.probs;
  $('level').textContent = '지금 +' + num(item.level);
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

  const enough = stones >= pv.cost;
  btn.disabled = busy || !enough || !app.canRoll;
  $('enhanceMain').textContent = enough ? '강화하기' : '강화석 부족';
  $('enhanceSub').textContent = enough
    ? `강화석 ${num(pv.cost)}개 사용 · 가진 것 ${num(stones)}개`
    : `${num(pv.cost)}개 필요 · 가진 것 ${num(stones)}개 — 카드에서 모으세요`;
}

function showResult(r) {
  const o = OUTCOME[r.outcome];
  let start = 0;
  for (const key of ORDER) { if (key === r.outcome) break; start += r.probs[key]; }
  const end = start + r.probs[r.outcome];
  const range = `${formatPpm(start).slice(0, -1)} ~ ${formatPpm(end).slice(0, -1)}`;
  const move = r.destroyed ? `+${r.levelBefore} 장비가 사라졌습니다` : `+${r.levelBefore} → +${r.levelAfter}`;

  $('result').dataset.outcome = r.outcome;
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
    const type = app.M.awakenTypes.find((t) => t.id === r.awaken.type);
    aw.textContent = `각성! ${type.name}` + (r.awaken.detail ? ` → ${r.awaken.detail}` : '');
  }

  const stage = $('stage');
  stage.style.setProperty('--flash', r.awaken ? '#ffe9a8' : o.color);
  stage.classList.remove('flash', 'hit');
  void stage.offsetWidth; // 애니메이션 다시 시작
  stage.classList.add('flash', 'hit');
}

async function onEnhance() {
  if (busy || Date.now() < lockUntil) return;
  const item = anvilItem();
  if (!item) { app.go('bag'); return; }
  busy = true;
  renderForge();
  try {
    await ensureToday();
    const { nonce, rolls } = await rollFor(['enhance', 'awaken', 'awakenType', 'awakenPick']);
    const r = attemptEnhance(item, app.state.bag, app.E, app.M, [], rolls);
    logRolls(nonce, rolls, r.usedRolls);
    if (r.destroyed) { buryItem(app.state, item, today()); lockUntil = Date.now() + 800; }
    save();
    showResult(r);
  } catch (err) {
    $('resultText').textContent = '오류: ' + err.message;
  } finally {
    busy = false;
    app.refresh();
  }
}

export function renderSeedLine() {
  const f = app.state.fair;
  $('seedLine').textContent = f.commit
    ? `오늘의 난수 시드 해시(뽑기 전에 공개) ${f.commit.slice(0, 16)}… · 오늘 시도 ${num(f.nonce)}회 · 검증 화면은 5단계에서 만듭니다`
    : '';
}

function buildTools() {
  const { M } = app;
  $('tools').hidden = false;
  const give = async (metalId) => {
    const it = { id: app.state.nextId++, slot: 'weapon', part: 'sword', metal: metalId, level: 0, madeDay: today() };
    const look = await rollLook();
    if (look != null) it.look = look;
    app.state.items.push(it);
    app.state.anvilId = it.id;
    return it;
  };
  for (const m of M.metals) {
    const b = document.createElement('button');
    b.type = 'button';
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = METAL_COLOR[m.id];
    b.append(sw, m.name);
    b.addEventListener('click', async () => { await give(m.id); save(); app.refresh(); });
    $('metalChips').appendChild(b);
  }
  for (const lv of TEST_LEVELS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '+' + lv;
    b.addEventListener('click', async () => { (anvilItem() || await give(M.metals[0].id)).level = lv; save(); app.refresh(); });
    $('levelChips').appendChild(b);
  }
  for (const b of document.querySelectorAll('[data-stones]')) {
    b.addEventListener('click', () => { addMaterial(app.state.bag, STONE, Number(b.dataset.stones)); save(); app.refresh(); });
  }
  $('toolCards').addEventListener('click', () => { app.state.cards.left += app.C.dailyCards; save(); app.refresh(); });
  $('toolReset').addEventListener('click', () => { resetSave(); location.reload(); });
}

function buildTable() {
  const body = $('table').querySelector('tbody');
  for (const lv of [0, 3, 5, 7, 10, 12, 15, 20, 25, 30, 40, 50, 56, 100, 1000, 9999]) {
    const p = baseProbs(lv, app.E);
    const tr = document.createElement('tr');
    for (const v of ['+' + lv, formatPpm(p.success), formatPpm(p.stay), formatPpm(p.down), formatPpm(p.destroy)]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

export function initForge() {
  if (app.testMode) buildTools();
  buildTable();
  $('enhance').addEventListener('click', onEnhance);
}
