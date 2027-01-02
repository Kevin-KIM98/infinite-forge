// 속성 룬 바르기: 모루 칸의 "속성" 버튼과 룬을 고르는 목록.
// 바를 수 있는지·무엇이 붙는지는 전부 src/logic/element.js에 묻는다. 확정이라 난수를 쓰지 않는다.
import { elementOf, canApplyRune, applyRune } from '../logic/element.js';
import { countOf, materialGrades } from '../logic/bag.js';
import { blessedId, isBlessedId, baseId, blessedName, blessOf } from '../logic/bless.js';
import { runeSound } from '../logic/look.js';
import { app, save, settings } from './store.js';
import { unlockSound, sfxRune } from './sfx.js';

import { materialIcon } from './art.js';
const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');

let getItem = () => null;
let isBusy = () => false;
let titleOf = () => '';
let confirmRune = null; // 속성을 바꿀 때 한 번 더 눌러야 하는 룬

/** 속성 표시(색 동그라미 + 첫 글자). 속성이 없으면 점선 동그라미에 "+" */
export function elemDot(element) {
  const dot = document.createElement('span');
  dot.className = 'elem-dot' + (element ? '' : ' none');
  if (element) { dot.style.setProperty('--eh', element.hue); dot.textContent = element.name.slice(0, 1); } else dot.textContent = '+';
  return dot;
}

/** 목록에 붙이는 작은 속성 이름표("화염 속성"). 속성이 없으면 null */
export function elemTag(item) {
  const element = elementOf(item, app.EL);
  if (!element) return null;
  const tag = document.createElement('span');
  tag.className = 'elem-tag';
  tag.style.setProperty('--eh', element.hue);
  tag.textContent = `${element.name} 속성`;
  if (blessOf(item).element) tag.classList.add('blessed');
  return tag;
}

/** 룬 이름. 축복받은 룬(가방 id)이면 "축복받은 화염 룬" */
const runeName = (runeId) => (isBlessedId(runeId) ? blessedName(app.C.itemNames[baseId(runeId)], app.B) : app.C.itemNames[runeId]);

function onApply(runeId) {
  const item = getItem();
  if (!item || isBusy()) return;
  const can = canApplyRune(item, app.state.bag, app.EL, runeId);
  if (!can.ok) return;
  if (can.replaces && confirmRune !== runeId) { confirmRune = runeId; app.refresh(); return; } // 바꿀 때는 한 번 더
  unlockSound(); // 브라우저는 누르는 순간에만 소리를 허락한다
  const r = applyRune(app.state, item, app.EL, runeId);
  save();
  sfxRune(runeSound(r), settings.lessFx); // 저장이 먼저, 소리는 그다음(겉소리)
  closeElemSheet();
  // 결과 칸에 알리고, 모루 칸을 속성 색으로 한 번 비춘다
  delete $('result').dataset.outcome;
  $('resultBar').hidden = true;
  $('resultText').textContent = `${runeName(runeId)} ${num(app.EL.runeCost)}개 사용 · ${titleOf(item)}에 ${r.blessed ? app.B.prefix + ' ' : ''}${r.element.name} 속성이 붙었습니다(확정).`
    + (r.blessed ? ` 장비 등급 점수 +${app.R.points.blessElement}점.` : '')
    + (r.replaced ? ` 전의 ${r.replaced.name} 속성은 사라졌습니다.` : '') + (r.lostBless ? ` 전의 룬 축복도 사라졌습니다.` : '');
  const stage = $('stage');
  stage.style.setProperty('--flash', r.blessed ? '#ffe08a' : `hsl(${r.element.hue} 90% 62%)`);
  stage.classList.remove('flash', 'hit');
  void stage.offsetWidth; // 애니메이션 다시 시작
  stage.classList.add('flash');
  app.refresh();
}

