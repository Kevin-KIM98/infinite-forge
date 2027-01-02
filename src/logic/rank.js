// 장비 등급 F~SSS(기획서 5-8): 장비에 붙은 특수 효과·옵션·속성을 점수로 세어 등급을 매긴다.
// 확률을 쓰지 않는다(같은 장비는 언제나 같은 등급). 강화·각성·카드 판정은 이 파일을 쓰지 않는다.
// 화면의 능력치와 묘지에 남는 능력치는 모두 rankedStat을 쓴다(표시용 숫자를 따로 만들지 않는다).
import { PPM } from './enhance.js';
import { itemStat } from './awaken.js';
import { optionSlots } from './option.js';
import { blessOf } from './bless.js';

/**
 * 이 장비(또는 묘지 기록)의 등급 점수와 그 내역.
 * 돌려주는 값: { total, parts: [{ id, name, count, each, points }] } — 점수가 0인 항목은 parts에 없다.
 */
export function rankPoints(item, cfg, optCfg) {
  const P = cfg.points;
  const slots = optCfg ? optionSlots(item, optCfg).filter(Boolean) : [];
  const legend = slots.filter((o) => o.def && o.def.legend).length;
  const bless = blessOf(item);
  const rows = [
    { id: 'special', name: '특수 효과', count: (item.specials || []).length, each: P.special },
    { id: 'optionLegend', name: '전설 옵션', count: legend, each: P.optionLegend },
    { id: 'option', name: '옵션', count: slots.length - legend, each: P.option },
    { id: 'element', name: '속성', count: item.element ? 1 : 0, each: P.element },
    { id: 'fusion', name: '합성 옵션', count: item.fusion && typeof item.fusion.id === 'string' ? 1 : 0, each: P.fusion || 0 }, // 무기 합성(기획서 5-10)
    // 축복받은 재료로 붙인 것은 점수를 더 준다(기획서 5-9)
    { id: 'blessMetal', name: '축복받은 금속', count: bless.metal, each: P.blessMetal || 0 },
    { id: 'blessElement', name: '축복받은 룬', count: bless.element, each: P.blessElement || 0 },
    { id: 'blessOption', name: '축복받은 보석', count: slots.filter((o) => o.blessed).length, each: P.blessOption || 0 },
  ];
  const parts = rows.filter((r) => r.count > 0 && r.each > 0).map((r) => ({ ...r, points: r.count * r.each }));
  return { total: parts.reduce((a, r) => a + r.points, 0), parts };
}

/** 점수 → 등급표의 줄 번호(0 = 가장 낮은 등급) */
export function rankIndexOf(points, cfg) {
  let index = 0;
  cfg.ranks.forEach((r, i) => { if (points >= r.min) index = i; });
  return index;
}

/**
 * 이 장비의 등급.
 * 돌려주는 값: { id, index, color, hue, points, parts, bonusPpm, multiplier, shine, next: { id, need } | null }
 */
export function rankOf(item, cfg, optCfg) {
  const { total, parts } = rankPoints(item, cfg, optCfg);
  const index = rankIndexOf(total, cfg);
  const r = cfg.ranks[index];
  const up = cfg.ranks[index + 1] || null;
  return {
    id: r.id, index, color: r.color, hue: r.hue ?? 40, points: total, parts,
    bonusPpm: r.bonusPpm, multiplier: 1 + r.bonusPpm / PPM,
    shine: index >= cfg.ranks.findIndex((x) => x.id === cfg.shineFrom),
    next: up ? { id: up.id, need: up.min - total } : null,
  };
}

/** 장비의 능력치(등급 추가분 포함). 화면과 묘지 기록이 함께 쓴다. */
export function rankedStat(item, metalCfg, enhanceCfg, cfg, optCfg) {
  return itemStat(item, metalCfg, enhanceCfg) * rankOf(item, cfg, optCfg).multiplier;
}
