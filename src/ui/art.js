// 그림: Higgsfield로 만든 실사풍 이미지(assets/img). 안 불러와지면 도형·색 자리표시로 그린다.
// 여기 있는 색은 그림용이다. 확률이나 능력치가 아니다.
const url = (name) => new URL(`../../assets/img/${name}.webp`, import.meta.url).href;

export const IMG = { bg: url('bg_forge'), hit: url('scene_hammer'), hammer: url('fx_hammer'), cardBack: url('card_back'), items: url('icons_items'), materials: url('icons_materials'), fusion: url('bg_fusion') };
export const cardFrontUrl = (grade) => url('card_front_' + grade); // 카드 앞면: 등급별 1장(card_front_common …)
export const loaded = { bg: false, fusion: false, hit: false, cardBack: false, items: false, materials: false, parts: {}, cardFront: {} }; // parts의 이름은 그림 파일 이름(item_sword, item_sword_f1 …)

const PART_IDS = ['sword', 'spear', 'bow', 'staff', 'helmet', 'armor', 'gloves', 'boots'];
const PART_SHAPE = { sword: 'long', spear: 'long top', staff: 'long top', bow: 'tilt' }; // 나머지는 똑바로. top = 머리 쪽이 넓어지는 무기(넓은 형태는 덜 기울여 그린다)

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

let notify = () => {};
const requested = new Set();
const ratio = {}; // 그림의 가로÷세로(넓은 형태를 칸 안에 맞춰 그리는 데 쓴다)
/** 형태 그림 파일 이름: 기본은 item_부위, 그 위 형태는 item_부위_f1 … */
const partImage = (partId, form) => 'item_' + partId + (form > 0 ? '_f' + form : '');
function loadPart(name) {
  if (requested.has(name)) return;
  requested.add(name);
  const im = new Image();
  im.onload = () => { loaded.parts[name] = true; ratio[name] = im.naturalWidth / im.naturalHeight; notify(); };
  im.src = url(name);
}

/** 이미지를 미리 불러온다. 하나 끝날 때마다 onChange를 부른다. 형태 그림(_f1 …)은 처음 필요할 때 불러온다. */
export function preloadImages(onChange) {
  notify = onChange;
  const load = (src, done) => { const im = new Image(); im.onload = () => { done(im); onChange(); }; im.src = src; };
  load(IMG.bg, () => { loaded.bg = true; });
  load(IMG.hit, () => { loaded.hit = true; });
  load(IMG.fusion, () => { loaded.fusion = true; }); // 합성 제단(없으면 단색 칸)
  load(IMG.cardBack, () => { loaded.cardBack = true; });
  load(IMG.items, () => { loaded.items = true; });
  load(IMG.materials, () => { loaded.materials = true; });
  for (const g of Object.keys(GRADE_COLOR)) load(cardFrontUrl(g), () => { loaded.cardFront[g] = true; });
  for (const id of PART_IDS) loadPart(partImage(id, 0));
}

/**
 * 지금 보여 줄 수 있는 형태 그림 번호. 원하는 형태 그림이 아직 없으면 불러오기를 시작하고,
 * 그동안(또는 끝내 못 불러오면) 더 낮은 형태를 보여 준다. 그림이 하나도 없으면 -1(도형 자리표시).
 */
export function shownForm(partId, form = 0) {
  loadPart(partImage(partId, form));
  for (let f = form; f >= 0; f--) if (loaded.parts[partImage(partId, f)]) return f;
  return -1;
}
export const hasPartImage = (partId) => shownForm(partId, 0) >= 0;

/**
 * 장비 그림 하나. 이미지가 있으면 img, 없으면 도형 자리표시.
 * look(src/logic/look.js의 lookOf 결과)을 주면 그 형태의 그림을 쓰고 테두리 빛을 두른다.
 */
