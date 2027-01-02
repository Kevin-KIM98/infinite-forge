// 대장간 화면. 확률·비용·능력치는 전부 src/logic 함수와 data/*.json에서 가져온다.
// 이 파일에는 확률 숫자를 적지 않는다(표시와 판정이 같은 함수를 쓰게 하기 위해).
import { PPM, formatPpm, formatRoll } from '../logic/enhance.js';
import { previewAttempt, attemptEnhance } from '../logic/attempt.js';
import { metalOf, rollAwaken, specialGroup } from '../logic/awaken.js';
import { rankOf, rankedStat } from '../logic/rank.js';
import { recordEnhance } from '../logic/stats.js';
import { dayLabel } from '../logic/daily.js';
import { STONE, countOf, addMaterial, buryItem, shownItems } from '../logic/bag.js';
import { rangeOf } from '../logic/record.js';
import { fullyBlessed, blessCount, blessOf, blessedId, isBlessedId, blessedName } from '../logic/bless.js';
import { formOf, lookOf, lookNames, nextLookLevel, effectsOf, effectNames, baseEffectNames, nextEffectLevel } from '../logic/look.js';
import { app, save, resetSave, today, ensureToday, rollFor, logRolls, rollLook, settings, saveSettings } from './store.js';
import { initFx, setAmbient, reveal, playSequence, skipSequence, motionOff } from './fx.js';
import { unlockSound, sfxResult, sfxPreview, sfxMute } from './sfx.js';
import { IMG, loaded, METAL_COLOR, shownForm, stageArt } from './art.js';
import { initItems, renderSlots, clearSlots, closeSheet, blessFor } from './items.js';
import { initElements, renderElement, closeElemSheet } from './elements.js';
import { elementOf } from '../logic/element.js';
import { initOptions, renderOption, closeOptSheet, optionInfoText } from './options.js';
import { initView3d, renderView3d, closeView3d } from './view3d.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

export const OUTCOME = {
  success: { name: '성공', color: '#62cf8b' },
  stay: { name: '유지', color: '#9a9185' },
  down: { name: '하락', color: '#5aa2e0' },
  destroy: { name: '파괴', color: '#e5564c' },
};
const ORDER = ['success', 'stay', 'down', 'destroy'];
const TEST_LEVELS = [0, 7, 12, 20, 30, 56, 100, 1000]; // 시험 도구용(임시)

let busy = false;
/** 강화 연출이 진행 중인가(가방의 폐기 단추가 묻는다) */
export const forgeBusy = () => busy;
let playing = false; // 강화 연출을 보여 주는 중(결과는 이미 정해져 저장됨). 이때 강화 버튼은 "건너뛰기"가 된다
let awakenShownFor = null; // 각성 알림 띠를 띄운 장비(다른 장비를 올리면 내린다)
let lockUntil = 0;

export const partOf = (item) => app.Q.parts.find((p) => p.id === item.part);
export const anvilItem = () => shownItems(app.state, app.Q).find((it) => it.id === app.state.anvilId) || null; // 숨긴 부위의 장비는 모루에 없는 것으로 본다(기획서 5-2)

export function fmtStat(x) {
  if (!Number.isFinite(x)) return '셀 수 없이 큼';
  if (x < 1000) return num(Math.round(x * 10) / 10);
  if (x < 1e15) return num(Math.round(x));
  return x.toExponential(2);
}

/** "철 검" 같은 장비 이름(강화 단계 제외) */
export function itemTitle(item) {
  return `${fullyBlessed(item, app.M) ? app.B.prefix + ' ' : ''}${metalOf(item, app.M).name} ${partOf(item).name}`; // 금속이 전부 축복받은 것이면 "축복받은 철 검"(기획서 5-9)
}

/** 목록에 붙이는 작은 이름표("축복 3"). 축복이 없으면 null */
export function blessTag(item) {
  const n = blessCount(item);
  if (!n) return null;
  const tag = document.createElement('span');
  tag.className = 'bless-tag';
  tag.textContent = `축복 ${n}`;
  return tag;
}

/** 장비의 능력치(장비 등급의 추가분 포함 — 기획서 5-8). 화면과 묘지 기록이 모두 이 값을 쓴다. */
export const statOf = (item) => rankedStat(item, app.M, app.E, app.R, app.OP);

/** "공격력 19.5" 같은 능력치 글자 */
export function statText(item) {
  return `${app.Q.statNames[item.slot]} ${fmtStat(statOf(item))}`;
}

