// 확률·검증 화면("기록" 탭): 오늘의 시드 해시, 지난 기록 검증, 내 시도 기록, 기대 대 실제 통계.
// 기록을 다시 계산하는 일과 통계 판단은 전부 src/logic(record.js, stats.js)이 한다. 여기는 보여 주기만 한다.
import { formatPpm, formatRoll } from '../logic/enhance.js';
import { dayLabel } from '../logic/daily.js';
import { replayLog, verifyDay } from '../logic/record.js';
import { optionText } from '../logic/option.js';
import { fusionText } from '../logic/fusion.js';
import { blessedName, isBlessedId, baseId } from '../logic/bless.js';
import { OUTCOMES, SIGMA_LIMIT, enhanceRows, judge } from '../logic/stats.js';
import { app, cfgs, passDayForTest } from './store.js';
import { OUTCOME, rangeText } from './forge.js';
import { FUSION_KIND, FUSION_WHAT } from './fusion.js';
import { GRADE_COLOR, METAL_COLOR } from './art.js';
import { fillEnhanceTable, fillAwakenMetalTable, fillAwakenTypeList, fillGradeTable, fillItemChanceTable, fillOptionTable, fillRankPointTable, fillRankTable, blessNoteText, fillBlessUseTable, blessUseNoteText, fillFusionTable, fillFusionOutcomeTable } from './tables.js';

const $ = (id) => document.getElementById(id);
const num = (n) => n.toLocaleString('ko-KR');
const dec = (x) => x.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const PAGE = 20; // 기록을 한 번에 보여 주는 줄 수

let which = 'today'; // 'today' | 'prev'
let shown = PAGE;
let verdict = null;  // { commit, result } — 마지막으로 검증한 지난 기록과 그 결과
let verifying = false;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

async function copy(text, msgEl) {
  try {
    await navigator.clipboard.writeText(text);
    msgEl.textContent = '복사했습니다';
  } catch {
    msgEl.textContent = '복사하지 못했습니다. 글자를 길게 눌러 복사해 주세요';
  }
}

