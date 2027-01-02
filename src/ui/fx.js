// 강화 이펙트와 강화 연출을 캔버스에 그린다. 겉모습만 다룬다.
// 무엇이 붙는지는 logic/look.js의 effectsOf가 정하고, 숫자(단계·입자 수·시간)는 data/effects.json에 있다.
// 이 파일의 Math.random은 입자 위치·속도에만 쓴다. 강화 결과와 확률 판정에는 쓰이지 않는다.
import { app } from './store.js';
import { blessRate } from '../logic/look.js';
import { IMG } from './art.js';
import { sfxHeat, sfxHit, sfxHush, sfxCrack, sfxRumble, sfxStopSequence } from './sfx.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

let canvas, ctx, stage;
let W = 0, H = 0, dpr = 1;
const geo = { cx: 0, cy: 0, r: 40 }; // 장비가 놓인 자리(모루 칸 기준)
let fx = null, fxKey = '';
let emitters = [], pulses = [];
let parts = [], lines = [], waves = [], shards = [], cracks = null, pillar = null;
let quality = 1, slowRuns = 0;
let raf = 0, last = 0, clock = 0, statT = 0, statN = 0;
let seq = null;
// 강화 연출에서 쓰는 것들(기획서 5-6 "강화 연출"). 시간·세기는 data/effects.json의 sequence에 있다.
let rings = [], rays = null, whiteout = null, shake = null, shiver = null, slowmo = null;
let timeScale = 1, real = 0, zoom = 1, hammerImg = null, sil = null;
let back = null, bctx = null, sheen = null, sheenC = null; // 장비 뒤 캔버스(오로라·빛줄기)와 금속 반사광
const heat = { v: 0, cool: 3, beat: 0 }; // 달궈진 정도(0~1), 식는 빠르기(초당), 숨 고르기의 박동
const pose = { x: 0, y: 0, sx: 1, sy: 1 }; // 장비 그림의 자리·크기(#itemArt에 그대로 건다)
const sq = { x: 0, v: 0 }, pp = { x: 0, v: 0 }; // 눌림(망치에 맞음)과 부풂(성공)의 용수철

/** 기기의 "움직임 줄이기"가 켜져 있으면 입자와 연출을 모두 끈다 */
export const motionOff = () => reduce.matches;
export const sequencePlaying = () => !!seq;

// ── 입자 그림(한 번 그려 두고 찍어 쓴다) ──
const sprites = new Map();
function sprite(shape, hue) {
  const key = shape + ':' + hue;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  const core = `hsl(${hue} 100% 90%)`;
  g.shadowColor = `hsl(${hue} 100% 62%)`;
  g.shadowBlur = 9;
  g.fillStyle = g.strokeStyle = core;
  g.lineCap = g.lineJoin = 'round';
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const seg = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  if (shape === 'dot') {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.16, core);
    gr.addColorStop(0.42, `hsl(${hue} 100% 60% / 0.5)`); gr.addColorStop(1, `hsl(${hue} 100% 55% / 0)`);
    g.shadowBlur = 0; g.fillStyle = gr; g.fillRect(-32, -32, 64, 64);
  } else if (shape === 'diamond') poly([[0, -21], [12, 0], [0, 21], [-12, 0]]);
  else if (shape === 'star') poly(Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * TAU, r = i % 2 ? 6 : 22; return [Math.cos(a) * r, Math.sin(a) * r]; }));
  else if (shape === 'streak') { g.beginPath(); g.ellipse(0, 0, 24, 3.5, 0, 0, TAU); g.fill(); }
  else if (shape === 'ring') { g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 15, 0, TAU); g.stroke(); }
  else if (shape === 'cross') { g.lineWidth = 6; seg(-16, 0, 16, 0); seg(0, -16, 0, 16); }
  else if (shape === 'flake') {
    g.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI, x = Math.cos(a), y = Math.sin(a);
      seg(-x * 20, -y * 20, x * 20, y * 20);
      for (const s of [-1, 1]) for (const t of [-1, 1]) seg(x * 12 * s, y * 12 * s, x * 12 * s + Math.cos(a + 0.9 * t) * 7 * s, y * 12 * s + Math.sin(a + 0.9 * t) * 7 * s);
    }
  } else if (shape === 'drop') { g.beginPath(); g.moveTo(0, -20); g.bezierCurveTo(14, -2, 13, 16, 0, 16); g.bezierCurveTo(-13, 16, -14, -2, 0, -20); g.fill(); }
  else if (shape === 'thorn') poly([[24, 0], [-14, -6], [-14, 6]]);
  else if (shape === 'glint') { // 별빛 반짝임: 가늘고 긴 십자 빛
    g.fillStyle = '#fff'; g.shadowBlur = 7;
    poly([[0, -27], [2.4, -2.4], [27, 0], [2.4, 2.4], [0, 27], [-2.4, 2.4], [-27, 0], [-2.4, -2.4]]);
    g.beginPath(); g.arc(0, 0, 4.5, 0, TAU); g.fill();
  }
  else if (shape === 'puff') { // 김: 색 없이 옅고 넓게
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
    gr.addColorStop(0, 'rgb(255 255 255 / 0.34)'); gr.addColorStop(0.5, 'rgb(230 235 240 / 0.16)'); gr.addColorStop(1, 'rgb(230 235 240 / 0)');
    g.shadowBlur = 0; g.fillStyle = gr; g.fillRect(-32, -32, 64, 64);
  }
  sprites.set(key, c);
  return c;
}

// ── 입자 ──
/** o = { x, y, vx, vy, ay, life, size, sp(그림), a(최대 밝기), tw(반짝임), rot, vr, ori(날아가는 쪽을 봄), burst(한 번 터지는 입자) } */
function put(o) {
  if (parts.length >= app.F.maxParticles) return;
  o.age = 0; o.ph = Math.random() * TAU;
  parts.push(o);
}
const around = (rx, ry) => { const a = Math.random() * TAU, k = Math.sqrt(Math.random()); return [geo.cx + Math.cos(a) * rx * k, geo.cy + Math.sin(a) * ry * k, a]; };

const STREAM = {
  // 불티: 아래에서 피어올라 장비를 타고 오른다
  ember: { life: 1.8, spawn(sp) { const [x, y] = around(geo.r * 0.8, geo.r); put({ x, y: y + geo.r * 0.15, vx: rnd(-9, 9), vy: -rnd(20, 50), ay: -8, life: rnd(1.3, 2.3), size: rnd(4.5, 9), sp, a: 1, tw: 9 }); } },
  // 냉기: 위에서 천천히 내려앉는다
  frost: { life: 2.8, spawn(sp) { put({ x: geo.cx + rnd(-1, 1) * geo.r, y: geo.cy - geo.r * rnd(0.2, 1.1), vx: rnd(-7, 7), vy: rnd(9, 24), ay: 0, life: rnd(2.2, 3.4), size: rnd(4.5, 9), sp, a: 1, tw: 4, rot: Math.random() * TAU, vr: rnd(-1, 1) }); } },
  // 전기: 장비 둘레를 따라 짧게 튄다
  spark: { life: 0.45, spawn(sp) { const a = Math.random() * TAU, k = rnd(0.5, 1), v = rnd(50, 130) * (Math.random() < 0.5 ? -1 : 1); put({ x: geo.cx + Math.cos(a) * geo.r * 0.8 * k, y: geo.cy + Math.sin(a) * geo.r * k, vx: -Math.sin(a) * v + rnd(-20, 20), vy: Math.cos(a) * v + rnd(-20, 20), ay: 0, life: rnd(0.28, 0.6), size: rnd(4, 8), sp, a: 1, ori: true }); } },
  // 독 방울: 장비에 맺혔다가 아래로 떨어진다(속성 룬의 독)
  venom: { life: 1.3, spawn(sp) { const [x, y] = around(geo.r * 0.75, geo.r * 0.8); put({ x, y, vx: rnd(-3, 3), vy: rnd(0, 8), ay: 85, life: rnd(1, 1.6), size: rnd(4.5, 8.5), sp, a: 1, tw: 2 }); } },
};

