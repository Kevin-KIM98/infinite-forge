// 시도 기록을 다시 계산해 보는 곳(확률·검증 화면용). 화면 코드 없이 숫자만 다룬다.
// 다시 계산할 때는 실제 판정과 같은 함수(finalProbs, resolve, drawCard, awakenTypeOf …)를 쓴다.
//
// 기록 한 줄 = [시도 번호, 용도, 나온 숫자, 함께 남긴 내용(없을 수도 있음)]
//   enhance    { lv: 그때의 단계, items: 올린 아이템(축복받은 것은 id 끝 '+'), o: 결과, bs: 1이면 축복받은 강화석, bt: 축복받은 것을 썼을 때의 효과 숫자 지문 }
//   awaken     { m: 그때의 금속, o: 1(일어남) | 0, f: 1이면 축복받은 창세의 불꽃으로 각성 확률이 바뀐 시도 }
//   awakenType { o: 적용된 종류, had: 1이면 신화 각인을 이미 갖고 있었음 }
//   awakenPick { s: 'weapon' | 'armor', o: 특수 효과 이름 }
//   cardGrade  { o: 등급 }      cardItem { o: 재료, q: 수량 }
//   cardBless  { o: 1(축복받음) | 0, t: 그때의 축복 확률 지문 } — 축복 대상 재료가 나온 카드에만 남는다
//   optionType { s: 칸 번호(0부터), o: 옵션 id, t: 그때의 옵션 확률표 지문, b: 1이면 축복받은 보석 }      optionValue { o: 수치 }
//   fusion     { lv: 그때의 강화 단계, o: 결과(success | fail | both), t: 그때의 합성 확률 지문 }   fusionType { o: 옵션 id }   fusionValue { o: 수치 } — 뒤의 둘은 성공했을 때만 남는다
import { finalProbs, resolve } from './enhance.js';
import { awakenTypeOf, specialOf } from './awaken.js';
import { drawCard } from './cards.js';
import { blessChance, isBlessedRoll, isBlessedId, blessUseTag } from './bless.js';
import { itemEffect } from './enhance.js';
import { optionOf, valueOf, optionRange, valueRange } from './option.js';
import { fusionOutcome, fusionRange } from './fusion.js';
import { commitOf, fairRoll } from './fair.js';
import { OUTCOMES } from './stats.js';

function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 확률 데이터의 지문(짧은 해시). 그날의 기록과 함께 남겨, 나중에 확률표가 바뀌었는지 알아본다. */
export const dataTag = ({ E, M, C }) => hashText(JSON.stringify([E, M, C]));

/**
 * 옵션 확률표의 지문. 옵션을 뽑을 때마다 그 기록에 함께 남긴다.
 * (그날의 지문 dataTag에 넣지 않는 이유: 넣으면 옵션 기능이 생기기 전의 기록이 전부 "확률표가 바뀜"으로 보인다)
 */
export const optionTag = (OP) => hashText(JSON.stringify([OP.slots, OP.table]));

/** 축복 확률의 지문. 축복 판정마다 그 기록에 함께 남긴다(dataTag에 넣지 않는 이유는 optionTag와 같다). */
export const blessTag = (B) => hashText(JSON.stringify([B.chancePpm, B.items]));

/** 합성 확률(결과 3가지와 합성 옵션 표)의 지문. 합성할 때마다 그 기록에 함께 남긴다(dataTag에 넣지 않는 이유는 optionTag와 같다). */
export const fusionTag = (FU) => hashText(JSON.stringify([FU.outcomes, FU.table]));

/** 카드 한 장에서 기록에 남길 숫자의 용도. 축복용 숫자는 축복 대상 재료가 나왔을 때만 판정에 쓰인다. */
export const cardLabels = (card, B = null) => (blessChance(card.item, B) ? ['cardGrade', 'cardItem', 'cardBless'] : ['cardGrade', 'cardItem']);

/** 판정에 실제로 쓰인 숫자만 기록에 덧붙인다. contexts = 용도마다 함께 남길 내용 */
export function appendLog(log, nonce, rolls, usedLabels, contexts = {}) {
  for (const label of usedLabels) {
    const entry = [nonce, label, rolls[label]];
    if (contexts[label]) entry.push(contexts[label]);
    log.push(entry);
  }
}

/** 카드 한 장의 결과를 기록에 남길 내용으로 바꾼다. */
export function cardContexts(card, B = null) {
  const out = { cardGrade: { o: card.grade }, cardItem: { o: card.item, q: card.qty } };
  if (blessChance(card.item, B)) out.cardBless = { o: card.blessed ? 1 : 0, t: blessTag(B) };
  return out;
}