/** 시도 하나를 기록 목록의 한 줄로 만든다. a = replayLog가 돌려준 시도 */
function attemptLine(a, tableChanged) {
  const { E, M, C } = app;
  const usedName = (id) => { const d = E.items[baseId(id)]; return d ? (isBlessedId(id) ? blessedName(d.name, app.B) : d.name) : id; }; // 올린 아이템 이름(축복받은 것은 "축복받은 ○○")
  const li = el('li');
  const head = el('p', 'rec-head');
  const no = el('span', 'rec-no', '#' + (a.nonce + 1));
  head.appendChild(no);
  const subs = [];

  if (a.kind === 'enhance') {
    if (a.probs) {
      const o = OUTCOME[a.outcome];
      const after = { success: `+${num(a.level)} → +${num(a.level + 1)}`, stay: `+${num(a.level)} 그대로`, down: `+${num(a.level)} → +${num(a.level - 1)}`, destroy: `+${num(a.level)} 장비가 사라짐` }[a.outcome];
      const res = el('b', null, o.name);
      res.style.color = o.color;
      head.append('강화 · ', res, ` · ${after}`);
      subs.push(`나온 숫자 ${formatRoll(a.roll)} · ${o.name} 구간 ${rangeText(a.range)}`
        + (a.items.length ? ` · 올린 아이템: ${a.items.map(usedName).join(', ')}` : '')
        + (a.blessedStone ? ` · ${blessedName(C.itemNames.stone, app.B)}으로 냄` : ''));
    } else if (a.blessChanged) {
      head.append('강화');
      subs.push(`나온 숫자 ${formatRoll(a.roll)} · ${app.B.prefix} 재료를 쓴 시도인데(${[...a.items.filter(isBlessedId).map(usedName), a.blessedStone && blessedName(C.itemNames.stone, app.B)].filter(Boolean).join(', ')}) 그 뒤에 효과 숫자가 바뀌어 다시 계산할 수 없습니다`);
    } else {
      head.append('강화');
      subs.push(`나온 숫자 ${formatRoll(a.roll)} · 그때의 단계를 남기기 전의 기록이라 구간은 다시 계산할 수 없습니다`);
    }
  } else if (a.kind === 'card') {
    const g = C.grades.find((x) => x.id === a.card.grade);
    const grade = el('b', null, g.name);
    grade.style.color = GRADE_COLOR[g.id];
    const got = a.bless && (a.bless.tableChanged ? a.bless.recorded === 1 : a.bless.happened); // 축복받은 재료였는가(기획서 5-9)
    head.append('카드 · ', grade, ` · ${got ? blessedName(C.itemNames[a.card.item], app.B) : C.itemNames[a.card.item]} ×${a.card.qty}`);
    subs.push(`등급 숫자 ${formatRoll(a.gradeRoll)} · 재료 숫자 ${formatRoll(a.itemRoll)}`);
    if (a.bless) subs.push(a.bless.tableChanged
      ? `축복 숫자 ${formatRoll(a.bless.roll)} · 그 뒤에 축복 확률이 바뀌어 다시 계산할 수 없습니다`
      : `축복 숫자 ${formatRoll(a.bless.roll)} · 축복 구간 ${rangeText([0, a.bless.ppm])} · ${a.bless.happened ? '축복받음' : '축복 아님'}`);
  } else if (a.kind === 'option') {
    const where = a.slot != null ? ` · ${a.slot + 1}번 칸` : '';
    if (a.def) {
      const res = el('b', null, optionText(a.def, a.value));
      if (a.def.legend) res.style.color = '#ffd76a';
      head.append(`옵션 보석${where} · `, res);
      subs.push(`종류 숫자 ${formatRoll(a.typeRoll)} · ${a.def.legend ? '전설 · ' : ''}${a.def.name} 구간 ${rangeText(a.ranges.type)}`);
      subs.push(`수치 숫자 ${formatRoll(a.valueRoll)} · +${a.value}${a.def.unit || ''} 구간 ${rangeText(a.ranges.value)}`);
    } else {
      head.append(`옵션 보석${where}`);
      subs.push(`종류 숫자 ${formatRoll(a.typeRoll)} · 수치 숫자 ${formatRoll(a.valueRoll)} · 이 뽑기 뒤에 옵션 확률표가 바뀌어 결과를 다시 계산할 수 없습니다`);
    }
  } else if (a.kind === 'fusion') { // 무기 합성(기획서 5-10)
    const FU = app.FU, lv = a.level != null ? ` · +${num(a.level)}끼리` : '';
    if (a.outcome) {
      const res = el('b', null, FU.outcomeNames[a.outcome]);
      res.style.color = OUTCOME[FUSION_KIND[a.outcome]].color;
      head.append('합성 · ', res, lv + (a.def ? ` · 합성 옵션 ${fusionText(a.def, a.value)}` : ''));
      subs.push(`결과 숫자 ${formatRoll(a.roll)} · ${FU.outcomeNames[a.outcome]} 구간 ${rangeText(a.range)}`);
      if (a.def) {
        subs.push(`종류 숫자 ${formatRoll(a.typeRoll)} · ${a.def.name} 구간 ${rangeText(a.ranges.type)}`);
        subs.push(`수치 숫자 ${formatRoll(a.valueRoll)} · +${a.value}${a.def.unit || ''} 구간 ${rangeText(a.ranges.value)}`);
      }
    } else {
      head.append('합성' + lv);
      subs.push(`결과 숫자 ${formatRoll(a.roll)}` + (a.typeRoll != null ? ` · 종류 숫자 ${formatRoll(a.typeRoll)} · 수치 숫자 ${formatRoll(a.valueRoll)}` : '') + ' · 이 합성 뒤에 합성 확률이 바뀌어 결과를 다시 계산할 수 없습니다');
    }
  } else if (a.kind === 'look') {
    head.append(`장비 모양 번호 · ${num(a.roll)}`);
    subs.push('새 장비의 빛 색과 광륜 모양을 정하는 번호입니다(능력치·확률과 무관)');
  } else if (a.kind === 'awakenOnly') {
    head.append('시험 도구로 일으킨 각성');
  } else {
    head.append('기타');
  }

  if (a.awaken) {
    const metal = M.metals.find((m) => m.id === a.awaken.metal);
    subs.push(a.awaken.forced
      ? (a.awaken.ppm != null
        ? `각성 판정: 나온 숫자 ${formatRoll(a.awaken.roll)} · ${blessedName(E.items.genesis_flame.name, app.B)}을 올린 시도는 ${formatPpm(a.awaken.ppm).slice(0, -1)} 미만이면 각성 → ${a.awaken.happened ? '각성!' : '각성 없음'}`
        : `각성 판정: 나온 숫자 ${formatRoll(a.awaken.roll)} · 각성 확률을 바꾸는 ${app.B.prefix} 아이템의 기록과 맞지 않거나 그 뒤에 효과 숫자가 바뀌어 다시 계산할 수 없습니다`)
      : metal
      ? `각성 판정: 나온 숫자 ${formatRoll(a.awaken.roll)} · ${metal.name}은 ${formatPpm(metal.awakenPpm).slice(0, -1)} 미만이면 각성 → ${a.awaken.happened ? '각성!' : '각성 없음'}`
      : `각성 판정: 나온 숫자 ${formatRoll(a.awaken.roll)}`);
  }
  if (a.awakenType) {
    const type = M.awakenTypes.find((t) => t.id === a.awakenType.type);
    subs.push(`각성 종류: 나온 숫자 ${formatRoll(a.awakenType.roll)} → ${type.name}`
      + (a.awakenType.replaced ? ' (신화 각인이 이미 있어 대체됨)' : '')
      + (a.awakenPick ? ` · 특수 효과: 나온 숫자 ${formatRoll(a.awakenPick.roll)} → ${a.awakenPick.detail ?? a.awakenPick.recorded ?? '-'}` : ''));
  }

  li.appendChild(head);
  for (const s of subs) li.appendChild(el('p', 'rec-sub', s));
  if (a.checks.includes('diff')) {
    li.classList.add('bad');
    li.appendChild(el('p', 'rec-warn', tableChanged
      ? '기록된 결과와 다시 계산한 결과가 다릅니다 — 이날 확률표가 바뀌어 비교할 수 없습니다'
      : '기록된 결과와 다시 계산한 결과가 다릅니다'));
  }
  return li;
}