/** 지그재그 선(번개·균열)의 점들 */
function jagged(x0, y0, x1, y1, jag, depth = 4) {
  let pts = [[x0, y0], [x1, y1]];
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1, off = rnd(-jag, jag);
      next.push([(ax + bx) / 2 - ((by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off], pts[i]);
    }
    pts = next; jag *= 0.55;
  }
  return pts;
}
function bolt(scale, hue, life = 0.22) {
  const a = Math.random() * TAU, b = a + rnd(1.1, 2.6) * (Math.random() < 0.5 ? -1 : 1), r = geo.r * scale;
  lines.push({ pts: jagged(geo.cx + Math.cos(a) * r * 0.8, geo.cy + Math.sin(a) * r, geo.cx + Math.cos(b) * r * rnd(0.4, 0.9), geo.cy + Math.sin(b) * r * rnd(0.5, 1), r * 0.3), age: 0, life, hue, w: 1.5 });
}

// 각성 특수 효과의 고유 이펙트(8종). n = 입자 수 기준
const SPECIAL = {
  flare: (hue, n) => pulses.push({ range: [900, 1400], fire() { const [x, y] = around(geo.r * 0.6, geo.r * 0.8); const sp = sprite('dot', hue); for (let i = 0; i < n / 2; i++) { const a = Math.random() * TAU, v = rnd(30, 80); put({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, ay: 60, life: rnd(0.5, 0.9), size: rnd(4, 8), sp, a: 1, burst: true }); } } }),
  crystal: (hue, n) => emitters.push({ rate: n / 2 / 2.5, spawn() { const [x, y] = around(geo.r * 0.9, geo.r); put({ x, y, vx: rnd(-6, 6), vy: rnd(4, 12), ay: 0, life: rnd(2, 3), size: rnd(6, 10), sp: sprite('flake', hue), a: 0.95, tw: 3, rot: Math.random() * TAU, vr: rnd(-1.2, 1.2) }); } }),
  arc: (hue) => pulses.push({ range: [350, 800], fire() { bolt(0.45, hue, 0.16); } }),
  twin: (hue) => pulses.push({ range: [1300, 1700], fire() { for (const s of [-1, 1]) { const a = -0.5 + s * 0.42, L = geo.r * 0.95; lines.push({ pts: [[geo.cx - Math.cos(a) * L * s, geo.cy - Math.sin(a) * L], [geo.cx + Math.cos(a) * L * s, geo.cy + Math.sin(a) * L]], age: s < 0 ? 0 : -0.09, life: 0.3, hue, w: 2.2, wipe: true }); } } }),
  drain: (hue, n) => emitters.push({ rate: n / 2 / 1.1, spawn() { const a = Math.random() * TAU, R = geo.r * rnd(1.05, 1.3), life = rnd(0.9, 1.3); put({ x: geo.cx + Math.cos(a) * R * 0.85, y: geo.cy + Math.sin(a) * R, vx: (-Math.cos(a) * R * 0.8) / life, vy: (-Math.sin(a) * R * 0.95) / life, ay: 0, life, size: rnd(4, 6.5), sp: sprite('drop', hue), a: 1 }); } }),
  thorn: (hue, n) => pulses.push({ range: [800, 1100], fire() { const sp = sprite('thorn', hue), k = Math.round(n / 2), a0 = Math.random() * TAU; for (let i = 0; i < k; i++) { const a = a0 + (i / k) * TAU; put({ x: geo.cx + Math.cos(a) * geo.r * 0.7, y: geo.cy + Math.sin(a) * geo.r * 0.85, vx: Math.cos(a) * 42, vy: Math.sin(a) * 42, ay: 0, life: 0.55, size: 9, sp, a: 1, rot: a, burst: true }); } } }),
  shield: (hue, n) => emitters.push({ shield: hue, rate: n / 4 / 0.8, spawn() { const a = Math.random() * TAU; put({ x: geo.cx + Math.cos(a) * geo.r * 0.98, y: geo.cy + Math.sin(a) * geo.r * 1.08, vx: 0, vy: 0, ay: 0, life: rnd(0.5, 1.1), size: rnd(3, 6), sp: sprite('star', hue), a: 1, tw: 10 }); } }),
  regen: (hue, n) => emitters.push({ rate: n / 2 / 1.7, spawn() { const [x, y] = around(geo.r * 0.8, geo.r * 0.5); put({ x, y: y + geo.r * 0.45, vx: rnd(-4, 4), vy: -rnd(18, 36), ay: 0, life: rnd(1.4, 2), size: rnd(4.5, 7), sp: sprite('cross', hue), a: 0.95, tw: 5 }); } }),
};

/** 장비의 이펙트에 맞춰 입자를 내는 것들을 새로 짠다 */
function build() {
  emitters = []; pulses = [];
  const F = app.F;
  if (fx && !motionOff()) {
    if (fx.stream) {
      const def = STREAM[fx.stream.kind.id] || STREAM.ember, shape = fx.stream.shape.id;
      const sps = [sprite(shape, fx.hue), sprite(shape, (fx.hue + 24) % 360)];
      emitters.push({ rate: fx.stream.count / def.life, spawn: () => def.spawn(sps[Math.random() < 0.7 ? 0 : 1]) });
    }
    if (fx.bolt) pulses.push({ range: F.boltEveryMs, fire: () => { bolt(1, fx.hue); if (Math.random() < 0.4) bolt(0.7, fx.hue); } });
    if (fx.wave) pulses.push({ range: [F.waveEveryMs, F.waveEveryMs], fire: () => waves.push({ age: 0, life: 1.9 }) });
    for (const s of fx.specials) SPECIAL[s.fx]?.(s.hue, s.count);
    // 오로라와 빛 효과(기획서 5-6): 대장간 불티·금속 반사광은 모든 장비, 별빛 반짝임은 등급에 따라
    const E = F.embers, es = E.hues.map((h) => sprite('dot', h));
    emitters.push({ rate: E.perSec, spawn: () => put({ x: rnd(0, W), y: H + 6, vx: rnd(-14, 14), vy: -rnd(24, 58), ay: -6, life: rnd(E.lifeSec[0], E.lifeSec[1]), size: rnd(E.size[0], E.size[1]), sp: es[Math.floor(Math.random() * es.length)], a: 0.9, tw: 7, kind: 'embers' }) });
    pulses.push({ range: F.sheen.everyMs, fire: () => { if (!seq) { sheen = { age: 0, life: F.sheen.ms / 1000 }; canvas.dataset.sheen = Number(canvas.dataset.sheen || 0) + 1; } } });
    if (fx.bless) { // 축복받은 재료가 붙은 장비: 장비 위에서 금빛 가루가 천천히 떠오른다(기획서 5-9)
      const B = F.blessFx, bs = B.hues.map((h) => sprite('star', h)).concat(sprite('dot', B.hues[0]));
      emitters.push({ rate: blessRate(fx.bless, F), spawn: () => { const [x, y] = onItem(); put({ x, y, vx: rnd(-10, 10), vy: -rnd(10, 26), ay: -4, life: rnd(B.lifeSec[0], B.lifeSec[1]), size: rnd(B.size[0], B.size[1]), sp: bs[Math.floor(Math.random() * bs.length)], a: 1, tw: 6, kind: 'bless' }); } });
    }
    if (fx.glint) {
      const gs = [sprite('glint', 50), sprite('glint', fx.orbs ? fx.orbs.hue : fx.hue)];
      emitters.push({ rate: F.rankFx.glintPerSec, spawn: () => { const [x, y] = onItem(); put({ x, y, vx: 0, vy: 0, life: rnd(0.5, 0.9), size: rnd(12, 22), sp: gs[Math.random() < 0.6 ? 0 : 1], a: 1, rot: rnd(-0.3, 0.3), vr: rnd(-1.2, 1.2), kind: 'glint' }); } });
    }
  }
  for (const e of emitters) e.acc = 0;
  for (const p of pulses) p.t = rnd(0.2, 0.9);
  const names = fx ? [fx.stream && `stream:${fx.stream.kind.id}:${fx.stream.shape.id}`, fx.bolt && 'bolt', fx.haze && 'haze', fx.wave && 'wave', ...fx.specials.map((s) => s.fx)].filter(Boolean) : [];
  stage.dataset.fx = names.join(' ');
  // 오로라와 빛 효과는 따로 적는다(기획서 5-6): 늘 있는 것과 단계·등급에 따라 붙는 것
  stage.dataset.fxLight = fx ? [fx.aurora && (fx.aurora.rainbow ? 'rainbow' : 'aurora') + fx.aurora.bands, fx.rays && 'rays', fx.orbs && 'orbs' + fx.orbs.count, fx.glint && 'glint', fx.bless && 'bless' + fx.bless].filter(Boolean).join(' ') : '';
  stage.dataset.fxBase = fx && !motionOff() ? F.base.map((b) => b.kind).join(' ') : '';
  stage.classList.toggle('fx-wave', !!fx?.wave);
  if (fx) stage.style.setProperty('--fx-h', fx.hue);
}

