// 시작 화면과 게임 설명서 7장.
// 설명서의 숫자는 글로 적어 두지 않고 전부 data/*.json과 src/logic 함수에서 읽는다(규칙을 바꾸면 설명서도 같이 바뀐다).
// 확률표는 기록 화면과 같은 함수(tables.js)로 그린다.
import { formatPpm, stoneCost } from '../logic/enhance.js';
import { itemChances } from '../logic/cards.js';
import { materialGrades, openParts, shownItems } from '../logic/bag.js';
import { blessedId } from '../logic/bless.js';
import { SIGMA_LIMIT } from '../logic/stats.js';
import { app, save } from './store.js';
import { IMG, loaded, GRADE_COLOR, METAL_COLOR, itemIcon, materialIcon } from './art.js';
import { OUTCOME } from './forge.js';
import { effectText } from './items.js';
import { fillEnhanceTable, fillAwakenMetalTable, fillAwakenTypeList, fillGradeTable, fillOptionTable, fillRankTable, blessNoteText, slotWords, refillWords } from './tables.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');
const STARTED_KEY = 'infinite-forge-started'; // 이 창에서 이미 "시작하기"를 눌렀는가(새로 고침 때 시작 화면을 건너뛴다)

let page = 0;
let iconsReady = false; // 설명서의 아이템 아이콘을 이미지로 바꿨는가(이미지가 늦게 불러와질 수 있다)
let firstRun = false; // 첫 실행 때 자동으로 열린 설명서인가(마지막 장의 버튼이 "시작하기"가 된다)

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const p = (text) => el('p', null, text);
const h3 = (text) => el('h3', null, text);
const ul = (items) => { const u = el('ul', 'g-list'); for (const t of items) u.appendChild(typeof t === 'string' ? el('li', null, t) : t); return u; };
function table(heads, cls) {
  const t = el('table', cls);
  const tr = el('tr');
  for (const h of heads) tr.appendChild(el('th', null, h));
  t.append(el('thead'), el('tbody'));
  t.firstChild.appendChild(tr);
  return t;
}
const colored = (text, color) => { const b = el('b', null, text); b.style.color = color; return b; };
const line = (...parts) => { const li = el('li'); li.append(...parts); return li; };