/** 장비(또는 묘지 기록)의 등급 */
export const itemRank = (item) => rankOf(item, app.R, app.OP);

/** 등급 표시(작은 딱지). 등급마다 색이 다르고 높은 등급은 반짝인다. */
export function rankChip(item) {
  const r = itemRank(item);
  const chip = document.createElement('span');
  chip.className = 'rank-chip' + (r.shine ? ' shine' : '');
  chip.dataset.rank = r.id;
  chip.style.setProperty('--rc', r.color);
  chip.textContent = r.id;
  chip.setAttribute('aria-label', `장비 등급 ${r.id}`);
  return chip;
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

/** 구간 [시작, 끝)(ppm) → "0 ~ 48.8693" */
export const rangeText = ([start, end]) => `${formatPpm(start).slice(0, -1)} ~ ${formatPpm(end).slice(0, -1)}`;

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
  if (playing) return; // 연출이 끝난 뒤에 한꺼번에 다시 그린다(결과가 먼저 보이지 않게)
  const { E, M } = app;
  const item = anvilItem();
  const stones = countOf(app.state.bag, STONE);
  if (!item || item.id !== awakenShownFor) $('resultAwaken').hidden = true;
  const stage = $('stage');
  const art = $('itemArt');
  const btn = $('enhance');
  btn.classList.remove('skip');

  stage.classList.toggle('has-bg', loaded.bg);
  if (loaded.bg) stage.style.setProperty('--bg-img', `url("${IMG.bg}")`);

  if (!item) {
    art.className = 'item-art empty';
    art.textContent = '모루가 비어 있습니다';
    delete art.dataset.kind;
    $('itemName').textContent = '장비 없음';
    $('itemSub').textContent = '';
    $('level').textContent = '';
    for (const id of ['pSuccess', 'pStay', 'pDown', 'pDestroy', 'pSum', 'pAwaken', 'pAwakenMini']) $(id).textContent = '-';
    $('probs').classList.remove('bad-sum'); // 결과 도장은 그대로 둔다(파괴되어 모루가 비었을 때도 "파괴"가 찍혀야 한다)
    $('awakenMetal').textContent = '';
    btn.classList.remove('bless-pay');
    $('pAwakenMini').parentElement.classList.remove('blessed');
    drawBar($('probBar'), { success: 0, stay: 0, down: 0, destroy: 0 });
    btn.disabled = busy;
    $('enhanceMain').textContent = '가방에서 장비 고르기';
    $('enhanceSub').textContent = shownItems(app.state, app.Q).length ? '가진 장비를 모루에 올립니다' : '금속 5개로 장비를 만들 수 있습니다';
    $('decoFold').hidden = true;
    $('infoBtn').hidden = true;
    setAmbient(null);
    renderSlots(null);
    renderElement(null);
    renderOption(null);
    renderView3d(null);
    renderInfo(null);
    return;
  }

  const metal = metalOf(item, M);
  stage.style.setProperty('--metal', METAL_COLOR[metal.id] || '#8a8f98');
  // 장비의 모습: 어떤 형태와 빛인지는 look.js가 정하고(겉모습만), 달라졌을 때만 다시 그린다
  const part = partOf(item);
  const lookCtx = { part, elemCfg: app.EL, optCfg: app.OP };
  const look = lookOf(item, app.O, lookCtx);
  const shown = shownForm(item.part, look.form.index); // 형태 그림이 아직 안 왔으면 낮은 형태(없으면 도형)
  const photo = shown >= 0;
  const kind = `${item.id}:${item.part}:${metal.id}:${shown}:${JSON.stringify(look)}`;
  if (art.dataset.kind !== kind) {
    art.replaceChildren(...stageArt(item.part, metal.id, part.name, look));
    art.dataset.kind = kind;
  }
  const names = lookNames(item, app.O, lookCtx);
  const nextLv = num(nextLookLevel(item.level, app.O, part));
  $('decoFold').hidden = false;
  $('infoBtn').hidden = false;
  $('decoSummary').textContent = `이 장비의 모습 ${names.length}가지 · 다음 변화 +${nextLv}`;
  $('decoList').replaceChildren(...names.map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));
  $('decoNext').textContent = names.length
    ? `모양 번호 ${item.look ?? '없음'} · 하락하면 그 단계의 모습으로 돌아가고, 다시 오르면 같은 모습이 돌아옵니다.`
    : `아직 기본 모습입니다. +${nextLv}에 처음 바뀝니다. 모양 번호 ${item.look ?? '없음'}`;
  renderView3d(item);
  art.className = 'item-art' + (photo ? ' photo' : '');
  // 강화 이펙트(움직이는 입자): 무엇이 붙는지는 look.js, 그리기는 fx.js
  // 속성(룬)이 붙은 장비는 색과 흐르는 입자 종류가 속성을 따른다
  const element = elementOf(item, app.EL);
  const rk = { rank: itemRank(item), ranks: app.R.ranks }; // 등급에 따라 붙는 효과(빛 구슬·반짝임·무지개 오로라)
  setAmbient(effectsOf(item, app.F, app.O, app.EL, rk));
  const fxNames = effectNames(item, app.F, app.O, app.EL, rk);
  $('fxNote').textContent = `움직이는 이펙트 ${fxNames.length}개 · 다음 이펙트 +${num(nextEffectLevel(item.level, app.F))}` + (element ? ` · 색과 흐르는 입자는 ${element.name} 속성을 따릅니다` : '') + (motionOff() ? ' · 기기의 "움직임 줄이기"가 켜져 있어 입자는 꺼져 있습니다' : '');
  $('fxList').replaceChildren(...[...fxNames, `늘 있는 효과: ${baseEffectNames(app.F).join(', ')}`].map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));

  const name = $('itemName');
  const title = document.createElement('span');
  title.textContent = itemTitle(item);
  if (fullyBlessed(item, app.M)) title.className = 'blessed-name'; // 금속이 전부 축복받은 장비는 이름이 금빛(기획서 5-9)
  name.replaceChildren(rankChip(item), ' ', title, ' ');
  const lv = document.createElement('span');
  lv.className = 'lv';
  lv.textContent = '+' + num(item.level);
  name.appendChild(lv);
  $('itemSub').textContent = `${statText(item)} · ${awakenSummary(item)}`;
  const bt = blessTag(item);
  if (bt) $('itemSub').append(' · ', bt);

  // 화면에 보이는 확률 = 판정 함수가 쓰는 확률(같은 previewAttempt)
  // 올려 둔 강화 아이템까지 반영한 최종 확률
  const slots = renderSlots(item);
  renderElement(item);
  renderOption(item);
  const bless = blessFor(item); // 축복받은 강화석으로 내는가(축복받은 아이템은 slots 안에 id로 들어 있다)
  const pv = previewAttempt(item, E, M, slots, bless);
  renderInfo(item);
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
  $('probs').classList.toggle('bad-sum', sum !== PPM); // 합계가 100%가 아니면 요약에서도 합계를 보여 준다
  $('pAwaken').textContent = $('pAwakenMini').textContent = formatPpm(pv.awakenPpm); // 요약과 자세히가 같은 값
  const forcedAwaken = pv.awakenPpm !== metal.awakenPpm; // 축복받은 창세의 불꽃을 올린 시도(기획서 5-9)
  $('awakenMetal').textContent = forcedAwaken ? `(${blessedName(E.items.genesis_flame.name, app.B)})` : `(${metal.name})`;
  $('pAwakenMini').parentElement.classList.toggle('blessed', forcedAwaken);
  drawBar($('probBar'), p);

  const bStones = countOf(app.state.bag, blessedId(STONE)), bStoneName = blessedName(app.C.itemNames[STONE], app.B);
  const enough = bless.stone ? bStones >= pv.cost : stones >= pv.cost;
  btn.disabled = busy || !enough || !app.canRoll;
  btn.classList.toggle('bless-pay', bless.stone || slots.some(isBlessedId));
  $('enhanceMain').textContent = enough ? '강화하기' : '강화석 부족';
  const withItems = slots.length ? ` + 아이템 ${slots.length}개` : '';
  $('enhanceSub').textContent = bless.stone
    ? `✦${app.C.itemNames[STONE]} ${num(pv.cost)}개${withItems} 사용 · 가진 것 ${num(bStones)}개` // ✦ = 축복받은 것(위쪽 강화석 수 옆의 표시와 같다). 좁은 화면에서 한 줄에 들어가게 짧게 쓴다
    : enough
      ? `강화석 ${num(pv.cost)}개${withItems} 사용 · 가진 것 ${num(stones)}개`
      : bStones >= pv.cost
        ? `${num(pv.cost)}개 필요 · 가진 것 ${num(stones)}개 — ${bStoneName} ${num(bStones)}개로 낼 수 있습니다(아이템 칸에서 켜기)`
        : `${num(pv.cost)}개 필요 · 가진 것 ${num(stones)}개 — 카드에서 모으세요`;
}

