// 합성 연출(기획서 5-10 "그림과 연출"): 떠오름 → 끌려감 → 부딪힘 → 결과.
// 겉모습만 그린다. 결과는 이 연출이 시작되기 전에 이미 정해져 저장되어 있다.
// 시간·알갱이 수·색은 전부 data/effects.json의 fusion에서 읽는다.
import { app } from './store.js';

let cv = null, cx = null, parts = [], raf = 0, last = 0, W = 0, H = 0, dpr = 1;
let quality = 1, peak = 0;
let emit = null;   // 매 장면마다 불리는 알갱이 만들기(없으면 null)
let homing = null; // 빛 알갱이가 끌려가는 곳을 돌려주는 함수(없으면 null)

const rnd = (a, b) => a + Math.random() * (b - a);
const oneOf = (arr) => arr[(Math.random() * arr.length) | 0];

function fit(stage) {
  const r = stage.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = r.width; H = r.height;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
}

function put(p) {
  if (parts.length >= app.F.fusion.maxParticles) return; // 개수 상한
  parts.push({ age: 0, ax: 0, ay: 0, drag: 0, solid: false, shrink: false, home: false, pull: 0, ...p });
}
function burst(n, make) { for (let i = 0; i < Math.round(n * quality); i++) put(make()); }

function loop(t) {
  const F = app.F, dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  if (dt > 1 / F.slowFps) quality = Math.max(F.minQuality, quality * 0.92); // 느린 기기: 알갱이를 덜 만든다
  if (emit) emit(dt);
  const home = homing ? homing() : null;
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cx.clearRect(0, 0, W, H);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.age += dt;
    if (p.age >= p.life) { parts.splice(i, 1); continue; }
    if (p.home && home) {
      const dx = home[0] - p.x, dy = home[1] - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < 9) { parts.splice(i, 1); continue; } // 닿으면 스며든다
      p.vx += (dx / d) * p.pull * dt; p.vy += (dy / d) * p.pull * dt;
    }
    p.vx += p.ax * dt; p.vy += p.ay * dt;
    if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const a = 1 - p.age / p.life;
    cx.globalCompositeOperation = p.solid ? 'source-over' : 'lighter';
    cx.globalAlpha = Math.min(1, a * 1.5);
    cx.fillStyle = p.color;
    const size = p.size * (p.shrink ? 0.35 + a * 0.65 : 1);
    cx.beginPath();
    cx.arc(p.x, p.y, size, 0, 6.2832);
    cx.fill();
    if (!p.solid) { // 빛 알갱이는 둘레가 은은하게 번진다
      cx.globalAlpha *= 0.22;
      cx.beginPath();
      cx.arc(p.x, p.y, size * 2.6, 0, 6.2832);
      cx.fill();
    }
  }
  peak = Math.max(peak, parts.length);
  cv.dataset.n = parts.length;
  cv.dataset.peak = peak;
  cv.dataset.q = quality.toFixed(2);
  if (parts.length || emit) raf = requestAnimationFrame(loop);
  else { raf = 0; cx.clearRect(0, 0, W, H); }
}
function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }

const T = (x, y, s = 1, r = 0) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s}) rotate(${r}deg)`;
const glow = (color, px) => `drop-shadow(0 0 ${px}px ${color})`;

/**
 * 합성 연출을 튼다. outcome = 'success' | 'fail' | 'both'(이미 정해진 결과. 마지막 장면만 달라진다).
 * onPhase(이름)은 장면이 바뀔 때 불린다('rise' | 'pull' | 'hit' | 'out').
 * 돌려주는 것: { done: 끝나면 { skipped, revealed }로 풀리는 약속, skip(): 건너뛰기 }
 */
export function playFusion({ stage, outcome, onPhase = () => {} }) {
  const X = app.F.fusion;
  cv = stage.querySelector('.fus-fx');
  cx = cv.getContext('2d');
  const flash = stage.querySelector('.fus-flash');
  const tb = stage.querySelector('#fusBase .thumb'), tm = stage.querySelector('#fusMat .thumb');
  const anims = [], wakers = new Set();
  let skipped = false, revealed = false;
  const wait = (ms) => new Promise((res) => {
    const done = () => { clearTimeout(id); wakers.delete(done); res(); };
    const id = setTimeout(done, ms);
    wakers.add(done);
  });
  const skip = () => { if (!skipped) { skipped = true; [...wakers].forEach((w) => w()); } };
  const A = (el, frames, ms, easing = 'ease') => { const a = el.animate(frames, { duration: ms, easing, fill: 'forwards' }); anims.push(a); return a; };
  const phase = (name) => { stage.dataset.phase = name; onPhase(name); };

  const done = (async () => {
    try {
      if (!tb || !tm) return;
      fit(stage);
      peak = 0; quality = 1; parts.length = 0;
      const at = (el) => { const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect(); return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top]; };
      const b0 = at(tb), m0 = at(tm);
      // 만나는 곳: 가운데. 제단 그림이 있으면 그 위의 불꽃 자리(조금 위)
      const mx = W / 2, my = (b0[1] + m0[1]) / 2 - (stage.classList.contains('has-bg') ? W * X.meetUp : 0);
      const bT = [mx - X.meetGapPx - b0[0], my - b0[1]], mT = [mx + X.meetGapPx - m0[0], my - m0[1]];
      const up = -X.risePx;
      stage.classList.add('fx-on');

      // 1) 떠오름: 두 무기가 칸에서 떠오른다
      phase('rise');
      A(tb, [{ transform: T(0, 0), filter: 'brightness(1)' }, { transform: T(0, up, 1.1), filter: `brightness(1.3) ${glow(X.colors.base, 8)}` }], X.riseMs, 'ease-out');
      A(tm, [{ transform: T(0, 0), filter: 'brightness(1)' }, { transform: T(0, up, 1.1), filter: `brightness(1.3) ${glow(X.colors.mat, 8)}` }], X.riseMs, 'ease-out');
      await wait(X.riseMs);
      if (skipped) return;

      // 2) 끌려감: 재료 무기에서 빛 알갱이가 바탕 무기로 흘러가며 가운데로 모인다
      phase('pull');
      const pullEase = 'cubic-bezier(0.55, 0, 0.9, 0.45)';
      A(tb, [{ transform: T(0, up, 1.1), filter: `brightness(1.3) ${glow(X.colors.base, 8)}` }, { transform: T(bT[0] * 0.12, up - 5, 1.12, -7), offset: 0.35 }, { transform: T(bT[0], bT[1], 1.06, 7), filter: `brightness(1.9) ${glow(X.colors.base, 16)}` }], X.pullMs, pullEase);
      A(tm, [{ transform: T(0, up, 1.1), filter: `brightness(1.3) ${glow(X.colors.mat, 8)}` }, { transform: T(mT[0] * 0.12, up - 5, 1.12, 7), offset: 0.35 }, { transform: T(mT[0], mT[1], 1.06, -7), filter: `brightness(1.9) ${glow(X.colors.mat, 16)}` }], X.pullMs, pullEase);
      let acc = 0;
      homing = () => at(tb);
      emit = (dt) => {
        acc += X.motesPerSec * quality * dt;
        if (acc < 1) return;
        const from = at(tm);
        while (acc >= 1) {
          acc -= 1;
          put({ x: from[0] + rnd(-14, 14), y: from[1] + rnd(-20, 20), vx: rnd(-50, 50), vy: rnd(-90, -10), home: true, pull: X.motePull, drag: 2.4, life: rnd(0.5, 0.95), size: rnd(X.moteSize[0], X.moteSize[1]), color: oneOf(X.colors.pull) });
        }
      };
      run();
      await wait(X.pullMs);
      emit = null; homing = null;
      if (skipped) return;

      // 3) 부딪힘: 섬광과 흔들림(여기까지는 어떤 결과든 똑같다)
      phase('hit');
      const g = X.meetGapPx;
      A(tb, [{ transform: T(bT[0], bT[1], 1.06, 7) }, { transform: T(bT[0] + g * 0.7, bT[1], 0.84, 0), filter: 'brightness(3.2)', offset: 0.4 }, { transform: T(bT[0], bT[1], 1, 0), filter: 'brightness(2.2)' }], X.hitMs, 'ease-out');
      A(tm, [{ transform: T(mT[0], mT[1], 1.06, -7) }, { transform: T(mT[0] - g * 0.7, mT[1], 0.84, 0), filter: 'brightness(3.2)', offset: 0.4 }, { transform: T(mT[0], mT[1], 1, 0), filter: 'brightness(2.2)' }], X.hitMs, 'ease-out');
      flash.style.left = mx + 'px'; flash.style.top = my + 'px';
      A(flash, [{ opacity: 0, transform: 'scale(0.2)' }, { opacity: 1, transform: 'scale(1.5)', offset: 0.3 }, { opacity: 0, transform: 'scale(3.2)' }], X.hitMs + 160, 'ease-out');
      const shake = (px, ms) => A(stage, [0, 1, -1, 0.6, -0.4, 0].map((k, i) => ({ transform: `translate(${(k * px).toFixed(1)}px, ${(i % 2 ? -k : k) * px * 0.4}px)` })), ms, 'linear');
      shake(X.shakePx, X.hitMs);
      burst(X.burst.hit, () => { const a = rnd(0, 6.2832), v = rnd(70, 300); return { x: mx, y: my, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.2, life: rnd(0.25, 0.6), size: rnd(1, 2.6), color: oneOf(X.colors.hit), shrink: true }; });
      run();
      await wait(X.hitMs);
      if (skipped) return;

      // 4) 결과: 여기서 처음으로 결과가 드러난다
      revealed = true;
      phase('out');
      if (outcome === 'success') { // 재료가 빛으로 스며들고 바탕 무기가 제자리로
        A(tm, [{ transform: T(mT[0], mT[1], 1), opacity: 1 }, { transform: T(mT[0] - g * 2, mT[1], 0.25), opacity: 0 }], X.outMs * 0.35, 'ease-in');
        A(tb, [{ transform: T(bT[0], bT[1], 1), filter: `brightness(2.4) ${glow(X.colors.base, 16)}` }, { transform: T(bT[0] + g, bT[1] - 6, 1.38), filter: `brightness(2) ${glow(X.colors.base, 24)}`, offset: 0.32 }, { transform: T(0, 0, 1), filter: `brightness(1.15) ${glow(X.colors.fused, 10)}` }], X.outMs, 'ease-in-out');
        burst(X.burst.success, () => { const a = rnd(0, 6.2832), v = rnd(40, 240); return { x: mx, y: my, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, ay: -70, drag: 2.2, life: rnd(0.5, 1.1), size: rnd(1.2, 3), color: oneOf(X.colors.success), shrink: true }; });
      } else if (outcome === 'fail') { // 재료가 재로 흩어지고 바탕 무기만 돌아온다
        A(tb, [{ transform: T(bT[0], bT[1], 1), filter: 'brightness(2.2)' }, { transform: T(0, 0, 1), filter: 'brightness(1)' }], X.outMs * 0.8, 'ease-out');
        A(tm, [{ transform: T(mT[0], mT[1], 1), filter: 'brightness(2.2)', opacity: 1 }, { transform: T(mT[0] * 0.55, mT[1] * 0.5 + 6, 0.95, 10), filter: 'grayscale(1) brightness(0.7)', opacity: 1, offset: 0.35 }, { transform: T(mT[0] * 0.4, 36, 0.8, 26), filter: 'grayscale(1) brightness(0.4)', opacity: 0 }], X.outMs, 'ease-in');
        let ash = 0; const until = performance.now() + X.outMs * 0.7, rate = X.burst.fail / (X.outMs * 0.0007);
        emit = (dt) => {
          if (performance.now() > until) { emit = null; return; }
          ash += rate * quality * dt;
          const from = at(tm);
          while (ash >= 1) { ash -= 1; put({ x: from[0] + rnd(-20, 20), y: from[1] + rnd(-22, 22), vx: rnd(-30, 30), vy: rnd(-20, 40), ay: 240, drag: 1.2, life: rnd(0.5, 1), size: rnd(1, 2.4), color: oneOf(X.colors.fail), solid: true, shrink: true }); }
        };
      } else { // 대실패: 두 무기가 붉게 부서져 흩어진다
        const red = 'brightness(0.85) sepia(1) saturate(7) hue-rotate(-35deg)';
        const breakUp = (el, p, dir) => A(el, [
          { transform: T(p[0], p[1], 1), filter: 'brightness(2.2)', opacity: 1 },
          { transform: T(p[0] - dir * 3, p[1] + 1, 1.06, -dir * 6), filter: red, opacity: 1, offset: 0.22 },
          { transform: T(p[0] + dir * 3, p[1] - 1, 1.02, dir * 5), filter: red, opacity: 1, offset: 0.4 },
          { transform: T(p[0] + dir * 30, p[1] + 50, 0.7, dir * 40), filter: red + ' brightness(0.4)', opacity: 0 },
        ], X.outMs, 'ease-in');
        breakUp(tb, bT, -1); breakUp(tm, mT, 1);
        shake(X.shakePx * 1.5, X.outMs * 0.4);
        burst(X.burst.both, () => { const a = rnd(0, 6.2832), v = rnd(60, 280); return { x: mx + rnd(-16, 16), y: my + rnd(-14, 14), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, ay: 420, drag: 1.4, life: rnd(0.5, 1.1), size: rnd(1.2, 3.2), color: oneOf(X.colors.both), solid: Math.random() < 0.4, shrink: true }; });
      }
      run();
      await wait(X.outMs);
    } finally {
      emit = null; homing = null;
      anims.forEach((a) => a.cancel());
      stage.classList.remove('fx-on');
      delete stage.dataset.phase;
      if (skipped) parts.length = 0; // 건너뛰면 남은 알갱이도 바로 지운다
    }
  })().then(() => ({ skipped, revealed }));
  return { done, skip };
}
