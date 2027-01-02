// 확률표 그리기. 대장간·카드·기록·설명서 화면이 모두 이 함수들을 쓴다(표마다 숫자를 따로 만들지 않는다).
// 숫자는 전부 data/*.json과 src/logic 함수에서 가져온다.
import { PPM, baseProbs, formatPpm } from '../logic/enhance.js';
import { itemChances, blessedChances } from '../logic/cards.js';
import { STONE, materialGrades, openParts } from '../logic/bag.js';
import { refillMinutes } from '../logic/daily.js';
import { blessedId } from '../logic/bless.js';
import { optionSum, valueChances } from '../logic/option.js';
import { FUSION_OUTCOMES, fusionSum } from '../logic/fusion.js';
import { app } from './store.js';
import { GRADE_COLOR } from './art.js';
import { effectText } from './items.js';

/**
 * 카드 충전 간격을 글로(기획서 5-1). daily = 정식 규칙(하루 1번)인가, when = "매일 자정(한국 시간)에" / "10분마다"
 */
export function refillWords(C) {
  const m = refillMinutes(C);
  if (m === 1440) return { daily: true, when: '매일 자정(한국 시간)에' };
  return { daily: false, when: (m % 60 === 0 ? `${m / 60}시간` : `${m}분`) + '마다' };
}

const hasSlot = (slot) => openParts(app.Q).some((p) => p.slot === slot);

/**
 * 지금 만들 수 있는 장비 종류를 글로(숨긴 부위는 빼고 데이터에서 읽는다, 기획서 5-2).
 * 'and' → "무기와 갑옷을" / "무기를", 'or' → "무기나 갑옷" / "무기"
 */
export function slotWords(kind) {
  const w = hasSlot('weapon'), a = hasSlot('armor');
  if (kind === 'and') return w && a ? '무기와 갑옷을' : a ? '갑옷을' : '무기를';
  return w && a ? '무기나 갑옷' : a ? '갑옷' : '무기';
}

const num = (n) => n.toLocaleString('ko-KR');
export const TABLE_LEVELS = [0, 3, 5, 7, 10, 12, 15, 20, 25, 30, 40, 50, 56, 100, 1000, 9999]; // 강화 확률표에 보여 줄 단계

function row(cells) {
  const tr = document.createElement('tr');
  for (const c of cells) { const td = document.createElement('td'); td.append(c); tr.appendChild(td); }
  return tr;
}

function gradeName(gid) {
  const s = document.createElement('span');
  s.textContent = app.C.grades.find((g) => g.id === gid).name;
  s.style.color = GRADE_COLOR[gid];
  return s;
}

/** 강화 확률표(아이템 없이): 단계 | 성공 | 유지 | 하락 | 파괴 */
export function fillEnhanceTable(table, levels = TABLE_LEVELS) {
  const body = table.querySelector('tbody');
  body.replaceChildren(...levels.map((lv) => {
    const p = baseProbs(lv, app.E);
    return row(['+' + lv, formatPpm(p.success), formatPpm(p.stay), formatPpm(p.down), formatPpm(p.destroy)]);
  }));
}

/** 금속별 각성 확률: 금속 | 기본 능력치 | 성공 1회당 각성 */
export function fillAwakenMetalTable(table) {
  table.querySelector('tbody').replaceChildren(...app.M.metals.map((m) => row([m.name, num(m.baseStat), formatPpm(m.awakenPpm)])));
}

/** 각성 종류와 확률·효과 목록 */
export function fillAwakenTypeList(list) {
  const { E, M } = app;
  const total = M.awakenTypes.reduce((a, t) => a + t.weight, 0);
  const top = M.metals[M.metals.length - 1].name;
  const effect = {
    special: [hasSlot('weapon') && `무기: ${M.specials.weapon.join('·')}`, hasSlot('armor') && `갑옷: ${M.specials.armor.join('·')}`].filter(Boolean).join(' / ') + ' 중 하나(같은 확률)', // 숨긴 부위(기획서 5-2)의 것은 적지 않는다
    tier_up: `금속이 한 단계 위로 바뀝니다. ${top}이면 "초월"(기본 능력치 ${M.transcendMultiplier}배)`,
    ancient: `기본 능력치 ${M.ancientMultiplier}배(여러 번 겹칩니다)`,
    mythic_mark: `단계당 강화 배율 ${E.statMultiplierPerLevel} → ${M.mythicMarkMultiplierPerLevel} (1회만, 다시 나오면 고대의 힘으로 대체)`,
  };
  list.replaceChildren(...M.awakenTypes.map((t) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = t.name;
    const p = document.createElement('b');
    p.textContent = formatPpm(Math.round((t.weight / total) * PPM));
    const desc = document.createElement('small');
    desc.textContent = effect[t.id] || '';
    li.append(name, p, desc);
    return li;
  }));
}

