// 그림: Higgsfield로 만든 실사풍 이미지(assets/img). 안 불러와지면 도형·색 자리표시로 그린다.
// 여기 있는 색은 그림용이다. 확률이나 능력치가 아니다.
const url = (name) => new URL(`../../assets/img/${name}.webp`, import.meta.url).href;

export const IMG = { bg: url('bg_forge'), hit: url('scene_hammer'), cardBack: url('card_back'), gems: url('deco_gems'), crests: url('deco_crests'), items: url('icons_items') };
export const loaded = { bg: false, hit: false, cardBack: false, gems: false, crests: false, items: false, parts: {} };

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
  const load = (src, done) => { const im = new Image(); im.onload = () => { done(im); onChange(); }; im.src = src; };
  load(IMG.bg, () => { loaded.bg = true; });
  load(IMG.hit, () => { loaded.hit = true; });
  load(IMG.cardBack, () => { loaded.cardBack = true; });
  load(IMG.gems, (im) => { gemSheet = im; loaded.gems = true; });
  load(IMG.crests, () => { loaded.crests = true; });
  load(IMG.items, () => { loaded.items = true; });
  for (const id of PART_IDS) load(url('item_' + id), () => { loaded.parts[id] = true; });
}

export const hasPartImage = (partId) => !!loaded.parts[partId];

/** 장비 그림 하나. 이미지가 있으면 img, 없으면 도형 자리표시. rimHue를 주면 테두리 빛을 두른다. */
export function partArt(partId, metalId, partName, rimHue = null) {
  if (hasPartImage(partId)) {
    const img = document.createElement('img');
    img.src = url('item_' + partId);
    img.alt = '';
    img.className = 'part-img ' + (PART_SHAPE[partId] || 'flat');
    img.style.setProperty('--metal-filter', METAL_FILTER[metalId] || 'none');
    if (rimHue != null) img.style.setProperty('--rim-filter', `drop-shadow(0 0 1px hsl(${rimHue} 95% 80%)) drop-shadow(0 0 5px hsl(${rimHue} 95% 58% / 0.8))`);
    return img;
  }
  const ph = document.createElement('span');
  ph.className = 'part-ph';
  ph.style.setProperty('--metal', METAL_COLOR[metalId] || '#8a8f98');
  if (partId === 'sword') ph.innerHTML = SWORD_SVG;
  else { ph.classList.add('box'); ph.textContent = partName; }
  return ph;
}

// ───────────── 강화 장식 (겉모습만. 무엇이 붙는지는 src/logic/look.js가 정한다) ─────────────
let gemSheet = null;      // 보석 4종이 2×2로 들어 있는 이미지(붉은색 한 가지)
const gemCache = new Map();
const GEM_CELL = 128;

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, s, l];
}
function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** 붉은 보석 이미지에서 보석 부분만 색을 바꾼 그림(금테는 그대로). 한 번 만든 것은 다시 쓴다. */
function gemUrl(color, shapeIndex) {
  const key = color.id + ':' + shapeIndex;
  if (gemCache.has(key)) return gemCache.get(key);
  let out = null;
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = GEM_CELL;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(gemSheet, (shapeIndex % 2) * GEM_CELL, Math.floor(shapeIndex / 2) * GEM_CELL, GEM_CELL, GEM_CELL, 0, 0, GEM_CELL, GEM_CELL);
    const data = ctx.getImageData(0, 0, GEM_CELL, GEM_CELL);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      if (!px[i + 3]) continue;
      const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
      if (s < 0.28 || (h > 22 && h < 325)) continue; // 붉은 부분(보석)만
      const rgb = color.hue == null ? hslToRgb(205, s * 0.16, Math.min(0.97, l * 1.35 + 0.2)) : hslToRgb(color.hue, s, l);
      px[i] = rgb[0]; px[i + 1] = rgb[1]; px[i + 2] = rgb[2];
    }
    ctx.putImageData(data, 0, 0);
    out = cv.toDataURL('image/png');
  } catch { /* 캔버스를 못 쓰는 브라우저: 색 도형으로 그린다 */ }
  gemCache.set(key, out);
  return out;
}

const gemCss = (color) => (color.hue == null ? 'hsl(205 30% 92%)' : `hsl(${color.hue} 85% 55%)`);

/** 보석 하나 */
function gemEl(color, shapeId, cfg) {
  const el = document.createElement('b');
  el.className = 'gem-o';
  const idx = cfg.gemShapes.findIndex((s) => s.id === shapeId);
  const src = loaded.gems && idx >= 0 && idx < 4 ? gemUrl(color, idx) : null;
  el.style.setProperty('--gem', gemCss(color));
  if (src) el.style.backgroundImage = `url("${src}")`;
  else el.classList.add('ph', shapeId);
  return el;
}

const PATTERN = {
  rune: '<path d="M8 5v30M8 5l11 9-11 9M27 7l8 13-8 13M27 20h8"/>',
  wave: '<path d="M0 10q10-11 20 0t20 0M0 30q10-11 20 0t20 0"/>',
  flame: '<path d="M20 4c7 9 9 13 9 18a9 9 0 0 1-18 0c0-5 2-9 9-18zM20 18c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z"/>',
  scale: '<path d="M0 2a20 20 0 0 0 40 0M-20 22a20 20 0 0 0 40 0M20 22a20 20 0 0 0 40 0"/>',
  star: '<path d="M20 5l3.5 11.5L35 20l-11.5 3.5L20 35l-3.5-11.5L5 20l11.5-3.5z"/>',
  thorn: '<path d="M0 20l7-11 4 11 7-11 4 11 7-11 4 11 7-11M7 9l-3-6M18 9l-3-6M29 9l-3-6"/>',
};
function patternUrl(id, hue) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none" stroke="hsl(${hue} 95% 74%)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATTERN[id] || PATTERN.rune}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const div = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };

/**
 * 모루 위 장비 그림 + 강화 장식.
 * look = lookOf(item, 장식 데이터) 결과, deco = data/equipment.json의 부위별 장식 자리.
 * 부위 이미지가 없으면(자리표시 도형) 보석·금장식·문양은 빼고 빛·광륜·도는 보석만 그린다.
 */
export function stageArt(partId, metalId, partName, look, deco, cfg) {
  const nodes = [];
  const glowHue = look.aura ? look.aura.hue : look.rim ? look.rim.hue : 40;

  const back = div('deco-back');
  if (look.circle) { const c = div('deco-circle'); c.style.setProperty('--h', look.rim ? look.rim.hue : glowHue); c.appendChild(document.createElement('i')); back.appendChild(c); }
  if (look.aura) { const a = div('deco-aura'); a.style.setProperty('--h', look.aura.hue); back.appendChild(a); }
  if (look.halo) { const h = div('deco-halo ' + look.halo.id); h.style.setProperty('--h', glowHue); back.appendChild(h); }
  if (back.childNodes.length) nodes.push(back);

  const art = partArt(partId, metalId, partName, look.rim ? look.rim.hue : null);
  if (art.tagName === 'IMG' && deco) {
    const wrap = document.createElement('span');
    wrap.className = 'part-wrap ' + (PART_SHAPE[partId] || 'flat');
    wrap.appendChild(art);
    if (look.engraving) {
      const e = document.createElement('i');
      e.className = 'deco-engrave';
      e.style.setProperty('--mask', `url("${art.src}")`);
      e.style.setProperty('--pattern', patternUrl(look.engraving.id, glowHue));
      e.style.setProperty('--tile', deco.tile + '%');
      wrap.appendChild(e);
    }
    const place = (el, [x, y]) => { el.style.left = x + '%'; el.style.top = y + '%'; wrap.appendChild(el); };
    if (look.crest && deco.crest) {
      const c = document.createElement('b');
      c.className = 'crest-o';
      const idx = cfg.crests.findIndex((k) => k.id === look.crest.id);
      if (loaded.crests && idx >= 0 && idx < 4) { c.style.backgroundImage = `url("${IMG.crests}")`; c.style.backgroundPosition = `${(idx % 2) * 100}% ${Math.floor(idx / 2) * 100}%`; }
      else c.classList.add('ph');
      c.style.setProperty('--size', deco.crestW + '%');
      place(c, deco.crest);
    }
    look.gems.forEach((g, i) => {
      if (!deco.gems[i]) return;
      const el = gemEl(g.color, g.shape.id, cfg);
      el.style.setProperty('--size', deco.gem + '%');
      place(el, deco.gems[i]);
    });
    nodes.push(wrap);
  } else nodes.push(art);

  if (look.orbit) {
    const orbit = div('deco-orbit' + (look.orbit.clockwise ? '' : ' rev'));
    const shape = look.gems[0] ? look.gems[0].shape.id : cfg.gemShapes[0].id;
    for (let i = 0; i < look.orbit.count; i++) {
      const o = document.createElement('span');
      o.className = 'orb';
      o.style.setProperty('--ph', String(i / look.orbit.count));
      const inner = document.createElement('i');
      inner.appendChild(gemEl(look.orbit.color, shape, cfg));
      o.appendChild(inner);
      orbit.appendChild(o);
    }
    nodes.push(orbit);
  }
  return nodes;
}

/** 목록 썸네일 구석에 붙이는 작은 보석(그 장비의 첫 보석) */
export function gemBadge(gem, cfg) {
  const el = gemEl(gem.color, gem.shape.id, cfg);
  el.classList.add('mini');
  return el;
}

// ───────────── 강화 아이템 아이콘 (6칸짜리 이미지 1장: 가로 3 × 세로 2) ─────────────
const ITEM_ORDER = ['blessing_dust', 'blessing_hammer', 'divine_ember', 'genesis_flame', 'ward_charm', 'fixing_nail'];
const ITEM_COLOR = { blessing_dust: '#e0c067', blessing_hammer: '#e0a44a', divine_ember: '#ffd9a0', genesis_flame: '#c79bff', ward_charm: '#62cf8b', fixing_nail: '#8fb4d9' };
export const hasItemIcon = (id) => ITEM_ORDER.includes(id);

/** 강화 아이템 아이콘. 이미지가 없으면 색 칸에 이름 끝 글자를 적는다. */
export function itemIcon(id, name) {
  const el = document.createElement('span');
  el.className = 'item-ico';
  const idx = ITEM_ORDER.indexOf(id);
  if (loaded.items && idx >= 0) {
    el.style.backgroundImage = `url("${IMG.items}")`;
    el.style.backgroundPosition = `${(idx % 3) * 50}% ${Math.floor(idx / 3) * 100}%`;
  } else {
    el.classList.add('ph');
    el.style.setProperty('--c', ITEM_COLOR[id] || '#9a9185');
    el.textContent = name.split(' ').pop().slice(0, 2);
  }
  return el;
}