/** 7장의 제목과 내용. build()가 돌려주는 것들을 그 장에 넣는다. */
const PAGES = [
  {
    title: '이 게임은',
    build: () => {
      const { E, C, M } = app;
      return [
        p(`카드로 재료를 모아 ${slotWords('and')} 만들고, 끝없이 강화해 세상에 하나뿐인 장비를 만드는 대장장이 게임입니다.`),
        h3('하루의 흐름'),
        ul([
          `카드 ${C.dailyCards}장을 뽑아 금속과 재료를 모읍니다.`,
          `같은 금속 ${M.craftCost}개로 장비를 만듭니다.`,
          '강화석으로 장비를 강화합니다. 강화 단계에는 끝이 없습니다.',
        ]),
        h3('이 게임의 약속'),
        ul([
          '확률은 전부 공개합니다. 강화 버튼 위에 이번 시도의 확률이 항상 보입니다.',
          '연속 실패 보정이나 천장 같은 숨은 규칙이 없습니다.',
          '나온 숫자를 매번 보여 주고, 다음 날 직접 검증할 수 있습니다.',
        ]),
        h3('나만의 장비'),
        ul([
          `강화에 성공할 때마다 능력치가 ${E.statMultiplierPerLevel}배가 됩니다.`,
          '강화할수록 장비의 형태가 바뀌고 빛·오라·광륜이 더해집니다. 빛의 색은 장비마다 다릅니다. "3D" 버튼으로 돌려 볼 수 있습니다.',
          '강화에 성공하면 가끔 "각성"이 일어나 하급 금속도 최상급이 될 수 있습니다.',
        ]),
      ];
    },
  },
  {
    title: '매일 카드 뽑기',
    build: () => {
      const { C } = app;
      const kit = Object.entries(C.starterKit).map(([id, n]) => `${C.itemNames[id]} ${n}개`).join(', ');
      const t = table(['카드 등급', '확률']);
      fillGradeTable(t);
      const pools = ul(C.grades.map((g) => line(colored(g.name, GRADE_COLOR[g.id]), ' — ',
        g.pool.map((e) => C.itemNames[e.item] + (e.qty > 1 ? ` ${e.qty}개` : '')).join(', '))));
      return [
        ul([
          `${refillWords(C).when} 카드 ${C.dailyCards}장이 들어옵니다.` + (refillWords(C).daily ? '' : ' 지금은 테스트 설정이며, 정식 규칙은 하루 1번(한국 시간 자정)입니다.'),
          `안 연 카드는 ${C.dailyCards * C.maxStoredDays}장까지 쌓입니다.`,
          `카드는 ${app.F.card.table.size}장씩 펼쳐 놓고, 골라서 열거나 한꺼번에 엽니다. 결과는 펼쳐지는 순간에 정해지며 어느 카드를 먼저 열어도 같습니다. 재료는 카드를 열 때 들어옵니다.`,
          `${app.F.card.table.hintGrades.map((id) => (C.grades.find((g) => g.id === id) || {}).name).filter(Boolean).join('·')} 등급의 카드는 열기 전부터 둘레에 그 등급 색의 빛이 돕니다. 미리 알 수 있는 것은 등급뿐이고, 어떤 재료인지는 열어야 압니다.`,
          `처음 시작할 때 한 번, 시작 선물로 ${kit}를 받습니다.`,
        ]),
        h3('등급별 확률'),
        t,
        h3('등급마다 나오는 것'),
        pools,
        el('p', 'g-note', '재료 하나하나의 확률은 카드 화면의 "카드 확률표"에 있습니다. 숨은 보정이나 천장은 없습니다.'),
        h3(`${app.B.prefix} 재료`),
        p(blessNoteText()),
        el('p', 'g-note', `${app.B.prefix} 재료는 가방에 따로 쌓이고 금빛으로 보입니다. 보통 재료와 똑같이 씁니다. 금속·룬·보석은 장비에 쓰면 장비 등급 점수를 더 주고("재료와 장비" 장), 강화석과 강화 아이템은 쓴 그 한 번의 강화를 더 좋게 합니다("강화" 장).`),
      ];
    },
  },
  {
    title: '장비 만들기',
    build: () => {
      const { C, M, Q, E } = app;
      const grades = materialGrades(C);
      const t = table(['금속', '나오는 카드', '기본 능력치']);
      const body = t.querySelector('tbody');
      for (const m of M.metals) {
        const tr = el('tr');
        const name = el('td');
        let sw = materialIcon(m.id, m.name);
        if (sw) sw.classList.add('g-ico');
        else { sw = el('span', 'g-sw'); sw.style.background = METAL_COLOR[m.id]; }
        name.append(sw, m.name);
        const grade = el('td');
        const g = C.grades.find((x) => x.id === grades[m.id]);
        grade.appendChild(colored(g.name, GRADE_COLOR[g.id]));
        tr.append(name, grade, el('td', null, num(m.baseStat)));
        body.appendChild(tr);
      }
      const runeGrade = C.grades.find((x) => x.id === grades[app.EL.elements[0].rune]);
      const OP = app.OP;
      const gemGrade = C.grades.find((x) => x.id === grades[OP.gem]);
      const optT = table(['옵션', '나올 확률', '수치']);
      fillOptionTable(optT);
      const rankT = table(['등급', '필요 점수', '능력치 추가']);
      fillRankTable(rankT);
      const partsOf = (slot) => openParts(Q).filter((x) => x.slot === slot).map((x) => x.name).join(' · '); // 숨긴 부위는 적지 않는다
      return [
        p(`같은 금속 ${M.craftCost}개로 장비 하나를 만듭니다. 가방 화면에서 금속과 부위를 골라 "만들기"를 누릅니다.`),
        h3('만들 수 있는 부위'),
        ul([
          partsOf('weapon') && `무기(${Q.statNames.weapon}): ${partsOf('weapon')}`,
          partsOf('armor') && `갑옷(${Q.statNames.armor}): ${partsOf('armor')}`,
        ].filter(Boolean)),
        h3('금속별 기본 능력치'),
        t,
        el('p', 'g-note', `좋은 금속일수록 기본 능력치가 높고 귀합니다. 강화 1단계마다 능력치가 ${E.statMultiplierPerLevel}배가 됩니다. 만든 장비는 가방에서 "모루에 올리기"로 대장간에 올립니다.`),
        h3('속성 룬'),
        p(`${runeGrade ? runeGrade.name + ' ' : ''}카드에서 나오는 룬(${app.EL.elements.map((e) => e.name).join(' · ')})을 대장간의 "속성" 버튼으로 장비에 바르면 그 속성이 붙습니다. 룬 ${num(app.EL.runeCost)}개를 쓰고 100% 확정입니다.`),
        el('p', 'g-note', `속성은 이펙트의 색과 이름표를 바꾸고, 장비 등급 점수 ${num(app.R.points.element)}점을 줍니다. 확률은 그대로입니다. 다른 룬을 바르면 속성이 바뀌고, 전에 쓴 룬은 돌아오지 않습니다.`),
        h3('옵션 보석'),
        p(`${gemGrade ? gemGrade.name + ' ' : ''}카드에서 나오는 ${C.itemNames[OP.gem]}을 대장간의 "옵션" 버튼에서 쓰면, 장비의 옵션 칸(장비마다 ${num(OP.slots)}개) 하나에 아래 확률로 옵션이 붙습니다. 보석 ${num(OP.gemCost)}개를 씁니다.`),
        optT,
        el('p', 'g-note', '수치는 범위 안의 정수가 같은 확률입니다. 몇 번을 뽑아도 확률은 표 그대로입니다(숨은 보정·천장 없음). 이미 옵션이 있는 칸을 다시 뽑으면 전의 옵션은 사라집니다. 옵션의 수치는 전투가 생기면 작동합니다.'),
        h3('장비 등급 (F ~ SSS)'),
        p(`장비에 붙은 것을 점수로 세어 등급을 매깁니다: 특수 효과(각성) ${num(app.R.points.special)}점, 옵션 ${num(app.R.points.option)}점(전설 옵션 ${num(app.R.points.optionLegend)}점), 속성 ${num(app.R.points.element)}점. 등급이 높을수록 능력치가 더 붙습니다.`),
        rankT,
        el('p', 'g-note', '등급은 확률을 쓰지 않는 계산입니다. 같은 것이 붙은 장비는 언제나 같은 등급이고, 강화·각성·카드 확률은 등급과 상관없이 그대로입니다.'),
        h3(`${app.B.prefix} 재료로 만들면`),
        ul([
          `${app.B.prefix} 금속: 장비를 만들 때 넣은 1개마다 등급 점수 +${num(app.R.points.blessMetal)}점(장비 하나에 최대 ${num(app.R.points.blessMetal * M.craftCost)}점). 보통 금속과 섞어 쓸 수 있고, ${num(M.craftCost)}개 모두 ${app.B.prefix} 것이면 이름 앞에 "${app.B.prefix}"이 붙습니다.`,
          `${app.B.prefix} 룬: 속성 점수에 +${num(app.R.points.blessElement)}점. 같은 속성이 이미 붙은 장비에도 바를 수 있습니다.`,
          `${app.B.prefix} 보석: 그 보석으로 뽑은 칸에 +${num(app.R.points.blessOption)}점. 옵션의 종류와 수치는 보통 보석과 같은 확률표입니다.`,
        ]),
        el('p', 'g-note', `${app.B.prefix} 금속·룬·보석은 등급 점수만 더합니다. 강화·각성·옵션 확률은 바꾸지 않습니다. 확률을 바꾸는 것은 ${app.B.prefix} 강화석과 강화 아이템뿐이고, 쓴 그 한 번만입니다("강화" 장).`),
      ];
    },
  },
  {
    title: '강화 규칙',
    build: () => {
      const { E, C } = app;
      const t = table(['단계', '성공', '유지', '하락', '파괴'], 'g-wide');
      fillEnhanceTable(t);
      const chances = itemChances(C);
      const items = el('ul', 'g-items');
      for (const [id, def] of Object.entries(E.items)) {
        const li = el('li');
        li.dataset.item = id;
        const text = el('div');
        text.append(el('b', null, def.name), el('span', null, effectText(id)),
          el('span', 'g-bless', `${app.B.prefix} 것: ${effectText(blessedId(id))}`),
          el('small', null, `카드 1장당 ${formatPpm(Math.round(chances[id] || 0))}`));
        li.append(itemIcon(id, def.name), text);
        items.appendChild(li);
      }
      const costAt = E.stoneCostPerLevels * 4;
      return [
        p('대장간에서 "강화하기"를 누르면 네 가지 중 하나가 나옵니다. 누르기 전에 이번 시도의 확률 네 개가 항상 보입니다.'),
        ul([
          line(colored(OUTCOME.success.name, OUTCOME.success.color), ` — 단계가 1 오르고 능력치가 ${E.statMultiplierPerLevel}배가 됩니다.`),
          line(colored(OUTCOME.stay.name, OUTCOME.stay.color), ' — 그대로입니다.'),
          line(colored(OUTCOME.down.name, OUTCOME.down.color), ` — 단계가 1 내려갑니다. +${E.downFromLevel}부터 생깁니다.`),
          line(colored(OUTCOME.destroy.name, OUTCOME.destroy.color), ` — 장비가 사라집니다. +${E.destroyFromLevel}부터 생깁니다. +${E.destroyFromLevel - 1}까지는 사라지지 않습니다. 사라진 장비의 기록은 가방의 "묘지"에 남습니다.`),
        ]),
        p(`누르면 망치질 ${app.F.sequence.hits}번 뒤에 결과가 나옵니다. 결과는 누른 순간 이미 정해져 저장되므로, 버튼을 한 번 더 눌러 건너뛰어도 똑같습니다. 매번 바로 보고 싶으면 화면을 아래로 내려 "연출 줄이기"를 켜세요. 효과음은 그 아래의 "소리" 스위치로 끄고 켭니다.`),
        h3('단계별 확률 (아이템 없이)'),
        t,
        el('p', 'g-note', `아무리 높아져도 성공 확률은 ${formatPpm(E.minSuccessPpm)} 아래로 내려가지 않고, 파괴 확률은 ${formatPpm(E.maxDestroyPpm)}를 넘지 않습니다.`),
        h3('강화석'),
        p(`한 번 강화할 때 +0에서는 ${stoneCost(0, E)}개가 들고, ${E.stoneCostPerLevels}단계마다 1개씩 늘어납니다(+${costAt}에서는 ${stoneCost(costAt, E)}개). 결과와 상관없이 사라집니다.`),
        p(`${app.B.prefix} 강화석: 한 번에 드는 강화석을 전부 ${app.B.prefix} 것으로 내면 그 한 번의 성공이 ${formatPpm(app.B.enhance.stoneBoostPpm)}p 오릅니다. 아이템 칸을 누르면 맨 위에 켜는 줄이 나옵니다(가졌을 때만). 보통 것과 섞어 낼 수는 없습니다.`),
        h3('강화 아이템'),
        p(`강화 버튼 위의 칸에 한 번에 ${E.maxItemsPerAttempt}개까지 올릴 수 있습니다. 올리는 즉시 확률이 바뀌어 보이고, 강화를 누르면 결과와 상관없이 사라집니다. 올려도 확률이 바뀌지 않는 아이템은 올릴 수 없습니다.`),
        items,
        el('p', 'g-note', `카드에서 나올 때마다 ${formatPpm(app.B.chancePpm)} 확률로 "${app.B.prefix}" 것이 나옵니다. 보통 것과 똑같이 올리고, 효과는 위의 금빛 줄과 같습니다. 올리는 즉시 바뀐 확률이 보이며, 그 확률 그대로 판정합니다.`),
      ];
    },
  },
  {
    title: '각성',
    build: () => {
      const t = table(['금속', '기본 능력치', '성공 1회당 각성']);
      fillAwakenMetalTable(t);
      const types = el('ul', 'info-list');
      fillAwakenTypeList(types);
      return [
        p('강화에 성공할 때마다 아래 확률로 "각성"이 일어납니다. 하급 금속일수록 잘 일어나서, 철로 만든 장비도 최상급이 될 수 있습니다. 이 확률도 강화 버튼 위에 항상 보입니다.'),
        h3('금속별 각성 확률'),
        t,
        h3('각성이 일어나면 아래 중 하나'),
        types,
        el('p', 'g-note', '특수 효과는 지금은 이름만 기록됩니다. 보스 전투가 생기면 작동합니다. 각성 이력은 대장간의 "장비 정보"에서 볼 수 있습니다.'),
      ];
    },
  },
  {
    title: '확률은 이렇게 확인',
    build: () => [
      p('"표에 적힌 확률"과 "실제로 돌아가는 확률"이 같다는 것을 직접 확인할 수 있습니다.'),
      h3('강화할 때'),
      ul([
        '강화 버튼 위에 이번 시도의 성공·유지·하락·파괴 확률이 항상 보입니다. "자세히"를 누르면 합계 100%와 각 결과의 뜻이 펼쳐집니다. 아이템을 올리면 바뀐 확률이 바로 보입니다.',
        '결과마다 0.0000 ~ 99.9999 사이의 "나온 숫자"와 그 숫자가 떨어진 구간을 보여 줍니다.',
      ]),
      h3('"기록" 화면에서'),
      ul([
        '오늘의 시드 해시: 오늘의 모든 숫자를 정하는 비밀 시드의 지문을 뽑기 전에 공개합니다.',
        '날이 바뀌면 비밀 시드가 공개됩니다. "검증하기"를 누르면 어제의 해시·숫자·결과를 전부 다시 계산해 맞는지 알려 줍니다.',
        '시드와 계산식을 보여 주므로 게임 밖에서도 직접 계산해 볼 수 있습니다.',
        `기대 대 실제: 확률대로라면 나왔어야 할 횟수와 실제 횟수를 나란히 보여 주고, 차이가 정상 범위(표준편차의 ${SIGMA_LIMIT}배)인지 표시합니다.`,
        '강화·각성·카드 확률표 전체가 모여 있습니다.',
      ]),
      el('p', 'g-note', '화면에 보이는 확률과 실제 판정은 같은 계산을 씁니다. 표시용 숫자를 따로 두지 않습니다.'),
    ],
  },
  {
    title: '앞으로',
    build: () => [
      p('지금은 대장간만 열려 있습니다. 여기서 만든 장비는 다음 단계에서 그대로 쓰입니다.'),
      h3('다음 계획'),
      ul([
        '3D 보스 사냥(혼자): 만든 장비를 들고 보스와 싸웁니다. 장비의 능력치가 그대로 전투력이 됩니다.',
        '여럿이 함께하는 보스 레이드와 장비 랭킹.',
        '각성으로 얻은 특수 효과가 전투에서 작동합니다.',
      ]),
      el('p', 'g-note', '아직 계획이며 바뀔 수 있습니다. 지금 만든 장비와 기록은 이 기기에 저장됩니다.'),
    ],
  },
];