function applyProbsOpen() {
  $('probs').classList.toggle('open', settings.probsOpen);
  $('probsToggle').setAttribute('aria-expanded', settings.probsOpen);
  $('probsToggleText').textContent = settings.probsOpen ? '접기' : '자세히';
}

function showResult(r, played, morph) {
  const o = OUTCOME[r.outcome];
  const range = rangeText(rangeOf(r.probs, r.outcome));
  const move = r.destroyed ? `+${r.levelBefore} 장비가 사라졌습니다` : `+${r.levelBefore} → +${r.levelAfter}`;

  $('result').dataset.outcome = r.outcome;
  const text = $('resultText');
  text.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = o.name;
  text.append(strong, ` · ${move}` + (morph ? ` · ${morph.name} 형태로` : '') + (r.itemIds.length ? ` · 아이템 ${r.itemIds.length}개 사용` : '') + (r.blessedStone ? ` · ${blessedName(app.C.itemNames[STONE], app.B)}으로 냄` : ''), document.createElement('br'),
    `나온 숫자 ${formatRoll(r.roll)} · ${o.name} 구간 ${range}`);

  const bar = $('resultBar');
  bar.hidden = false;
  drawBar(bar, r.probs);
  $('resultMark').style.left = ((r.roll + 0.5) / PPM) * 100 + '%';

  const aw = $('resultAwaken');
  aw.hidden = !r.awaken;
  awakenShownFor = r.awaken && !r.destroyed ? app.state.anvilId : null;
  if (r.awaken) {
    const type = app.M.awakenTypes.find((t) => t.id === r.awaken.type);
    aw.textContent = `각성! ${type.name}` + (r.awaken.detail ? ` → ${r.awaken.detail}` : '');
  }

  // 결과 도장: 모루 칸 가운데에 크게 찍혔다가 사라진다
  const stamp = $('stamp');
  stamp.textContent = r.destroyed ? o.name : `${o.name} +${num(r.levelAfter)}`;
  stamp.dataset.outcome = r.outcome;
  stamp.classList.remove('show');
  void stamp.offsetWidth;
  stamp.classList.add('show');
  const fs = $('formStamp'); // 형태가 바뀐 단계: 도장 아래에 한 줄 더
  fs.classList.remove('show');
  if (morph) { fs.textContent = `형태 변화 · ${morph.name}`; fs.dataset.up = morph.up; void fs.offsetWidth; fs.classList.add('show'); }

  const stage = $('stage');
  stage.style.setProperty('--flash', r.awaken ? '#ffe9a8' : o.color);
  stage.classList.remove('flash', 'hit');
  void stage.offsetWidth; // 애니메이션 다시 시작
  stage.classList.add('flash');
  if (!played) stage.classList.add('hit'); // 연출 없이 바로 결과: 장비가 한 번 튄다
  reveal({ outcome: r.outcome, awaken: !!r.awaken, less: settings.lessFx, color: METAL_COLOR[r.metalBefore], morph });
  sfxResult({ outcome: r.outcome, awaken: !!r.awaken, morph, less: settings.lessFx });
}