function renderRecords() {
  const f = app.state.fair;
  const rec = which === 'today' ? f : f.prev;
  for (const b of $('recDays').children) {
    const r = b.dataset.day === 'today' ? f : f.prev;
    b.classList.toggle('on', b.dataset.day === which);
    b.textContent = (b.dataset.day === 'today' ? '오늘' : '지난 날') + (r ? ` ${num(r.nonce)}회` : '');
  }
  const list = $('recList');
  if (!rec || !rec.log.length) {
    list.replaceChildren();
    $('recMore').hidden = true;
    $('recNote').textContent = which === 'today'
      ? '오늘은 아직 시도가 없습니다. 강화하거나 카드를 펼치면 여기에 한 줄씩 쌓입니다.'
      : '지난 기록이 없습니다.';
    return;
  }
  const attempts = replayLog(rec.log, cfgs()).reverse(); // 최근 것이 위로
  const tags = rec.tags || [];
  const tableChanged = tags.length !== 1;
  $('recNote').textContent = `${dayLabel(rec.day)} · 시도 ${num(attempts.length)}번(숫자 ${num(rec.log.length)}개) · 최근 것이 위 · 결과는 나온 숫자를 확률표에 넣어 다시 계산한 것입니다`;
  list.replaceChildren(...attempts.slice(0, shown).map((a) => attemptLine(a, tableChanged)));
  $('recMore').hidden = attempts.length <= shown;
  $('recMore').textContent = `더 보기 (${num(Math.min(PAGE, attempts.length - shown))}개)`;
}