function renderSheet(item) {
  const sheet = $('elemSheet');
  if (sheet.hidden) return;
  if (!item) { sheet.hidden = true; return; }
  const { EL, C, state } = app;
  const now = elementOf(item, EL);
  const grades = materialGrades(C);
  const nowBlessed = blessOf(item).element === 1;
  $('elemNow').replaceChildren(elemDot(now), document.createTextNode(`${titleOf(item)} +${num(item.level)} · 지금 속성: ${now ? (nowBlessed ? app.B.prefix + ' ' : '') + now.name : '없음'}`));
  // 룬마다 한 줄. 축복받은 룬을 가지고 있으면 그 아랫줄에 따로 보인다(기획서 5-9)
  const rows = EL.elements.flatMap((e) => [[e, e.rune], ...(countOf(state.bag, blessedId(e.rune)) > 0 ? [[e, blessedId(e.rune)]] : [])]);
  $('elemList').replaceChildren(...rows.map(([e, runeId]) => {
    const blessed = isBlessedId(runeId);
    const have = countOf(state.bag, runeId);
    const can = canApplyRune(item, state.bag, EL, runeId);
    const asking = can.ok && confirmRune === runeId;
    const li = document.createElement('li');
    li.classList.toggle('none', have === 0);
    li.classList.toggle('blessed', blessed);
    const ico = document.createElement('span');
    ico.className = 'elem-ico';
    ico.appendChild(materialIcon(e.rune, e.name) || elemDot(e)); // 룬 그림. 없으면 속성 색 점
    const text = document.createElement('span');
    text.className = 'sheet-text';
    const name = document.createElement('b');
    name.textContent = runeName(runeId);
    const eff = document.createElement('small');
    eff.textContent = `${e.name} 속성 · 100% 확정 · 룬 ${num(EL.runeCost)}개 사용` + (blessed ? ` · 등급 점수 ${num(app.R.points.element + app.R.points.blessElement)}점(보통 룬은 ${num(app.R.points.element)}점)` : '');
    const own = document.createElement('small');
    own.className = 'own';
    const grade = C.grades.find((g) => g.id === grades[e.rune]);
    const lose = can.losesBless ? '(룬의 축복도 사라짐)' : '';
    own.textContent = `가진 것 ${num(have)}개` + (asking ? ` · 지금의 ${can.replaces.name} 속성이 사라집니다${lose}. 한 번 더 누르면 바뀝니다`
      : can.ok ? (can.replaces ? ` · ${can.replaces.name} 속성을 지우고 바꿉니다${lose}` : blessed && item.element === e.id ? ' · 지금 속성에 축복을 더합니다' : '')
        : item.element === e.id ? ' · 지금 이 속성입니다' : ` · ${grade ? grade.name + ' ' : ''}카드에서 나옵니다`);
    text.append(name, eff, own);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-add' + (asking ? ' ask' : '');
    btn.textContent = asking ? '정말 바꾸기' : can.ok && can.replaces ? '바꾸기' : '바르기';
    btn.disabled = !can.ok || isBusy();
    btn.dataset.rune = runeId;
    btn.addEventListener('click', () => onApply(runeId));
    li.append(ico, text, btn);
    return li;
  }));
}

export function openElemSheet() {
  if (!getItem() || isBusy()) return;
  confirmRune = null;
  $('elemSheet').hidden = false;
  app.refresh();
  $('elemClose').focus({ preventScroll: true });
}

export function closeElemSheet() { $('elemSheet').hidden = true; confirmRune = null; }

/** 모루 칸의 속성 버튼을 그린다 */
export function renderElement(item) {
  const btn = $('elemBtn');
  btn.hidden = !item;
  if (!item) { closeElemSheet(); return; }
  const now = elementOf(item, app.EL);
  const label = document.createElement('span');
  label.textContent = now ? now.name : '속성';
  btn.replaceChildren(elemDot(now), label);
  btn.disabled = isBusy();
  const runes = app.EL.elements.reduce((a, e) => a + countOf(app.state.bag, e.rune) + countOf(app.state.bag, blessedId(e.rune)), 0);
  btn.setAttribute('aria-label', `속성: ${now ? now.name : '없음'} · 가진 룬 ${num(runes)}개 · 눌러서 룬 바르기`);
  btn.classList.toggle('has-rune', !now && runes > 0); // 바를 수 있는 룬이 있으면 살짝 강조
  renderSheet(item);
}

export function initElements(getAnvilItem, busyCheck, itemTitle) {
  getItem = getAnvilItem;
  isBusy = busyCheck;
  titleOf = itemTitle;
  $('elemBtn').addEventListener('click', (e) => { e.stopPropagation(); openElemSheet(); });
  // 시험 도구(?test=1): 속성별 소리만 들어 본다. 룬은 줄지 않고 아무것도 바뀌지 않는다
  $('elemTools').hidden = !app.testMode;
  if (app.testMode) {
    const list = app.EL.elements.map((e) => [e.name, { element: e.id, bless: false }]);
    list.push([`${app.B.prefix} ${app.EL.elements[0].name}`, { element: app.EL.elements[0].id, bless: true }]);
    $('elemPreview').replaceChildren(...list.map(([label, what]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => { unlockSound(); sfxRune(what, settings.lessFx); });
      return b;
    }));
  }
  $('elemClose').addEventListener('click', closeElemSheet);
  $('elemSheet').addEventListener('click', (e) => { if (e.target === $('elemSheet')) closeElemSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeElemSheet(); });
}