function measure() {
  const s = stage.getBoundingClientRect();
  const w = Math.round(s.width), h = Math.round(s.height), d0 = Math.min(window.devicePixelRatio || 1, 2);
  // 모루 칸이 커도 그리는 점의 수가 상한을 넘지 않게 선명도를 조금 낮춘다(느린 기기 대비)
  const d = w && h ? Math.min(d0, Math.max(1, Math.sqrt(app.F.maxCanvasPixels / (w * h)))) : d0;
  if (w && h && (w !== W || h !== H || d !== dpr)) {
    W = w; H = h; dpr = d;
    canvas.width = W * dpr; canvas.height = H * dpr;
    if (back) { back.width = Math.max(1, Math.round(W * dpr * BACK_SCALE)); back.height = Math.max(1, Math.round(H * dpr * BACK_SCALE)); }
  }
  const art = $('itemArt');
  if (!art || art.classList.contains('empty')) return; // 빈 모루: 마지막 자리를 그대로 쓴다(파괴 조각이 날아가는 중)
  const a = art.getBoundingClientRect();
  if (!a.width || !a.height) return;
  geo.cx = a.left - s.left + a.width / 2 - pose.x; // 연출 중에 옮겨 둔 만큼은 뺀다(크기 변화는 가운데를 바꾸지 않는다)
  geo.cy = a.top - s.top + a.height / 2 - pose.y;
  geo.r = Math.max(30, Math.min(a.width, a.height) / 2);
}

/** 모루 위 장비의 이펙트를 바꾼다(없으면 null). 화면을 다시 그릴 때마다 불러도 된다. */
export function setAmbient(next) {
  if (!canvas) return;
  measure();
  const key = next ? JSON.stringify(next) : '';
  if (key !== fxKey) { fxKey = key; fx = next; build(); }
  kick();
}

// ── 한 번 터지는 효과 ──
function burst(n, make) { for (let i = 0; i < Math.round(n * quality); i++) put({ burst: true, ...make() }); }
function sparks(n, hues, speed, spread, y0, life, shape = 'streak') {
  burst(n, () => {
    const a = -Math.PI / 2 + rnd(-spread, spread), v = rnd(speed[0], speed[1]);
    return { x: geo.cx + rnd(-8, 8), y: geo.cy + geo.r * y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 460, life: rnd(life[0], life[1]), size: rnd(4, 8), sp: sprite(shape, hues[Math.floor(Math.random() * hues.length)]), a: 1, ori: shape === 'streak' };
  });
}
function addCracks() {
  const list = [];
  const n = 4, a0 = Math.random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU + rnd(-0.4, 0.4), L = geo.r * rnd(0.7, 1.05);
    const main = jagged(geo.cx + rnd(-4, 4), geo.cy + rnd(-4, 4), geo.cx + Math.cos(a) * L * 0.8, geo.cy + Math.sin(a) * L, geo.r * 0.16, 3);
    list.push(main);
    const m = main[Math.floor(main.length / 2)];
    list.push(jagged(m[0], m[1], m[0] + Math.cos(a + 0.9) * L * 0.35, m[1] + Math.sin(a + 0.9) * L * 0.35, geo.r * 0.07, 2));
  }
  cracks = { list, age: 0, grow: app.F.sequence.crackMs / 1000, hold: Infinity };
}

const far = () => Math.hypot(Math.max(geo.cx, W - geo.cx), Math.max(geo.cy, H - geo.cy));
const ring = (x, y, r1, life, hue, w = 2.5) => rings.push({ x, y, r0: 6, r1, age: 0, life, hue, w });
const shakeBy = (amp) => { if (amp > 0) shake = { age: 0, life: 0.26, amp }; };
/** 망치가 맞은 자리에서 위쪽 부채꼴로 튀는 불꽃과 번쩍임 */
function sparksAt(x, y, n, power) {
  const hues = [32, 24, 44, 50];
  burst(n, () => {
    const a = -Math.PI / 2 + rnd(-1.35, 1.35), v = rnd(120, 300) * (0.7 + power * 0.5);
    return { x: x + rnd(-5, 5), y: y + rnd(-3, 3), vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 520, life: rnd(0.3, 0.7), size: rnd(4, 8), sp: sprite('streak', hues[Math.floor(Math.random() * hues.length)]), a: 1, ori: true };
  });
  put({ burst: true, x, y, vx: 0, vy: 0, ay: 0, life: 0.16, size: 24 + 26 * power, sp: sprite('dot', 42), a: 1 });
}

/** 결과가 드러나는 순간의 효과. less = 연출 줄이기, color = 파괴된 장비의 금속 색, morph = 형태가 바뀌면 { up } */
export function reveal({ outcome, awaken, less, color, morph }) {
  if (!canvas || motionOff()) return;
  measure();
  const S = app.F.sequence, B = app.F.bursts, k = less ? S.lessBurst : 1, full = !less;
  if (outcome === 'success') {
    sparks(B.success * k * 0.7, [45, 38, 140], [170, 400], 0.7, 0.2, [0.8, 1.4]);
    sparks(B.success * k * 0.3, [48, 140], [120, 300], 0.9, 0.2, [0.9, 1.5], 'star');
    heat.cool = 2.6;
    if (full) { // 빛줄기, 충격파, 장비가 커졌다 돌아온다
      rays = { age: 0, life: (morph ? S.raysMs * 1.35 : S.raysMs) / 1000, hue: 44, rot: Math.random() * TAU };
      ring(geo.cx, geo.cy, far() * 0.85, 0.6, 44, 4);
      pp.x = morph ? S.pop * 1.35 : S.pop; pp.v = 0;
      shakeBy(S.revealShakePx.success);
    }
  } else if (outcome === 'stay') {
    sparks(B.stay * k, [30, 24], [50, 130], 1.1, 0.3, [0.3, 0.55]);
    heat.cool = 0.9; // 천천히 식는다
    if (full && heat.v > 0.2) burst(B.steam, () => ({ x: geo.cx + rnd(-1, 1) * geo.r * 0.45, y: geo.cy + rnd(-0.5, 0.4) * geo.r, vx: rnd(-10, 10), vy: -rnd(26, 70), ay: -14, life: rnd(0.9, 1.6), size: rnd(16, 30), sp: sprite('puff', 0), a: 1 }));
  } else if (outcome === 'down') {
    if (!cracks) addCracks();
    cracks.grow = Math.min(cracks.grow, 0.01); cracks.age = Math.max(cracks.age, cracks.grow); cracks.hold = cracks.age + 0.9; // 금이 남았다가 옅어진다
    stage.classList.remove('fx-dim'); void stage.offsetWidth; stage.classList.add('fx-dim'); // 빛이 꺼진다
    burst(B.down * k, () => ({ x: geo.cx + rnd(-1, 1) * geo.r * 0.5, y: geo.cy + rnd(-0.5, 0.5) * geo.r, vx: rnd(-40, 40), vy: rnd(-30, 40), ay: 520, life: rnd(0.5, 0.9), size: rnd(3.5, 6), sp: sprite('diamond', 210), a: 0.9, rot: Math.random() * TAU, vr: rnd(-7, 7) }));
    heat.cool = 4;
    if (full) { // 떨리며 푸른 빛이 빠져나간다
      shiver = { age: 0, life: 0.55, amp: S.shiverPx };
      sq.x = 0.5; sq.v = 0;
      burst(B.wisp, () => ({ x: geo.cx + rnd(-1, 1) * geo.r * 0.4, y: geo.cy + rnd(-0.5, 0.5) * geo.r, vx: rnd(-14, 14), vy: -rnd(40, 120), ay: -20, life: rnd(0.6, 1.1), size: rnd(5, 9), sp: sprite('dot', 212), a: 0.9 }));
    }
  } else if (outcome === 'destroy') {
    cracks = null;
    heat.v = 0;
    const n = Math.round(B.destroy * k * quality * 0.7);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(70, 330), d = Math.sqrt(Math.random()) * geo.r * 0.7;
      shards.push({ x: geo.cx + Math.cos(a) * d * 0.7, y: geo.cy + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, rot: Math.random() * TAU, vr: rnd(-9, 9), size: rnd(4, 11), age: 0, life: rnd(0.8, 1.35), light: Math.random() < 0.3, color });
    }
    burst(B.destroy * k * 0.3, () => { const a = Math.random() * TAU, v = rnd(60, 260); return { x: geo.cx, y: geo.cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 300, life: rnd(0.5, 1), size: rnd(5, 9), sp: sprite('dot', 6), a: 1 }; });
    if (full) { // 흰 번쩍임 뒤, 느린 화면으로 조각이 퍼진다
      put({ burst: true, x: geo.cx, y: geo.cy, vx: 0, vy: 0, ay: 0, life: 0.07, size: geo.r * 1.5, sp: sprite('dot', 30), a: 1 });
      ring(geo.cx, geo.cy, far() * 0.8, 0.7, 8, 4);
      slowmo = { age: 0, life: S.destroySlowMs / 1000, from: S.destroySlow };
      timeScale = S.destroySlow;
      shakeBy(S.revealShakePx.destroy);
    }
  }
  if (morph && full) whiteout = { age: 0, hold: 0.2, life: (S.morphMs / 1000) * (morph.up ? 1 : 0.65), dark: !morph.up }; // 빛 덩어리가 되었다가 새 형태로 드러난다
  if (awaken) {
    pillar = { age: 0, life: S.pillarMs / 1000 };
    burst(B.awaken * k, () => ({ x: geo.cx + rnd(-1, 1) * geo.r * 0.45, y: rnd(H * 0.35, H), vx: rnd(-14, 14), vy: -rnd(120, 340), ay: 0, life: rnd(0.7, 1.2), size: rnd(4, 9), sp: sprite(Math.random() < 0.5 ? 'star' : 'dot', 46), a: 1 }));
    if (!less) { // 화면 암전 뒤 빛기둥: 어두운 채로 빛기둥이 서고, 곧 밝아진다
      document.body.classList.add('fx-darken');
      setTimeout(() => document.body.classList.remove('fx-darken'), S.pillarMs * 0.6);
      if (rays) rays.life = Math.max(rays.life, (S.raysMs * 1.5) / 1000);
      ring(geo.cx, geo.cy, far(), 0.95, 46, 5);
    }
  }
  kick();
}

