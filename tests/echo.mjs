// 메아리 골짜기 규칙 검사. 개발 서버(npm run dev)를 켠 뒤: node tests/echo.mjs
import { open, FPS } from './play-lib.mjs';
const g = await open('echo', { fovy: 78 }); let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, typeof x === 'string' ? x : JSON.stringify(x)); };
const until = async (f, sec) => { let s; for (let i = 0; i < sec * FPS; i++) { await g.frame(); s = await g.state(); if (f(s)) break; } return s; };
let s = await g.state(); ok('처음에는 안내판, 소리 0', s.phase === 'ready' && s.sounds === 0);
await g.go(2); s = await g.state(); ok('아무것도 안 하면 괴물도 시작하지 않는다', s.phase === 'ready' && s.caught === 0);
// 가까운 구멍은 보고 돌아간다
await g.call('noiseAt', -1.1, -4.5, .8); await g.go(.8); s = await until((q) => !q.moru.goal && q.sounds || q.phase === 'down', 9); ok('가까운 구멍은 돌아간다', s.phase === 'playing' && s.falls === 0, s.moru);
await g.call('restart'); await g.frame(); await g.call('noiseAt', 2.1, -2.35, 1); s = await g.state();
// 멀리 걷게 하면 그 사이 잊고 빠진다: 시작점에서 구멍(0.3,-3.5) 너머로
await g.call('restart'); await g.frame(); await g.call('noiseAt', 1.1, -4.0, 1); s = await until((q) => q.phase === 'down' || (q.moru.at[0] > .9), 9); ok('먼 구멍은 잊고 빠진다', s.falls === 1 && s.phase === 'down', s.moru);
s = await until((q) => q.phase === 'playing', 4); ok('처음 자리에서 다시', s.moru.at[0] === -2.3 && s.phase === 'playing', s.moru);
// 모루는 가까운 소리만, 괴물은 먼 소리도
await g.call('restart'); await g.frame(); await g.call('noiseAt', 3.5, -5.8, .7); s = await until((q) => q.ear.alert > 0, 3); await g.go(1.5); s = await g.state(); ok('먼 소리는 괴물만 듣는다', !s.moru.goal && s.ear.alert > 0, [s.moru, s.ear]);
s = await until((q) => q.ear.digging, 8); ok('도착하면 땅을 판다', s.ear.digging > 0, s.ear); await g.call('noiseAt', 1.5, -4.2, .5); await g.go(1); s = await g.state(); ok('파는 동안은 못 듣는다', s.ear.digging > 0, s.ear);
// 잡히기
await g.call('restart'); await g.frame(); for (let i = 0; i < 9; i++) { s = await g.state(); if (s.caught) break; await g.call('noiseAt', -.6, -2.6, .7); await until((q) => q.caught, 1.5); } s = await g.state(); ok('가까이 오면 잡힌다', s.caught === 1, [s.moru, s.ear]);
await until((q) => q.phase === 'playing', 4);
// 다시 버튼을 손으로 누른다
await g.go(.5, { look: [-.4, .8, -.4], L: [-.4, .95, -.34] }); await g.go(.4, { L: [-.4, .8, -.34] }); await g.go(.4, { L: [-.4, 1, -.3] }); s = await g.state(); ok('다시 버튼(왼손 근접)', s.phase === 'ready' && s.caught === 0, { p: s.phase, c: s.caught });
// 구멍에 들어간 돌은 소리가 없다
const p = s.pebbles[0]; await g.grab(p.at); await g.throwTo([.3, -.9, -3.5], .9); g.R.grip = 0; await g.go(1.6, { rest: true }); s = await g.state(); ok('구멍에 던진 돌은 조용하다', s.sounds === 0, { sounds: s.sounds, last: s.lastSound });
console.log(g.errors, bad ? `실패 ${bad}` : '모두 통과'); await g.close(); process.exit(bad || g.errors.length ? 1 : 0);
