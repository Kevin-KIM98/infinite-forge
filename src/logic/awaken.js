// 각성: 강화 성공 때마다 확률로 발동. 하급 금속일수록 확률이 높다.
import { PPM } from './enhance.js';

export function metalOf(item, cfg) {
  return cfg.metals.find((m) => m.id === item.metal);
}

/** 이 장비가 강화에 성공했을 때 각성이 일어날 확률(ppm) */
export function awakenChance(item, cfg) {
  return metalOf(item, cfg).awakenPpm;
}

/**
 * chanceRoll < 각성 확률이면 각성. typeRoll로 종류, pickRoll로 특수 효과를 고른다. 없으면 null
 * chancePpm을 주면 금속의 각성 확률 대신 그 값으로 판정한다(축복받은 창세의 불꽃, 기획서 5-9). 화면에 미리 보인 값과 같은 값을 넘긴다.
 */
export function rollAwaken(item, cfg, chanceRoll, typeRoll, pickRoll, chancePpm = null) {
  if (chanceRoll >= (chancePpm ?? awakenChance(item, cfg))) return null;
  return applyAwaken(item, cfg, awakenTypeOf(cfg, typeRoll), pickRoll);
}

/** typeRoll이 고르는 각성 종류(id). 판정과 검증 화면이 함께 쓴다. */
export function awakenTypeOf(cfg, typeRoll) {
  const total = cfg.awakenTypes.reduce((a, t) => a + t.weight, 0);
  const pick = (typeRoll / PPM) * total;
  let w = 0;
  for (const t of cfg.awakenTypes) {
    w += t.weight;
    if (pick < w) return t.id;
  }
  return cfg.awakenTypes[cfg.awakenTypes.length - 1].id;
}

/** pickRoll이 고르는 특수 효과 이름. group = 'weapon' | 'armor' */
export function specialOf(cfg, group, pickRoll) {
  const list = cfg.specials[group];
  return list[Math.min(list.length - 1, Math.floor((pickRoll / PPM) * list.length))];
}

export const specialGroup = (item) => (item.slot === 'weapon' ? 'weapon' : 'armor');

/** 각성 효과를 장비에 적용하고 기록을 돌려준다(장비 객체를 직접 바꾼다). */
export function applyAwaken(item, cfg, typeId, pickRoll) {
  item.awakenings ||= [];
  let detail = '';
  if (typeId === 'mythic_mark' && item.mythicMark) typeId = 'ancient'; // 신화 각인은 1회만
  if (typeId === 'special') {
    detail = specialOf(cfg, specialGroup(item), pickRoll);
    item.specials ||= [];
    item.specials.push(detail);
  } else if (typeId === 'tier_up') {
    const idx = cfg.metals.findIndex((m) => m.id === item.metal);
    if (idx < cfg.metals.length - 1) {
      item.metal = cfg.metals[idx + 1].id;
      detail = cfg.metals[idx + 1].name;
    } else {
      item.transcend = (item.transcend || 0) + 1;
      detail = '초월';
    }
  } else if (typeId === 'ancient') {
    item.ancient = (item.ancient || 0) + 1;
  } else if (typeId === 'mythic_mark') {
    item.mythicMark = true;
  }
  const rec = { type: typeId, detail, atLevel: item.level };
  item.awakenings.push(rec);
  return rec;
}

/** 장비의 현재 능력치 */
export function itemStat(item, metalCfg, enhanceCfg) {
  const perLevel = item.mythicMark ? metalCfg.mythicMarkMultiplierPerLevel : enhanceCfg.statMultiplierPerLevel;
  return metalOf(item, metalCfg).baseStat
    * Math.pow(metalCfg.ancientMultiplier, item.ancient || 0)
    * Math.pow(metalCfg.transcendMultiplier, item.transcend || 0)
    * Math.pow(perLevel, item.level);
}
