// 강화 장식: 장비의 모양 번호(look)와 강화 단계로 "어떤 장식이 붙는지"를 계산한다.
// 겉모습만 정한다. 능력치·확률 판정(enhance.js, awaken.js, attempt.js)은 이 파일을 쓰지 않는다.
// 같은 번호·같은 단계면 언제나 같은 결과가 나온다(무작위 없음).

/** 번호와 항목 이름으로 0 이상 1 미만 숫자를 만든다(항목마다 서로 무관한 값). */
function frac(look, salt) {
  let h = 2166136261 ^ (look >>> 0);
  for (let i = 0; i < salt.length; i++) { h ^= salt.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const pick = (look, salt, list) => list[Math.floor(frac(look, salt) * list.length)];

/** 이 장비가 지금 단계에서 달고 있는 장식 전체 */
export function lookOf(item, cfg) {
  const look = item.look ?? 0;
  const level = item.level;
  const count = (kind) => cfg.steps.filter((s) => s.kind === kind && level >= s.level).length;
  const has = (kind) => count(kind) > 0;

  // +30부터 10단계마다 한 칸(tier)씩 오른다. 상한이 없다.
  const tier = level >= cfg.repeatFromLevel ? Math.floor((level - cfg.repeatFromLevel) / cfg.repeatEvery) + 1 : 0;
  const hueUnit = 360 / cfg.hueSteps;
  const turn = tier * pick(look, 'tierHue', cfg.tierHueStepChoices); // 색조가 돌아간 칸 수
  const hue = (salt) => ((Math.floor(frac(look, salt) * cfg.hueSteps) + turn) % cfg.hueSteps) * hueUnit;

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