/** 카드 등급 확률표: 등급 | 확률 */
export function fillGradeTable(table) {
  table.querySelector('tbody').replaceChildren(...app.C.grades.map((g) => row([gradeName(g.id), formatPpm(g.ppm)])));
}

/** 재료별 획득 확률표: 재료 | 등급 | 카드 1장당 | 그중 축복받은 것(기획서 5-9). only = 보여 줄 재료 id 목록(없으면 전부) */
export function fillItemChanceTable(table, only = null) {
  const { C } = app;
  const grades = materialGrades(C);
  const rows = [];
  const blessed = blessedChances(C, app.B);
  for (const [key, ppm] of Object.entries(itemChances(C))) {
    const [id, qty] = key.split(' x');
    if (only && !only.includes(id)) continue;
    rows.push(row([C.itemNames[id] + (qty ? ` ${qty}개` : ''), gradeName(grades[id]), formatPpm(Math.round(ppm)), blessed[key] ? formatPpm(Math.round(blessed[key])) : '-']));
  }
  table.querySelector('tbody').replaceChildren(...rows);
}

/** 축복받은 재료 안내 한 줄(카드 확률표 아래). 숫자는 data/bless.json */
export function blessNoteText() {
  const { B, C, M, EL, OP } = app;
  const all = Object.keys(C.itemNames).every((id) => B.items.includes(id));
  const kinds = [M.metals.some((m) => B.items.includes(m.id)) && '금속', EL.elements.some((e) => B.items.includes(e.rune)) && '속성 룬', B.items.includes(OP.gem) && C.itemNames[OP.gem]].filter(Boolean);
  const when = all ? '카드에서 재료가 나올 때마다(모든 재료)' : `카드에서 ${kinds.join(' · ')} 중 하나가 나올 때마다`;
  return `${B.prefix} 재료: ${when} ${formatPpm(B.chancePpm)} 확률로 "${B.prefix}" 것이 됩니다. 카드마다 숫자를 하나 더 뽑아 따로 판정하며, 위의 등급·재료 확률은 바뀌지 않습니다. "그중 축복" 칸은 카드 1장에서 그 재료가 ${B.prefix} 것으로 나올 확률입니다. 숨은 보정이나 천장은 없습니다.`;
}

/**
 * 강화할 때 쓰는 축복받은 재료의 효과표: 재료 | 보통 | 축복받았을 때 (기획서 5-9).
 * 글은 아이템 칸과 같은 함수(effectText)로 만들고, 숫자는 data/enhance.json과 data/bless.json에서 읽는다.
 */
export function fillBlessUseTable(table) {
  const { B, C, E } = app;
  table.querySelector('tbody').replaceChildren(
    row([C.itemNames[STONE], '강화 비용', `전부 ${B.prefix} 것으로 내면 성공 +${formatPpm(B.enhance.stoneBoostPpm)}p`]),
    ...Object.keys(E.items).map((id) => row([E.items[id].name, effectText(id), effectText(blessedId(id))])));
}

/** 효과표 아래의 안내 글 */
export function blessUseNoteText() {
  const { B, E } = app;
  return `${B.prefix} 강화석·아이템은 쓴 그 한 번의 강화에만 위 효과를 줍니다. 고르거나 올리는 즉시 강화 버튼 위의 확률이 바뀌어 보이고, 그 확률 그대로 판정합니다. 성공은 100%에서 멈추며, 아이템은 보통 것과 합쳐 한 번에 ${E.maxItemsPerAttempt}개까지입니다. 쓴 것은 그 시도의 기록에 남아 검증에서 다시 계산됩니다. 숨은 보정이나 천장은 없습니다.`;
}

