// 강화 이펙트와 강화 연출을 캔버스에 그린다. 겉모습만 다룬다.
// 무엇이 붙는지는 logic/look.js의 effectsOf가 정하고, 숫자(단계·입자 수·시간)는 data/effects.json에 있다.
// 이 파일의 Math.random은 입자 위치·속도에만 쓴다. 강화 결과와 확률 판정에는 쓰이지 않는다.
import { app } from './store.js';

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
  }
  for (const e of emitters) e.acc = 0;
  for (const p of pulses) p.t = rnd(0.2, 0.9);
  const names = fx ? [fx.stream && `stream:${fx.stream.kind.id}:${fx.stream.shape.id}`, fx.bolt && 'bolt', fx.haze && 'haze', fx.wave && 'wave', ...fx.specials.map((s) => s.fx)].filter(Boolean) : [];
  stage.dataset.fx = names.join(' ');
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
  }
  const art = $('itemArt');
  if (!art || art.classList.contains('empty')) return; // 빈 모루: 마지막 자리를 그대로 쓴다(파괴 조각이 날아가는 중)
  const a = art.getBoundingClientRect();
  if (!a.width || !a.height) return;
  geo.cx = a.left - s.left + a.width / 2;
  geo.cy = a.top - s.top + a.height / 2;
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

/** 결과가 드러나는 순간의 효과. less = 연출 줄이기, color = 파괴된 장비의 금속 색 */
export function reveal({ outcome, awaken, less, color }) {
  if (!canvas || motionOff()) return;
  measure();
  const B = app.F.bursts, k = less ? app.F.sequence.lessBurst : 1;
  if (outcome === 'success') {
    sparks(B.success * k * 0.7, [45, 38, 140], [170, 400], 0.7, 0.2, [0.8, 1.4]);
    sparks(B.success * k * 0.3, [48, 140], [120, 300], 0.9, 0.2, [0.9, 1.5], 'star');
  } else if (outcome === 'stay') sparks(B.stay * k, [30, 24], [50, 130], 1.1, 0.3, [0.3, 0.55]);
  else if (outcome === 'down') {
    if (!cracks) addCracks();
    cracks.grow = Math.min(cracks.grow, 0.01); cracks.age = Math.max(cracks.age, cracks.grow); cracks.hold = cracks.age + 0.9; // 금이 남았다가 옅어진다
    stage.classList.remove('fx-dim'); void stage.offsetWidth; stage.classList.add('fx-dim'); // 빛이 꺼진다
    burst(B.down * k, () => ({ x: geo.cx + rnd(-1, 1) * geo.r * 0.5, y: geo.cy + rnd(-0.5, 0.5) * geo.r, vx: rnd(-40, 40), vy: rnd(-30, 40), ay: 520, life: rnd(0.5, 0.9), size: rnd(3.5, 6), sp: sprite('diamond', 210), a: 0.9, rot: Math.random() * TAU, vr: rnd(-6, 6) }));
  } else if (outcome === 'destroy') {
    cracks = null;
    const n = Math.round(B.destroy * k * quality * 0.7);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(70, 330), d = Math.sqrt(Math.random()) * geo.r * 0.7;
      shards.push({ x: geo.cx + Math.cos(a) * d * 0.7, y: geo.cy + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, rot: Math.random() * TAU, vr: rnd(-9, 9), size: rnd(4, 11), age: 0, life: rnd(0.8, 1.35), light: Math.random() < 0.3, color });
    }
    burst(B.destroy * k * 0.3, () => { const a = Math.random() * TAU, v = rnd(60, 260); return { x: geo.cx, y: geo.cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 300, life: rnd(0.5, 1), size: rnd(5, 9), sp: sprite('dot', 6), a: 1 }; });
  }
  if (awaken) {
    pillar = { age: 0, life: app.F.sequence.pillarMs / 1000 };
    burst(B.awaken * k, () => ({ x: geo.cx + rnd(-1, 1) * geo.r * 0.45, y: rnd(H * 0.35, H), vx: rnd(-14, 14), vy: -rnd(120, 340), ay: 0, life: rnd(0.7, 1.2), size: rnd(4, 9), sp: sprite(Math.random() < 0.5 ? 'star' : 'dot', 46), a: 1 }));
    if (!less) { // 화면 암전 뒤 빛기둥: 어두운 채로 빛기둥이 서고, 곧 밝아진다
      document.body.classList.add('fx-darken');
      setTimeout(() => document.body.classList.remove('fx-darken'), app.F.sequence.pillarMs * 0.6);
    }
  }
  kick();
}

function hit() {
  stage.classList.remove('hit'); void stage.offsetWidth; stage.classList.add('hit');
  sparks(app.F.bursts.hit, [32, 24, 44], [110, 270], 1.15, 0.3, [0.3, 0.6]);
  kick();
}