// ── 강화 연출: 달구기 → 망치 3타 → 숨 고르기 ──
const ease = { out: (u) => 1 - (1 - u) ** 3, in: (u) => u * u * u };
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const rad = (d) => (d * Math.PI) / 180;

/** 장비 그림의 윤곽(달궈진 빛, 변신의 빛 덩어리를 그릴 때 쓴다). 그림이 없으면 null */
function silFor() {
  const art = $('itemArt'), img = art?.querySelector('img.part-img');
  if (!img || !img.complete || !img.naturalWidth) return null;
  const w = img.offsetWidth, h = img.offsetHeight;
  if (!w || !h) return null;
  const key = `${img.currentSrc}|${w}x${h}`;
  if (!sil || sil.key !== key) {
    const k = Math.min(1.5, dpr), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const make = (paint) => {
      const c = document.createElement('canvas'); c.width = cw; c.height = ch;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, cw, ch);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = paint(g); g.fillRect(0, 0, cw, ch);
      return c;
    };
    // 빛 번짐은 매 장면 흐리게 그리면 느리다. 한 번만 흐리게 그려 두고 찍어 쓴다
    const pad = Math.round(26 * k);
    const bloom = (src, color) => {
      const c = document.createElement('canvas'); c.width = cw + pad * 2; c.height = ch + pad * 2;
      const g = c.getContext('2d');
      g.shadowColor = color; g.shadowBlur = pad * 0.8;
      g.drawImage(src, pad, pad); g.drawImage(src, pad, pad);
      return c;
    };
    let ox = w / 2, oy = h / 2; // 그림의 가운데가 #itemArt의 가운데에서 얼마나 떨어져 있나(변형은 빼고 잰다)
    for (let e = img; e && e !== art; e = e.offsetParent) { ox += e.offsetLeft; oy += e.offsetTop; }
    try {
      sil = {
        key, w, h, pad: pad / k, dx: ox - art.offsetWidth / 2, dy: oy - art.offsetHeight / 2,
        rot: rad(parseFloat(getComputedStyle(img.parentElement).rotate) || 0),
        hot: make((g) => { const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, 'rgb(255 214 120)'); gr.addColorStop(0.55, 'rgb(255 128 30)'); gr.addColorStop(0.8, 'rgb(190 44 8)'); gr.addColorStop(1, 'rgb(50 8 0)'); return gr; }),
        white: make(() => '#fff'),
        dark: make(() => 'rgb(10 12 22)'),
      };
      sil.hotGlow = bloom(sil.hot, 'rgb(255 130 30)');
      sil.whiteGlow = bloom(sil.white, 'rgb(255 236 180)');
    } catch { sil = null; }
  }
  return sil;
}
function drawSil(which, alpha, comp) {
  const s = silFor();
  if (!s || alpha <= 0.01) return;
  const glow = which.endsWith('Glow') ? s.pad : 0;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(geo.cx + pose.x + s.dx * pose.sx, geo.cy + pose.y + s.dy * pose.sy);
  ctx.scale(pose.sx, pose.sy); ctx.rotate(s.rot);
  ctx.globalCompositeOperation = comp; ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(s[which], -s.w / 2 - glow, -s.h / 2 - glow, s.w + glow * 2, s.h + glow * 2);
  ctx.globalAlpha = 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ── 장비 뒤에 그리는 빛(기획서 5-6 "오로라와 빛 효과"): 오로라·빛줄기. 부드러운 빛이라 절반 선명도로 그린다 ──
const BACK_SCALE = 0.5;
const strips = new Map();
/** 오로라의 세로 줄 하나(아래가 밝고 위로 갈수록 옅다). 한 번 그려 두고 찍어 쓴다. */
function strip(hue) {
  let c = strips.get(hue);
  if (c) return c;
  c = document.createElement('canvas'); c.width = 24; c.height = 128;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, `hsl(${hue} 100% 62% / 0)`); v.addColorStop(0.18, `hsl(${hue} 100% 64% / 0.22)`); v.addColorStop(0.5, `hsl(${hue} 100% 66% / 0.6)`);
  v.addColorStop(0.84, `hsl(${(hue + 18) % 360} 100% 72% / 0.95)`); v.addColorStop(0.95, `hsl(${(hue + 30) % 360} 100% 90% / 1)`); v.addColorStop(1, `hsl(${hue} 100% 82% / 0)`);
  g.fillStyle = v; g.fillRect(0, 0, 24, 128);
  g.globalCompositeOperation = 'destination-in'; // 옆으로도 부드럽게 옅어져야 줄끼리 이어진다
  const h = g.createLinearGradient(0, 0, 24, 0);
  h.addColorStop(0, 'rgb(0 0 0 / 0)'); h.addColorStop(0.5, '#000'); h.addColorStop(1, 'rgb(0 0 0 / 0)');
  g.fillStyle = h; g.fillRect(0, 0, 24, 128);
  strips.set(hue, c);
  return c;
}
function drawBack() {
  if (!bctx) return;
  const k = dpr * BACK_SCALE;
  bctx.setTransform(k, 0, 0, k, 0, 0);
  bctx.clearRect(0, 0, W, H);
  if (!fx || motionOff() || (!fx.aurora && !fx.rays)) { back.dataset.on = ''; return; }
  back.dataset.on = [fx.aurora && 'aurora', fx.rays && 'rays'].filter(Boolean).join(' ');
  bctx.globalCompositeOperation = 'lighter';
  const dim = seq ? 0.4 : 1; // 강화 연출 중에는 옅게(달궈진 장비에 눈이 가게)
  if (fx.rays) { // 빛줄기: 장비 뒤에서 천천히 도는 빛살
    const R = app.F.rays, reach = far() * 0.95, a0 = (clock / R.turnSec) * TAU;
    const g = bctx.createRadialGradient(geo.cx, geo.cy, geo.r * 0.15, geo.cx, geo.cy, reach);
    g.addColorStop(0, `hsl(${fx.hue} 100% 84% / ${R.alpha * dim})`); g.addColorStop(0.55, `hsl(${fx.hue} 100% 70% / ${R.alpha * 0.4 * dim})`); g.addColorStop(1, `hsl(${fx.hue} 100% 60% / 0)`);
    bctx.fillStyle = g;
    for (const [wide, a] of [[2.1, 0.45], [1, 1]]) { // 넓고 옅게 한 번, 좁고 밝게 한 번 → 가장자리가 부드럽다
      bctx.globalAlpha = a;
      bctx.beginPath();
      for (let i = 0; i < R.count; i++) {
        const c = a0 + (i / R.count) * TAU + Math.sin(clock * 0.31 + i * 1.7) * 0.12, w = (0.05 + 0.03 * Math.sin(clock * 0.47 + i * 2.3)) * wide;
        bctx.moveTo(geo.cx, geo.cy); bctx.lineTo(geo.cx + Math.cos(c - w) * reach, geo.cy + Math.sin(c - w) * reach); bctx.lineTo(geo.cx + Math.cos(c + w) * reach, geo.cy + Math.sin(c + w) * reach); bctx.closePath();
      }
      bctx.fill();
    }
  }
  if (fx.aurora) { // 오로라: 높이와 밝기가 제각각인 세로 줄을 물결치는 선 위에 나란히 세운다
    const A = app.F.aurora, n = Math.max(12, Math.round(A.strips * Math.max(0.5, quality))), t = clock * A.speed;
    const span = Math.min(W * 1.12, geo.r * 3.8), x0 = geo.cx - span / 2, sw = span / n;
    for (let b = 0; b < fx.aurora.bands; b++) {
      const baseY = geo.cy + geo.r * (0.72 - 0.46 * b), tall = geo.r * (1.5 - 0.12 * b), hs = fx.aurora.hues;
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const wob = Math.sin(u * 5.1 + t * 0.55 + b * 1.7) * 0.5 + Math.sin(u * 11.3 - t * 0.83 + b) * 0.28 + Math.sin(u * 2.3 + t * 0.21 + b * 0.6) * 0.4;
        const h = tall * (0.62 + 0.38 * Math.sin(u * 7.7 + t * 1.1 + b * 2.1));
        // 줄마다 밝기가 달라야 빛살이 선 장막으로 보인다: 가는 무늬(빠름) × 굵은 무늬(느림)
        const ray = (0.5 + 0.5 * Math.sin(u * 41 + t * 1.9 + b * 4)) ** 1.6 * 0.75 + 0.25, fold = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(u * 9.5 - t * 0.7 + b * 2.6));
        const a = A.alpha * dim * Math.sin(Math.PI * u) ** 0.6 * ray * fold;
        if (a <= 0.02) continue;
        const hue = fx.aurora.rainbow ? (Math.round((u * 300 + t * 22 + b * 70) / 30) * 30) % 360 : hs[(b + (Math.sin(u * 3.1 + t * 0.4 + b * 1.3) > 0.3 ? 1 : 0)) % hs.length];
        bctx.globalAlpha = Math.min(1, a);
        bctx.drawImage(strip(hue), x0 + (i - 0.85) * sw, baseY + wob * geo.r * 0.16 - h, sw * 1.7, h);
      }
    }
  }
  bctx.globalAlpha = 1;
}

