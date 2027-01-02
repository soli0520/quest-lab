// 프레임 단위 플레이/녹화 도구
import { createRequire } from 'module'; import { writeFileSync, mkdirSync, rmSync, readFileSync, existsSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
export const FPS = 24;
export async function open(scene, { out = null, fovy = 74 } = {}) {
  if (out) { rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); }
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 720 } });
  const errors = []; p.on('pageerror', (e) => errors.push(String(e).slice(0, 300))); p.on('console', (m) => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errors.push(m.text().slice(0, 300)));
  await p.addInitScript(() => { window.__IWSDK_RENDER_MODE = 'on-demand'; window.__IWER_MCP_MANAGED = true; window.__IWSDK_KEEPS_DRAWN_FRAMES = true; });
  await p.goto('https://localhost:8081/?scene=' + scene); await p.waitForFunction((s) => window.__iwsdkBlocks?.[s], scene, { timeout: 60000 }); await p.waitForTimeout(2500);
  await p.click('#enter'); await p.waitForTimeout(4500);
  await p.evaluate((f) => { IWER_DEVICE.controlMode = 'programmatic'; IWER_DEVICE.fovy = f * Math.PI / 180; return FRAMEWORK_MCP_RUNTIME.dispatch('ecs_pause', {}); }, fovy);
  const lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), ease = (u) => u * u * (3 - 2 * u);
  const aim = (from, to) => { const d = to.map((v, i) => v - from[i]), n = Math.hypot(...d) || 1; return [Math.atan2(-d[0], -d[2]), Math.asin(d[1] / n)]; };
  const quat = ([y, x]) => { const [cy, sy, cx, sx] = [Math.cos(y / 2), Math.sin(y / 2), Math.cos(x / 2), Math.sin(x / 2)]; return [cy * sx, sy * cx, -sy * sx, cy * cx]; };
  const g = { n: 0, head: { pos: [0, 1.58, 0], rot: [0, -0.3] }, R: { pos: [0.26, 1.02, -0.28], rot: [0.12, -0.35], grip: 0, trig: 0 }, L: { pos: [-0.26, 1.02, -0.28], rot: [-0.12, -0.35] }, errors, page: p };
  g.state = () => p.evaluate((s) => __iwsdkBlocks[s].state(), scene);
  g.call = (name, ...a) => p.evaluate(([s, n, a]) => { __iwsdkBlocks[s][n](...a); }, [scene, name, a]);
  g.shot = async (f) => { await p.evaluate(() => FRAMEWORK_MCP_RUNTIME.requestRender()); writeFileSync(f, await p.screenshot({ type: 'jpeg', quality: 93 })); };
  g.frame = async () => {
    const t = g.n / FPS, s = [Math.sin(t * 0.9) * 0.003, Math.sin(t * 1.3) * 0.002, 0];
    await p.evaluate(async ([hp, hq, r, rq, l, lq, trig, grip, d]) => { const D = IWER_DEVICE, R = D.controllers.right, L = D.controllers.left; D.position.set(...hp); D.quaternion.set(...hq); R.position.set(...r); R.quaternion.set(...rq); L.position.set(...l); L.quaternion.set(...lq); R.updateButtonValue('trigger', trig); R.updateButtonValue('squeeze', grip); await FRAMEWORK_MCP_RUNTIME.dispatch('ecs_step', { count: 3, delta: d / 3 }); },
      [g.head.pos.map((v, i) => v + s[i]), quat(g.head.rot), g.R.pos, quat(g.R.rot), g.L.pos, quat(g.L.rot), g.R.trig, g.R.grip, 1 / FPS]);
    if (out) await g.shot(`${out}/${String(g.n).padStart(5, '0')}.jpg`); g.n++;
  };
  g.go = async (sec, { look, R, L, rest } = {}) => { const h0 = [...g.head.rot], r0 = [...g.R.pos], l0 = [...g.L.pos], N = Math.max(1, Math.round(sec * FPS)); const h1 = look ? aim(g.head.pos, look) : h0; if (rest) { R = [0.26, 1.02, -0.28]; L = [-0.26, 1.02, -0.28]; }
    for (let i = 1; i <= N; i++) { const k = ease(i / N); g.head.rot = mix(h0, h1, k); if (R) g.R.pos = mix(r0, R, k); if (L) g.L.pos = mix(l0, L, k); await g.frame(); } };
  /** 손을 빠르게 휘둘러 목표 지점으로 돌을 던진다. */
  g.grab = async (at) => { await g.go(0.45, { R: at }); g.R.grip = 1; await g.go(0.2); };
  g.throwTo = async (target, flight, { from = [0.3, 1.5, 0.05] } = {}) => {
    await g.go(0.4, { R: from }); const rel = [from[0] + (target[0] - from[0]) * 0.02, 1.5, -0.35]; const v = [(target[0] - rel[0]) / flight, (target[1] - rel[1] + 4.905 * flight * flight) / flight, (target[2] - rel[2]) / flight]; const T = 5;
    const start = rel.map((x, i) => x - v[i] * (T / FPS)); await g.go(0.25, { R: start }); for (let i = 1; i <= T; i++) { g.R.pos = start.map((x, k) => x + v[k] * (i / FPS)); if (i === T) g.R.grip = 0; await g.frame(); }
    for (let i = 1; i <= 3; i++) { g.R.pos = g.R.pos.map((x, k) => x + v[k] * 0.4 / FPS); await g.frame(); } return v; };
  g.close = () => b.close(); return g;
}
