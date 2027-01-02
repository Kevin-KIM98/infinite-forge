// 재료 용도 설명(가방 화면에서 재료를 눌렀을 때). 숫자는 전부 data/*.json과 src/logic 함수에서 가져온다.
import { formatPpm, stoneCost, itemEffect } from '../logic/enhance.js';
import { itemChances, blessedChances } from '../logic/cards.js';
import { isBlessedId, baseId, blessChance } from '../logic/bless.js';
import { STONE, materialGrades } from '../logic/bag.js';
import { elementOfRune } from '../logic/element.js';
import { app } from './store.js';
import { slotWords } from './tables.js';

const num = (n) => n.toLocaleString('ko-KR');

/** 이 재료가 무엇에 쓰이는지, 어디서 쓰는지, 어디서 나오는지 */
export function usageLines(fullId) {
  const { E, M, C, EL, OP, B } = app;
  const blessed = isBlessedId(fullId), id = baseId(fullId), P = app.R.points;
  const out = [];
  if (blessed) { // 축복받은 재료(기획서 5-9): 보통 것과 똑같이 쓰고, 등급 점수를 더 준다
    if (M.metals.some((m) => m.id === id)) out.push(`${B.prefix} 재료: 장비를 만들 때 넣은 1개마다 장비 등급 점수를 ${num(P.blessMetal)}점 더 줍니다(장비 하나에 최대 ${num(P.blessMetal * M.craftCost)}점). ${num(M.craftCost)}개 모두 ${B.prefix} 것이면 장비 이름 앞에 "${B.prefix}"이 붙습니다. 보통 ${C.itemNames[id]}과 섞어 쓸 수 있고, 몇 개를 넣을지는 만들 때 고릅니다.`);
    else if (elementOfRune(id, EL)) out.push(`${B.prefix} 재료: 이 룬으로 붙인 속성은 장비 등급 점수를 ${num(P.blessElement)}점 더 줍니다(합 ${num(P.element + P.blessElement)}점). 같은 속성이 이미 붙은 장비에도 바를 수 있습니다.`);
    else if (id === STONE) out.push(`${B.prefix} 재료: 한 번의 강화에 드는 강화석을 전부 ${B.prefix} 것으로 내면 그 한 번의 성공 확률이 ${formatPpm(B.enhance.stoneBoostPpm)}p 오릅니다. 보통 강화석과 섞어 낼 수는 없습니다. 대장간의 "아이템" 칸(+)을 누르면 맨 위에 켜는 줄이 있습니다.`);
    else if (E.items[id]) out.push(`${B.prefix} 재료: 보통 ${E.items[id].name}보다 효과가 큽니다(아래). 쓴 그 한 번의 강화에만 적용됩니다.`);
    else if (id === OP.gem) out.push(`${B.prefix} 재료: 이 보석으로 뽑은 칸은 장비 등급 점수를 ${num(P.blessOption)}점 더 줍니다. 옵션의 종류와 수치는 보통 보석과 같은 확률표로 정합니다.`);
  }
  const metal = M.metals.find((m) => m.id === id);
  const def = E.items[id] ? itemEffect(fullId, E, B) : null; // 축복받은 것이면 축복받은 효과(기획서 5-9)
  const element = elementOfRune(id, EL);
  if (metal) {
    out.push(`쓰임: 장비를 만드는 금속입니다. 같은 금속 ${num(M.craftCost)}개로 ${slotWords('or')} 1개를 만듭니다.`);
    out.push(`이 금속으로 만든 장비: 기본 능력치 ${num(metal.baseStat)} · 강화에 성공할 때 각성 확률 ${formatPpm(metal.awakenPpm)}`);
    out.push('쓰는 곳: 가방 화면의 "장비 만들기"');
  } else if (id === STONE) {
    const per = E.stoneCostPerLevels;
    out.push(`쓰임: 강화할 때마다 듭니다. +0에서는 1회에 ${num(stoneCost(0, E))}개, ${num(per)}단계마다 1개씩 늘어납니다(+${num(per)}부터 ${num(stoneCost(per, E))}개).`);
    out.push('쓰는 곳: 대장간의 "강화하기" 버튼. 필요한 수는 버튼에 적혀 있습니다.');
  } else if (def) {
    if (def.kind === 'boost') out.push(`쓰임: 그 한 번의 강화에서 성공 확률을 ${formatPpm(def.boostPpm)}p 올립니다. 올린 만큼 유지 → 하락 → 파괴 순서로 줄어듭니다.`);
    else if (def.kind === 'guarantee') out.push('쓰임: 그 한 번의 강화를 100% 성공으로 만듭니다.' + (def.blessed && def.awakenPpm ? ` 그리고 그 성공의 각성 확률이 ${formatPpm(def.awakenPpm)}가 됩니다(각성의 종류는 각성 확률표대로 뽑습니다).` : ''));
    else if (def.kind === 'protect') out.push(def.alsoPin
      ? `쓰임: 그 한 번의 강화에서 파괴와 하락이 나올 자리를 전부 유지로 바꿉니다(장비가 사라지지도, 단계가 내려가지도 않음). 하락은 +${num(E.downFromLevel)}부터, 파괴는 +${num(E.destroyFromLevel)}부터 생기므로 그 전에는 쓸 일이 없습니다.`
      : `쓰임: 그 한 번의 강화에서 파괴가 나올 자리를 전부 유지로 바꿉니다(장비가 사라지지 않음). 파괴는 +${num(E.destroyFromLevel)}부터 생기므로 그 전에는 쓸 일이 없습니다.`);
    else if (def.kind === 'pin') out.push(def.alsoProtect
      ? `쓰임: 그 한 번의 강화에서 하락과 파괴가 나올 자리를 전부 유지로 바꿉니다(단계가 내려가지도, 장비가 사라지지도 않음). 하락은 +${num(E.downFromLevel)}부터 생기므로 그 전에는 쓸 일이 없습니다.`
      : `쓰임: 그 한 번의 강화에서 하락이 나올 자리를 전부 유지로 바꿉니다(단계가 내려가지 않음). 하락은 +${num(E.downFromLevel)}부터 생기므로 그 전에는 쓸 일이 없습니다.`);
    out.push(`쓰는 곳: 대장간의 "아이템" 칸(+)을 눌러 올린 뒤 강화하기. 한 번에 ${num(E.maxItemsPerAttempt)}개까지 올릴 수 있고, 올리면 바뀐 확률이 바로 보입니다.`);
    out.push('주의: 올린 것은 강화 결과와 상관없이 사라집니다.');
  } else if (element) {
    out.push(`쓰임: 장비에 ${element.name} 속성을 붙입니다. 룬 ${num(EL.runeCost)}개를 쓰고 100% 확정입니다. 속성은 이펙트의 색과 이름표를 바꾸고 장비 등급 점수 ${num(app.R.points.element)}점을 줍니다(확률은 그대로).`);
    out.push('쓰는 곳: 대장간 모루 칸 왼쪽 위의 "속성" 버튼');
  } else if (id === OP.gem) {
    const legend = OP.table.filter((t) => t.legend).reduce((a, t) => a + t.ppm, 0);
    out.push(`쓰임: 장비의 옵션 칸(장비마다 ${num(OP.slots)}개) 하나에 옵션을 무작위로 붙입니다. 보석 ${num(OP.gemCost)}개를 쓰고, 전설 옵션이 나올 확률은 ${formatPpm(legend)}입니다. 종류별 확률과 수치 범위는 뽑는 화면과 "기록" 탭의 옵션 보석 확률표에 있습니다.`);
    out.push('쓰는 곳: 대장간 모루 칸 왼쪽의 "옵션" 버튼. 칸을 골라 "뽑기"를 누릅니다.');
    out.push('주의: 이미 옵션이 있는 칸에 다시 쓰면 전의 옵션은 사라집니다. 옵션이 붙은 칸은 장비 등급 점수를 줍니다(일반 ' + app.R.points.option + '점, 전설 ' + app.R.points.optionLegend + '점). 수치는 전투가 생기면 작동합니다.');
  } else {
    out.push('쓰임: 아직 쓸 곳이 없습니다. 이 재료를 쓰는 기능은 준비 중입니다. 모아 두면 나중에 쓸 수 있습니다.');
  }
  // 나오는 곳: 카드 확률은 확률 화면·설명서와 같은 함수(itemChances)
  const grade = C.grades.find((g) => g.id === materialGrades(C)[id]);
  const sumOf = (table) => Object.entries(table).filter(([key]) => key === id || key.startsWith(id + ' x')).reduce((a, [, v]) => a + v, 0);
  const chance = sumOf(itemChances(C)), bChance = blessChance(id, B);
  if (grade && blessed) out.push(`나오는 곳: ${grade.name} 등급 카드 · ${C.itemNames[id]}이(가) 나올 때마다 ${formatPpm(bChance)} 확률로 ${B.prefix} 것이 나옵니다(카드 1장에서 ${formatPpm(Math.round(sumOf(blessedChances(C, B))))})`);
  else if (grade) out.push(`나오는 곳: ${grade.name} 등급 카드 · 카드 1장에서 나올 확률 ${formatPpm(chance)}` + (C.starterKit[id] ? ` · 처음 시작할 때 ${num(C.starterKit[id])}개를 받습니다` : '')
    + (bChance ? ` · 나올 때마다 ${formatPpm(bChance)} 확률로 "${B.prefix}" 것이 나옵니다` : ''));
  return out;
}