function pagesEl() { return $('guidePages'); }

function showPage(i, smooth = true) {
  page = Math.max(0, Math.min(PAGES.length - 1, i));
  const box = pagesEl();
  const calm = !smooth || matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({ left: page * box.clientWidth, behavior: calm ? 'instant' : 'smooth' });
  renderChrome();
}

function renderChrome() {
  $('guideNo').textContent = `${page + 1} / ${PAGES.length}`;
  $('guideTitle').textContent = PAGES[page].title;
  $('guidePrev').disabled = page === 0;
  const last = page === PAGES.length - 1;
  $('guideNext').textContent = last ? (firstRun ? '시작하기' : '닫기') : '다음';
  [...$('guideDots').children].forEach((d, i) => d.classList.toggle('on', i === page));
}

export function openGuide(auto = false) {
  firstRun = auto;
  $('guide').hidden = false;
  for (const a of pagesEl().children) a.scrollTop = 0;
  showPage(0, false);
  $('guideBox').focus({ preventScroll: true });
}

function closeGuide() {
  $('guide').hidden = true;
}

function enterGame() {
  $('startScreen').hidden = true;
  try { sessionStorage.setItem(STARTED_KEY, '1'); } catch { /* 저장이 막힌 브라우저: 다음에도 시작 화면을 보여 준다 */ }
}

