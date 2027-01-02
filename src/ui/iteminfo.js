// 장비 설명의 글(기획서 5-2-2). 대장간의 "장비 정보"와 가방의 장비 설명이 같은 함수를 쓴다 — 두 곳의 말이 달라지지 않게.
// 숫자는 전부 src/logic 함수와 data/*.json에서 가져온다. 이 파일에는 확률·능력치 숫자를 적지 않는다.
// 보기 전용이다: 아무것도 바꾸지 않고 난수를 쓰지 않는다.
import { formatPpm } from '../logic/enhance.js';
import { previewAttempt } from '../logic/attempt.js';
import { metalOf } from '../logic/awaken.js';
import { dayLabel } from '../logic/daily.js';
import { STONE, countOf } from '../logic/bag.js';
import { elementOf } from '../logic/element.js';
import { blessOf, blessCount } from '../logic/bless.js';
import { lookNames, nextLookLevel } from '../logic/look.js';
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
  const unit = { special: '개', option: '칸', optionLegend: '칸', element: '', blessMetal: '개', blessElement: '', blessOption: '칸' };
  const from = rank.parts.map((x) => `${x.name} ${unit[x.id] ? x.count + unit[x.id] + ' ' : ''}${x.points}점`).join(' + ');
  return `${withId ? rank.id + ' · ' : ''}${rank.points}점${from ? ` (${from})` : ''} · 능력치 ${rank.bonusPpm ? '+' + formatPpm(rank.bonusPpm) : '추가 없음'}`
    + (rank.next ? ` · 다음 ${rank.next.id} 등급까지 ${rank.next.need}점` : ' · 가장 높은 등급입니다');
}

/** 등급 점수를 주는 것들의 규칙 한 줄 */
export function rankRuleText() {
  const P = app.R.points;
  return `점수: 특수 효과 ${P.special}점, 옵션 ${P.option}점(전설 ${P.optionLegend}점), 속성 ${P.element}점, ${app.B.prefix} 재료로 붙인 것은 ${P.blessMetal}점씩 더`;
}

/** 속성이 무엇이고 무엇을 하는지. 없으면 붙이는 곳 */
export function elementBody(item) {
  const element = elementOf(item, app.EL), blessed = blessOf(item).element;
  return element
    ? `${element.name}${blessed ? ` (${app.B.prefix} 룬)` : ''} — 이펙트 색과 이름표를 바꾸고, 장비 등급 점수 ${app.R.points.element + (blessed ? app.R.points.blessElement : 0)}점을 줍니다. 확률은 그대로입니다.`
    : '없음 — 모루 칸의 "속성" 버튼에서 룬을 바르면 붙습니다.';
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
 * 가방에서 장비를 눌렀을 때 펼쳐지는 설명(줄들).
 * 다음 강화의 확률·비용은 대장간과 같은 판정 함수(previewAttempt)에서 가져온다 — 강화 아이템·축복받은 강화석을 쓰지 않았을 때의 값.
 */
export function bagInfoRows(item) {
  const { E, M, O, Q, EL, OP, state } = app;
  const pre = previewAttempt(item, E, M, [], { cfg: app.B, stone: false }), part = Q.parts.find((p) => p.id === item.part);
  const out = [];
  out.push(row('등급', rankChip(item), ' ' + rankBody(item, false)));
  out.push(row('능력치', statFormulaText(item)));
  out.push(row('강화', `지금 +${num(item.level)} · 다음 강화에 강화석 ${num(pre.cost)}개(가진 것 ${num(countOf(state.bag, STONE))}개)`));
  const probs = row('다음 강화 확률');
  probs.className = 'im-probs';
  Object.keys(OUTCOME).forEach((key, i) => {
    const s = document.createElement('span');
    s.dataset.outcome = key;
    s.style.color = OUTCOME[key].color;
    s.textContent = `${OUTCOME[key].name} ${formatPpm(pre.probs[key])}`;
    probs.append(i ? ' · ' : '', s);
  });
  const aw = document.createElement('span');
  aw.dataset.outcome = 'awaken';
  aw.textContent = `성공하면 각성 ${formatPpm(pre.awakenPpm)}`;
  const small = document.createElement('small');
  small.textContent = ' 강화 아이템과 축복받은 강화석을 쓰지 않았을 때의 확률입니다. 쓰면 대장간에서 바뀐 확률을 보여 줍니다.';
  probs.append(' · ', aw, small);
  out.push(probs);
  out.push(row('강화 이력', historyBody(item)));
  out.push(row('속성', elementBody(item)));
  out.push(row('옵션', optionInfoText(item).replace(/^옵션:?\s*/, '')));
  const awk = awakenInfo(item), sp = specialText(item);
  out.push(row('각성', (awk.none || `${awk.rows.length}회 — ` + awk.rows.map((r) => `${r.when} ${r.what}`).join(', ')) + (sp ? ` · ${sp}` : '')));
  const names = lookNames(item, O, { part, elemCfg: EL, optCfg: OP });
  out.push(row('모습', `${names.length ? names.join(', ') : '기본 모습'} · 다음 변화 +${num(nextLookLevel(item.level, O, part))}`));
  const bn = blessCount(item);
  if (bn) out.push(row('축복', `${app.B.prefix} 재료 ${num(bn)}개가 들어 있습니다. 장비 등급 점수를 더 줍니다(위 등급 줄에 들어 있음).`));
  const tip = document.createElement('p');
  tip.className = 'im-tip';
  tip.textContent = '강화·속성·옵션은 "모루에 올리기"를 누른 뒤 대장간에서 합니다.';
  out.push(tip);
  return out;
}
