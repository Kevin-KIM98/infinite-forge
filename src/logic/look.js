// 장비의 모습: 모양 번호(look)와 강화 단계, 속성·옵션으로 "어떤 형태와 빛인지"를 계산한다.
// 겉모습만 정한다. 능력치·확률 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
// 같은 번호·같은 단계면 언제나 같은 결과가 나온다(무작위 없음).
import { elementOf } from './element.js';
import { optionSlots } from './option.js';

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
export function effectsOf(item, cfg, ornCfg, elemCfg = null) {
  const look = item.look ?? 0;
  const element = elemCfg ? elementOf(item, elemCfg) : null;
  const level = item.level;
  const layer = (kind) => cfg.layers.find((l) => l.kind === kind && level >= l.level) || null;
  // 입자 모양: 처음에는 첫 모양, 그 뒤로 10단계마다 나머지 모양을 돌아가며 쓴다(이웃한 구간은 항상 다르다)
  const stage = level >= cfg.shapeFromLevel ? Math.floor((level - cfg.shapeFromLevel) / cfg.shapeEvery) + 1 : 0;
  const rest = cfg.shapes.length - 1;
  const shape = stage === 0 ? cfg.shapes[0] : cfg.shapes[1 + ((Math.floor(frac(look, 'fxShape') * rest) + stage - 1) % rest)];
  const streamAt = layer('stream');
  const seen = new Set();
  const specials = [];
  for (const name of item.specials || []) {
    if (seen.has(name) || !cfg.specials[name]) continue;
    seen.add(name);
    specials.push({ special: name, ...cfg.specials[name], count: cfg.specialCount });
  }
  return {
    hue: element ? element.hue : hueOf(look, 'aura', level, ornCfg), // 속성이 없으면 그 장비의 오라 색과 같다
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
export function effectNames(item, cfg, ornCfg, elemCfg = null) {
  const fx = effectsOf(item, cfg, ornCfg, elemCfg);
  const out = [];
  if (fx.stream) out.push(`흐르는 ${fx.stream.kind.name}(${fx.stream.shape.name} 입자)`);
  for (const l of cfg.layers) if (l.kind !== 'stream' && fx[l.kind]) out.push(l.name);
  for (const s of fx.specials) out.push(`${s.special}의 ${s.name}`);
  return out;
}

/** 다음 이펙트가 붙거나 입자 모양이 바뀌는 단계 */
export function nextEffectLevel(level, cfg) {
  const next = cfg.layers.map((l) => l.level).filter((l) => l > level).sort((a, b) => a - b)[0];
  const shapeNext = level < cfg.shapeFromLevel ? cfg.shapeFromLevel
    : cfg.shapeFromLevel + (Math.floor((level - cfg.shapeFromLevel) / cfg.shapeEvery) + 1) * cfg.shapeEvery;
  return next ? Math.min(next, shapeNext) : shapeNext;
}