/** 같은 창에서 새로 고침한 경우 시작 화면을 건너뛴다. 데이터를 불러오기 전에 부른다. */
export function skipStartIfReload() {
  try { if (sessionStorage.getItem(STARTED_KEY) === '1') $('startScreen').hidden = true; } catch { /* 그대로 보여 준다 */ }
}

/** 데이터를 불러오지 못했을 때 */
export function startFailed() {
  $('startInfo').textContent = '데이터를 불러오지 못했습니다. 잠시 뒤 새로 고침해 주세요.';
}

export function renderStart() {
  if (!iconsReady && loaded.items) {
    iconsReady = true;
    for (const li of document.querySelectorAll('.g-items li')) li.firstChild.replaceWith(itemIcon(li.dataset.item, app.E.items[li.dataset.item].name));
  }
  if ($('startScreen').hidden) return;
  const { state, C } = app;
  $('startBg').classList.toggle('has-img', loaded.hit);
  if (loaded.hit) $('startBg').style.backgroundImage = `url("${IMG.hit}")`;
  const left = state.cards.left;
  const rw = refillWords(C);
  $('startInfo').textContent = (left > 0 ? `${rw.daily ? '오늘 ' : ''}뽑을 카드 ${left}장` : rw.daily ? `오늘 카드는 다 뽑았습니다(매일 ${C.dailyCards}장)` : `카드를 다 뽑았습니다(${rw.when} ${C.dailyCards}장)`)
    + (shownItems(state, app.Q).length ? ` · 장비 ${num(shownItems(state, app.Q).length)}개` : '');
}

