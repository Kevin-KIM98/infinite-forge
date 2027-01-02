// 효과음: 강화(기획서 5-6 "강화 효과음"), 카드(5-1-1 "소리"), 속성 룬·옵션 보석(5-5 "소리"). 소리 파일 없이 Web Audio로 그때그때 만든다.
// 숫자(크기·음 높이)는 data/effects.json의 sound에 있다. 소리는 겉으로 나는 것일 뿐이고 강화·카드·옵션의 결과·확률과 무관하다.
// 이 파일의 Math.random은 소리의 잔떨림(금 가는 간격, 조각 소리의 높이)에만 쓴다.
import { app, settings } from './store.js';

let ac = null, master = null, seqBus = null, noiseBuf = null, fire = null;
const played = []; // 최근에 낸 소리 이름(확인용)
const rnd = (a, b) => a + Math.random() * (b - a);
const on = () => settings.sound !== false;
const cfg = () => app.F.sound;

/** 확인용: 소리 장치의 상태와 최근에 낸 소리 */
export const sfxState = () => ({ state: ac ? ac.state : 'none', played: [...played] });
const note = (name) => { played.push(name); if (played.length > 60) played.shift(); };

/** 소리 장치를 준비한다. 브라우저는 사용자가 누른 뒤에만 소리를 허락하므로, 누르는 순간에 불러야 한다 */
export function unlockSound() {
  if (!on()) return false;
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ac = new AC();
      setup(ac, ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return true;
  } catch { ac = null; return false; }
}
function setup(c, dest) {
  const comp = c.createDynamicsCompressor(); // 여러 소리가 겹쳐도 찢어지지 않게
  comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
  master = c.createGain(); master.gain.value = cfg().volume;
  master.connect(comp); comp.connect(dest);
  seqBus = c.createGain(); seqBus.connect(master);
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

// ── 소리의 재료 ──
/** 한 음: 시작 t, 길이 sec. f1을 주면 음이 f0에서 f1로 미끄러진다 */
function tone(c, out, t, { f0, f1, sec, gain, type = 'sine', attack = 0.004 }) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + sec);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + sec + 0.03);
}
/** 잡음 한 줄기: 걸러 내는 방식(type)과 높이(f0→f1)로 불·쉭·쨍 소리를 만든다 */
function noise(c, out, t, { sec, gain, type = 'bandpass', f0, f1, q = 0.8, attack = 0.004 }) {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + sec);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  s.connect(f); f.connect(g); g.connect(out);
  s.start(t, rnd(0, 1.5)); s.stop(t + sec + 0.03);
}

