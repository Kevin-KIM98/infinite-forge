// "3D로 보기" 화면(기획서 5-6-1). 보기 전용: 게임 상태를 바꾸지 않는다.
// 3D 모델이 있는 부위·형태에서만 버튼이 보이고, 3D를 못 그리는 기기에서는 버튼이 없다(그림으로 그대로 동작).
import { metalOf } from '../logic/awaken.js';
import { lookOf } from '../logic/look.js';
import { app } from './store.js';
import { can3d, startViewer } from './viewer3d.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');
const modelUrl = (partId, form) => new URL(`../../assets/models/${partId}_f${form}.glb`, import.meta.url).href;
// 3D 모델에 입히는 금속 색(그림용. 확률·능력치가 아니다)
const TINT = { iron: [0.62, 0.63, 0.67], steel: [1, 1, 1], mithril: [0.5, 0.92, 1], orichalcum: [1, 0.7, 0.32], adamantium: [0.78, 0.58, 1] };

let getItem = () => null, isBusy = () => false, titleOf = () => '';
let viewer = null, opening = 0, picked = 0;

const partOf = (item) => app.Q.parts.find((p) => p.id === item.part);
/** 이 장비를 3D로 볼 수 있는 형태 수(0이면 3D 없음) */
const modelCount = (item) => Math.min(partOf(item).models || 0, app.O.forms.length);
const lookNow = (item) => lookOf(item, app.O, { part: partOf(item), elemCfg: app.EL, optCfg: app.OP });
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function setStatus(text) { $('v3Status').textContent = text; }

function renderSheet(item) {
  const look = lookNow(item);
  const n = modelCount(item);
  const nowForm = Math.min(look.form.index, n - 1);
  $('v3Title').textContent = `${titleOf(item)} +${num(item.level)}`;
  const stage = $('v3Stage');
  const hue = look.aura ? look.aura.hue : look.rim ? look.rim.hue : null;
  stage.style.setProperty('--h', String(hue ?? 30));
  stage.style.setProperty('--glow', hue == null ? '0' : look.aura ? '1' : '0.6');
  stage.style.setProperty('--n', look.optionGlow ? String(look.optionGlow.count / look.optionGlow.slots) : '0');
  stage.classList.toggle('legend', !!(look.optionGlow && look.optionGlow.legend));
  const forms = app.O.forms.slice(0, n);
  $('v3Now').textContent = picked === nowForm
    ? `지금 형태: ${forms[nowForm].name}${nowForm + 1 < n ? ` · 다음 형태 "${forms[nowForm + 1].name}"은 +${num(forms[nowForm + 1].level)}부터` : ' · 마지막 형태입니다'}`
    : `미리 보기: ${forms[picked].name} 형태(+${num(forms[picked].level)}부터). 이 장비의 지금 형태는 ${forms[nowForm].name}입니다.`;
  $('v3Forms').hidden = n < 2;
  $('v3Forms').replaceChildren(...forms.map((f, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.form = String(i);
    b.className = i === nowForm ? 'now' : '';
    b.setAttribute('aria-pressed', String(i === picked));
    const name = document.createElement('strong'); name.textContent = f.name;
    const lv = document.createElement('small'); lv.textContent = `+${num(f.level)}부터`;
    b.append(name, lv);
    b.addEventListener('click', () => pick(i));
    return b;
  }));
  return { look, hue };
}

async function show(form) {
  const item = getItem();
  if (!item) return;
  picked = form;
  const { look, hue } = renderSheet(item);
  const my = ++opening;
  setStatus('3D를 불러오는 중…');
  const tint = TINT[metalOf(item, app.M).id] || TINT.steel;
  try {
    if (!viewer) {
      const v = await startViewer($('v3Canvas'), { url: modelUrl(item.part, form), tint, glowHue: hue, still: still() });
      if (my !== opening || $('v3Sheet').hidden) { v.stop(); return; } // 불러오는 사이에 닫았거나 다른 형태를 골랐다
      viewer = v;
      await v.ready;
    } else {
      viewer.setLook({ tint, glowHue: hue });
      await viewer.load(modelUrl(item.part, form));
    }
    if (my === opening) setStatus('');
  } catch {
    if (my === opening) setStatus('3D를 불러오지 못했습니다. 대장간에서는 그림으로 그대로 볼 수 있습니다.');
  }
  void look;
}

function pick(form) { if (form !== picked) show(form); }

export function openView3d() {
  const item = getItem();
  if (!item || isBusy() || !modelCount(item) || !can3d()) return;
  $('v3Sheet').hidden = false;
  $('v3Close').focus({ preventScroll: true });
  show(Math.min(lookNow(item).form.index, modelCount(item) - 1));
}

export function closeView3d() {
  if ($('v3Sheet').hidden) return;
  $('v3Sheet').hidden = true;
  opening++;
  if (viewer) { viewer.stop(); viewer = null; }
  setStatus('');
}

/** 모루 칸의 3D 버튼: 3D 모델이 있는 장비이고 3D를 그릴 수 있는 기기일 때만 보인다 */
export function renderView3d(item) {
  const btn = $('view3dBtn');
  const ok = !!item && modelCount(item) > 0 && can3d();
  btn.hidden = !ok;
  btn.disabled = isBusy();
  if (!ok) closeView3d();
}

export function initView3d(getAnvilItem, busyCheck, itemTitle) {
  getItem = getAnvilItem;
  isBusy = busyCheck;
  titleOf = itemTitle;
  $('view3dBtn').addEventListener('click', (e) => { e.stopPropagation(); openView3d(); });
  $('v3Close').addEventListener('click', closeView3d);
  $('v3Sheet').addEventListener('click', (e) => { if (e.target === $('v3Sheet')) closeView3d(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeView3d(); });
}
