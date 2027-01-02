// 장비 설명의 글(기획서 5-2-2). 대장간의 "장비 정보"와 가방의 장비 설명이 같은 함수를 쓴다 — 두 곳의 말이 달라지지 않게.
// 숫자는 전부 src/logic 함수와 data/*.json에서 가져온다. 이 파일에는 확률·능력치 숫자를 적지 않는다.
// 보기 전용이다: 아무것도 바꾸지 않고 난수를 쓰지 않는다.
import { formatPpm } from '../logic/enhance.js';
import { previewAttempt } from '../logic/attempt.js';
import { metalOf } from '../logic/awaken.js';
import { dayLabel } from '../logic/daily.js';
import { STONE, countOf } from '../logic/bag.js';
import { elementOf } from '../logic/element.js';
import { blessOf } from '../logic/bless.js';
import { optionSlots } from '../logic/option.js';
import { fusionOf } from '../logic/fusion.js';
import { app } from './store.js';
import { fmtStat, statOf, itemRank, rankChip, OUTCOME } from './forge.js';
import { optionInfoText } from './options.js';

const num = (n) => n.toLocaleString('ko-KR');
const historyOf = (item) => item.history || { attempts: 0, success: 0, stay: 0, down: 0 };

/** "시도 12회 — 성공 9 · 유지 2 · 하락 1 · 만든 날 …" */
export function historyBody(item) {
  const h = historyOf(item);
  return `시도 ${num(h.attempts)}회 — 성공 ${num(h.success)} · 유지 ${num(h.stay)} · 하락 ${num(h.down)}` + (item.madeDay != null ? ` · 만든 날 ${dayLabel(item.madeDay)}` : '');
}

/** "공격력 = 철 기본 10 × 강화 1.16배 9번 × 등급 D 1.05배 = 37.5" — 능력치가 어떻게 나왔는지 */
export function statFormulaText(item) {
  const { E, M } = app, metal = metalOf(item, M), rank = itemRank(item);
  const perLevel = item.mythicMark ? M.mythicMarkMultiplierPerLevel : E.statMultiplierPerLevel;
  return `${app.Q.statNames[item.slot]} = ${metal.name} 기본 ${num(metal.baseStat)}`
    + (item.ancient ? ` × 고대의 힘 ${M.ancientMultiplier}배 ${item.ancient}번` : '')
    + (item.transcend ? ` × 초월 ${M.transcendMultiplier}배 ${item.transcend}번` : '')
    + ` × 강화 ${perLevel}배 ${num(item.level)}번${item.mythicMark ? '(신화 각인)' : ''}`
    + (rank.bonusPpm ? ` × 등급 ${rank.id} ${rank.multiplier}배` : '') + ` = ${fmtStat(statOf(item))}`;
}

/** "D · 2점 (속성 1점 + …) · 능력치 +5% · 다음 C 등급까지 1점" — 점수가 어디서 나왔는지(기획서 5-8). withId가 false면 앞의 등급 글자를 뺀다(등급 딱지가 바로 앞에 있을 때) */
export function rankBody(item, withId = true) {
  const rank = itemRank(item);
  const unit = { special: '개', option: '칸', optionLegend: '칸', element: '', fusion: '', blessMetal: '개', blessElement: '', blessOption: '칸' };
  const from = rank.parts.map((x) => `${x.name} ${unit[x.id] ? x.count + unit[x.id] + ' ' : ''}${x.points}점`).join(' + ');
  return `${withId ? rank.id + ' · ' : ''}${rank.points}점${from ? ` (${from})` : ''} · 능력치 ${rank.bonusPpm ? '+' + formatPpm(rank.bonusPpm) : '추가 없음'}`
    + (rank.next ? ` · 다음 ${rank.next.id} 등급까지 ${rank.next.need}점` : ' · 가장 높은 등급입니다');
}

/** 등급 점수를 주는 것들의 규칙 한 줄 */
export function rankRuleText() {
  const P = app.R.points;
  return `점수: 특수 효과 ${P.special}점, 옵션 ${P.option}점(전설 ${P.optionLegend}점), 속성 ${P.element}점, 합성 옵션 ${P.fusion}점, ${app.B.prefix} 재료로 붙인 것은 ${P.blessMetal}점씩 더`;
}

/** 속성이 무엇이고 무엇을 하는지. 없으면 붙이는 곳 */
export function elementBody(item) {
  const element = elementOf(item, app.EL), blessed = blessOf(item).element;
  return element
    ? `${element.name}${blessed ? ` (${app.B.prefix} 룬)` : ''} — 이펙트 색과 이름표를 바꾸고, 장비 등급 점수 ${app.R.points.element + (blessed ? app.R.points.blessElement : 0)}점을 줍니다. 확률은 그대로입니다.`
    : '없음 — 모루 칸의 "속성" 버튼에서 룬을 바르면 붙습니다.';
}

