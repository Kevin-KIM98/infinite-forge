// 각성: 강화 성공 때마다 확률로 발동. 하급 금속일수록 확률이 높다.
import { PPM } from './enhance.js';

export function metalOf(item, cfg) {
  return cfg.metals.find((m) => m.id === item.metal);
}

/** 이 장비가 강화에 성공했을 때 각성이 일어날 확률(ppm) */
export function awakenChance(item, cfg) {
  return metalOf(item, cfg).awakenPpm;
}

/** chanceRoll < 각성 확률이면 각성. typeRoll로 종류, pickRoll로 특수 효과를 고른다. 없으면 null */
export function rollAwaken(item, cfg, chanceRoll, typeRoll, pickRoll) {
  if (chanceRoll >= awakenChance(item, cfg)) return null;
  const total = cfg.awakenTypes.reduce((a, t) => a + t.weight, 0);
  const pick = (typeRoll / PPM) * total;
  let w = 0;
  let type = cfg.awakenTypes[cfg.awakenTypes.length - 1];
  for (const t of cfg.awakenTypes) {
    w += t.weight;
    if (pick < w) { type = t; break; }
  }
  return applyAwaken(item, cfg, type.id, pickRoll);
}

/** 각성 효과를 장비에 적용하고 기록을 돌려준다(장비 객체를 직접 바꾼다). */
export function applyAwaken(item, cfg, typeId, pickRoll) {
  item.awakenings ||= [];
  let detail = '';
  if (typeId === 'mythic_mark' && item.mythicMark) typeId = 'ancient'; // 신화 각인은 1회만
  if (typeId === 'special') {
    const list = cfg.specials[item.slot === 'weapon' ? 'weapon' : 'armor'];
    detail = list[Math.min(list.length - 1, Math.floor((pickRoll / PPM) * list.length))];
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