async function onEnhance() {
  if (playing) { skipSequence(); return; } // 연출 중에 누르면 건너뛰기
  if (busy || Date.now() < lockUntil) return;
  const item = anvilItem();
  if (!item) { app.go('bag'); return; }
  unlockSound(); // 브라우저는 누르는 순간에만 소리를 허락한다
  busy = true;
  closeSheet();
  closeElemSheet();
  closeOptSheet();
  closeView3d();
  renderForge();
  try {
    await ensureToday();
    const { nonce, rolls } = await rollFor(['enhance', 'awaken', 'awakenType', 'awakenPick']);
    const used = [...renderSlots(item)];
    const part = app.Q.parts.find((p) => p.id === item.part), formBefore = formOf(item, app.O, part);
    const r = attemptEnhance(item, app.state.bag, app.E, app.M, used, rolls, blessFor(item)); // 화면에 보인 것과 같은 축복 값
    logRolls(nonce, rolls, r.usedRolls, r.contexts);
    recordEnhance(app.state.stats, r);
    clearSlots(); // 한 번 쓰면 칸을 비운다(연타로 귀한 아이템이 나가지 않게)
    if (r.destroyed) buryItem(app.state, item, today(), statOf(item)); // 묘지에 파괴 당시 모습을 남긴다
    save(); // 결과는 여기서 이미 정해지고 저장된다. 아래 연출은 보여 주는 순서일 뿐이다(건너뛰거나 창을 닫아도 결과는 같다).
    // 형태가 바뀌는 단계인가(겉모습만. 판정과 무관하다). 새 형태 그림은 연출 동안 미리 불러 둔다
    const formAfter = r.destroyed ? null : formOf(item, app.O, part);
    const morph = formAfter && formAfter.index !== formBefore.index ? { up: formAfter.index > formBefore.index, name: formAfter.name } : null;
    if (morph) shownForm(item.part, formAfter.index);
    let played = false;
    if (!settings.lessFx && !motionOff()) {
      playing = played = true;
      const btn = $('enhance');
      btn.disabled = false;
      btn.classList.add('skip');
      $('enhanceMain').textContent = '건너뛰기';
      $('enhanceSub').textContent = '누르면 바로 결과가 나옵니다';
      delete $('result').dataset.outcome;
      $('resultText').textContent = '달구고 두드리는 중… 결과는 이미 정해져 저장되었습니다.';
      $('resultBar').hidden = true;
      await playSequence({ outcome: r.outcome, awaken: !!r.awaken });
      playing = false;
    }
    if (r.destroyed) lockUntil = Date.now() + 800;
    showResult(r, played, morph);
  } catch (err) {
    $('resultText').textContent = '오류: ' + err.message;
  } finally {
    busy = playing = false;
    app.refresh();
  }
}