// ── 소리 하나하나(c = 소리 장치, out = 나갈 곳, t = 시작 시각) ──
export const VOICES = {
  /** 쇠를 때리는 소리: 쇠막대의 울림(서로 어긋난 배음) + 부딪는 순간의 잡음 + 낮은 쿵 */
  hit(c, out, t, S, i, power = 1) {
    const H = S.hit, f = H.hz[i % H.hz.length], g = H.gain * (0.55 + 0.45 * power);
    [[1, 1, 1], [2.76, 0.5, 0.62], [5.4, 0.28, 0.36], [8.93, 0.14, 0.2]].forEach(([m, a, d]) => tone(c, out, t, { f0: f * m, sec: H.ringSec * d * (0.8 + 0.3 * power), gain: g * a, attack: 0.002 }));
    noise(c, out, t, { sec: 0.05, gain: g * 0.9, f0: 3200, q: 0.6, attack: 0.001 });
    tone(c, out, t, { f0: 120, f1: 48, sec: 0.16, gain: g * 0.9 * power });
  },
  /** 숨 고르기의 낮은 울림 한 번 */
  beat(c, out, t, S) { tone(c, out, t, { f0: S.beat.hz * 1.5, f1: S.beat.hz * 0.7, sec: 0.26, gain: S.beat.gain, type: 'triangle', attack: 0.012 }); }, // 폰 스피커는 아주 낮은 음을 못 내서, 배음이 있는 파형을 쓴다
  /** 금이 가는 소리: 짧고 날카로운 딱 소리 여러 번 */
  crack(c, out, t, S, sec) {
    for (let i = 0; i < S.crack.count; i++) { const at = t + (i / S.crack.count) * sec + rnd(0, 0.03); noise(c, out, at, { sec: rnd(0.012, 0.03), gain: S.crack.gain * rnd(0.6, 1), type: 'highpass', f0: rnd(2500, 5200), attack: 0.001 }); }
  },
  /** 파괴 직전의 긴장음: 점점 높아진다 */
  tense(c, out, t, S, sec) { tone(c, out, t, { f0: S.tense.hz[0], f1: S.tense.hz[1], sec, gain: S.tense.gain, type: 'sawtooth', attack: sec * 0.7 }); },
  /** 각성의 암전: 낮게 깔린다 */
  rumble(c, out, t, S, sec) { tone(c, out, t, { f0: S.rumble.hz, f1: S.rumble.hz * 1.25, sec: sec + 0.25, gain: S.rumble.gain, type: 'triangle', attack: sec * 0.8 }); },
  success(c, out, t, S, k) {
    const Q = S.success;
    Q.hz.forEach((f, i) => { const at = t + i * Q.gapSec; tone(c, out, at, { f0: f, sec: Q.ringSec * k, gain: Q.gain }); tone(c, out, at, { f0: f * 2.01, sec: Q.ringSec * 0.5 * k, gain: Q.gain * 0.3 }); tone(c, out, at, { f0: f * 3.02, sec: Q.ringSec * 0.25 * k, gain: Q.gain * 0.12 }); });
    noise(c, out, t, { sec: 0.45 * k, gain: Q.gain * 0.35, type: 'highpass', f0: 6000 }); // 반짝이는 숨
    tone(c, out, t, { f0: 130, f1: 65, sec: 0.3, gain: Q.gain * 0.9 });
  },
  morph(c, out, t, S, k, up) {
    const M = S.morph, hz = up ? M.upHz : M.downHz;
    tone(c, out, t, { f0: hz[0], f1: hz[1], sec: M.sec * k, gain: M.gain, type: 'triangle', attack: 0.03 });
    if (up) for (let i = 0; i < 7; i++) tone(c, out, t + 0.12 + i * 0.075 * k, { f0: rnd(2200, 4200), sec: 0.22, gain: M.gain * 0.45 }); // 반짝임
  },
  /** 유지: 달궈진 쇠가 식는 치익 소리 */
  stay(c, out, t, S, k) {
    noise(c, out, t, { sec: S.stay.sec * k, gain: S.stay.gain, type: 'highpass', f0: 5200, f1: 2200, attack: 0.02 });
    tone(c, out, t, { f0: 150, f1: 90, sec: 0.14, gain: S.stay.gain * 0.8 });
  },
  down(c, out, t, S, k) {
    const D = S.down;
    D.hz.forEach((f, i) => { const o = c.createBiquadFilter(); o.type = 'lowpass'; o.frequency.value = 1400; o.connect(out); tone(c, o, t + i * 0.16, { f0: f, f1: f * 0.94, sec: 0.42 * k, gain: D.gain, type: 'sawtooth', attack: 0.01 }); });
    tone(c, out, t, { f0: 110, f1: 55, sec: 0.35, gain: D.gain * 1.2 });
  },
  /** 파괴: 쨍 하고 깨지는 잡음 + 흩어지는 조각 소리 + 낮은 쿵 */
  destroy(c, out, t, S, k) {
    const D = S.destroy;
    noise(c, out, t, { sec: 0.55 * k, gain: D.gain, type: 'highpass', f0: 1400, f1: 3800, attack: 0.001 });
    for (let i = 0; i < D.shards; i++) tone(c, out, t + rnd(0, 0.5) * k, { f0: rnd(2000, 6200), sec: rnd(0.06, 0.22), gain: D.gain * rnd(0.12, 0.3), attack: 0.001 });
    tone(c, out, t, { f0: 95, f1: 34, sec: 0.6, gain: D.gain * 1.1 });
  },
  /** 각성: 닫혀 있던 화음이 열리며 퍼진다 */
  awaken(c, out, t, S, k) {
    const A = S.awaken, sec = A.sec * k, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(3400, t + sec * 0.45);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + sec * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    f.connect(g); g.connect(out);
    A.hz.forEach((hz) => [-4, 4].forEach((cents) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = cents; const og = c.createGain(); og.gain.value = A.gain; o.connect(og); og.connect(f); o.start(t); o.stop(t + sec + 0.05); }));
    for (let i = 0; i < 8; i++) tone(c, out, t + 0.25 + i * 0.09 * k, { f0: A.hz[i % A.hz.length] * 4, sec: 0.5, gain: A.gain * 1.1 });
  },

  // ── 카드(기획서 5-1-1 "소리") ──
  /** 카드 한 장이 자리에 놓이는 착 소리: 짧은 잡음 + 낮은 툭 */
  cardDeal(c, out, t, S, i = 0) {
    const D = S.card.deal;
    noise(c, out, t, { sec: 0.045, gain: D.gain, f0: D.hz[i % D.hz.length], q: 1.2, attack: 0.001 });
    tone(c, out, t, { f0: 210, f1: 120, sec: 0.055, gain: D.gain * 0.7, attack: 0.001 });
  },
  /** 빛나는 카드가 놓일 때의 작은 반짝임: 그 등급 울림의 가장 높은 음을 한 옥타브 위에서 살짝 */
  cardHint(c, out, t, S, grade) {
    const H = S.card.hint, G = S.card.chime.grades[grade];
    if (!G) return;
    const f = G.hz[G.hz.length - 1] * 2;
    tone(c, out, t, { f0: f, sec: H.sec, gain: H.gain });
    tone(c, out, t + 0.07, { f0: f * 1.5, sec: H.sec * 0.8, gain: H.gain * 0.6 });
  },
  /** 카드가 뒤집히는 휙 소리: 잡음의 높이가 쓸려 올라간다 */
  cardFlip(c, out, t, S, k = 1) {
    const P = S.card.flip;
    noise(c, out, t, { sec: P.sec, gain: P.gain * k, f0: P.hz[0], f1: P.hz[1], q: 0.7, attack: P.sec * 0.45 });
  },
  /** 앞면이 보이는 순간의 등급별 울림: 등급이 높을수록 음이 많고 길다 */
  cardChime(c, out, t, S, grade, k = 1) {
    const Q = S.card.chime, G = Q.grades[grade];
    if (!G) return;
    const g = Q.gain * G.gain * k;
    G.hz.forEach((f, i) => {
      const at = t + i * Q.gapSec;
      tone(c, out, at, { f0: f, sec: G.ringSec, gain: g });
      tone(c, out, at, { f0: f * 2.01, sec: G.ringSec * 0.5, gain: g * 0.3 });
      tone(c, out, at, { f0: f * 3.02, sec: G.ringSec * 0.25, gain: g * 0.1 });
    });
    if (G.hz.length > 1) noise(c, out, t, { sec: G.ringSec * 0.4, gain: g * 0.3, type: 'highpass', f0: 6000 }); // 반짝이는 숨
    if (G.lowHz) tone(c, out, t, { f0: G.lowHz * 1.5, f1: G.lowHz, sec: G.ringSec * 0.8, gain: g * 1.5, type: 'triangle', attack: 0.02 }); // 폰 스피커도 낼 수 있게 배음이 있는 파형
    for (let i = 0; i < (G.sparkle || 0); i++) tone(c, out, t + 0.12 + i * 0.07, { f0: rnd(2400, 4600), sec: 0.2, gain: g * 0.35 });
  },
  /** 축복받은 재료: 높게 반짝이며 올라간다 */
  cardBless(c, out, t, S, k = 1) {
    const B = S.card.bless;
    B.hz.forEach((f, i) => tone(c, out, t + i * B.gapSec, { f0: f, sec: B.ringSec, gain: B.gain * k }));
  },

  // ── 속성 룬(기획서 5-5 "소리") ──
  /** 룬이 새겨지는 탁 소리: 날카로운 잡음 + 낮은 툭 */
  runeEtch(c, out, t, S) {
    const E = S.rune.etch;
    noise(c, out, t, { sec: 0.05, gain: E.gain, f0: E.hz, q: 2, attack: 0.001 });
    tone(c, out, t, { f0: E.hz * 1.3, sec: 0.035, gain: E.gain * 0.35, attack: 0.001 });
    tone(c, out, t, { f0: 190, f1: 95, sec: 0.09, gain: E.gain * 0.8, attack: 0.002 });
  },
  /** 화염: 불이 화륵 타오른다(낮은 잡음이 열리며 커짐) + 타닥거리는 잔소리 */
  runeFire(c, out, t, S) {
    const P = S.rune.elements.fire;
    noise(c, out, t, { sec: P.sec, gain: P.gain, type: 'lowpass', f0: P.hz[0], f1: P.hz[1], attack: P.sec * 0.22 });
    tone(c, out, t, { f0: 110, f1: 62, sec: P.sec * 0.6, gain: P.gain * 0.5, type: 'triangle', attack: 0.03 });
    for (let i = 0; i < P.crackles; i++) noise(c, out, t + rnd(0.08, P.sec * 0.75), { sec: rnd(0.012, 0.03), gain: P.gain * rnd(0.3, 0.6), type: 'highpass', f0: rnd(2600, 5200), attack: 0.001 });
  },
  /** 냉기: 얼음이 맺히는 맑고 높은 소리(유리처럼 어긋난 배음) + 서걱하는 숨 */
  runeIce(c, out, t, S) {
    const P = S.rune.elements.ice;
    P.hz.forEach((f, i) => {
      const at = t + i * P.gapSec, sec = P.sec * (1 - i * 0.12);
      tone(c, out, at, { f0: f, sec, gain: P.gain, attack: 0.002 });
      tone(c, out, at, { f0: f * 2.76, sec: sec * 0.4, gain: P.gain * 0.25, attack: 0.002 });
    });
    noise(c, out, t, { sec: 0.14, gain: P.gain * 0.6, type: 'highpass', f0: 7000, attack: 0.01 });
    for (let i = 0; i < 4; i++) noise(c, out, t + rnd(0.1, P.sec * 0.5), { sec: 0.012, gain: P.gain * rnd(0.3, 0.6), type: 'highpass', f0: rnd(5000, 8000), attack: 0.001 }); // 얼음에 금이 맺히는 잔소리
  },
  /** 번개: 짧게 찌직 갈라지고 낮게 쿵 */
  runeLightning(c, out, t, S) {
    const P = S.rune.elements.lightning;
    for (let i = 0; i < P.zaps; i++) noise(c, out, t + (i / P.zaps) * P.sec + rnd(0, 0.012), { sec: rnd(0.015, 0.04), gain: P.gain * rnd(0.6, 1), f0: rnd(P.hz[0], P.hz[1]), q: 0.5, attack: 0.001 });
    tone(c, out, t, { f0: 2400, f1: 260, sec: P.sec * 0.45, gain: P.gain * 0.3, type: 'square', attack: 0.001 });
    tone(c, out, t + P.sec * 0.55, { f0: P.boomHz * 1.7, f1: P.boomHz, sec: 0.5, gain: P.gain * 1.1, type: 'triangle', attack: 0.006 });
    noise(c, out, t + P.sec * 0.55, { sec: 0.4, gain: P.gain * 0.5, type: 'lowpass', f0: 700, f1: 160, attack: 0.01 });
  },
  /** 독: 낮게 보글거린다(올라가는 방울 소리 여러 번) + 낮게 끓는 숨 */
  runePoison(c, out, t, S) {
    const P = S.rune.elements.poison;
    for (let i = 0; i < P.bubbles; i++) { const f = rnd(P.hz[0], P.hz[1]); tone(c, out, t + (i / P.bubbles) * P.sec * 0.85 + rnd(0, 0.03), { f0: f, f1: f * 1.9, sec: rnd(0.05, 0.1), gain: P.gain * rnd(0.6, 1), attack: 0.006 }); }
    noise(c, out, t, { sec: P.sec, gain: P.gain * 0.4, type: 'lowpass', f0: 520, f1: 300, attack: P.sec * 0.3 });
    tone(c, out, t, { f0: 116, f1: 98, sec: P.sec * 0.8, gain: P.gain * 0.45, type: 'triangle', attack: 0.05 });
  },

  // ── 옵션 보석(기획서 5-5 "소리") ──
  /** 보석이 칸에 박히는 딸깍 소리: 높은 딱 + 조금 뒤 낮은 깍 */
  optionSet(c, out, t, S) {
    const P = S.option.set;
    noise(c, out, t, { sec: 0.022, gain: P.gain, f0: P.hz * 2, q: 3, attack: 0.001 });
    tone(c, out, t, { f0: P.hz * 1.4, sec: 0.05, gain: P.gain * 0.5, attack: 0.001 });
    noise(c, out, t + 0.04, { sec: 0.03, gain: P.gain * 0.8, f0: P.hz, q: 2.5, attack: 0.001 });
    tone(c, out, t + 0.04, { f0: P.hz * 0.6, f1: P.hz * 0.4, sec: 0.06, gain: P.gain * 0.6, attack: 0.001 });
  },
  /** 결과 울림: 일반은 맑은 한 음, 전설은 올라가는 화음과 반짝임 */
  optionChime(c, out, t, S, legend) {
    const P = legend ? S.option.legend : S.option.normal, gap = P.gapSec || 0;
    P.hz.forEach((f, i) => {
      const at = t + i * gap;
      tone(c, out, at, { f0: f, sec: P.ringSec, gain: P.gain });
      tone(c, out, at, { f0: f * 2.01, sec: P.ringSec * 0.5, gain: P.gain * 0.3 });
      tone(c, out, at, { f0: f * 3.02, sec: P.ringSec * 0.25, gain: P.gain * 0.1 });
    });
    if (!legend) return;
    noise(c, out, t, { sec: P.ringSec * 0.4, gain: P.gain * 0.3, type: 'highpass', f0: 6000 });
    tone(c, out, t, { f0: 131, f1: 65, sec: 0.35, gain: P.gain * 0.9 });
    for (let i = 0; i < (P.sparkle || 0); i++) tone(c, out, t + 0.15 + i * 0.075, { f0: rnd(2400, 4600), sec: 0.2, gain: P.gain * 0.4 });
  },
};
/** 속성 id → 그 속성의 소리. 여기에 없는 속성은 새겨지는 소리만 난다 */
const RUNE_VOICE = { fire: 'runeFire', ice: 'runeIce', lightning: 'runeLightning', poison: 'runePoison' };