/** 합성 옵션 한 줄(기획서 5-10). 없으면 붙이는 곳 */
export function fusionInfoText(item) {
  const f = fusionOf(item, app.FU);
  return f
    ? `합성 옵션: ${f.text} — 장비 등급 점수 ${app.R.points.fusion}점을 줍니다. 수치는 전투가 생기면 작동합니다.`
    : `합성 옵션: 없음 — 아래 메뉴의 "합성"에서 강화 단계가 같은 무기 2개(+${app.FU.minLevel} 이상)를 합치면 붙습니다.`;
}

/** 각성 이력. 없으면 { none: 안내 글 }, 있으면 { rows: [{ when, what }] } */
export function awakenInfo(item) {
  const { M } = app, aw = item.awakenings || [];
  if (!aw.length) return { none: `아직 각성이 없습니다. 강화에 성공할 때마다 ${formatPpm(metalOf(item, M).awakenPpm)} 확률로 일어납니다.` };
  return { rows: aw.map((rec) => { const type = M.awakenTypes.find((t) => t.id === rec.type); return { when: `+${num(rec.atLevel)}이 될 때`, what: type.name + (rec.detail ? ` → ${rec.detail}` : '') }; }) };
}

/** 특수 효과 한 줄(없으면 빈 글) */
export function specialText(item) {
  return (item.specials || []).length ? `특수 효과: ${item.specials.join(', ')} — 하나마다 장비 등급 점수 ${app.R.points.special}점. 효과 자체는 전투가 생기면 작동합니다.` : '';
}

// ───────────── 가방의 장비 설명 ─────────────

const row = (label, ...body) => {
  const p = document.createElement('p');
  const b = document.createElement('b');
  b.textContent = label;
  p.append(b, ' ', ...body);
  return p;
};

/**
 * 가방에서 장비를 눌렀을 때 펼쳐지는 5줄 요약(기획서 5-2-2): 등급 / 다음 강화 / 비용 / 속성·옵션 / 각성.
 * 자세한 내용(능력치 계산·강화 이력·모습·점수의 출처)은 대장간의 "장비 정보"에 있다.
 * 다음 강화의 확률·비용은 대장간과 같은 판정 함수(previewAttempt)의 값 그대로 — 강화 아이템·축복받은 강화석을 쓰지 않았을 때의 값.
 */
export function bagInfoRows(item) {
  const { E, M, EL, OP, state } = app;
  const pre = previewAttempt(item, E, M, [], { cfg: app.B, stone: false });
  const out = [];
  const rank = itemRank(item);
  out.push(row('등급', rankChip(item), ` ${rank.points}점 · ` + (rank.next ? `다음 ${rank.next.id}까지 ${rank.next.need}점` : '가장 높은 등급')));
  const probs = row('다음 강화');
  probs.className = 'im-probs';
  Object.keys(OUTCOME).forEach((key, i) => {
    const s = document.createElement('span');
    s.dataset.outcome = key;
    s.style.color = OUTCOME[key].color;
    s.textContent = `${OUTCOME[key].name} ${formatPpm(pre.probs[key])}`;
    probs.append(i ? ' · ' : '', s);
  });
  out.push(probs);
  const aw = document.createElement('span');
  aw.dataset.outcome = 'awaken';
  aw.textContent = `성공하면 각성 ${formatPpm(pre.awakenPpm)}`;
  out.push(row('비용', `강화석 ${num(pre.cost)}개 (가진 것 ${num(countOf(state.bag, STONE))}개) · `, aw));
  const element = elementOf(item, EL);
  const opts = optionSlots(item, OP).filter(Boolean);
  const fus = fusionOf(item, app.FU);
  out.push(row('속성·옵션', `속성 ${element ? element.name : '없음'} · 옵션 ${opts.length}/${OP.slots}` + (opts.length ? ': ' + opts.map((o) => o.text).join(', ') : '') + (fus ? ` · 합성: ${fus.text}` : '')));
  const awk = item.awakenings || [];
  const names = awk.map((rec) => { const type = M.awakenTypes.find((t) => t.id === rec.type); return rec.type === 'special' && rec.detail ? rec.detail : type.name + (rec.detail ? `(${rec.detail})` : ''); });
  out.push(row('각성', awk.length ? `${num(awk.length)}회 (${names.join(', ')})` : '없음'));
  const tip = document.createElement('p');
  tip.className = 'im-tip';
  tip.textContent = '확률은 강화 아이템을 쓰지 않았을 때 · 자세한 내용은 모루에 올린 뒤 대장간의 "장비 정보"';
  out.push(tip);
  return out;
}
