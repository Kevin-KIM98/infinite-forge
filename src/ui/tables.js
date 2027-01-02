// 확률표 그리기. 대장간·카드·기록·설명서 화면이 모두 이 함수들을 쓴다(표마다 숫자를 따로 만들지 않는다).
// 숫자는 전부 data/*.json과 src/logic 함수에서 가져온다.
import { PPM, baseProbs, formatPpm } from '../logic/enhance.js';
import { itemChances } from '../logic/cards.js';
import { materialGrades } from '../logic/bag.js';
import { optionSum, valueChances } from '../logic/option.js';
import { app } from './store.js';
import { GRADE_COLOR } from './art.js';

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
    special: `무기: ${M.specials.weapon.join('·')} / 갑옷: ${M.specials.armor.join('·')} 중 하나(같은 확률)`,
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

/** 재료별 획득 확률표: 재료 | 등급 | 카드 1장당. only = 보여 줄 재료 id 목록(없으면 전부) */
export function fillItemChanceTable(table, only = null) {
  const { C } = app;
  const grades = materialGrades(C);
  const rows = [];
  for (const [key, ppm] of Object.entries(itemChances(C))) {
    const [id, qty] = key.split(' x');
    if (only && !only.includes(id)) continue;
    rows.push(row([C.itemNames[id] + (qty ? ` ${qty}개` : ''), gradeName(grades[id]), formatPpm(Math.round(ppm))]));
  }
  table.querySelector('tbody').replaceChildren(...rows);
}

/** 장비 등급의 점수표: 붙은 것 | 점수 (기획서 5-8) */
export function fillRankPointTable(table) {
  const P = app.R.points;
  table.querySelector('tbody').replaceChildren(
    row(['특수 효과 1개 (각성)', `${P.special}점`]), row(['옵션 1칸 (옵션 보석)', `${P.option}점`]),
    row(['전설 옵션 1칸', `${P.optionLegend}점`]), row(['속성 (속성 룬)', `${P.element}점`]));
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