// ── 게임에서 부르는 것 ──
const live = () => on() && ac && ac.state !== 'closed';
/** 달구기: 불 소리가 sec 동안 커진다(숨 고르기에서 잦아들고, 연출이 끝나면 멎는다) */
export function sfxHeat(sec) {
  if (!live()) return;
  stopFire(0.05);
  fire = fireNode(ac, seqBus, ac.currentTime, cfg(), sec);
  note('heat');
}
function fireNode(c, out, t, S, sec) {
  const s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true;
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(450, t); lp.frequency.exponentialRampToValueAtTime(1500, t + sec);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(S.fire.gain * 0.5, t + sec * 0.35); g.gain.linearRampToValueAtTime(S.fire.gain, t + sec); // 곧바로 들리기 시작해 점점 커진다
  s.connect(lp); lp.connect(g); g.connect(out);
  s.start(t, rnd(0, 1.5));
  return { s, g };
}
function stopFire(sec) {
  if (!fire || !ac) return;
  const { s, g } = fire, t = ac.currentTime;
  fire = null;
  try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t); g.gain.exponentialRampToValueAtTime(0.0001, t + sec); s.stop(t + sec + 0.05); } catch { /* 이미 멎음 */ }
}
export function sfxHit(i, power) { if (live()) { VOICES.hit(ac, seqBus, ac.currentTime, cfg(), i, power); note('hit' + i); } }
/** 숨 고르기: 불 소리가 잦아들고, 빛이 뛰는 때(at = 초 단위 시각들)에 낮은 울림 */
export function sfxHush(at) {
  if (!live()) return;
  const S = cfg(), t = ac.currentTime;
  if (fire) { fire.g.gain.cancelScheduledValues(t); fire.g.gain.setValueAtTime(Math.max(0.0001, fire.g.gain.value), t); fire.g.gain.exponentialRampToValueAtTime(S.fire.hushGain, t + 0.25); }
  at.forEach((d) => VOICES.beat(ac, seqBus, t + d, S));
  note('hush');
}
export function sfxCrack(sec, destroy, tenseSec) {
  if (!live()) return;
  VOICES.crack(ac, seqBus, ac.currentTime, cfg(), sec + (destroy ? tenseSec : 0));
  if (destroy) VOICES.tense(ac, seqBus, ac.currentTime, cfg(), sec + tenseSec);
  note(destroy ? 'crack+tense' : 'crack');
}
export function sfxRumble(sec) { if (live()) { VOICES.rumble(ac, seqBus, ac.currentTime, cfg(), sec); note('rumble'); } }
/** 연출의 소리를 멈춘다(연출이 끝났거나 건너뛰었을 때). 결과 소리는 이 뒤에 따로 난다 */
export function sfxStopSequence() {
  if (!ac || !seqBus) return;
  const t = ac.currentTime, old = seqBus;
  fire = null;
  old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0, t + 0.06);
  setTimeout(() => { try { old.disconnect(); } catch { /* 이미 끊김 */ } }, 2500);
  seqBus = ac.createGain(); seqBus.connect(master);
}
/** 결과 소리. less = 연출 줄이기(작게) */
export function sfxResult({ outcome, awaken, morph, less }) {
  if (!live()) return;
  const S = cfg(), t = ac.currentTime + 0.01, out = ac.createGain();
  out.gain.value = less ? S.lessGain : 1;
  out.connect(master);
  setTimeout(() => { try { out.disconnect(); } catch { /* 이미 끊김 */ } }, 4000);
  const k = less ? 0.7 : 1;
  VOICES[outcome]?.(ac, out, t, S, k);
  if (morph) VOICES.morph(ac, out, t + 0.05, S, k, morph.up);
  if (awaken) VOICES.awaken(ac, out, t + 0.1, S, k);
  note(outcome + (morph ? '+morph' : '') + (awaken ? '+awaken' : ''));
}
// ── 카드 화면에서 부르는 것(기획서 5-1-1 "소리") ──
/** 그때그때 쓰고 버리는 출구(크기 k). sec초 뒤(소리가 끝난 뒤)에 끊는다 */
function outlet(k, sec) {
  const out = ac.createGain();
  out.gain.value = k;
  out.connect(master);
  setTimeout(() => { try { out.disconnect(); } catch { /* 이미 끊김 */ } }, sec * 1000);
  return out;
}
/** 새 묶음이 펼쳐질 때: count장이 everySec 간격으로 날아와 landSec 뒤에 놓인다. hints = [{ i, grade }] 빛나는 카드의 자리 */
export function sfxCardDeal(count, everySec, landSec, hints = []) {
  if (!live()) return;
  const S = cfg(), t = ac.currentTime + 0.01, out = outlet(1, (count * everySec + landSec + 1.5));
  for (let i = 0; i < count; i++) VOICES.cardDeal(ac, out, t + i * everySec + landSec, S, i);
  for (const h of hints) VOICES.cardHint(ac, out, t + h.i * everySec + landSec + 0.04, S, h.grade);
  note('cardDeal' + count + (hints.length ? '+hint' + hints.length : ''));
}
/** 카드가 뒤집히기 시작할 때. gain = 배율(모두 열기는 작게) */
export function sfxCardFlip(gain = 1) {
  if (!live()) return;
  VOICES.cardFlip(ac, outlet(1, 0.8), ac.currentTime, cfg(), gain);
  note('cardFlip');
}
/** 앞면이 보이는 순간. what = src/logic/look.js의 cardSound·bestCardSound가 정한 것, less = 효과 줄이기(작게) */
export function sfxCardOpen(what, less = false) {
  if (!live() || !what || (!what.chime && !what.bless)) return; // 모두 열기의 보통 카드는 뒤집히는 소리뿐이다
  const S = cfg(), t = ac.currentTime + 0.005, out = outlet(less ? S.lessGain : 1, 3.2);
  const k = what.chimeGain ?? 1; // 모두 열기에서는 여러 장이 겹치므로 작게
  if (what.chime) VOICES.cardChime(ac, out, t, S, what.chime, k);
  if (what.bless) VOICES.cardBless(ac, out, t + (what.chime ? 0.09 : 0), S, k);
  note('card:' + (what.chime || '-') + (what.bless ? '+bless' : ''));
}
/** 카드 화면의 소리 스위치를 켰을 때 들려주는 짧은 소리 */
export function sfxCardPreview() { if (unlockSound()) { VOICES.cardChime(ac, master, ac.currentTime + 0.02, cfg(), 'rare'); note('cardPreview'); } }

