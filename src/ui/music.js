// 배경 음악(기획서 5-6-0). 곡 파일 하나를 받아, 끝과 처음을 겹쳐 가며 끊김 없이 반복한다.
// 숫자(크기·겹치는 시간·파일 이름)는 data/effects.json의 sound.music에 있다. 음악은 겉으로 나는 것일 뿐이고 결과·확률과 무관하다(난수를 쓰지 않는다).
// 효과음(sfx.js)과는 소리 장치를 따로 쓴다: "소리" 스위치를 꺼도 음악은 남고, 음악을 꺼도 효과음은 남는다.
import { app, settings } from './store.js';

let ac = null, bus = null;       // 음악 전용 소리 장치와 크기 조절(처음 커짐·줄임·끔)
let buffer = null, loading = null, failed = false;
let nextAt = 0, timer = null;    // 다음 반복이 시작될 시각(소리 장치의 시계)
let ducked = false, duckTimer = null, loops = 0, lastError = '';
const live = new Set();          // 지금 나고 있는(예약된) 소리

const cfg = () => app.F.sound.music;
// 겹칠 때 쓰는 곡선: 한쪽이 줄어드는 만큼 다른 쪽이 커져서 합친 크기가 고르다(직선으로 하면 가운데가 꺼진다)
const CURVE_N = 33;
const FADE_IN = Float32Array.from({ length: CURVE_N }, (_, i) => Math.sin((i / (CURVE_N - 1)) * Math.PI / 2));
const FADE_OUT = Float32Array.from({ length: CURVE_N }, (_, i) => Math.cos((i / (CURVE_N - 1)) * Math.PI / 2));
const on = () => settings.music !== false;

/** 확인용: 지금 상태 */
export const musicState = () => ({
  state: ac ? ac.state : 'none', on: on(), loaded: !!buffer, failed, error: lastError, playing: !!timer, ducked, loops,
  gain: bus ? +bus.gain.value.toFixed(4) : 0, sec: buffer ? +buffer.duration.toFixed(2) : 0, live: live.size,
});

function target() { const M = cfg(); return M.gain * (ducked ? M.duckGain : 1); }
function rampTo(v, sec) {
  if (!bus) return;
  const t = ac.currentTime;
  bus.gain.cancelScheduledValues(t);
  bus.gain.setValueAtTime(bus.gain.value, t);
  bus.gain.linearRampToValueAtTime(v, t + Math.max(0.02, sec));
}

/** 곡을 한 번 튼다(at = 시작 시각). 처음과 끝을 crossSec 동안 키우고 줄여서, 다음 것과 겹쳐도 크기가 고르게 */
function playOnce(at, first) {
  const M = cfg(), dur = buffer.duration, x = Math.min(M.crossSec, dur / 4);
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buffer;
  if (first) g.gain.setValueAtTime(1, at);                   // 맨 처음은 bus가 천천히 키우므로 여기서는 그대로
  else g.gain.setValueCurveAtTime(FADE_IN, at, x);
  g.gain.setValueCurveAtTime(FADE_OUT, at + dur - x, x);
  src.connect(g).connect(bus);
  src.start(at);
  live.add(src);
  src.onended = () => { live.delete(src); try { g.disconnect(); } catch { /* 이미 끊김 */ } };
  loops++;
  return at + dur - x; // 다음 것이 시작될 시각(끝의 x초가 겹친다)
}

function begin() {
  if (timer || !buffer || !ac || !on()) return;
  const M = cfg(), t = ac.currentTime + 0.05;
  bus.gain.cancelScheduledValues(t);
  bus.gain.setValueAtTime(0, t);
  bus.gain.linearRampToValueAtTime(target(), t + M.fadeInSec);
  nextAt = playOnce(t, true);
  // 소리 장치의 시계로 다음 반복을 미리 걸어 둔다(화면을 떠나 멈춰 있는 동안에는 시계도 멈춘다)
  timer = setInterval(() => { if (ac && ac.state === 'running' && ac.currentTime > nextAt - 1.5) nextAt = playOnce(nextAt, false); }, 500);
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
  for (const s of live) { try { s.stop(); } catch { /* 이미 멈춤 */ } }
  live.clear();
}

async function load() {
  if (buffer || failed) return buffer;
  if (!loading) {
    loading = (async () => {
      try {
        const res = await fetch(cfg().file);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        buffer = await ac.decodeAudioData(await res.arrayBuffer());
      } catch (e) { failed = true; lastError = String(e && e.message || e); } // 파일을 못 받아도 게임은 그대로(음악만 없음)
      loading = null;
      return buffer;
    })();
  }
  return loading;
}

/** 사용자가 화면을 누른 순간에 부른다(브라우저는 누른 뒤에만 소리를 허락한다). 스위치가 꺼져 있으면 아무것도 하지 않는다(파일도 받지 않는다) */
export function musicUnlock() {
  if (!on() || failed) return;
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { failed = true; lastError = '소리 장치 없음'; return; }
      ac = new AC();
      bus = ac.createGain();
      bus.gain.value = 0;
      bus.connect(ac.destination);
    }
    if (ac.state === 'suspended' && !document.hidden) ac.resume();
  } catch (e) { ac = null; failed = true; lastError = String(e && e.message || e); return; }
  if (!timer) load().then(() => begin());
}

/** 스위치를 켜고 끌 때. 켜는 것은 누르는 순간이므로 바로 시작할 수 있다 */
export function musicSet(enabled) {
  if (enabled) { failed = false; musicUnlock(); if (ac && buffer && timer) rampTo(target(), 0.4); return; }
  stop();
  if (bus) { bus.gain.cancelScheduledValues(0); bus.gain.value = 0; }
  if (ac && ac.state === 'running') ac.suspend();
}

/** 강화 연출 동안 음악을 줄인다(true) / 돌려놓는다(false — 결과 소리가 지나간 뒤에) */
export function musicDuck(v) {
  clearTimeout(duckTimer);
  const M = cfg();
  if (v) { ducked = true; if (timer) rampTo(target(), M.duckSec); return; }
  duckTimer = setTimeout(() => { ducked = false; if (timer) rampTo(target(), M.releaseSec); }, M.holdSec * 1000);
}

/** 앱을 시작할 때 한 번: 첫 누름에 음악을 시작하고, 화면을 떠나면 멈추고 돌아오면 잇는다 */
export function initMusic() {
  // 브라우저가 "사용자가 눌렀다"고 쳐 주는 때에만 소리 장치를 켤 수 있다: 손가락을 뗄 때(터치), 마우스를 누를 때, 글쇠를 누를 때
  for (const type of ['pointerup', 'touchend', 'mousedown', 'click', 'keydown']) document.addEventListener(type, musicUnlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) { if (ac.state === 'running') ac.suspend(); }
    else if (on() && ac.state === 'suspended') ac.resume().catch(() => { /* 다음에 누를 때 다시 */ });
  });
}