export function renderSeedLine() {
  const f = app.state.fair;
  $('seedLine').textContent = f.commit
    ? `오늘의 난수 시드 해시(뽑기 전에 공개) ${f.commit.slice(0, 16)}… · 오늘 시도 ${num(f.nonce)}회 · 확률표·기록·검증 보기 ›`
    : '확률표·기록·검증 보기 ›';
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
  $('toolRunes').addEventListener('click', () => { for (const e of app.EL.elements) addMaterial(app.state.bag, e.rune, 1); save(); app.refresh(); });
  $('toolGems').addEventListener('click', () => { addMaterial(app.state.bag, app.OP.gem, 5); save(); app.refresh(); });
  $('toolItems').addEventListener('click', () => { for (const id of Object.keys(app.E.items)) addMaterial(app.state.bag, id, 3); save(); app.refresh(); });
  $('toolAwaken').addEventListener('click', async () => {
    const item = anvilItem();
    if (!item || !app.canRoll) return;
    const { nonce, rolls } = await rollFor(['awakenType', 'awakenPick']);
    const had = item.mythicMark ? 1 : 0;
    const rec = rollAwaken(item, M, 0, rolls.awakenType, rolls.awakenPick); // 각성 확률만 건너뛰고 종류는 정상 판정
    const special = rec.type === 'special';
    logRolls(nonce, rolls, special ? ['awakenType', 'awakenPick'] : ['awakenType'],
      { awakenType: { o: rec.type, had }, awakenPick: { s: specialGroup(item), o: rec.detail } });
    save(); app.refresh();
  });
  $('toolReset').addEventListener('click', () => { resetSave(); location.reload(); });
}