export function initGuide() {
  // 7장을 한 번 만들어 둔다(숫자는 이때 데이터에서 읽는다)
  const box = pagesEl();
  box.replaceChildren(...PAGES.map((pg, i) => {
    const a = el('article', 'guide-page');
    a.setAttribute('aria-label', `${i + 1}장 ${pg.title}`);
    a.append(...pg.build());
    return a;
  }));
  $('guideDots').replaceChildren(...PAGES.map(() => el('i')));

  let ticking = false;
  box.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth));
      if (i !== page && i >= 0 && i < PAGES.length) { page = i; renderChrome(); }
    });
  });
  window.addEventListener('resize', () => { if (!$('guide').hidden) showPage(page, false); });

  $('guidePrev').addEventListener('click', () => showPage(page - 1));
  $('guideNext').addEventListener('click', () => {
    if (page < PAGES.length - 1) { showPage(page + 1); return; }
    closeGuide();
    if (firstRun) enterGame();
  });
  $('guideClose').addEventListener('click', closeGuide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('guide').hidden) closeGuide(); });
  $('helpBtn').addEventListener('click', () => openGuide(false));

  const startBtn = $('startBtn'), guideBtn = $('startGuide');
  startBtn.disabled = false;
  guideBtn.disabled = false;
  startBtn.addEventListener('click', enterGame);
  guideBtn.addEventListener('click', () => openGuide(false));
  renderStart();

  // 첫 실행: 시작 화면 위에 설명서를 한 번 자동으로 연다
  if (!$('startScreen').hidden && !app.state.guideSeen) {
    app.state.guideSeen = true;
    save();
    openGuide(true);
  }
}
