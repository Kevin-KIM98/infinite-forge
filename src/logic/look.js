// 강화 장식: 장비의 모양 번호(look)와 강화 단계로 "어떤 장식이 붙는지"를 계산한다.
// 겉모습만 정한다. 능력치·확률 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
// 같은 번호·같은 단계면 언제나 같은 결과가 나온다(무작위 없음).
import { elementOf } from './element.js';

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

/** 이 장비가 지금 단계에서 달고 있는 장식 전체 */
export function lookOf(item, cfg) {
  const look = item.look ?? 0;
  const level = item.level;
  const count = (kind) => cfg.steps.filter((s) => s.kind === kind && level >= s.level).length;
  const has = (kind) => count(kind) > 0;

  const tier = tierOf(level, cfg);
  const hue = (salt) => hueOf(look, salt, level, cfg);

  const gems = [];
  for (let i = 0; i < count('gem'); i++) {
    gems.push({ color: pick(look, 'gemColor' + i, cfg.gemColors), shape: pick(look, 'gemShape' + i, cfg.gemShapes) });
  }
  return {
    gems,
    rim: has('rim') ? { hue: hue('rim') } : null,
    crest: has('crest') ? pick(look, 'crest', cfg.crests) : null,
    engraving: has('engraving') ? pick(look, 'engraving', cfg.engravings) : null,
    aura: has('aura') ? { hue: hue('aura') } : null,
    orbit: has('orbit') ? {
      count: Math.min(cfg.maxOrbit, pick(look, 'orbitCount', cfg.orbitCountChoices) + tier),
      clockwise: frac(look, 'orbitDir') < 0.5,
      color: pick(look, 'orbitColor', cfg.gemColors),
    } : null,
    halo: has('halo') ? pick(look, 'halo', cfg.halos) : null,
    circle: has('circle'),
    tier,
  };
}

/** 장식을 글로 적은 목록(화면의 "장식 보기"용) */
export function ornamentNames(item, cfg) {
  const L = lookOf(item, cfg);
  const out = L.gems.map((g) => `${g.color.name} 보석(${g.shape.name})`);
  if (L.rim) out.push('테두리 빛');
  if (L.crest) out.push(`${L.crest.name} 금장식`);
  if (L.engraving) out.push(`${L.engraving.name} 문양`);
  if (L.aura) out.push('오라');
  if (L.orbit) out.push(`도는 ${L.orbit.color.name} ${L.orbit.count}개`);
  if (L.halo) out.push(`${L.halo.name} 광륜`);
  if (L.circle) out.push('마법진');
  return out;
}

/** 다음 장식이 붙는 단계(없으면 다음 색조 변화 단계) */
export function nextOrnamentLevel(level, cfg) {
  const next = cfg.steps.map((s) => s.level).filter((l) => l > level).sort((a, b) => a - b)[0];
  if (next) return next;
  if (level < cfg.repeatFromLevel) return cfg.repeatFromLevel;
  return cfg.repeatFromLevel + (Math.floor((level - cfg.repeatFromLevel) / cfg.repeatEvery) + 1) * cfg.repeatEvery;
}

// ── 강화 이펙트(움직이는 입자). 장식과 같이 겉모습만 정한다. 숫자는 data/effects.json ──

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