// ── 속성 룬·옵션 보석(기획서 5-5 "소리") ──
/** 룬을 바른 뒤. what = src/logic/look.js의 runeSound가 정한 것 { element, bless }, less = 연출 줄이기(작게) */
export function sfxRune(what, less = false) {
  if (!live() || !what) return;
  const S = cfg(), t = ac.currentTime + 0.01, out = outlet(less ? S.lessGain : 1, 3.5), name = RUNE_VOICE[what.element];
  VOICES.runeEtch(ac, out, t, S);
  if (name && S.rune.elements[what.element]) VOICES[name](ac, out, t + S.rune.gapSec, S);
  if (what.bless) VOICES.cardBless(ac, out, t + S.rune.gapSec + 0.12, S);
  note('rune:' + what.element + (what.bless ? '+bless' : ''));
}
/** 옵션 보석을 뽑은 뒤. what = optionSound가 정한 것 { legend, bless } */
export function sfxOption(what, less = false) {
  if (!live() || !what) return;
  const S = cfg(), t = ac.currentTime + 0.01, out = outlet(less ? S.lessGain : 1, 3.5);
  VOICES.optionSet(ac, out, t, S);
  VOICES.optionChime(ac, out, t + S.option.gapSec, S, what.legend);
  if (what.bless) VOICES.cardBless(ac, out, t + S.option.gapSec + 0.1, S);
  note('option:' + (what.legend ? 'legend' : 'normal') + (what.bless ? '+bless' : ''));
}

