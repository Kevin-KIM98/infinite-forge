// 그림: Higgsfield로 만든 실사풍 이미지(assets/img). 안 불러와지면 도형·색 자리표시로 그린다.
// 여기 있는 색은 그림용이다. 확률이나 능력치가 아니다.
const url = (name) => new URL(`../../assets/img/${name}.webp`, import.meta.url).href;

export const IMG = { bg: url('bg_forge'), hit: url('scene_hammer'), cardBack: url('card_back') };
export const loaded = { bg: false, hit: false, cardBack: false, parts: {} };

const PART_IDS = ['sword', 'spear', 'bow', 'staff', 'helmet', 'armor', 'gloves', 'boots'];
const PART_SHAPE = { sword: 'long', spear: 'long', staff: 'long', bow: 'tilt' }; // 나머지는 똑바로

export const METAL_COLOR = { iron: '#8a8f98', steel: '#c3ccd6', mithril: '#7fd6e8', orichalcum: '#e0a44a', adamantium: '#b98af2' };
// 부위 이미지는 1장씩이고, 금속 5종은 색조만 바꿔 구분한다(전용 이미지는 나중에).
const METAL_FILTER = {
  iron: 'brightness(0.78) contrast(1.05)',
  steel: 'brightness(1.08)',
  mithril: 'sepia(1) saturate(2.6) hue-rotate(140deg) brightness(1.05)',
  orichalcum: 'sepia(1) saturate(3) hue-rotate(-12deg) brightness(1.05)',
  adamantium: 'sepia(1) saturate(2.8) hue-rotate(215deg) brightness(1.02)',
};
export const GRADE_COLOR = { common: '#9a9185', uncommon: '#62cf8b', rare: '#5aa2e0', heroic: '#b98af2', legendary: '#e0a44a', mythic: '#e5564c' };

const SWORD_SVG = '<svg viewBox="0 0 40 140"><polygon class="blade" points="20,0 28,14 28,96 12,96 12,14"/>'
  + '<polygon class="edge" points="20,0 20,96 12,96 12,14"/><rect class="guard" x="2" y="96" width="36" height="8" rx="3"/>'
  + '<rect class="grip" x="16" y="104" width="8" height="26"/><circle class="guard" cx="20" cy="134" r="6"/></svg>';

/** 이미지를 미리 불러온다. 하나 끝날 때마다 onChange를 부른다. */
export function preloadImages(onChange) {
  const load = (src, done) => { const im = new Image(); im.onload = () => { done(); onChange(); }; im.src = src; };
  load(IMG.bg, () => { loaded.bg = true; });
  load(IMG.hit, () => { loaded.hit = true; });
  load(IMG.cardBack, () => { loaded.cardBack = true; });
  for (const id of PART_IDS) load(url('item_' + id), () => { loaded.parts[id] = true; });
}

export const hasPartImage = (partId) => !!loaded.parts[partId];

/** 장비 그림 하나. 이미지가 있으면 img, 없으면 도형 자리표시. */
export function partArt(partId, metalId, partName) {
  if (hasPartImage(partId)) {
    const img = document.createElement('img');
    img.src = url('item_' + partId);
    img.alt = '';
    img.className = 'part-img ' + (PART_SHAPE[partId] || 'flat');
    img.style.setProperty('--metal-filter', METAL_FILTER[metalId] || 'none');
    return img;
  }
  const ph = document.createElement('span');
  ph.className = 'part-ph';
  ph.style.setProperty('--metal', METAL_COLOR[metalId] || '#8a8f98');
  if (partId === 'sword') ph.innerHTML = SWORD_SVG;
  else { ph.classList.add('box'); ph.textContent = partName; }
  return ph;
}