/** 옵션 뽑기 한 번(socketOption이 돌려준 값)을 기록에 남길 내용으로 바꾼다. */
export function optionContexts(r, OP) {
  return { optionType: { s: r.slot, o: r.def.id, t: optionTag(OP), ...(r.blessed ? { b: 1 } : {}) }, optionValue: { o: r.value } }; // b = 축복받은 보석(확률과 무관, 표시용)
}

/** 합성 한 번(fuse가 돌려준 값)을 기록에 남길 내용으로 바꾼다. */
export function fusionContexts(r, FU) {
  const out = { fusion: { lv: r.level, o: r.outcome, t: fusionTag(FU) } };
  if (r.option) { out.fusionType = { o: r.option.def.id }; out.fusionValue = { o: r.option.value }; }
  return out;
}

/** 결과가 떨어진 구간 [시작, 끝) (ppm) */
export function rangeOf(probs, outcome) {
  let start = 0;
  for (const k of OUTCOMES) {
    if (k === outcome) break;
    start += probs[k];
  }
  return [start, start + probs[outcome]];
}

// 기록된 결과와 다시 계산한 결과 비교: 'ok' 같음, 'diff' 다름, 'none' 기록에 결과가 없어 비교할 수 없음
const cmp = (recorded, again) => (recorded === undefined || recorded === null ? 'none' : recorded === again ? 'ok' : 'diff');

/**
 * 기록(log)을 시도 번호별로 묶어, 각 시도를 지금의 확률표로 다시 계산한다.
 * 돌려주는 값: 시도 배열(번호 순). 시도 하나 = { nonce, kind, checks: ['ok' | 'diff' | 'none', …], … }
 *   kind 'enhance': roll, level, items, blessedStone, probs, outcome, recorded, range, awaken?, awakenType?, awakenPick?
 *                   (축복받은 것을 쓴 시도인데 그 뒤에 효과 숫자가 바뀌었으면 probs 대신 blessChanged = true)
 *   kind 'card':    gradeRoll, itemRoll, card, recorded, bless?({ roll, recorded, 그리고 확률이 그대로면 ppm, happened / 바뀌었으면 tableChanged })
 *   kind 'look':    roll
 *   kind 'awakenOnly'(시험 도구): awakenType?, awakenPick?
 *   kind 'option':  typeRoll, valueRoll, slot, recorded { id, value }, 그리고 표가 그대로면 def, value, ranges / 바뀌었으면 tableChanged
 *   kind 'fusion':  roll, level, recorded, 그리고 확률이 그대로면 outcome, range, (성공이면) typeRoll, valueRoll, def, value, ranges / 바뀌었으면 tableChanged
 */