/** 소리 스위치를 켰을 때 들려주는 짧은 소리 */
export function sfxPreview() { if (unlockSound()) { VOICES.hit(ac, master, ac.currentTime + 0.02, cfg(), 0, 0.6); note('preview'); } }
/** 소리 스위치를 껐을 때: 나고 있던 소리를 바로 멈춘다 */
export function sfxMute() { sfxStopSequence(); if (ac && ac.state === 'running') ac.suspend(); }

/**
 * 확인용: 소리들을 화면 밖에서 만들어 파형을 돌려준다(귀로 들을 수 없는 곳에서 크기·길이를 재려고).
 * list = [{ name: VOICES의 이름 또는 'fire', at: 시작(초), args: 나머지 인자, until: 불 소리가 잦아드는 때·멎는 때 }]
 */
export async function renderMix(list, sec = 2.5) {
  const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const c = new OC(1, Math.ceil(44100 * sec), 44100), keep = { master, seqBus, noiseBuf }, S = cfg();
  setup(c, c.destination); // 같은 크기·압축을 거치게
  for (const v of list) {
    if (v.name !== 'fire') { VOICES[v.name](c, master, v.at, S, ...(v.args || [])); continue; }
    const f = fireNode(c, master, v.at, S, v.args[0]), [hush, end] = v.until;
    f.g.gain.setValueAtTime(S.fire.gain, hush); f.g.gain.exponentialRampToValueAtTime(S.fire.hushGain, hush + 0.25);
    f.g.gain.setValueAtTime(S.fire.hushGain, end); f.g.gain.linearRampToValueAtTime(0, end + 0.06);
  }
  ({ master, seqBus, noiseBuf } = keep);
  return (await c.startRendering()).getChannelData(0);
}