export function partArt(partId, metalId, partName, look = null) {
  const form = shownForm(partId, look ? look.form.index : 0);
  if (form >= 0) {
    const img = document.createElement('img');
    img.src = url(partImage(partId, form));
    img.alt = '';
    img.className = 'part-img ' + (PART_SHAPE[partId] || 'flat');
    img.dataset.form = String(form);
    img.style.setProperty('--metal-filter', METAL_FILTER[metalId] || 'none');
    if (look && look.rim) img.style.setProperty('--rim-filter', `drop-shadow(0 0 1px hsl(${look.rim.hue} 95% 80%)) drop-shadow(0 0 5px hsl(${look.rim.hue} 95% 58% / 0.8))`);
    return img;
  }
  const ph = document.createElement('span');
  ph.className = 'part-ph';
  ph.style.setProperty('--metal', METAL_COLOR[metalId] || '#8a8f98');
  if (partId === 'sword') ph.innerHTML = SWORD_SVG;
  else { ph.classList.add('box'); ph.textContent = partName; }
  return ph;
}

// ───────────── 장비의 모습 (겉모습만. 어떤 형태와 빛인지는 src/logic/look.js가 정한다) ─────────────
const div = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };

/**
 * 모루 위 장비 그림 + 빛. look = lookOf(item, …) 결과.
 * 장비 위에는 아무것도 붙이지 않는다: 빛·광륜·마법진·옵션 빛은 전부 장비 뒤에 그린다.
 */
export function stageArt(partId, metalId, partName, look) {
  const nodes = [];
  const glowHue = look.aura ? look.aura.hue : look.rim ? look.rim.hue : 40;

  const back = div('deco-back');
  if (look.circle) { const c = div('deco-circle'); c.style.setProperty('--h', look.rim ? look.rim.hue : glowHue); c.appendChild(document.createElement('i')); back.appendChild(c); }
  if (look.aura) { const a = div('deco-aura'); a.style.setProperty('--h', look.aura.hue); back.appendChild(a); }
  if (look.optionGlow) {
    const g = div('deco-optglow' + (look.optionGlow.legend ? ' legend' : ''));
    g.style.setProperty('--n', String(look.optionGlow.count / look.optionGlow.slots));
    back.appendChild(g);
  }
  if (look.halo) { const h = div('deco-halo ' + look.halo.id); h.style.setProperty('--h', glowHue); back.appendChild(h); }
  if (back.childNodes.length) nodes.push(back);

  const art = partArt(partId, metalId, partName, look);
  if (art.tagName === 'IMG') {
    const wrap = document.createElement('span');
    wrap.className = 'part-wrap ' + (PART_SHAPE[partId] || 'flat');
    wrap.style.setProperty('--ar', String(ratio[partImage(partId, Number(art.dataset.form))] || 0));
    wrap.appendChild(art);
    nodes.push(wrap);
  } else nodes.push(art);
  return nodes;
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

// ───────────── 재료 아이콘 (11칸짜리 이미지 1장: 가로 4 × 세로 3) ─────────────
const MAT_ORDER = ['iron', 'steel', 'mithril', 'orichalcum', 'adamantium', 'stone', 'rune_fire', 'rune_ice', 'rune_lightning', 'rune_poison', 'option_gem'];

/**
 * 재료 그림 아이콘. 강화 아이템 6종과 재료 11종(금속·강화석·룬·옵션 보석)에 그림이 있다.
 * 그림이 아직 없거나 안 불러와졌으면 null — 부르는 쪽이 전과 같은 색 도형을 쓴다.
 */
export function materialIcon(id, name = '') {
  if (hasItemIcon(id)) return loaded.items ? itemIcon(id, name) : null;
  const idx = MAT_ORDER.indexOf(id);
  if (idx < 0 || !loaded.materials) return null;
  const el = document.createElement('span');
  el.className = 'item-ico mat';
  el.style.backgroundImage = `url("${IMG.materials}")`;
  el.style.backgroundPosition = `${((idx % 4) / 3) * 100}% ${(Math.floor(idx / 4) / 2) * 100}%`;
  return el;
}
