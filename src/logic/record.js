// 시도 기록을 다시 계산해 보는 곳(확률·검증 화면용). 화면 코드 없이 숫자만 다룬다.
// 다시 계산할 때는 실제 판정과 같은 함수(finalProbs, resolve, drawCard, awakenTypeOf …)를 쓴다.
//
// 기록 한 줄 = [시도 번호, 용도, 나온 숫자, 함께 남긴 내용(없을 수도 있음)]
//   enhance    { lv: 그때의 단계, items: 올린 아이템, o: 결과 }
//   awaken     { m: 그때의 금속, o: 1(일어남) | 0 }
//   awakenType { o: 적용된 종류, had: 1이면 신화 각인을 이미 갖고 있었음 }
//   awakenPick { s: 'weapon' | 'armor', o: 특수 효과 이름 }
//   cardGrade  { o: 등급 }      cardItem { o: 재료, q: 수량 }
import { finalProbs, resolve } from './enhance.js';
import { awakenTypeOf, specialOf } from './awaken.js';
import { drawCard } from './cards.js';
import { commitOf, fairRoll } from './fair.js';
import { OUTCOMES } from './stats.js';

/** 확률 데이터의 지문(짧은 해시). 그날의 기록과 함께 남겨, 나중에 확률표가 바뀌었는지 알아본다. */
export function dataTag({ E, M, C }) {
  const text = JSON.stringify([E, M, C]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 판정에 실제로 쓰인 숫자만 기록에 덧붙인다. contexts = 용도마다 함께 남길 내용 */
export function appendLog(log, nonce, rolls, usedLabels, contexts = {}) {
  for (const label of usedLabels) {
    const entry = [nonce, label, rolls[label]];
    if (contexts[label]) entry.push(contexts[label]);
    log.push(entry);
  }
}

/** 카드 한 장의 결과를 기록에 남길 내용으로 바꾼다. */
export function cardContexts(card) {
  return { cardGrade: { o: card.grade }, cardItem: { o: card.item, q: card.qty } };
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
 *   kind 'enhance': roll, level, items, probs, outcome, recorded, range, awaken?, awakenType?, awakenPick?
 *   kind 'card':    gradeRoll, itemRoll, card, recorded
 *   kind 'look':    roll
 *   kind 'awakenOnly'(시험 도구): awakenType?, awakenPick?
 */
export function replayLog(log, { E, M, C }) {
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
        try {
          a.probs = finalProbs(ctx.lv, E, ctx.items);
          a.outcome = resolve(a.probs, a.roll);
          a.range = rangeOf(a.probs, a.outcome);
          a.checks.push(cmp(ctx.o, a.outcome));
        } catch {
          a.checks.push('diff'); // 지금의 데이터에 없는 아이템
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
      if (metal) {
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