export function replayLog(log, { E, M, C, OP = null, B = null, FU = null }) {
  const byNonce = new Map();
  for (const [nonce, label, roll, ctx] of log) {
    if (!byNonce.has(nonce)) byNonce.set(nonce, {});
    byNonce.get(nonce)[label] = { roll, ctx: ctx || null };
  }
  const out = [];
  for (const [nonce, g] of [...byNonce.entries()].sort((x, y) => x[0] - y[0])) {
    const a = { nonce, kind: 'other', checks: [] };
    if (g.enhance) {
      a.kind = 'enhance';
      a.roll = g.enhance.roll;
      const ctx = g.enhance.ctx;
      if (ctx && Number.isInteger(ctx.lv) && ctx.lv >= 0 && Array.isArray(ctx.items)) {
        a.level = ctx.lv;
        a.items = ctx.items;
        a.recorded = ctx.o ?? null;
        a.blessedStone = ctx.bs === 1;
        const usedBless = a.blessedStone || ctx.items.some(isBlessedId); // 축복받은 강화석·아이템을 쓴 시도(기획서 5-9)
        if (usedBless && !(B && B.enhance && ctx.bt === blessUseTag(B))) {
          a.blessChanged = true; // 그 뒤에 축복 효과 숫자가 바뀌어(또는 데이터를 넘겨받지 못해) 다시 계산할 수 없다
          a.checks.push('none');
        } else {
          try {
            a.probs = finalProbs(ctx.lv, E, ctx.items, usedBless ? { cfg: B, stone: a.blessedStone } : null);
            a.outcome = resolve(a.probs, a.roll);
            a.range = rangeOf(a.probs, a.outcome);
            a.checks.push(cmp(ctx.o, a.outcome));
          } catch {
            a.checks.push('diff'); // 지금의 데이터에 없는 아이템
          }
        }
      } else {
        a.checks.push('none');
      }
    } else if (g.cardGrade && g.cardItem) {
      a.kind = 'card';
      a.gradeRoll = g.cardGrade.roll;
      a.itemRoll = g.cardItem.roll;
      a.card = drawCard(C, a.gradeRoll, a.itemRoll);
      const cg = g.cardGrade.ctx, ci = g.cardItem.ctx;
      a.recorded = cg && ci ? { grade: cg.o, item: ci.o, qty: ci.q } : null;
      a.checks.push(!a.recorded ? 'none'
        : a.recorded.grade === a.card.grade && a.recorded.item === a.card.item && a.recorded.qty === a.card.qty ? 'ok' : 'diff');
      if (g.cardBless) { // 축복 판정(기획서 5-9). 축복 기능이 생기기 전의 카드 기록에는 없다
        const cb = g.cardBless.ctx;
        a.bless = { roll: g.cardBless.roll, recorded: cb ? cb.o : null };
        if (B && cb && cb.t === blessTag(B)) {
          a.bless.ppm = blessChance(a.card.item, B);
          a.bless.happened = isBlessedRoll(a.card.item, B, a.bless.roll);
          a.checks.push(cmp(cb.o, a.bless.happened ? 1 : 0));
        } else {
          a.bless.tableChanged = true; // 그 뒤에 축복 확률이 바뀌어(또는 데이터를 넘겨받지 못해) 다시 계산할 수 없다
          a.checks.push('none');
        }
      }
    } else if (g.optionType && g.optionValue) {
      a.kind = 'option';
      a.typeRoll = g.optionType.roll;
      a.valueRoll = g.optionValue.roll;
      const ct = g.optionType.ctx, cv = g.optionValue.ctx;
      a.slot = ct && Number.isInteger(ct.s) ? ct.s : null;
      a.blessedGem = !!(ct && ct.b);
      a.recorded = ct && cv ? { id: ct.o, value: cv.o } : null;
      if (OP && ct && ct.t === optionTag(OP)) {
        a.def = optionOf(OP, a.typeRoll);
        a.value = valueOf(a.def, a.valueRoll);
        a.ranges = { type: optionRange(OP, a.def.id), value: valueRange(a.def, a.value) };
        a.checks.push(!a.recorded ? 'none' : a.recorded.id === a.def.id && a.recorded.value === a.value ? 'ok' : 'diff');
      } else {
        a.tableChanged = true; // 그 뒤에 옵션 확률표가 바뀌어(또는 표를 넘겨받지 못해) 결과를 다시 계산할 수 없다
        a.checks.push('none');
      }
    } else if (g.fusion) { // 무기 합성(기획서 5-10)
      a.kind = 'fusion';
      a.roll = g.fusion.roll;
      const ctx = g.fusion.ctx;
      a.level = ctx && Number.isInteger(ctx.lv) ? ctx.lv : null;
      a.recorded = ctx ? ctx.o ?? null : null;
      const hasOption = !!(g.fusionType && g.fusionValue);
      if (hasOption) { a.typeRoll = g.fusionType.roll; a.valueRoll = g.fusionValue.roll; }
      if (FU && ctx && ctx.t === fusionTag(FU)) {
        a.outcome = fusionOutcome(FU, a.roll);
        a.range = fusionRange(FU, a.outcome);
        a.checks.push(cmp(ctx.o, a.outcome));
        if (a.outcome === 'success' && hasOption) {
          const ct = g.fusionType.ctx, cv = g.fusionValue.ctx;
          a.def = optionOf(FU, a.typeRoll);
          a.value = valueOf(a.def, a.valueRoll);
          a.ranges = { type: optionRange(FU, a.def.id), value: valueRange(a.def, a.value) };
          a.checks.push(!(ct && cv) ? 'none' : ct.o === a.def.id && cv.o === a.value ? 'ok' : 'diff');
        } else if ((a.outcome === 'success') !== hasOption) {
          a.checks.push('diff'); // 성공인데 옵션 숫자가 없거나, 성공이 아닌데 옵션 숫자가 있다
        }
      } else {
        a.tableChanged = true; // 그 뒤에 합성 확률이 바뀌어(또는 데이터를 넘겨받지 못해) 다시 계산할 수 없다
        a.checks.push('none');
      }
    } else if (g.look) {
      a.kind = 'look';
      a.roll = g.look.roll;
    } else if (g.awakenType) {
      a.kind = 'awakenOnly';
    }
    if (g.awaken) {
      const ctx = g.awaken.ctx;
      const metal = ctx && M.metals.find((m) => m.id === ctx.m);
      a.awaken = { roll: g.awaken.roll, metal: metal ? metal.id : null, ppm: metal ? metal.awakenPpm : null, recorded: ctx ? ctx.o : null };
      if (metal && ctx.f === 1) {
        // 축복받은 창세의 불꽃으로 각성 확률이 바뀐 시도: 같은 시도의 강화 기록에 그 아이템이 있어야 하고, 확률은 지금의 축복 데이터에서 다시 읽는다
        a.awaken.forced = true;
        const ec = g.enhance && g.enhance.ctx;
        let ppm = null;
        if (ec && Array.isArray(ec.items) && B && B.enhance && ec.bt === blessUseTag(B)) {
          for (const id of ec.items) { try { const k = itemEffect(id, E, B); if (k.blessed && Number.isInteger(k.awakenPpm)) ppm = k.awakenPpm; } catch { /* 모르는 아이템 */ } }
        }
        if (ppm === null) {
          const changed = !!(ec && Array.isArray(ec.items) && ec.items.some(isBlessedId) && !(B && B.enhance && ec.bt === blessUseTag(B)));
          a.awaken.ppm = null;
          a.checks.push(changed ? 'none' : 'diff'); // 숫자가 바뀌었으면 비교할 수 없음, 그런 아이템을 쓴 기록이 없으면 맞지 않음
        } else {
          a.awaken.ppm = ppm;
          a.awaken.happened = g.awaken.roll < ppm;
          a.checks.push(cmp(ctx.o, a.awaken.happened ? 1 : 0));
        }
      } else if (metal) {
        a.awaken.happened = g.awaken.roll < metal.awakenPpm;
        a.checks.push(cmp(ctx.o, a.awaken.happened ? 1 : 0));
      } else {
        a.checks.push(ctx ? 'diff' : 'none');
      }
    }
    if (g.awakenType) {
      const ctx = g.awakenType.ctx;
      const raw = awakenTypeOf(M, g.awakenType.roll);
      const replaced = !!ctx && ctx.had === 1 && raw === 'mythic_mark'; // 신화 각인은 1회만 → 고대의 힘으로 대체
      const type = replaced ? 'ancient' : raw;
      a.awakenType = { roll: g.awakenType.roll, raw, type, replaced, recorded: ctx ? ctx.o : null };
      a.checks.push(cmp(ctx ? ctx.o : null, type));
    }
    if (g.awakenPick) {
      const ctx = g.awakenPick.ctx;
      const known = ctx && M.specials[ctx.s];
      a.awakenPick = { roll: g.awakenPick.roll, detail: known ? specialOf(M, ctx.s, g.awakenPick.roll) : null, recorded: ctx ? ctx.o : null };
      a.checks.push(known ? cmp(ctx.o, a.awakenPick.detail) : ctx ? 'diff' : 'none');
    }
    out.push(a);
  }
  return out;
}

