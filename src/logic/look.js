// 장비의 모습: 모양 번호(look)와 강화 단계, 속성·옵션으로 "어떤 형태와 빛인지"를 계산한다.
// 겉모습만 정한다. 능력치·확률 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
// 같은 번호·같은 단계면 언제나 같은 결과가 나온다(무작위 없음).
import { elementOf } from './element.js';
import { optionSlots } from './option.js';
import { blessCount } from './bless.js';

/** 번호와 항목 이름으로 0 이상 1 미만 숫자를 만든다(항목마다 서로 무관한 값). */
function frac(look, salt) {
  let h = 2166136261 ^ (look >>> 0);
  for (let i = 0; i < salt.length; i++) { h ^= salt.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const pick = (look, salt, list) => list[Math.floor(frac(look, salt) * list.length)];

// +30부터 10단계마다 한 칸(tier)씩 오른다. 상한이 없다.
const tierOf = (level, cfg) => (level >= cfg.repeatFromLevel ? Math.floor((level - cfg.repeatFromLevel) / cfg.repeatEvery) + 1 : 0);
/** 항목의 색조(0~359). 칸(tier)이 오를 때마다 장비마다 정해진 폭만큼 돌아간다. */
function hueOf(look, salt, level, cfg) {
  const turn = tierOf(level, cfg) * pick(look, 'tierHue', cfg.tierHueStepChoices);
  return ((Math.floor(frac(look, salt) * cfg.hueSteps) + turn) % cfg.hueSteps) * (360 / cfg.hueSteps);
}

/**
 * 형태: 강화 단계에 따라 장비 그림 자체가 바뀐다. part(data/equipment.json의 부위)에 적힌 형태 수까지만 쓴다.
 * 형태 그림이 없는 부위(forms 없음)는 언제나 기본 형태다.
 */
export function formOf(item, cfg, part = null) {
  const count = Math.max(1, Math.min(cfg.forms.length, (part && part.forms) || 1));
  let index = 0;
  for (let i = 0; i < count; i++) if (item.level >= cfg.forms[i].level) index = i;
  return { index, id: cfg.forms[index].id, name: cfg.forms[index].name, count };
}

/**
 * 이 장비의 지금 모습(형태와 빛). 장비 위에 물건을 붙이지 않는다.
 * ctx.part = 부위 데이터(형태 수), ctx.elemCfg = 속성 데이터(빛 색이 속성을 따름), ctx.optCfg = 옵션 데이터(옵션 빛).
 */
export function lookOf(item, cfg, ctx = {}) {
  const look = item.look ?? 0;
  const level = item.level;
  const has = (kind) => cfg.steps.some((s) => s.kind === kind && level >= s.level);
  const hue = (salt) => hueOf(look, salt, level, cfg);
  const element = ctx.elemCfg ? elementOf(item, ctx.elemCfg) : null;
  const slots = ctx.optCfg ? optionSlots(item, ctx.optCfg) : [];
  const filled = slots.filter(Boolean);
  return {
    form: formOf(item, cfg, ctx.part),
    // 속성이 붙으면 +5 전이라도 속성 색 테두리 빛이 생긴다
    rim: has('rim') || element ? { hue: element ? element.hue : hue('rim') } : null,
    aura: has('aura') ? { hue: element ? element.hue : hue('aura') } : null,
    halo: has('halo') ? pick(look, 'halo', cfg.halos) : null,
    circle: has('circle'),
    element: element ? { id: element.id, name: element.name } : null,
    optionGlow: filled.length ? { count: filled.length, slots: slots.length, legend: filled.some((o) => o.def && o.def.legend) } : null,
    tier: tierOf(level, cfg),
  };
}

/** 모습을 글로 적은 목록(화면의 "모습 보기"용) */
export function lookNames(item, cfg, ctx = {}) {
  const L = lookOf(item, cfg, ctx);
  const out = [];
  if (L.form.count > 1) out.push(`${L.form.name} 형태`);
  const el = L.element ? L.element.name + ' ' : '';
  if (L.rim) out.push(el + '테두리 빛');
  if (L.aura) out.push(el + '오라');
  if (L.halo) out.push(`${L.halo.name} 광륜`);
  if (L.circle) out.push('마법진');
  if (L.optionGlow) out.push(`${L.optionGlow.legend ? '금빛 ' : ''}옵션 빛(${L.optionGlow.count}칸)`);
  return out;
}

/** 강화로 모습이 다음에 바뀌는 단계(형태나 빛이 더해지는 단계, 그 뒤로는 색조가 도는 단계) */
export function nextLookLevel(level, cfg, part = null) {
  const forms = cfg.forms.slice(0, Math.max(1, (part && part.forms) || 1)).map((f) => f.level);
  const next = [...cfg.steps.map((s) => s.level), ...forms].filter((l) => l > level).sort((a, b) => a - b)[0];
  if (next) return next;
  if (level < cfg.repeatFromLevel) return cfg.repeatFromLevel;
  return cfg.repeatFromLevel + (Math.floor((level - cfg.repeatFromLevel) / cfg.repeatEvery) + 1) * cfg.repeatEvery;
}

// ── 강화 이펙트(움직이는 입자). 형태·빛과 같이 겉모습만 정한다. 숫자는 data/effects.json ──

/** 이 장비가 지금 단계에서 내는 이펙트. cfg = effects.json, ornCfg = ornaments.json(색조 규칙) */
/** elemCfg(data/elements.json)를 주면, 속성이 붙은 장비는 색과 흐르는 입자 종류가 속성을 따른다. */
/** rk = { rank: rankOf(…)의 결과, ranks: data/ranks.json의 등급표 }를 주면 등급에 따른 효과(빛 구슬·반짝임·무지개 오로라)가 붙는다. */
export function effectsOf(item, cfg, ornCfg, elemCfg = null, rk = null) {
  const look = item.look ?? 0;
  const element = elemCfg ? elementOf(item, elemCfg) : null;
  const level = item.level;
  const layer = (kind) => cfg.layers.find((l) => l.kind === kind && level >= l.level) || null;
  // 입자 모양: 처음에는 첫 모양, 그 뒤로 10단계마다 나머지 모양을 돌아가며 쓴다(이웃한 구간은 항상 다르다)
  const stage = level >= cfg.shapeFromLevel ? Math.floor((level - cfg.shapeFromLevel) / cfg.shapeEvery) + 1 : 0;
  const rest = cfg.shapes.length - 1;
  const shape = stage === 0 ? cfg.shapes[0] : cfg.shapes[1 + ((Math.floor(frac(look, 'fxShape') * rest) + stage - 1) % rest)];
  const streamAt = layer('stream');
  // 등급에 따른 효과(기획서 5-6 "오로라와 빛 효과"): 등급표에서 그 등급 이상인지로 정한다
  const RF = cfg.rankFx;
  const rankAt = (id) => (rk && rk.rank ? rk.rank.index - rk.ranks.findIndex((r) => r.id === id) : -1); // 0 이상이면 그 등급 이상
  const rainbow = rankAt(RF.rainbowFrom) >= 0;
  const hue0 = element ? element.hue : hueOf(look, 'aura', level, ornCfg);
  const seen = new Set();
  const specials = [];
  for (const name of item.specials || []) {
    if (seen.has(name) || !cfg.specials[name]) continue;
    seen.add(name);
    specials.push({ special: name, ...cfg.specials[name], count: cfg.specialCount });
  }
  return {
    hue: hue0, // 속성이 없으면 그 장비의 오라 색과 같다
    // 오로라: +8부터(무지개 등급이면 단계와 상관없이). 띠는 정해진 단계마다 하나씩 늘어난다
    aurora: layer('aurora') || rainbow ? {
      bands: cfg.aurora.bands + cfg.aurora.bandLevels.filter((l) => level >= l).length,
      hues: cfg.aurora.hueShift.map((d) => (((hue0 + d) % 360) + 360) % 360),
      rainbow,
    } : null,
    rays: !!layer('rays'),
    orbs: rankAt(RF.orbsFrom) >= 0 ? { count: Math.min(RF.orbsMax, rankAt(RF.orbsFrom) + 1), hue: rk.rank.hue } : null,
    glint: rankAt(RF.glintFrom) >= 0,
    bless: cfg.blessFx ? blessCount(item) : 0, // 축복이 붙은 수(0이면 금빛 가루 없음 — 기획서 5-9)
    element: element ? element.id : null,
    stream: streamAt ? {
      kind: element ? element.stream : pick(look, 'fxStream', cfg.streamKinds),
      shape,
      count: Math.min(cfg.stream.maxCount, cfg.stream.count + Math.floor((level - streamAt.level) / 10) * cfg.stream.countPer10Levels),
    } : null,
    bolt: !!layer('bolt'),
    haze: !!layer('haze'),
    wave: !!layer('wave'),
    specials,
    stage,
  };
}

/** 이펙트를 글로 적은 목록(화면의 "장식 보기"용) */
export function effectNames(item, cfg, ornCfg, elemCfg = null, rk = null) {
  const fx = effectsOf(item, cfg, ornCfg, elemCfg, rk);
  const out = [];
  if (fx.stream) out.push(`흐르는 ${fx.stream.kind.name}(${fx.stream.shape.name} 입자)`);
  for (const l of cfg.layers) {
    if (l.kind === 'stream' || l.kind === 'aurora' || !fx[l.kind]) continue;
    out.push(l.name);
  }
  if (fx.aurora) out.push(`${fx.aurora.rainbow ? cfg.rankFx.rainbowName : cfg.layers.find((l) => l.kind === 'aurora').name}(띠 ${fx.aurora.bands}개)`);
  if (fx.orbs) out.push(`${cfg.rankFx.orbName} ${fx.orbs.count}개(등급 ${rk.rank.id})`);
  if (fx.glint) out.push(cfg.rankFx.glintName);
  if (fx.bless) out.push(cfg.blessFx.name);
  for (const s of fx.specials) out.push(`${s.special}의 ${s.name}`);
  return out;
}

/** 금빛 가루가 1초에 몇 개 나오는가(축복이 많을수록 조금 늘고 상한이 있다) */
export const blessRate = (count, cfg) => (count > 0 ? Math.min(cfg.blessFx.maxPerSec, cfg.blessFx.perSec + cfg.blessFx.perBless * (count - 1)) : 0);

/** 모든 장비에 늘 붙는 효과의 이름(대장간 불티·금속 반사광) */
export const baseEffectNames = (cfg) => cfg.base.map((b) => b.name);

/** 다음 이펙트가 붙거나 입자 모양이 바뀌는 단계 */
export function nextEffectLevel(level, cfg) {
  const next = [...cfg.layers.map((l) => l.level), ...cfg.aurora.bandLevels].filter((l) => l > level).sort((a, b) => a - b)[0];
  const shapeNext = level < cfg.shapeFromLevel ? cfg.shapeFromLevel
    : cfg.shapeFromLevel + (Math.floor((level - cfg.shapeFromLevel) / cfg.shapeEvery) + 1) * cfg.shapeEvery;
  return next ? Math.min(next, shapeNext) : shapeNext;
}

/**
 * 카드의 오로라(기획서 5-1-1). 특수 카드(정해진 등급, 또는 축복받은 재료)면 { bands, colors, kinds }, 아니면 null.
 * card = { grade, blessed }, cardFx = data/effects.json의 card. 뒤집힌 뒤의 겉모습만 정한다(확률·판정과 무관).
 * 등급과 축복이 겹치면 띠 수는 큰 쪽, 색은 등급 색 뒤에 금빛을 잇는다.
 */
export function cardAurora(card, cardFx) {
  const sp = cardFx.special, kinds = [];
  if (sp.grades.includes(card.grade) && cardFx.aurora.kinds[card.grade]) kinds.push(card.grade);
  if (sp.blessed && card.blessed && cardFx.aurora.kinds.blessed) kinds.push('blessed');
  if (!kinds.length) return null;
  const list = kinds.map((k) => cardFx.aurora.kinds[k]);
  return { kinds, bands: Math.max(...list.map((k) => k.bands)), colors: list.flatMap((k) => k.colors) };
}

/**
 * 뒷면의 아우라(기획서 5-1-1): 아직 열지 않은 카드가 "미리 보이는 등급"이면 { grade, colors }, 아니면 null.
 * 보여 주는 것은 등급뿐이다(재료·축복 여부는 쓰지 않는다). 결과는 이미 정해져 있고, 이 함수는 겉모습만 정한다.
 */
export function cardHint(card, cardFx) {
  const kind = cardFx.aurora.kinds[card.grade];
  if (card.open || !kind || !cardFx.table.hintGrades.includes(card.grade)) return null;
  return { grade: card.grade, colors: kind.colors };
}

/**
 * 카드를 열 때 낼 소리를 정한다(기획서 5-1-1 "소리"). 겉소리만 정하며 결과와 무관하다.
 * wave = "모두 열기"로 여러 장이 차례로 열릴 때: 뒤집히는 소리는 작게, 울림은 좋은 등급만.
 * 돌려주는 값: chime = 울림을 낼 등급(없으면 null), bless = 축복의 반짝임, flipGain·chimeGain = 뒤집히는 소리·울림의 배율
 */
export function cardSound(card, soundCard, wave = false) {
  const quiet = wave && !soundCard.waveChimeGrades.includes(card.grade);
  return { chime: quiet ? null : card.grade, bless: !!card.blessed, flipGain: wave ? soundCard.waveFlipGain : 1, chimeGain: wave ? soundCard.waveChimeGain : 1 };
}

/** 움직임 없이 여러 장이 한꺼번에 열릴 때: 가장 좋은 등급의 소리 한 번만. gradeIds = 낮은 등급부터의 차례 */
export function bestCardSound(cards, gradeIds) {
  if (!cards.length) return null;
  const best = cards.reduce((a, c) => (gradeIds.indexOf(c.grade) > gradeIds.indexOf(a.grade) ? c : a));
  return { chime: best.grade, bless: cards.some((c) => c.blessed), flipGain: 1, chimeGain: 1 };
}

/** 룬을 바른 뒤 낼 소리(기획서 5-5 "소리"). r = applyRune의 결과. 겉소리만 정한다 */
export function runeSound(r) {
  return { element: r.element.id, bless: !!r.blessed };
}

/** 합성한 뒤 낼 소리(기획서 5-10). r = fuse의 결과, soundFusion = effects.json의 sound.fusion(결과 → 강화 결과 소리의 이름). 겉소리만 정한다 */
export function fusionSound(r, soundFusion) {
  return { outcome: soundFusion[r.outcome] || null };
}

/** 합성 연출 동안(결과가 드러나기 전) 낼 소리: 끌려가는 동안의 낮은 울림과 부딪힐 때의 망치 소리 한 번.
 *  결과를 받지 않는다 — 어떤 결과든 똑같이 들려야 미리 알 수 없다. fx = effects.json의 fusion(연출 시간) */
export function fusionSequenceSound(soundFusion, fx) {
  return { rumbleSec: fx.pullMs / 1000, hit: { index: soundFusion.hitIndex, power: soundFusion.hitPower } };
}

/** 옵션 보석을 뽑은 뒤 낼 소리. r = socketOption의 결과. 일반인지 전설인지만 다르다(종류·수치와 무관) */
export function optionSound(r, blessed = false) {
  return { legend: !!r.def.legend, bless: !!blessed };
}