/** 장비 그림 위의 점들(별빛 반짝임이 뜰 자리). 그림의 가운데 기준, 기울이기 전 좌표 */
function silPoints(s) {
  if (s.pts) return s.pts;
  s.pts = [];
  try {
    const c = s.white, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (let tries = 0; tries < 900 && s.pts.length < 60; tries++) {
      const x = Math.floor(Math.random() * c.width), y = Math.floor(Math.random() * c.height);
      if (d[(y * c.width + x) * 4 + 3] > 160) s.pts.push([(x / c.width - 0.5) * s.w, (y / c.height - 0.5) * s.h]);
    }
  } catch { /* 그림을 읽을 수 없으면 장비 둘레에 띄운다 */ }
  return s.pts;
}
/** 장비 그림 위의 한 점 → 모루 칸 좌표 */
function onItem() {
  const s = silFor(), pts = s ? silPoints(s) : [];
  if (!pts.length) { const [x, y] = around(geo.r * 0.45, geo.r * 0.8); return [x, y]; }
  const [px, py] = pts[Math.floor(Math.random() * pts.length)], c = Math.cos(s.rot), n = Math.sin(s.rot);
  return [geo.cx + s.dx + px * c - py * n, geo.cy + s.dy + px * n + py * c];
}
/** 금속 반사광: 빛 한 줄기가 장비 그림 위를 훑고 지나간다(장비 모양대로 오려서 그린다) */
function drawSheen() {
  const s = sheen && !seq ? silFor() : null;
  if (!s) return;
  const S = app.F.sheen, c = s.white, u = sheen.age / sheen.life;
  if (!sheenC) sheenC = document.createElement('canvas');
  if (sheenC.width !== c.width || sheenC.height !== c.height) { sheenC.width = c.width; sheenC.height = c.height; }
  const g = sheenC.getContext('2d'), long = Math.max(c.width, c.height), band = long * S.band;
  const at = -band + (long + band * 2) * ease.out(u); // 긴 쪽을 따라 끝에서 끝으로
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, c.width, c.height);
  const tall = c.height >= c.width, lg = tall ? g.createLinearGradient(-band * 0.6, at - band, band * 0.6, at + band) : g.createLinearGradient(at - band, -band * 0.6, at + band, band * 0.6);
  lg.addColorStop(0, 'rgb(255 255 255 / 0)'); lg.addColorStop(0.5, 'rgb(255 255 255 / 1)'); lg.addColorStop(1, 'rgb(255 255 255 / 0)');
  g.fillStyle = lg; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(c, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(geo.cx + pose.x + s.dx * pose.sx, geo.cy + pose.y + s.dy * pose.sy);
  ctx.scale(pose.sx, pose.sy); ctx.rotate(s.rot);
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = S.alpha * Math.sin(Math.PI * u) ** 0.6;
  ctx.drawImage(sheenC, -s.w / 2, -s.h / 2, s.w, s.h);
  ctx.globalAlpha = 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
/** 공전하는 빛 구슬: 등급 색의 구슬이 꼬리를 끌며 장비 둘레를 돈다(뒤로 돌아갈 때는 작고 옅게) */
function drawOrbs() {
  const O = app.F.rankFx, n = fx.orbs.count, sp = sprite('dot', fx.orbs.hue), tail = quality > 0.6 ? O.orbTrail : Math.ceil(O.orbTrail / 2);
  const rx = Math.min(geo.r * 1.05, W * 0.44), ry = rx * 0.3, tc = Math.cos(-0.3), ts = Math.sin(-0.3);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    for (let j = tail; j >= 0; j--) {
      const a = (clock / O.orbTurnSec) * TAU + (i / n) * TAU - j * 0.06, x0 = Math.cos(a) * rx, y0 = Math.sin(a) * ry, front = Math.sin(a);
      const size = (9 + 3.5 * front) * (j ? 0.8 * (1 - j / (tail + 1)) : 1.35);
      ctx.globalAlpha = (0.62 + 0.38 * front) * (j ? 0.5 * (1 - j / (tail + 1)) : 1);
      ctx.drawImage(sp, geo.cx + x0 * tc - y0 * ts - size, geo.cy + x0 * ts + y0 * tc - size, size * 2, size * 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** 망치가 내려칠 자리: 장비의 긴 쪽을 따라 타격마다 조금씩 다르다 */
function strikePoint(i) {
  const s = silFor(), rot = s ? s.rot : 0, along = app.F.sequence.hammer.along, k = along[i % along.length] * geo.r;
  return [geo.cx + (s ? s.dx : 0) + Math.sin(rot) * k, geo.cy + (s ? s.dy : 0) - Math.cos(rot) * k];
}
/** 연출 시각 t에서 망치의 각도·밝기. 없을 때는 null */
function hammerAt(t) {
  const q = seq, G = app.F.sequence.hammer, top = rad(G.upDeg), down = rad(G.hitDeg), n = q.I.length;
  if (t < q.tIn || t > q.I[n - 1] + q.out) return null;
  if (t < q.I[0] - q.st) { const u = clamp01((t - q.tIn) / (q.I[0] - q.st - q.tIn)); return { ang: top, alpha: clamp01(u * 2), slide: 1 - ease.out(u), i: 0, j: 0, m: 0, swing: 0 }; } // 들어온다
  for (let i = 0; i < n; i++) {
    if (t <= q.I[i]) { const u = clamp01((t - (q.I[i] - q.st)) / q.st); return { ang: top + (down - top) * ease.in(u), alpha: 1, slide: 0, i, j: i, m: 0, swing: u }; } // 내려친다
    const end = i < n - 1 ? q.I[i + 1] - q.st : q.I[i] + q.out;
    if (t <= end) { // 튕겨 올라간다(마지막 타격 뒤에는 물러난다)
      const u = clamp01((t - q.I[i]) / (end - q.I[i]));
      return { ang: down + (top - down) * ease.out(u), alpha: i < n - 1 ? 1 : 1 - clamp01((u - 0.4) / 0.6), slide: i < n - 1 ? 0 : u * 0.8, i, j: Math.min(n - 1, i + 1), m: i < n - 1 ? ease.out(u) : 0, swing: 0 };
    }
  }
  return null;
}
function drawHammer() {
  const h = seq && hammerAt(seq.t);
  if (!h) return;
  const G = app.F.sequence.hammer, img = hammerImg;
  const L = Math.max(G.minPx, Math.min(G.maxPx, H * G.size)), w = img ? (L * img.naturalWidth) / img.naturalHeight : L * 0.42;
  const fx0 = (G.faceX - G.handleX) * w, fy0 = -(1 - G.faceY) * L; // 손잡이 끝에서 본, 때리는 면의 자리
  const cd = Math.cos(rad(G.hitDeg)), sd = Math.sin(rad(G.hitDeg));
  const [ax, ay] = strikePoint(h.i), [bx, by] = strikePoint(h.j);
  const px = ax + (bx - ax) * h.m - (fx0 * cd - fy0 * sd) + h.slide * 60, py = ay + (by - ay) * h.m - (fx0 * sd + fy0 * cd) - h.slide * 30; // 손(돌림 축)
  ctx.globalCompositeOperation = 'source-over';
  const at = (ang, alpha) => {
    const c = Math.cos(ang) * dpr, s = Math.sin(ang) * dpr;
    ctx.setTransform(c, s, -s, c, px * dpr, py * dpr);
    ctx.globalAlpha = alpha;
    if (img) ctx.drawImage(img, -G.handleX * w, -L, w, L);
    else { // 그림이 없을 때: 도형 망치
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-L * 0.035, -L * 0.88, L * 0.07, L * 0.88);
      ctx.fillStyle = '#3b4048'; ctx.fillRect(-G.handleX * w, -L, w, L * 0.15);
      ctx.fillStyle = '#6b727d'; ctx.fillRect(-G.handleX * w, -L, w, L * 0.03);
    }
  };
  if (h.swing > 0.1 && quality > 0.6) { const back = rad(G.upDeg - G.hitDeg) * 0.16; at(h.ang + back * 2, 0.12); at(h.ang + back, 0.24); } // 내려칠 때의 잔상
  at(h.ang, h.alpha);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1;
}
/** 망치가 닿은 순간: 잠깐 멈춤, 흔들림, 충격파, 불꽃, 장비가 눌린다 */
function impact(i) {
  const S = app.F.sequence, p = S.hitPower[i] ?? 1, [x, y] = strikePoint(i);
  seq.t = seq.I[i]; // 멈춘 장면에서 망치가 정확히 닿아 있게
  seq.freeze = (S.stopMs[i] ?? S.stopMs[0]) / 1000;
  seq.hitsDone = i + 1;
  sq.x = p; sq.v = 0;
  shakeBy(S.shakePx[i] ?? S.shakePx[0]);
  sparksAt(x, y, app.F.bursts.hit * p, p);
  ring(x, y, geo.r * (0.45 + 0.5 * p), 0.34, 38, 2 + p);
  sfxHit(i, p);
}

/**
 * 강화 연출: 달구기 → 망치질 → 숨 고르기 → (하락·파괴는 균열, 각성은 암전). 끝나면(또는 건너뛰면) 약속이 풀리고, 그때 결과를 보여 준다.
 * 결과는 이 함수를 부르기 전에 이미 정해져 저장되어 있다. 여기서는 보여 주는 순서만 다룬다.
 */
export function playSequence({ outcome, awaken }) {
  if (!canvas || motionOff()) return Promise.resolve();
  measure();
  const S = app.F.sequence, ms = (v) => v / 1000;
  return new Promise((resolve) => {
    const st = ms(S.strikeMs), heatLen = ms(S.heatMs);
    const I = Array.from({ length: S.hits }, (_, i) => heatLen + st + i * ms(S.hitMs)); // 망치가 닿는 시각
    const out = 0.26, tHush = I[I.length - 1] + 0.2, ev = [];
    I.forEach((t, i) => ev.push({ t, fn: () => impact(i) }));
    ev.push({ t: tHush, fn: () => { stage.classList.add('hush'); timeScale = S.hushSlow; sfxHush([0.28, 0.72].map((u) => u * ms(S.hushMs))); } }); // 빛이 뛰는 때(poseStep)와 같은 때에 울린다
    let t = tHush + ms(S.hushMs);
    if (outcome === 'down' || outcome === 'destroy') {
      ev.push({ t, fn: () => { stage.classList.remove('hush'); timeScale = 1; addCracks(); if (outcome === 'destroy') { cracks.hot = true; seq.tense = true; } sfxCrack(ms(S.crackMs), outcome === 'destroy', ms(S.tenseMs)); } });
      t += ms(S.crackMs) + (outcome === 'destroy' ? ms(S.tenseMs) : 0);
    }
    if (awaken) { ev.push({ t, fn: () => { document.body.classList.add('fx-darken'); sfxRumble(ms(S.darkMs)); } }); t += ms(S.darkMs); }
    const guard = setTimeout(() => seq?.done(), t * 1000 + 2500); // 화면이 그려지지 않는 상황에서도 결과는 나오게
    stage.classList.add('seq');
    heat.v = 0; heat.beat = 0;
    seq = {
      t: 0, freeze: 0, ev, n: 0, I, st, out, tIn: Math.max(0, heatLen - 0.22), heatLen, tHush, hushLen: ms(S.hushMs), tEnd: t, hitsDone: 0, acc: 0, tense: false,
      done() { clearTimeout(guard); seq = null; timeScale = 1; sfxStopSequence(); stage.classList.remove('seq', 'hush'); document.body.classList.remove('fx-darken'); if (outcome !== 'down') cracks = null; heat.cool = 3; resolve(); },
    };
    sfxHeat(heatLen);
    kick();
  });
}
export function skipSequence() { seq?.done(); }

/** 연출의 시계를 돌린다(raw = 실제로 흐른 시간). 타격 순간에는 잠깐 멈춘다. 멈춰 있으면 true */
function stepSeq(raw) {
  if (seq.freeze > 0) { seq.freeze -= raw; return true; }
  seq.t += raw;
  if (seq.t < seq.heatLen) { // 달구는 동안 불티가 오른다
    seq.acc += (app.F.bursts.heat / seq.heatLen) * raw * quality;
    while (seq.acc >= 1) { seq.acc -= 1; STREAM.ember.spawn(sprite('dot', 28)); }
  }
  while (seq && seq.n < seq.ev.length && seq.ev[seq.n].t <= seq.t) seq.ev[seq.n++].fn();
  if (seq && seq.t >= seq.tEnd) seq.done();
  return !!seq && seq.freeze > 0;
}
function spring(s, k, c, dt) {
  for (let left = dt; left > 0; left -= 0.008) { const h = Math.min(0.008, left); s.v += (-k * s.x - c * s.v) * h; s.x += s.v * h; }
  if (Math.abs(s.x) < 0.002 && Math.abs(s.v) < 0.02) s.x = s.v = 0;
}
/** 장비 그림의 자세(눌림·부풂·떨림·다가감)와 모루 칸의 흔들림을 정해 화면에 건다. dt는 실제 시간(멈춘 동안은 0) */
function poseStep(dt, raw) {
  const S = app.F.sequence;
  let target = 1, jit = 0;
  heat.beat = 0;
  if (seq) {
    const t = seq.t;
    heat.v = t < seq.heatLen ? 0.55 * ease.out(t / seq.heatLen) : Math.min(1, 0.55 + 0.15 * seq.hitsDone);
    target = 1 + S.zoom * (t >= seq.tHush ? 1.8 : 1);
    if (t >= seq.tHush && t < seq.tHush + seq.hushLen) { const u = (t - seq.tHush) / seq.hushLen; heat.beat = Math.exp(-(((u - 0.28) / 0.09) ** 2)) + Math.exp(-(((u - 0.72) / 0.09) ** 2)); } // 두 번 뛴다
    jit = seq.tense ? S.tensePx : heat.v * 0.5;
  } else if (heat.v > 0) heat.v = Math.max(0, heat.v - heat.cool * dt);
  zoom += (target - zoom) * (1 - Math.exp(-dt * 7));
  if (!seq && Math.abs(zoom - 1) < 0.0006) zoom = 1;
  spring(sq, 900, 22, dt); spring(pp, 300, 13, dt);
  let x = Math.sin(real * 83) * jit, y = Math.cos(real * 71) * jit * 0.6 + S.squashPx * sq.x;
  if (shiver) { shiver.age += dt; const u = shiver.age / shiver.life; if (u >= 1) shiver = null; else x += Math.sin(real * 95) * shiver.amp * (1 - u); }
  const b = 1 + 0.035 * heat.beat;
  pose.sx = zoom * b * (1 + 0.06 * sq.x + 0.22 * pp.x); pose.sy = zoom * b * (1 - 0.09 * sq.x + 0.22 * pp.x);
  pose.x = x; pose.y = y;
  const art = $('itemArt'), idle = !x && !y && pose.sx === 1 && pose.sy === 1;
  art.style.translate = idle ? '' : `${x.toFixed(2)}px ${y.toFixed(2)}px`;
  art.style.scale = idle ? '' : `${pose.sx.toFixed(4)} ${pose.sy.toFixed(4)}`;
  if (shake) {
    shake.age += raw;
    const u = shake.age / shake.life;
    if (u >= 1) { shake = null; stage.style.translate = ''; } else { const a = shake.amp * (1 - u) ** 2; stage.style.translate = `${(Math.sin(shake.age * 88) * a).toFixed(2)}px ${(Math.cos(shake.age * 61) * a * 0.7).toFixed(2)}px`; }
  }
  if (slowmo) { slowmo.age += raw; const u = slowmo.age / slowmo.life; if (u >= 1) { slowmo = null; timeScale = 1; } else timeScale = slowmo.from + (1 - slowmo.from) * ease.in(u); }
}
const posing = () => seq || zoom !== 1 || sq.x || sq.v || pp.x || pp.v || shake || shiver || slowmo || heat.v > 0 || whiteout || rings.length || rays;

// ── 매 장면 ──
function update(dt) {
  clock += dt;
  if (!motionOff()) {
    const room = app.F.maxParticles - parts.length;
    for (const e of emitters) {
      e.acc += e.rate * quality * dt;
      while (e.acc >= 1) { e.acc -= 1; if (room > 0) e.spawn(); }
    }
    for (const p of pulses) { p.t -= dt; if (p.t <= 0) { p.fire(); p.t = rnd(p.range[0], p.range[1]) / 1000; } }
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.age += dt;
    if (p.age >= p.life) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.vy += (p.ay || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.vr) p.rot += p.vr * dt;
  }
  const step = (list) => { for (let i = list.length - 1; i >= 0; i--) { list[i].age += dt; if (list[i].age >= list[i].life) list.splice(i, 1); } };
  step(lines); step(waves); step(rings);
  if (rays) { rays.age += dt; if (rays.age >= rays.life) rays = null; }
  if (sheen) { sheen.age += dt; if (sheen.age >= sheen.life) sheen = null; }
  if (whiteout) { whiteout.age += dt; if (whiteout.age >= whiteout.life) whiteout = null; }
  for (let i = shards.length - 1; i >= 0; i--) { const s = shards[i]; s.age += dt; if (s.age >= s.life) { shards.splice(i, 1); continue; } s.vy += 640 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt; }
  if (cracks) { cracks.age += dt; if (cracks.age > cracks.hold + 0.5) cracks = null; }
  if (pillar) { pillar.age += dt; if (pillar.age >= pillar.life) pillar = null; }
}

function path(pts, n = pts.length) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]); }