/**
 * 하루치 기록(record = { serverSeed, clientSeed, commit, nonce, log, tags })을 공개된 시드로 검증한다.
 *  1) commitOk   미리 공개한 해시 = SHA-256(시드)
 *  2) rolls      기록된 모든 숫자 = HMAC-SHA256(시드, "플레이어 시드:시도 번호:용도")
 *  3) outcomes   그 숫자를 확률표에 넣으면 기록된 결과가 나오는가
 * tableChanged가 true면(그날 이후 확률표가 바뀜, 또는 지문이 없는 예전 기록) 3)은 비교할 수 없다.
 */
export async function verifyDay(record, cfgs) {
  const commitOk = !!record.serverSeed && (await commitOf(record.serverSeed)) === record.commit;
  const badRolls = [];
  const seen = new Set();
  for (const [nonce, label, roll] of record.log) {
    const again = await fairRoll(record.serverSeed, record.clientSeed, nonce, label);
    const key = nonce + ':' + label;
    if (again !== roll || seen.has(key) || !Number.isInteger(nonce) || nonce < 0 || nonce >= record.nonce) badRolls.push({ nonce, label });
    seen.add(key);
  }
  const tags = record.tags || [];
  const tableChanged = !(tags.length === 1 && tags[0] === dataTag(cfgs));
  const attempts = replayLog(record.log, cfgs);
  let same = 0, unknown = 0;
  const badOutcomes = [];
  for (const a of attempts) {
    for (const c of a.checks) {
      if (c === 'ok') same++;
      else if (c === 'none') unknown++;
      else if (!badOutcomes.includes(a.nonce)) badOutcomes.push(a.nonce);
    }
  }
  const skipped = record.nonce - new Set(record.log.map((e) => e[0])).size; // 숫자를 뽑았지만 판정에 쓰지 않은 번호
  return {
    ok: commitOk && badRolls.length === 0 && (tableChanged || badOutcomes.length === 0),
    commitOk, rolls: record.log.length, badRolls,
    attempts: attempts.length, outcomes: same, badOutcomes, unknown, tableChanged, skipped: Math.max(0, skipped),
  };
}