function renderPrev() {
  const prev = app.state.fair.prev;
  const btn = $('verifyBtn');
  $('toolPassDay').hidden = !app.testMode;
  $('seedFold').hidden = !prev;
  btn.hidden = !prev;
  if (!prev) {
    $('prevDay').textContent = '';
    $('verifyNote').textContent = '아직 공개된 지난 기록이 없습니다. 오늘의 비밀 시드는 날이 바뀐 뒤(한국 시간 자정 이후) 공개되고, 그때 여기서 오늘의 모든 결과를 검증할 수 있습니다.';
    $('verdict').hidden = true;
    return;
  }
  $('prevDay').textContent = `(${dayLabel(prev.day)})`;
  $('verifyNote').textContent = `날이 바뀌어 ${dayLabel(prev.day)}의 비밀 시드가 공개됐습니다. 그날의 시도 ${num(prev.nonce)}번(숫자 ${num(prev.log.length)}개)을 이 시드로 전부 다시 계산해, 미리 공개했던 해시·나온 숫자·결과가 맞는지 확인합니다.`;
  btn.disabled = verifying;
  btn.textContent = verifying ? '다시 계산하는 중…' : '검증하기';
  $('prevSeed').textContent = prev.serverSeed;
  $('prevClient').textContent = prev.clientSeed;
  $('prevCommit').textContent = prev.commit;

  const box = $('verdict');
  const v = verdict && verdict.commit === prev.commit ? verdict.result : null;
  box.hidden = !v;
  if (!v) return;
  box.dataset.ok = v.ok ? '1' : '0';
  $('verdictHead').textContent = v.ok ? '검증 통과 — 기록이 공개된 시드와 전부 맞습니다' : '맞지 않는 기록이 있습니다';
  const line = (ok, text) => {
    const li = el('li', ok === true ? 'ok' : ok === false ? 'bad' : 'skip');
    li.append(el('span', 'mark-ico', ok === true ? '✓' : ok === false ? '✗' : '–'), el('span', null, text));
    return li;
  };
  const nos = (list) => list.slice(0, 5).map((n) => '#' + (n + 1)).join(', ') + (list.length > 5 ? ' …' : '');
  const lines = [
    line(v.commitOk, v.commitOk ? '미리 공개했던 해시 = 공개된 시드의 SHA-256' : '미리 공개했던 해시와 공개된 시드가 맞지 않습니다'),
    line(v.badRolls.length === 0, v.badRolls.length === 0
      ? `나온 숫자 ${num(v.rolls)}개 전부 일치`
      : `나온 숫자 ${num(v.rolls)}개 중 ${num(v.badRolls.length)}개 불일치 (${nos(v.badRolls.map((b) => b.nonce))})`),
  ];
  const noTag = !(prev.tags && prev.tags.length); // 확률 데이터 지문을 남기기 전의 기록
  if (v.tableChanged && v.outcomes + v.badOutcomes.length === 0) {
    // 비교할 결과가 하나도 기록되지 않은 날: 아래 "숫자만 확인" 줄로 충분하다
  } else if (v.tableChanged) {
    lines.push(line(null, `결과 비교 불가 — ${noTag ? '이날은 확률표가 그대로였는지 알 수 없습니다' : '이날 이후 확률표가 바뀌었습니다'}(지금 확률표로 다시 계산하면 ${num(v.outcomes)}개 같음, ${num(v.badOutcomes.length)}번 다름)`));
  } else {
    lines.push(line(v.badOutcomes.length === 0, v.badOutcomes.length === 0
      ? `결과 ${num(v.outcomes)}개 전부 일치 (숫자를 확률표에 넣어 다시 판정)`
      : `결과가 다른 시도 ${num(v.badOutcomes.length)}번 (${nos(v.badOutcomes)})`));
  }
  if (v.unknown) lines.push(line(null, `결과를 함께 남기기 전의 기록 ${num(v.unknown)}개는 숫자만 확인했습니다`));
  if (v.skipped) lines.push(line(null, `숫자를 뽑았지만 판정에 쓰지 않은 번호 ${num(v.skipped)}개(오류로 취소된 시도)`));
  $('verdictList').replaceChildren(...lines);
}

/** 통계 한 칸: 이름, 실제, 기대, 정상 범위 */
function statCell(name, color, j, unit) {
  const cell = el('div', 'stat-cell' + (j.ok ? '' : ' bad'));
  const title = el('b', null, name);
  if (color) title.style.color = color;
  cell.append(title, el('span', 'actual', `실제 ${num(j.actual)}${unit}`), el('span', null, `기대 ${dec(j.expected)}`),
    el('span', 'range', j.ok ? `정상 ${num(j.low)}~${num(j.high)}` : `범위 밖 (${num(j.low)}~${num(j.high)})`));
  return cell;
}

