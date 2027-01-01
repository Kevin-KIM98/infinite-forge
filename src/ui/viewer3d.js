// 3D 그리기(보기 전용). three.js는 이 파일의 start가 처음 불릴 때만 불러온다.
// 게임 상태를 읽거나 바꾸지 않는다: 모델 주소와 색만 받아서 돌려 보여 준다.
const LIB = new URL('../../vendor/three/three-viewer.min.js', import.meta.url).href;
let lib = null;

let supported = null;
/** 이 기기가 3D를 그릴 수 있는지(WebGL2) */
export function can3d() {
  if (supported == null) {
    try { supported = !!document.createElement('canvas').getContext('webgl2'); } catch { supported = false; }
  }
  return supported;
}

/**
 * canvas에 모델을 그리기 시작한다.
 * opts = { url, tint: [r,g,b](금속 색, 0~1), glowHue: 숫자|null(속성·빛 색), maxPixelRatio, still: 움직임 줄이기 }
 * 돌려주는 것: { ready: Promise, load(url), setLook({tint, glowHue}), stop() }
 */
export async function startViewer(canvas, opts) {
  lib = lib || await import(LIB);
  const T = lib;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio || 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  const camera = new T.PerspectiveCamera(30, 1, 0.05, 20);
  camera.position.set(0, 0, 2.5);
  const key = new T.DirectionalLight(0xfff1dc, 2.6); key.position.set(1.5, 2, 2.5); scene.add(key);
  const glowA = new T.PointLight(0xffffff, 0, 6); glowA.position.set(-1.2, 0.4, 1.0); scene.add(glowA);
  const glowB = new T.PointLight(0xffffff, 0, 6); glowB.position.set(1.1, -0.5, -1.0); scene.add(glowB);
  const pivot = new T.Group(); scene.add(pivot);

  let model = null, raf = 0, stopped = false, last = 0;
  let yaw = 0.5, pitch = 0.12, zoom = 1, dragging = false, idle = 0;
  let look = { tint: opts.tint || [1, 1, 1], glowHue: opts.glowHue ?? null };

  function applyLook() {
    const c = new T.Color(look.tint[0], look.tint[1], look.tint[2]);
    if (model) model.traverse((o) => { if (o.isMesh && o.material) { o.material.color.copy(c); o.material.envMapIntensity = 0.9; } });
    const on = look.glowHue != null;
    const g = new T.Color().setHSL(((look.glowHue || 0) % 360) / 360, 0.95, 0.6);
    glowA.color.copy(g); glowB.color.copy(g);
    glowA.intensity = on ? 9 : 0; glowB.intensity = on ? 6 : 0;
  }
  function disposeModel() {
    if (!model) return;
    pivot.remove(model);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'emissiveMap', 'aoMap']) if (o.material[k]) o.material[k].dispose();
      o.material.dispose();
    });
    model = null;
  }
  function load(url) {
    return new Promise((resolve, reject) => {
      new T.GLTFLoader().load(url, (gltf) => {
        if (stopped) { resolve(); return; }
        disposeModel();
        model = gltf.scene;
        // 크기와 위치를 맞춘다: 가장 긴 쪽이 1, 가운데가 원점
        const box = new T.Box3().setFromObject(model);
        const size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
        const s = 1 / Math.max(size.x, size.y, size.z, 1e-6);
        model.scale.setScalar(s);
        model.position.set(-mid.x * s, -mid.y * s, -mid.z * s);
        pivot.add(model);
        applyLook();
        draw();
        resolve();
      }, undefined, (e) => reject(e));
    });
  }

  function resize() {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 세로로 긴 장비가 잘리지 않게: 화면이 좁으면 조금 더 물러난다
    camera.position.z = (2.2 / zoom) * Math.max(1, 0.62 / camera.aspect);
    camera.updateProjectionMatrix();
  }
  function draw() {
    pivot.rotation.set(pitch, yaw, -0.16);
    renderer.render(scene, camera);
  }
  function frame(t) {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (t - last) / 1000 || 0)); last = t;
    if (!dragging && !opts.still) { idle += dt; if (idle > 1.2) yaw += dt * 0.7; }
    draw();
  }

  // 손가락(또는 마우스)으로 돌리기, 두 손가락으로 크게·작게
  const pts = new Map(); let pinch = 0;
  const onDown = (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); dragging = true; idle = 0; };
  const onMove = (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) {
      yaw += (e.clientX - p[0]) * 0.012;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - p[1]) * 0.009));
    }
    p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) { zoom = Math.max(0.7, Math.min(2.6, zoom * (d / pinch))); resize(); }
      pinch = d;
    }
    if (opts.still) draw();
  };
  const onUp = (e) => { pts.delete(e.pointerId); pinch = 0; dragging = pts.size > 0; idle = 0; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  window.addEventListener('resize', resize);

  resize();
  raf = requestAnimationFrame(frame);
  const ready = load(opts.url);

  return {
    ready,
    load,
    setLook(next) { look = { ...look, ...next }; applyLook(); draw(); },
    /** 시험용: 지금 도는 각도 */
    angle: () => ({ yaw, pitch, zoom }),
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      window.removeEventListener('resize', resize);
      disposeModel();
      envTex.dispose(); pmrem.dispose(); renderer.dispose();
    },
  };
}
