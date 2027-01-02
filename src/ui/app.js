// 시작점: 데이터·저장을 불러오고 다섯 화면(대장간·카드·가방·합성·기록)을 잇는다.
import { STONE, countOf, grantStarter } from '../logic/bag.js';
import { blessedId } from '../logic/bless.js';
import { app, loadState, save, ensureToday, assignLooks } from './store.js';
import { preloadImages } from './art.js';
import { initForge, renderForge, renderSeedLine } from './forge.js';
import { initCards, renderCards } from './cards.js';
import { initBag, renderBag } from './bagview.js';
import { initVerify, renderVerify } from './verify.js';
import { initFusion, renderFusion } from './fusion.js';
import { skipStartIfReload, initGuide, renderStart, startFailed } from './guide.js';
import { initMusic } from './music.js';

const $ = (id) => document.getElementById(id);
const loadJson = async (name) => (await fetch(new URL('../../data/' + name, import.meta.url))).json();
const SCREENS = { forge: 'screenForge', cards: 'screenCards', bag: 'screenBag', fusion: 'screenFusion', verify: 'screenVerify' };
let current = 'forge';

function refresh() {
  $('stones').textContent = countOf(app.state.bag, STONE).toLocaleString('ko-KR');
  const bs = countOf(app.state.bag, blessedId(STONE)); // 축복받은 강화석(기획서 5-9)
  $('stonesBless').hidden = bs === 0;
  $('stonesBless').textContent = bs.toLocaleString('ko-KR');
  $('stonesBless').setAttribute('aria-label', `축복받은 강화석 ${bs}개`);
  const warn = $('warn');
  warn.hidden = app.canRoll && !app.saveFailed;
  if (!app.canRoll) warn.textContent = '이 주소에서는 검증 가능한 난수를 만들 수 없어 강화와 카드 뽑기가 잠겨 있습니다. https 주소(테스트 주소)로 열어 주세요.';
  else if (app.saveFailed) warn.textContent = '이 브라우저에 저장하지 못했습니다. 창을 닫으면 진행이 사라질 수 있습니다.';
  renderForge();
  renderCards();
  renderBag();
  renderFusion();
  renderVerify();
  renderSeedLine();
  renderStart();
}

function go(tab) {
  current = tab;
  for (const [key, id] of Object.entries(SCREENS)) $(id).hidden = key !== tab;
  for (const b of document.querySelectorAll('.tabs button')) {
    b.classList.toggle('on', b.dataset.tab === tab);
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  refresh();
}

async function start() {
  skipStartIfReload();
  try {
    [app.E, app.M, app.C, app.Q, app.O, app.F, app.EL, app.OP, app.R, app.B, app.FU] = await Promise.all(['enhance.json', 'metals.json', 'cards.json', 'equipment.json', 'ornaments.json', 'effects.json', 'elements.json', 'options.json', 'ranks.json', 'bless.json', 'fusion.json'].map(loadJson));
  } catch {
    $('itemName').textContent = '데이터를 불러오지 못했습니다';
    startFailed();
    return;
  }
  app.state = loadState();
  app.refresh = refresh;
  app.go = go;
  if (grantStarter(app.state, app.C)) save();
  await ensureToday();
  await assignLooks();

  initForge();
  initCards();
  initBag();
  initFusion();
  initVerify();
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => go(b.dataset.tab));
  preloadImages(refresh);
  go(current);
  initGuide();
  initMusic(); // 배경 음악: 화면을 처음 누르면 시작(기획서 5-6-0)

  // 자정이 지나면 카드 충전·시드 교체. 화면을 다시 볼 때와 1분마다 확인한다.
  const tick = async () => { await ensureToday(); refresh(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  setInterval(tick, 60_000);
}

start();