/** 장비 정보: 강화 이력, 능력치가 어떻게 나왔는지, 각성 이력 */
function renderInfo(item) {
  const fold = $('infoFold');
  fold.hidden = !item;
  if (!item) return;
  const { E, M } = app;
  const metal = metalOf(item, M);
  const aw = item.awakenings || [];
  const h = item.history || { attempts: 0, success: 0, stay: 0, down: 0 };
  const rank = itemRank(item);
  $('infoSummary').textContent = `장비 정보 · 등급 ${rank.id} · 각성 ${aw.length}회 · 강화 시도 ${num(h.attempts)}회`;
  $('infoHistory').textContent = `강화 시도 ${num(h.attempts)}회 — 성공 ${num(h.success)} · 유지 ${num(h.stay)} · 하락 ${num(h.down)}`
    + (item.madeDay != null ? ` · 만든 날 ${dayLabel(item.madeDay)}` : '');
  const perLevel = item.mythicMark ? M.mythicMarkMultiplierPerLevel : E.statMultiplierPerLevel;
  $('infoStat').textContent = `${app.Q.statNames[item.slot]} = ${metal.name} 기본 ${num(metal.baseStat)}`
    + (item.ancient ? ` × 고대의 힘 ${M.ancientMultiplier}배 ${item.ancient}번` : '')
    + (item.transcend ? ` × 초월 ${M.transcendMultiplier}배 ${item.transcend}번` : '')
    + ` × 강화 ${perLevel}배 ${num(item.level)}번${item.mythicMark ? '(신화 각인)' : ''}`
    + (rank.bonusPpm ? ` × 등급 ${rank.id} ${rank.multiplier}배` : '') + ` = ${fmtStat(statOf(item))}`;
  // 등급: 점수가 어디서 나왔는지와 다음 등급까지 남은 점수(기획서 5-8)
  const unit = { special: '개', option: '칸', optionLegend: '칸', element: '', blessMetal: '개', blessElement: '', blessOption: '칸' };
  const from = rank.parts.map((x) => `${x.name} ${unit[x.id] ? x.count + unit[x.id] + ' ' : ''}${x.points}점`).join(' + ');
  const P = app.R.points;
  $('infoRank').replaceChildren(rankChip(item), ` 등급 ${rank.id} · ${rank.points}점${from ? ` (${from})` : ''} · 능력치 ${rank.bonusPpm ? '+' + formatPpm(rank.bonusPpm) : '추가 없음'}`
    + (rank.next ? ` · 다음 ${rank.next.id} 등급까지 ${rank.next.need}점` : ' · 가장 높은 등급입니다')
    + ` — 점수: 특수 효과 ${P.special}점, 옵션 ${P.option}점(전설 ${P.optionLegend}점), 속성 ${P.element}점, ${app.B.prefix} 재료로 붙인 것은 ${P.blessMetal}점씩 더`);
  const element = elementOf(item, app.EL);
  $('infoElement').textContent = element
    ? `속성: ${element.name}${blessOf(item).element ? ` (${app.B.prefix} 룬)` : ''} — 이펙트 색과 이름표를 바꾸고, 장비 등급 점수 ${app.R.points.element + (blessOf(item).element ? app.R.points.blessElement : 0)}점을 줍니다. 확률은 그대로입니다.`
    : '속성: 없음 — 모루 칸의 "속성" 버튼에서 룬을 바르면 붙습니다.';
  $('infoOptions').textContent = optionInfoText(item);
  const list = $('infoAwaken');
  if (!aw.length) {
    const li = document.createElement('li');
    li.textContent = `아직 각성이 없습니다. 강화에 성공할 때마다 ${formatPpm(metal.awakenPpm)} 확률로 일어납니다.`;
    list.replaceChildren(li);
  } else {
    list.replaceChildren(...aw.map((rec) => {
      const li = document.createElement('li');
      const type = M.awakenTypes.find((t) => t.id === rec.type);
      const name = document.createElement('span');
      name.textContent = `+${num(rec.atLevel)}이 될 때`;
      const what = document.createElement('b');
      what.textContent = type.name + (rec.detail ? ` → ${rec.detail}` : '');
      li.append(name, what);
      return li;
    }));
  }
  $('infoSpecial').textContent = (item.specials || []).length
    ? `특수 효과: ${item.specials.join(', ')} — 하나마다 장비 등급 점수 ${app.R.points.special}점. 효과 자체는 전투가 생기면 작동합니다.` : '';
}

export function initForge() {
  if (app.testMode) buildTools();
  initItems(anvilItem, () => busy);
  initElements(anvilItem, () => busy, itemTitle);
  initOptions(anvilItem, () => busy, itemTitle, rangeText);
  initView3d(anvilItem, () => busy, itemTitle);
  initFx();
  $('enhance').addEventListener('click', onEnhance);
  $('stage').addEventListener('click', () => { if (playing) skipSequence(); }); // 모루 칸을 눌러도 건너뛴다
  applyProbsOpen();
  $('probsToggle').addEventListener('click', () => { settings.probsOpen = !settings.probsOpen; saveSettings(); applyProbsOpen(); });
  $('lessFx').checked = settings.lessFx;
  $('lessFx').addEventListener('change', (e) => { settings.lessFx = e.target.checked; saveSettings(); });
  $('soundOn').checked = settings.sound;
  $('soundOn').addEventListener('change', (e) => { settings.sound = e.target.checked; saveSettings(); $('soundOnCards').checked = settings.sound; if (settings.sound) sfxPreview(); else sfxMute(); }); // 켜면 망치 소리 한 번. 카드 화면의 스위치도 같이 바뀐다
  // 모루 칸의 "정보" 버튼: 아래에 있는 모습·장비 정보를 펼쳐서 보여 준다
  $('infoBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (playing) return;
    $('decoFold').open = $('infoFold').open = true;
    $('decoFold').scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth', block: 'start' });
  });
  $('seedLine').addEventListener('click', () => app.go('verify'));
}