/**
 * 강화 연출: 망치질 → 정적 → (하락·파괴는 균열, 각성은 암전). 끝나면(또는 건너뛰면) 약속이 풀리고, 그때 결과를 보여 준다.
 * 결과는 이 함수를 부르기 전에 이미 정해져 저장되어 있다. 여기서는 보여 주는 순서만 다룬다.
 */
export function playSequence({ outcome, awaken }) {
  if (!canvas || motionOff()) return Promise.resolve();
  measure();
  const S = app.F.sequence;
  return new Promise((resolve) => {
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    stage.classList.add('seq');
    seq = { done() { timers.forEach(clearTimeout); seq = null; stage.classList.remove('seq', 'hush'); document.body.classList.remove('fx-darken'); if (outcome !== 'down') cracks = null; resolve(); } };
    for (let i = 0; i < S.hits; i++) at(i * S.hitMs, hit);
    let t = S.hits * S.hitMs;
    at(t, () => stage.classList.add('hush'));
    t += S.hushMs;
    if (outcome === 'down' || outcome === 'destroy') { at(t, () => { stage.classList.remove('hush'); addCracks(); kick(); }); t += S.crackMs; }
    if (awaken) { at(t, () => document.body.classList.add('fx-darken')); t += S.darkMs; }
    at(t, () => seq?.done());
  });
}
export function skipSequence() { seq?.done(); }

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
  step(lines); step(waves);
  for (let i = shards.length - 1; i >= 0; i--) { const s = shards[i]; s.age += dt; if (s.age >= s.life) { shards.splice(i, 1); continue; } s.vy += 640 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt; }
  if (cracks) { cracks.age += dt; if (cracks.age > cracks.hold + 0.5) cracks = null; }
  if (pillar) { pillar.age += dt; if (pillar.age >= pillar.life) pillar = null; }
}

function path(pts, n = pts.length) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]); }

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = ctx.lineJoin = 'round';
  // 균열과 파괴 조각(빛이 아니라 물체라서 그대로 덮어 그린다)
  ctx.globalCompositeOperation = 'source-over';
  if (cracks) {
    const grow = Math.min(1, cracks.age / cracks.grow), fade = cracks.age > cracks.hold ? Math.max(0, 1 - (cracks.age - cracks.hold) / 0.5) : 1;
    for (const pts of cracks.list) {
      const n = Math.max(2, Math.ceil(pts.length * grow));
      path(pts, n); ctx.strokeStyle = `rgb(8 5 3 / ${0.9 * fade})`; ctx.lineWidth = 3.2; ctx.stroke();
      path(pts, n); ctx.strokeStyle = `rgb(255 225 190 / ${0.8 * fade})`; ctx.lineWidth = 0.9; ctx.stroke();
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
  ctx.globalCompositeOperation = 'lighter';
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
  const far = Math.hypot(Math.max(geo.cx, W - geo.cx), Math.max(geo.cy, H - geo.cy));
  for (const w of waves) { // 파동: 장비에서 모루 칸 끝까지 퍼지는 고리
    const t = w.age / w.life, r = geo.r * 0.4 + (far - geo.r * 0.4) * (1 - (1 - t) * (1 - t)), a = (1 - t) ** 1.4;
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

const busyNow = () => (fx && (emitters.length || pulses.length || fx.haze)) || parts.length || lines.length || waves.length || shards.length || cracks || pillar || seq;
const covered = () => !$('startScreen').hidden || !$('guide').hidden;

function frame(now) {
  raf = 0;
  if (document.hidden || stage.offsetParent === null) { skipSequence(); return; } // 대장간 화면을 보고 있지 않으면 그리지 않는다(연출 중이었다면 바로 결과)
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); // 첫 장은 시각이 조금 앞설 수 있다(음수가 되면 밝기 계산이 깨진다)
  last = now;
  if (!covered()) {
    update(dt); draw();
    statN++;
    if (now - statT >= 1000) { // 1초마다: 느리면 입자 수를 줄인다
      const fps = (statN * 1000) / (now - statT);
      slowRuns = fps < app.F.slowFps && parts.length > 20 ? slowRuns + 1 : 0;
      if (slowRuns >= 2) { quality = Math.max(app.F.minQuality, quality * 0.75); slowRuns = 0; }
      canvas.dataset.fps = Math.round(fps); canvas.dataset.n = parts.length; canvas.dataset.q = quality.toFixed(2);
      statT = now; statN = 0;
    }
  } else { statT = now; statN = 0; }
  if (busyNow()) raf = requestAnimationFrame(frame);
  else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); canvas.dataset.n = 0; }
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
  new ResizeObserver(() => { measure(); kick(); }).observe(stage);
  reduce.addEventListener('change', () => { parts = []; lines = []; waves = []; build(); kick(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) skipSequence(); else kick(); });
}
