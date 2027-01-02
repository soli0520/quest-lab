// 메아리 골짜기를 돌 던지기만으로 처음부터 문까지 플레이한다: node tests/echo-play.mjs
import { open, FPS } from './play-lib.mjs';
const g = await open('echo', { fovy: 78 });
const GY = -.9; const PATH = [[-.6, -2.75], [-.55, -4.3], [.75, -4.7], [.55, -6.35], [1.0, -6.95], [1.95, -7.15], [2.3, -7.9]];
const log = []; const note = (...a) => { const t = (g.n / FPS).toFixed(1); log.push([+t, ...a]); console.log(`[${t}]`, ...a.map((x) => typeof x === 'string' ? x : JSON.stringify(x))); };
const PITS = [[-1.5,-3.7,.62],[.3,-3.5,.55],[-2.9,-5.2,.55],[-.4,-5.5,.7],[1.5,-6.1,.6],[.7,-7.7,.5]], ROCKS=[[-3.4,-3.6,.34],[1.5,-3,.3],[-1.6,-6.6,.36],[2.9,-6.2,.3],[-3.3,-7.6,.4]];
// 사람처럼, 지금 자리에서 곧게 갈 수 있는 가장 먼 길목을 고른다.
const clear = (a, b) => [...PITS, ...ROCKS].every(([x, z, r]) => { const dx = b[0]-a[0], dz = b[1]-a[1]; const u = Math.max(0, Math.min(1, ((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1))); return Math.hypot(a[0]+dx*u-x, a[1]+dz*u-z) > r + .09; }); const view = (m) => [m[0] * .75, -.55, m[1] - .9];
let bias = [0, 0], lured = -9;
async function toss(x0, z0, flight = .85) { const x = x0 + bias[0], z = z0 + bias[1]; const s = await g.state(); const p = s.pebbles.find((q) => q.state === 'home') ?? s.pebbles[0]; await g.grab([p.at[0], p.at[1], p.at[2]]); await g.throwTo([x, GY, z], flight); g.R.grip = 0; const n0 = s.sounds; let r; for (let i = 0; i < FPS * 1.6; i++) { await g.frame(); r = await g.state(); if (r.sounds > n0) break; } await g.go(.25, { rest: true }); if (r.sounds > n0 && Math.hypot(x0 - r.lastSound[0], z0 - r.lastSound[1]) < .5) bias = bias.map((b, k) => Math.max(-.6, Math.min(.6, b + .7 * ([x0, z0][k] - r.lastSound[k])))); note('던짐', [x0, z0], '→ 떨어진 곳과 크기', r.lastSound, '모루', r.moru.at, '귀', r.ear.at, r.ear.alert); return r; }
note('시작'); await g.go(1.2, { look: [-.5, .9, -3] }); await g.go(2); await g.go(.8, { look: [0, -.5, -4] });
// 손뼉으로 전체를 한 번 본다
await g.go(.35, { R: [.3, 1.2, -.42], L: [-.3, 1.2, -.42] }); await g.go(.17, { R: [.04, 1.2, -.42], L: [-.04, 1.2, -.42] }); note('손뼉'); await g.go(1.5); await g.go(.4, { rest: true, look: [-.3, -.4, -3.4] });
let i = 0, guard = 0, s = await g.state();
while (s.phase !== 'won' && guard++ < 400 && g.n < FPS * 190) {
  s = await g.state(); if (s.phase === 'down') { note('실패 상태', s.falls, s.caught, s.moru, s.ear); while ((await g.state()).phase === 'down') await g.frame(); i = 0; continue; }
  const m = s.moru.at, e = s.ear.at; { let best = -1; PATH.forEach((q, k) => { if (Math.hypot(q[0]-m[0], q[1]-m[1]) < 3 && clear(m, q)) best = k; }); i = best >= 0 ? best : Math.min(i, PATH.length-1); }
  const t = PATH[i]; const de = Math.hypot(e[0] - m[0], e[1] - m[1]), dt = Math.hypot(e[0] - t[0], e[1] - t[1]);
  const safe = (s.ear.digging > 1.8 && dt > 1.3 && de > 1.5) || (dt > 2.4 && de > 2.6);
  const next = PATH[Math.min(i + 1, PATH.length - 1)]; const far = (q) => Math.hypot(q[0] - next[0], q[1] - next[1]) + Math.hypot(q[0] - t[0], q[1] - t[1]);
  if (!safe) { // 모루에게는 안 들리고 귀에게만 들리는 구석으로 꾀어낸 뒤, 땅을 파기 시작할 때까지 기다린다
    const c = [[3.7, -2.2], [3.8, -4.6], [3.8, -6.2], [-3.6, -6.3], [-3.7, -2.6], [-2.2, -7.8], [-3.7, -4.6]].map((q) => ({ q, e: Math.hypot(q[0] - e[0], q[1] - e[1]), m: Math.hypot(q[0] - m[0], q[1] - m[1]) })).filter((c) => c.e < 5.5 && c.m > 3.6).sort((a, b) => far(b.q) - far(a.q))[0];
    if (c && !s.ear.digging) { note('유인', c.q, '귀', e, '모루', m); await g.go(.3, { look: [c.q[0] * .7, -.4, c.q[1]] }); await toss(c.q[0], c.q[1], .8); }
    for (let k = 0; k < FPS * 7; k++) { await g.frame(); if (k % 4) continue; s = await g.state(); if (s.ear.digging || s.phase !== 'playing') break; } if (s.ear.digging && s.ear.digging < 2) await g.go(s.ear.digging); else await g.go(.2); continue; }
  await g.go(.35, { look: view(t) }); s = await toss(t[0], t[1]);
  for (let k = 0; k < FPS * 4.5; k++) { await g.frame(); if (k % 4) continue; s = await g.state(); if (!s.moru.goal || s.phase !== 'playing') break; if (s.ear.goal && s.ear.alert > .5 && Math.hypot(s.ear.at[0] - s.moru.at[0], s.ear.at[1] - s.moru.at[1]) < 2.9) break; }
}
note('끝', s.phase, { sounds: s.sounds, falls: s.falls, caught: s.caught }); await g.go(5, { look: [.6, .1, -5] }); console.log(g.errors, g.n); await g.close(); process.exit(s.phase === 'won' ? 0 : 1);