function draw() {
  drawBack();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (heat.v > 0.01) { // 달궈진 장비: 둘레가 밝아지고, 장비가 붉게 → 하얗게 빛난다
    const hv = Math.min(1, heat.v * (1 + 0.4 * heat.beat));
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, geo.r * 1.9);
    g.addColorStop(0, `hsl(26 100% 56% / ${0.32 * hv})`); g.addColorStop(1, 'hsl(20 100% 50% / 0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    drawSil('hotGlow', hv * 0.8, 'lighter');
    drawSil('hot', hv * 0.95, 'lighter');
    drawSil('white', (hv - 0.62) * 1.5, 'lighter');
  }
  // 균열과 파괴 조각(빛이 아니라 물체라서 그대로 덮어 그린다)
  ctx.globalCompositeOperation = 'source-over';
  if (cracks) {
    const grow = Math.min(1, cracks.age / cracks.grow), fade = cracks.age > cracks.hold ? Math.max(0, 1 - (cracks.age - cracks.hold) / 0.5) : 1;
    for (const pts of cracks.list) {
      const n = Math.max(2, Math.ceil(pts.length * grow));
      path(pts, n); ctx.strokeStyle = `rgb(8 5 3 / ${0.9 * fade})`; ctx.lineWidth = 3.2; ctx.stroke();
      path(pts, n); ctx.strokeStyle = `rgb(255 225 190 / ${0.8 * fade})`; ctx.lineWidth = 0.9; ctx.stroke();
      if (cracks.hot) { // 파괴 직전: 금이 하얗게 달아오른다
        const hot = Math.min(1, cracks.age / (cracks.grow + 0.25));
        ctx.globalCompositeOperation = 'lighter';
        path(pts, n); ctx.strokeStyle = `rgb(255 170 90 / ${0.5 * hot})`; ctx.lineWidth = 7 + 3 * Math.sin(real * 40); ctx.stroke();
        path(pts, n); ctx.strokeStyle = `rgb(255 250 235 / ${0.95 * hot})`; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
  for (const s of shards) {
    const c = Math.cos(s.rot) * dpr, n = Math.sin(s.rot) * dpr;
    ctx.setTransform(c, n, -n, c, s.x * dpr, s.y * dpr);
    ctx.globalAlpha = Math.min(1, (1 - s.age / s.life) * 2.2);
    ctx.fillStyle = s.light ? '#fff' : s.color || '#8a8f98';
    ctx.beginPath(); ctx.moveTo(-s.size, -s.size * 0.5); ctx.lineTo(s.size, -s.size * 0.2); ctx.lineTo(-s.size * 0.2, s.size * 0.9); ctx.closePath(); ctx.fill();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  drawHammer();
  if (whiteout) { // 형태 변화: 빛 덩어리(하락으로 돌아갈 때는 어두운 덩어리)가 걷히며 새 형태가 드러난다
    const a = whiteout.age < whiteout.hold ? 1 : 1 - ease.out((whiteout.age - whiteout.hold) / (whiteout.life - whiteout.hold));
    if (!whiteout.dark) drawSil('whiteGlow', a, 'lighter');
    drawSil(whiteout.dark ? 'dark' : 'white', a, 'source-over');
  }
  ctx.globalCompositeOperation = 'lighter';
  if (rays) { // 성공: 사방으로 퍼지는 빛줄기
    const u = rays.age / rays.life, a = Math.min(1, u * 9) * (1 - u) ** 1.6, R = far() * 1.1, n = quality > 0.6 ? 12 : 8;
    const g = ctx.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, R);
    g.addColorStop(0, `hsl(${rays.hue} 100% 92% / ${0.85 * a})`); g.addColorStop(0.35, `hsl(${rays.hue} 100% 70% / ${0.42 * a})`); g.addColorStop(1, `hsl(${rays.hue} 100% 60% / 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const c = rays.rot + (i / n) * TAU + rays.age * 0.5, w = (i % 2 ? 0.05 : 0.1) * (0.7 + 0.6 * Math.min(1, u * 3));
      ctx.moveTo(geo.cx, geo.cy); ctx.lineTo(geo.cx + Math.cos(c - w) * R, geo.cy + Math.sin(c - w) * R); ctx.lineTo(geo.cx + Math.cos(c + w) * R, geo.cy + Math.sin(c + w) * R); ctx.closePath();
    }
    ctx.fill();
  }
  for (const r of rings) { // 충격파 고리
    const u = r.age / r.life, rr = r.r0 + (r.r1 - r.r0) * ease.out(u), a = (1 - u) ** 1.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, rr, 0, TAU);
    ctx.strokeStyle = `hsl(${r.hue} 100% 70% / ${0.28 * a})`; ctx.lineWidth = r.w * 3.2; ctx.stroke();
    ctx.strokeStyle = `hsl(${r.hue} 100% 90% / ${0.85 * a})`; ctx.lineWidth = r.w; ctx.stroke();
  }
  if (fx && !motionOff()) {
    if (fx.haze && quality > 0.6) { // 공기 일렁임: 천천히 오르는 아지랑이 줄기(느린 기기에서는 뺀다)
      ctx.lineWidth = 12;
      for (let i = 0; i < 5; i++) {
        const x0 = geo.cx + (i - 2) * geo.r * 0.5, sway = 5 + (i % 3) * 2;
        ctx.strokeStyle = `hsl(${fx.hue} 70% 82% / ${0.11 + 0.05 * Math.sin(clock * 1.3 + i * 2.1)})`;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const y = geo.cy + geo.r * 1.05 - (k / 10) * geo.r * 2.3;
          const x = x0 + Math.sin(y * 0.05 + clock * 2.4 + i * 1.7) * sway * (0.4 + k / 10);
          if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
    }
    const shield = emitters.find((e) => e.shield != null);
    if (shield) {
      ctx.strokeStyle = `hsl(${shield.shield} 100% 75% / ${0.3 + 0.14 * Math.sin(clock * 2.2)})`; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU + clock * 0.25, x = geo.cx + Math.cos(a) * geo.r * 0.98, y = geo.cy + Math.sin(a) * geo.r * 1.08; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
  }
  const edge = far();
  for (const w of waves) { // 파동: 장비에서 모루 칸 끝까지 퍼지는 고리
    const t = w.age / w.life, r = geo.r * 0.4 + (edge - geo.r * 0.4) * (1 - (1 - t) * (1 - t)), a = (1 - t) ** 1.4;
    const hue = fx ? fx.hue : 40;
    ctx.beginPath(); ctx.arc(geo.cx, geo.cy, r, 0, TAU);
    ctx.strokeStyle = `hsl(${hue} 100% 72% / ${0.2 * a})`; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = `hsl(${hue} 100% 85% / ${0.55 * a})`; ctx.lineWidth = 2.5; ctx.stroke();
  }
  if (pillar) { // 각성 빛기둥
    const t = pillar.age / pillar.life, a = Math.max(0, Math.sin(Math.PI * Math.max(0, Math.min(1, t * 1.15)))) ** 0.7, w = geo.r * (0.5 + 0.9 * Math.min(1, t * 4)) * (1 - t * 0.5);
    const g = ctx.createLinearGradient(geo.cx - w, 0, geo.cx + w, 0);
    g.addColorStop(0, 'hsl(46 100% 70% / 0)'); g.addColorStop(0.32, `hsl(46 100% 72% / ${0.5 * a})`); g.addColorStop(0.5, `hsl(50 100% 95% / ${0.95 * a})`);
    g.addColorStop(0.68, `hsl(46 100% 72% / ${0.5 * a})`); g.addColorStop(1, 'hsl(46 100% 70% / 0)');
    ctx.fillStyle = g; ctx.fillRect(geo.cx - w, 0, w * 2, H);
  }
  for (const L of lines) {
    if (L.age < 0) continue;
    const f = 1 - L.age / L.life, n = L.wipe ? 2 : L.pts.length;
    let pts = L.pts;
    if (L.wipe) { const k = Math.min(1, L.age / (L.life * 0.45)); pts = [L.pts[0], [L.pts[0][0] + (L.pts[1][0] - L.pts[0][0]) * k, L.pts[0][1] + (L.pts[1][1] - L.pts[0][1]) * k]]; }
    path(pts, n); ctx.strokeStyle = `hsl(${L.hue} 100% 68% / ${0.45 * f})`; ctx.lineWidth = L.w * 3.4; ctx.stroke();
    path(pts, n); ctx.strokeStyle = `rgb(255 255 255 / ${f})`; ctx.lineWidth = L.w; ctx.stroke();
  }
  if (fx && !motionOff()) { drawSheen(); if (fx.orbs) drawOrbs(); }
  ctx.globalCompositeOperation = 'lighter';
  for (const p of parts) {
    const t = p.age / p.life;
    let a = p.a * (p.burst ? Math.min(1, (1 - t) * 1.8) : Math.sin(Math.PI * t));
    if (p.tw) a *= 0.62 + 0.38 * Math.sin(p.tw * p.age + p.ph);
    if (a <= 0.01) continue;
    ctx.globalAlpha = a;
    const rot = p.ori ? Math.atan2(p.vy, p.vx) : p.rot;
    if (rot) {
      const c = Math.cos(rot) * dpr, n = Math.sin(rot) * dpr;
      ctx.setTransform(c, n, -n, c, p.x * dpr, p.y * dpr);
      ctx.drawImage(p.sp, -p.size, -p.size, p.size * 2, p.size * 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else ctx.drawImage(p.sp, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
  }
  ctx.globalAlpha = 1;
}

const busyNow = () => (fx && (emitters.length || pulses.length || fx.haze)) || parts.length || lines.length || waves.length || shards.length || cracks || pillar || posing();
const covered = () => !$('startScreen').hidden || !$('guide').hidden;

function frame(now) {
  raf = 0;
  if (document.hidden || stage.offsetParent === null) { skipSequence(); return; } // 대장간 화면을 보고 있지 않으면 그리지 않는다(연출 중이었다면 바로 결과)
  const raw = Math.max(0, Math.min(0.1, (now - last) / 1000)); // 첫 장은 시각이 조금 앞설 수 있다(음수가 되면 밝기 계산이 깨진다)
  last = now;
  real += raw;
  const frozen = seq ? stepSeq(raw) : false; // 타격 순간의 멈춤(연출의 시계는 화면이 가려져 있어도 흐른다)
  poseStep(frozen ? 0 : raw, raw);
  const dt = frozen ? 0 : Math.min(0.05, raw) * timeScale; // 숨 고르기·파괴의 느린 화면
  if (!covered()) {
    update(dt); draw();
    statN++;
    if (now - statT >= 1000) { // 1초마다: 느리면 입자 수를 줄인다
      const fps = (statN * 1000) / (now - statT);
      slowRuns = fps < app.F.slowFps && parts.length > 20 ? slowRuns + 1 : 0;
      if (slowRuns >= 2) { quality = Math.max(app.F.minQuality, quality * 0.75); slowRuns = 0; }
      canvas.dataset.fps = Math.round(fps); canvas.dataset.n = parts.length; canvas.dataset.q = quality.toFixed(2);
      canvas.dataset.embers = parts.filter((p) => p.kind === 'embers').length; canvas.dataset.glint = parts.filter((p) => p.kind === 'glint').length; canvas.dataset.bless = parts.filter((p) => p.kind === 'bless').length;
      statT = now; statN = 0;
    }
  } else { statT = now; statN = 0; }
  if (busyNow()) raf = requestAnimationFrame(frame);
  else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); canvas.dataset.n = 0; if (bctx) { bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, back.width, back.height); } }
}
function kick() {
  if (raf || !canvas || !busyNow()) return;
  last = statT = performance.now(); statN = 0;
  raf = requestAnimationFrame(frame);
}

export function initFx() {
  canvas = $('fxCanvas');
  stage = $('stage');
  ctx = canvas.getContext('2d');
  if (!ctx) { canvas = null; return; }
  back = $('fxBack'); bctx = back ? back.getContext('2d') : null;
  new ResizeObserver(() => { measure(); kick(); }).observe(stage);
  reduce.addEventListener('change', () => { parts = []; lines = []; waves = []; rings = []; rays = whiteout = sheen = null; build(); kick(); });
  const hm = new Image(); // 망치 그림(없으면 도형으로 그린다)
  hm.onload = () => { hammerImg = hm; };
  hm.src = IMG.hammer;
  document.addEventListener('visibilitychange', () => { if (document.hidden) skipSequence(); else kick(); });
}