function renderStats() {
  const { M, C, state } = app;
  const st = state.stats;
  $('sigmaN').textContent = SIGMA_LIMIT;

  const { rows, total } = enhanceRows(st);
  $('statEnhanceN').textContent = total.n ? `시도 ${num(total.n)}회` : '';
  const block = (r) => {
    const box = el('div', 'stat-row');
    box.appendChild(el('p', 'stat-label', `${r.label} · ${num(r.n)}회`));
    const grid = el('div', 'stat-grid');
    for (const k of OUTCOMES) grid.appendChild(statCell(OUTCOME[k].name, OUTCOME[k].color, r[k], '회'));
    box.appendChild(grid);
    return box;
  };
  $('statEnhance').replaceChildren(...(total.n ? [block(total), ...rows.map(block)] : [el('p', 'note', '아직 센 강화 시도가 없습니다.')]));

  const lineOf = (name, color, j, text) => {
    const li = el('li', j.ok ? '' : 'bad');
    const title = el('b', null, name);
    if (color) title.style.color = color;
    li.append(title, el('span', null, text), el('small', null, `기대 ${dec(j.expected)} · ${j.ok ? '정상' : '범위 밖'} ${num(j.low)}~${num(j.high)}`));
    return li;
  };
  const aw = M.metals.filter((m) => st.awaken[m.id]).map((m) => {
    const j = judge(st.awaken[m.id]);
    return lineOf(m.name, METAL_COLOR[m.id], j, `성공 ${num(j.n)}회 중 각성 ${num(j.actual)}회`);
  });
  $('statAwaken').replaceChildren(...(aw.length ? aw : [el('li', 'empty', '아직 강화에 성공한 적이 없습니다.')]));

  $('statCardsN').textContent = st.cards.n ? `${num(st.cards.n)}장` : '';
  const cd = C.grades.filter((g) => st.cards.grades[g.id]).map((g) => {
    const j = judge(st.cards.grades[g.id]);
    return lineOf(g.name, GRADE_COLOR[g.id], j, `${num(j.actual)}장`);
  });
  if (st.cards.bless && st.cards.bless.n) { // 축복(기획서 5-9): 축복 대상 재료가 나온 카드 중 축복받은 것
    const j = judge(st.cards.bless);
    cd.push(lineOf(app.B.prefix, '#ffd76a', j, `대상 ${num(j.n)}장 중 ${num(j.actual)}장`));
  }
  $('statCards').replaceChildren(...(cd.length ? cd : [el('li', 'empty', '아직 센 카드가 없습니다.')]));
  $('statNote').textContent = '이 화면이 생긴 뒤의 시도부터 셉니다. 시험 도구로 단계를 바꾸거나 각성을 일으킨 것은 넣지 않습니다.';
}

export function renderVerify() {
  if ($('screenVerify').hidden) return;
  const f = app.state.fair;
  $('seedDay').textContent = f.day != null ? `(${dayLabel(f.day)})` : '';
  $('seedCommit').textContent = f.commit || '이 주소에서는 난수를 만들 수 없습니다';
  $('copyCommit').disabled = !f.commit;
  $('seedCount').textContent = f.commit ? `오늘 시도 ${num(f.nonce)}번 · 기록된 숫자 ${num(f.log.length)}개` : '';
  renderPrev();
  renderRecords();
  renderStats();
}

async function onVerify() {
  const prev = app.state.fair.prev;
  if (!prev || verifying) return;
  verifying = true;
  renderPrev();
  try {
    verdict = { commit: prev.commit, result: await verifyDay(prev, cfgs()) };
  } finally {
    verifying = false;
    renderVerify();
  }
}

export function initVerify() {
  fillEnhanceTable($('table'));
  fillAwakenMetalTable($('awakenMetalTable'));
  fillAwakenTypeList($('awakenTypeList'));
  fillGradeTable($('gradeTable2'));
  fillItemChanceTable($('itemTable2'));
  $('blessNote2').textContent = blessNoteText();
  fillBlessUseTable($('blessUseTable'));
  $('blessUseNote').textContent = blessUseNoteText();
  fillOptionTable($('optTable2'));
  fillFusionOutcomeTable($('fusOutcomeTable2'), FUSION_WHAT);
  fillFusionTable($('fusTable2'));
  fillRankPointTable($('rankPointTable'));
  fillRankTable($('rankTable'));
  $('verifyBtn').addEventListener('click', onVerify);
  $('copyCommit').addEventListener('click', () => copy(app.state.fair.commit, $('copyMsg')));
  $('copyPrev').addEventListener('click', () => {
    const { serverSeed, clientSeed, commit, day, log } = app.state.fair.prev;
    copy(JSON.stringify({ day: dayLabel(day), serverSeed, clientSeed, commit, log }), $('copyPrevMsg'));
  });
  for (const b of $('recDays').children) {
    b.addEventListener('click', () => { which = b.dataset.day; shown = PAGE; renderVerify(); });
  }
  $('recMore').addEventListener('click', () => { shown += PAGE; renderRecords(); });
  $('toolPassDay').addEventListener('click', async () => {
    await passDayForTest();
    which = 'prev'; shown = PAGE;
    app.refresh();
  });
}
