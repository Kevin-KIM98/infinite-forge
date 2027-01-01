// 강화 확률 계산과 판정. 화면 표시와 실제 판정이 모두 이 파일의 함수를 쓴다.
// 확률 단위는 ppm(100만분율) 정수. 네 값의 합은 항상 1,000,000.

export const PPM = 1_000_000;

/** 보조 아이템 없이 현재 +level에서의 기본 확률 */
export function baseProbs(level, cfg) {
  const success = Math.max(cfg.minSuccessPpm, Math.round(PPM * Math.pow(cfg.successBase, level)));
  const down = level >= cfg.downFromLevel ? cfg.downPpm : 0;
  const destroy = level >= cfg.destroyFromLevel
    ? Math.min(cfg.maxDestroyPpm, cfg.destroyPerLevelPpm * (level - cfg.destroyFromLevel + 1))
    : 0;
  const stay = PPM - success - down - destroy;
  return { success, stay, down, destroy };
}

/**
 * 아이템 보정까지 반영한 최종 확률. itemIds = 이번 시도에 올린 아이템 id 배열.
 * 순서: 성공 확정 → 성공 확률 가산(유지→하락→파괴 순으로 차감) → 보호 부적 → 고정 못
 */
export function finalProbs(level, cfg, itemIds = []) {
  if (itemIds.length > cfg.maxItemsPerAttempt) throw new Error('아이템은 최대 ' + cfg.maxItemsPerAttempt + '개');
  const kinds = itemIds.map((id) => {
    const it = cfg.items[id];
    if (!it) throw new Error('알 수 없는 아이템: ' + id);
    return it;
  });
  if (kinds.some((k) => k.kind === 'guarantee')) return { success: PPM, stay: 0, down: 0, destroy: 0 };

  const p = baseProbs(level, cfg);
  let boost = kinds.filter((k) => k.kind === 'boost').reduce((a, k) => a + k.boostPpm, 0);
  boost = Math.min(boost, PPM - p.success);
  p.success += boost;
  for (const key of ['stay', 'down', 'destroy']) {
    const take = Math.min(boost, p[key]);
    p[key] -= take;
    boost -= take;
  }
  if (kinds.some((k) => k.kind === 'protect')) { p.stay += p.destroy; p.destroy = 0; }
  if (kinds.some((k) => k.kind === 'pin')) { p.stay += p.down; p.down = 0; }
  return p;
}

/**
 * roll(0 이상 1,000,000 미만 정수)이 어느 구간에 떨어졌는지 판정.
 * 구간 순서: [성공][유지][하락][파괴]
 */
export function resolve(probs, roll) {
  if (roll < probs.success) return 'success';
  if (roll < probs.success + probs.stay) return 'stay';
  if (roll < probs.success + probs.stay + probs.down) return 'down';
  return 'destroy';
}

export function stoneCost(level, cfg) {
  return cfg.stoneCostBase + Math.floor(level / cfg.stoneCostPerLevels);
}

/** 나온 숫자(0~999,999) → "61.2044" 같은 표시 문자열(0.0000~99.9999) */
export function formatRoll(roll) {
  return (roll / 10000).toFixed(4);
}

/** ppm → "65.9082%" 같은 표시 문자열 */
export function formatPpm(ppm) {
  return (ppm / 10000).toFixed(4).replace(/\.?0+$/, '') + '%';
}