/** 장비 등급의 점수표: 붙은 것 | 점수 (기획서 5-8) */
export function fillRankPointTable(table) {
  const P = app.R.points;
  table.querySelector('tbody').replaceChildren(
    row(['특수 효과 1개 (각성)', `${P.special}점`]), row(['옵션 1칸 (옵션 보석)', `${P.option}점`]),
    row(['전설 옵션 1칸', `${P.optionLegend}점`]), row(['속성 (속성 룬)', `${P.element}점`]),
    row(['합성 옵션 (무기 합성)', `${P.fusion}점`]),
    row([`${app.B.prefix} 금속 1개 (만들 때 넣은 것)`, `+${P.blessMetal}점`]), row([`${app.B.prefix} 룬으로 붙인 속성`, `+${P.blessElement}점`]),
    row([`${app.B.prefix} 보석으로 뽑은 옵션 1칸`, `+${P.blessOption}점`]));
}

/** 장비 등급표: 등급 | 필요 점수 | 능력치 추가 */
export function fillRankTable(table) {
  table.querySelector('tbody').replaceChildren(...app.R.ranks.map((r) => {
    const chip = document.createElement('span');
    chip.className = 'rank-chip';
    chip.style.setProperty('--rc', r.color);
    chip.textContent = r.id;
    return row([chip, `${r.min}점 이상`, r.bonusPpm ? '+' + formatPpm(r.bonusPpm) : '없음']);
  }));
}

/** 옵션 보석 확률표: 옵션 | 나올 확률 | 수치(값마다의 확률). 마지막 줄은 합계 */
export function fillOptionTable(table) {
  const { OP } = app;
  const rows = OP.table.map((t) => {
    const name = document.createElement('span');
    name.textContent = (t.legend ? '전설 · ' : '') + t.name;
    if (t.legend) name.className = 'opt-legend';
    const c = valueChances(t);
    const each = c.low === c.high ? `값마다 ${formatPpm(c.low)}` : `값마다 ${formatPpm(c.low)}~${formatPpm(c.high)}`;
    const value = document.createElement('span');
    const sub = document.createElement('small');
    sub.className = 'opt-each';
    sub.textContent = each;
    value.append(`+${t.min}~${t.max}${t.unit || ''}`, sub);
    return row([name, formatPpm(t.ppm), value]);
  });
  const sum = optionSum(OP);
  const total = row(['합계', formatPpm(sum), '']);
  total.className = 'sum-row' + (sum === PPM ? '' : ' bad');
  table.querySelector('tbody').replaceChildren(...rows, total);
}

/** 합성 옵션 확률표(기획서 5-10): 옵션 | 나올 확률 | 수치(값마다의 확률). 마지막 줄은 합계 */
export function fillFusionTable(table) {
  const { FU } = app;
  const rows = FU.table.map((t) => {
    const c = valueChances(t);
    const value = document.createElement('span');
    const sub = document.createElement('small');
    sub.className = 'opt-each';
    sub.textContent = c.low === c.high ? `값마다 ${formatPpm(c.low)}` : `값마다 ${formatPpm(c.low)}~${formatPpm(c.high)}`;
    value.append(`+${t.min}~${t.max}${t.unit || ''}`, sub);
    return row([t.name, formatPpm(t.ppm), value]);
  });
  const sum = optionSum(FU);
  const total = row(['합계', formatPpm(sum), '']);
  total.className = 'sum-row' + (sum === PPM ? '' : ' bad');
  table.querySelector('tbody').replaceChildren(...rows, total);
}

/** 합성 결과 확률표: 결과 | 확률 | 일어나는 일. what = 결과마다의 설명 글. 마지막 줄은 합계 */
export function fillFusionOutcomeTable(table, what) {
  const { FU } = app;
  const rows = FUSION_OUTCOMES.map((k) => row([FU.outcomeNames[k], formatPpm(FU.outcomes[k]), what[k]]));
  const sum = fusionSum(FU);
  const total = row(['합계', formatPpm(sum), '']);
  total.className = 'sum-row' + (sum === PPM ? '' : ' bad');
  table.querySelector('tbody').replaceChildren(...rows, total);
}
