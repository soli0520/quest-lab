/**
 * 메아리 골짜기: 소리를 내야 세상이 보이는 길 안내 게임.
 * 규칙은 하나다. 소리의 파동이 닿은 곳이 보이고, 파동에 닿은 것은 그 소리를 듣는다.
 * 플레이어는 절벽 위 제자리에 서서 돌을 던지거나 손뼉을 쳐서, 어둠 속의 모루를 종이 있는 문까지 이끈다.
 */
import {
  BackSide, BoxGeometry, CapsuleGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Group, LocomotionSystem,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PhysicsBody, PhysicsShape, PhysicsState, PlaneGeometry, PointLight,
  RingGeometry, SlideSystem, SphereGeometry, TeleportSystem, TorusGeometry, TurnSystem, Vector3, createSystem,
  type Object3D, type World,
} from '@iwsdk/core';
import { Character } from '../agent/character.js';
import { createSheet, font, paintCentered } from '../agent/text.js';
import { pressable } from '../blocks/held/held.js';
import { playSample } from '../blocks/kit/audio.js';
import { exposeDebug } from '../blocks/kit/debug.js';
import { HandTeleportSystem } from '../blocks/kit/hand-teleport.js';
import { Things, type Thing } from '../wish/things.js';
import { BOUNDS, EAR_START, GATE, GROUND, PATROL, PILLARS, PITS, START } from './level.js';
import { EchoGame } from './state.js';
import { SPEED, Waves } from './waves.js';

/**
 * hears: 파동 반경 가운데 이 비율 안에 있을 때만 알아듣는다.
 * 모루는 가까운 소리만 듣고 귀가 큰 괴물은 끝까지 듣는다. 그래서 먼 구석에 던진 돌은 괴물만 꾀어낸다.
 */
const MORU = { scale: 0.42, speed: 0.72, r: 0.15, hears: 0.6 };
const EAR = { speed: 0.42, r: 0.26, reach: 0.56, hears: 1, dig: 5 };
const TRAY = new Vector3(0.36, 0.84, -0.34);
const SLOTS = [[-0.08, -0.06], [0.08, -0.06], [-0.08, 0.07], [0.08, 0.07]];
const PEBBLE = 0.066;

class EchoSystem extends createSystem({ games: { required: [EchoGame] } }) {
  onFrame: (delta: number) => void = () => {};
  update(delta: number): void {
    this.onFrame(Math.min(delta, 0.1));
  }
}
const sound = (name: string, volume: number, at?: Vector3) => playSample(`${import.meta.env.BASE_URL}audio/echo/${name}.wav`, volume, at);

export interface EchoControls {
  /** 허용된 마이크를 넘기면 목소리로도 세상을 비출 수 있다. */
  useMic(stream: MediaStream): void;
}

export function setupEchoGame(world: World): EchoControls {
  for (const S of [TeleportSystem, SlideSystem, TurnSystem, HandTeleportSystem, LocomotionSystem]) {
    world.getSystem(S as typeof TeleportSystem)?.stop();
  }
  const waves = new Waves();
  waves.setPits(PITS);
  const things = new Things(world);
  const add = <T extends Object3D>(o: T): T => {
    world.createTransformEntity(o);
    return o;
  };
  const collider = (o: Object3D, shape: 'Box' | 'Cylinder', dims: [number, number, number]) => {
    const e = world.createTransformEntity(o);
    e.addComponent(PhysicsShape, { shape, dimensions: dims, friction: 0.6, restitution: 0.35 });
    e.addComponent(PhysicsBody, { state: PhysicsState.Static });
  };

  // ------------------------------------------------------------ 어둠과 골짜기
  const night = new Mesh(new SphereGeometry(40, 24, 16), new MeshBasicMaterial({ color: '#000000', side: BackSide, depthWrite: false }));
  night.renderOrder = -10;
  add(night);
  world.scene.environmentIntensity = 0.04;
  const stone = waves.material('#5f86a8');
  const w = BOUNDS.maxX - BOUNDS.minX + 1;
  const d = BOUNDS.maxZ - BOUNDS.minZ + 1;
  const cz = (BOUNDS.maxZ + BOUNDS.minZ) / 2;
  const floor = new Mesh(new PlaneGeometry(w, d), waves.material('#4f7594', { floor: true, grid: 3 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, GROUND, cz);
  add(floor);
  const slab = new Group();
  slab.position.set(0, GROUND - 0.1, cz);
  collider(slab, 'Box', [w, 0.2, d]);
  for (const [x, z, sx, sz] of [[-w / 2, cz, 0.3, d], [w / 2, cz, 0.3, d], [0, cz - d / 2, w, 0.3]]) {
    const wall = new Mesh(new BoxGeometry(sx, 3.6, sz), stone);
    wall.position.set(x, GROUND + 1.8, z);
    collider(wall, 'Box', [sx, 3.6, sz]);
  }
  const danger = waves.material('#ff5a36', { grid: 5 });
  for (const p of PITS) {
    const hole = new Mesh(new CylinderGeometry(p.r, p.r * 0.8, 1.6, 32, 1, true), danger);
    hole.position.set(p.x, GROUND - 0.8, p.z);
    add(hole);
  }
  for (const p of PILLARS) {
    const pillar = new Mesh(new CylinderGeometry(p.r * 0.86, p.r, p.h, 20), stone);
    pillar.position.set(p.x, GROUND + p.h / 2, p.z);
    collider(pillar, 'Cylinder', [p.r, p.h, 0]);
  }
  // 손과 쥔 것이 어둠에 묻히지 않게 하는 약한 불빛. 골짜기까지는 닿지 않는다.
  const near = new PointLight('#bfe2ff', 0.5, 1.3);
  near.position.set(0, 1.5, -0.1);
  world.scene.add(near);
  // 발밑은 늘 희미하게 보여서, 깜깜해도 몸의 기준을 잃지 않는다.
  const ledgeMat = waves.material('#7f9bb5', { base: 0.16, grid: 5 });
  const ledge = new Mesh(new CylinderGeometry(0.85, 1.0, -GROUND, 40), ledgeMat);
  ledge.position.set(0, GROUND / 2, 0);
  add(ledge);
  const horizon = new Mesh(new RingGeometry(0.8, 0.815, 64), new MeshBasicMaterial({ color: '#3d566b' }));
  horizon.rotation.x = -Math.PI / 2;
  horizon.position.y = 0.004;
  add(horizon);

  // ------------------------------------------------------------ 문과 종
  const gate = new Group();
  const gold = waves.material('#ffd27a', { base: 0.1 });
  const arch = new Mesh(new TorusGeometry(0.62, 0.07, 12, 40, Math.PI), gold);
  arch.position.y = 1.0;
  for (const s of [-1, 1]) {
    const post = new Mesh(new CylinderGeometry(0.07, 0.085, 1.0, 16), gold);
    post.position.set(s * 0.62, 0.5, 0);
    gate.add(post);
  }
  const bell = new Group();
  const cup = new Mesh(new ConeGeometry(0.15, 0.24, 24, 1, true), gold);
  const clapper = new Mesh(new SphereGeometry(0.04, 12, 10), gold);
  cup.position.y = -0.16;
  clapper.position.y = -0.3;
  bell.add(cup, clapper);
  bell.position.y = 1.58;
  gate.add(arch, bell);
  gate.position.set(GATE.x, GROUND, GATE.z);
  gate.rotation.y = -0.25;
  add(gate);

  // ------------------------------------------------------------ 모루
  const moru = new Character();
  moru.root.scale.setScalar(MORU.scale);
  const gameEntity = world.createTransformEntity(moru.root);
  gameEntity.addComponent(EchoGame);
  const lamp = new PointLight('#cfeaff', 0, 1.6);
  world.scene.add(lamp);
  const m = {
    at: new Vector3(START.x, 0, START.z), goal: null as Vector3 | null, heard: -99, wait: 0, step: 0, fall: 0, yaw: 0, stuck: 0,
    known: null as (typeof PITS)[number] | null, // 이번 걸음에서 알아본 구멍은 도는 동안 잊지 않는다
  };
  const placeMoru = () => moru.root.position.set(m.at.x, GROUND - 0.42 * MORU.scale + 0.05 - m.fall * 1.5, m.at.z);

  const bubble = createSheet(0.9, 0.24, 'moru-says', 90);
  bubble.mesh.visible = false;
  world.scene.add(bubble.mesh);
  let bubbleTime = 0;
  const say = (text: string, seconds = 1.8) => {
    paintCentered(bubble, text, Math.round(bubble.h * 0.46), '#dff6ff', '#0d2433', 30);
    bubble.mesh.visible = true;
    bubbleTime = seconds;
  };

  // ------------------------------------------------------------ 괴물 "귀": 눈이 없고, 커다란 귀로 소리만 듣는다
  const ear = new Group();
  const hide = waves.material('#b58cff', { grid: 9 });
  const body = new Mesh(new CapsuleGeometry(0.2, 0.34, 10, 24), hide);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.46, -0.05);
  const skull = new Mesh(new SphereGeometry(0.17, 24, 18), hide);
  skull.position.set(0, 0.66, 0.25);
  ear.add(body, skull);
  const flaps = [-1, 1].map((s) => {
    const flap = new Mesh(new ConeGeometry(0.17, 0.5, 24, 1, true), hide);
    flap.position.set(s * 0.2, 0.95, 0.2);
    flap.rotation.set(Math.PI - 0.5, 0, s * 0.45);
    ear.add(flap);
    return flap;
  });
  const legs = [[-0.13, 0.14], [0.13, 0.14], [-0.13, -0.2], [0.13, -0.2]].map(([x, z]) => {
    const leg = new Mesh(new CapsuleGeometry(0.04, 0.26, 4, 10), hide);
    leg.position.set(x, 0.17, z);
    ear.add(leg);
    return leg;
  });
  add(ear);
  const e = { at: new Vector3(EAR_START.x, 0, EAR_START.z), goal: null as Vector3 | null, heard: -99, sniff: 0, step: 0, yaw: 0, alert: 0, stop: 0, stuck: 0, stuckAt: 99 };

  // ------------------------------------------------------------ 돌멩이
  const stand = new Mesh(new CylinderGeometry(0.05, 0.08, TRAY.y - 0.02, 20), ledgeMat);
  stand.position.set(TRAY.x, (TRAY.y - 0.02) / 2, TRAY.z);
  add(stand);
  const tray = new Mesh(new BoxGeometry(0.34, 0.03, 0.32), ledgeMat);
  tray.position.set(TRAY.x, TRAY.y - 0.015, TRAY.z);
  collider(tray, 'Box', [0.34, 0.03, 0.32]);
  interface Pebble { thing: Thing; home: Vector3; v: Vector3; last: Vector3; state: 'home' | 'held' | 'flying'; since: number; hits: number; quiet: number }
  const pebbleMat = new MeshStandardMaterial({ color: '#9fdcff', emissive: '#4fb4e8', emissiveIntensity: 0.55, roughness: 0.6, flatShading: true });
  const pebbles: Pebble[] = SLOTS.map(([x, z], i) => {
    const mesh = new Mesh(new DodecahedronGeometry(PEBBLE / 2, 0), pebbleMat);
    const home = new Vector3(TRAY.x + x, TRAY.y + PEBBLE / 2 + 0.003, TRAY.z + z);
    mesh.position.copy(home);
    const thing = things.add(`pebble-${i + 1}`, '돌멩이', mesh, new Vector3(PEBBLE, PEBBLE, PEBBLE), 'dynamic', [], true);
    return { thing, home, v: new Vector3(), last: home.clone(), state: 'home', since: 0, hits: 0, quiet: 0 };
  });

  // ------------------------------------------------------------ 상태와 안내판
  let phase: 'ready' | 'playing' | 'down' | 'won' = 'ready';
  let sounds = 0;
  let falls = 0;
  let caught = 0;
  let downTime = 0;
  let lastSound: number[] = [];
  const sync = () => {
    gameEntity.setValue(EchoGame, 'phase', phase);
    gameEntity.setValue(EchoGame, 'sounds', sounds);
    gameEntity.setValue(EchoGame, 'falls', falls);
    gameEntity.setValue(EchoGame, 'caught', caught);
  };
  const board = createSheet(0.92, 0.56, 'echo-board');
  board.mesh.position.set(-0.62, 1.42, -1.35);
  board.mesh.rotation.y = 0.4;
  add(board.mesh);
  const drawBoard = (title: string, lines: string[]) => {
    board.mesh.visible = true;
    board.paint('#0c151d', (ctx, width) => {
      ctx.fillStyle = '#8fd8ff';
      ctx.font = font(74);
      ctx.fillText(title, 60, 96);
      ctx.fillStyle = '#c9d8e3';
      ctx.font = font(45, 500);
      lines.forEach((l, i) => ctx.fillText(l, 60, 208 + i * 84, width - 110));
    });
  };
  const intro = () => drawBoard('메아리 골짜기', [
    '소리가 닿은 곳만 보입니다', '돌을 집어 던지거나 손뼉을 치세요', '모루는 가까운 소리를 따라 걸어요', '금빛 종이 있는 문까지 이끌어 주세요', '귀가 큰 무언가는 더 멀리서도 듣습니다',
  ]);

  const reset = () => {
    m.at.set(START.x, 0, START.z);
    m.goal = null;
    m.fall = m.wait = 0;
    m.yaw = 0.6;
    e.at.set(EAR_START.x, 0, EAR_START.z);
    e.goal = null;
    e.sniff = e.alert = e.stop = 0;
    m.heard = e.heard = waves.time;
    moru.setPhase('idle');
    placeMoru();
  };
  const restart = () => {
    sounds = falls = caught = 0;
    waves.clear();
    waves.dawn = 0;
    phase = 'ready';
    reset();
    intro();
    sync();
  };

  // ------------------------------------------------------------ 소리 내기
  /** strength 0(살짝)~1(크게). 클수록 멀리 보이고, 멀리까지 들린다. */
  const noise = (at: Vector3, strength: number, name: string, heard = true) => {
    if (phase === 'won') return;
    if (phase === 'ready') {
      phase = 'playing';
      board.mesh.visible = false;
    }
    if (heard) {
      sounds++;
      lastSound = [+at.x.toFixed(2), +at.z.toFixed(2), +strength.toFixed(2)];
    }
    waves.emit(at, 1.7 + 5.3 * strength, 0.6 + 0.55 * strength, 'player', heard);
    sound(name, 0.35 + 0.65 * strength, at);
    sync();
  };

  const tmp = new Vector3();
  const inPit = (x: number, z: number, margin = 1) => PITS.find((p) => Math.hypot(p.x - x, p.z - z) < p.r * margin);
  const sendHome = (p: Pebble) => {
    things.moveTo(p.thing, p.home);
    p.state = 'home';
    p.hits = 0;
    p.last.copy(p.home);
    p.v.set(0, 0, 0);
  };
  const stepPebble = (p: Pebble, delta: number) => {
    const at = p.thing.object.position;
    p.quiet -= delta;
    if (p.thing.held) {
      p.state = 'held';
      p.hits = 0;
      p.since = 0;
      p.last.copy(at);
      p.v.set(0, 0, 0);
      return;
    }
    tmp.subVectors(at, p.last).divideScalar(delta);
    const jump = Math.hypot(tmp.x - p.v.x, tmp.y - p.v.y + 9.81 * delta, tmp.z - p.v.z);
    const before = p.v.length();
    p.v.copy(tmp);
    p.last.copy(at);
    if (p.state === 'held') {
      p.state = 'flying';
      return;
    }
    if (p.state === 'home') {
      if (at.distanceTo(p.home) > 0.25) p.state = 'flying';
      else return;
    }
    p.since += delta;
    if (at.y < GROUND + 0.12 && inPit(at.x, at.z)) {
      // 구멍에 빠진 돌은 아무 소리도 내지 않는다. 그 침묵이 힌트다.
      sendHome(p);
      return;
    }
    // 손을 막 떠난 순간의 속도 변화는 부딪힌 것이 아니다.
    if (p.since > 0.12 && jump > 1.0 && before > 0.9 && p.quiet <= 0 && p.hits < 3) {
      p.hits++;
      p.quiet = 0.18;
      noise(at, Math.min(1, Math.max(0.1, (before - 2) / 12)) * (p.hits > 1 ? 0.45 : 1), 'pebble', p.hits === 1); // 튕긴 소리는 비추기만 한다
    }
    if (p.since > (p.hits ? 2.2 : 5) || at.y < GROUND - 1) sendHome(p);
  };

  // ------------------------------------------------------------ 걷기
  const push = (at: Vector3, r: number, circles: readonly { x: number; z: number; r: number }[]) => {
    for (const c of circles) {
      const dx = at.x - c.x;
      const dz = at.z - c.z;
      const n = Math.hypot(dx, dz) || 1e-4;
      if (n < c.r + r) {
        at.x = c.x + (dx / n) * (c.r + r);
        at.z = c.z + (dz / n) * (c.r + r);
      }
    }
    at.x = Math.min(BOUNDS.maxX - r, Math.max(BOUNDS.minX + r, at.x));
    at.z = Math.min(BOUNDS.maxZ - r, Math.max(BOUNDS.minZ + r, at.z));
  };
  /** 마지막으로 들은 소리를 찾는다. 파동이 실제로 도착해야 들린다. */
  const listenFor = (who: { at: Vector3; heard: number }, height: number, share = 1): Vector3 | null => {
    let found: Vector3 | null = null;
    tmp.set(who.at.x, GROUND + height, who.at.z);
    for (const wave of waves.list) {
      if (!wave.heard || wave.born <= who.heard) continue;
      const dist = wave.at.distanceTo(tmp);
      if (dist > wave.radius * share || waves.time - wave.born < dist / SPEED) continue;
      who.heard = wave.born;
      found = wave.at;
    }
    return found;
  };
  const turn = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
  const edge = new Vector3();

  const down = (line: string, seconds: number) => {
    phase = 'down';
    downTime = seconds;
    m.goal = null;
    say(line, seconds);
    sync();
  };
  const win = () => {
    phase = 'won';
    moru.setPhase('presenting');
    sound('bell', 0.9, gate.position);
    drawBoard('도착!', [`소리 ${sounds}번으로 길을 찾았어요`, `떨어짐 ${falls}번 · 붙잡힘 ${caught}번`, '', '이제 골짜기 전체가 보입니다', '초록 버튼을 누르면 다시 시작해요']);
    say('고마워요!', 4);
    sync();
  };

  const stepMoru = (delta: number, time: number) => {
    const heard = phase === 'playing' ? listenFor(m, 0.4, MORU.hears) : null;
    if (heard) {
      m.goal = new Vector3(heard.x, 0, heard.z);
      m.wait = 0.45;
      m.known = null;
      m.stuck = 0;
      moru.setPhase('listening');
      sound('chirp', 0.5, moru.root.position);
    }
    if (phase === 'down') {
      if (m.fall > 0) m.fall = Math.min(1.4, m.fall + delta * 1.6);
      downTime -= delta;
      if (downTime <= 0) {
        phase = 'playing';
        reset();
        sync();
      }
    } else if (phase === 'playing' && m.goal) {
      m.wait -= delta;
      const dx = m.goal.x - m.at.x;
      const dz = m.goal.z - m.at.z;
      const n = Math.hypot(dx, dz);
      m.yaw = turn(m.yaw, Math.atan2(dx, dz), 1 - Math.exp(-8 * delta));
      if (m.wait <= 0) {
        if (moru.phase === 'listening') moru.setPhase('idle');
        // 아직 빛이 남아 있는 구멍은 보고 돌아간다. 안 보이는 구멍에는 그대로 빠진다.
        const hole = inPit(m.at.x + (dx / n) * 0.3, m.at.z + (dz / n) * 0.3, 1.15);
        const sees = !!hole && (m.known === hole || waves.remembers(edge.set(m.at.x + (dx / n) * 0.3, GROUND, m.at.z + (dz / n) * 0.3)));
        if (sees) m.known = hole!;
        if (n < 0.3) m.goal = null;
        else {
          const x = m.at.x;
          const z = m.at.z;
          const pace = MORU.speed * delta;
          m.at.x += (dx / n) * pace;
          m.at.z += (dz / n) * pace;
          push(m.at, MORU.r, PILLARS);
          if (hole && sees) {
            push(m.at, 0.12, PITS);
            // 구멍 가장자리를 따라, 목표에 가까워지는 쪽으로 돈다.
            const ox = m.at.x - hole.x;
            const oz = m.at.z - hole.z;
            const o = Math.hypot(ox, oz) || 1;
            const side = (-oz * dx + ox * dz) >= 0 ? 1 : -1;
            m.at.x += (-oz / o) * side * pace * 0.9;
            m.at.z += (ox / o) * side * pace * 0.9;
            push(m.at, 0.12, PITS);
            if (!bubble.mesh.visible) say('구멍이 보여요', 1.2);
          }
          m.stuck = Math.hypot(m.at.x - x, m.at.z - z) < pace * 0.3 ? m.stuck + delta : 0;
          if (m.stuck > 0.7) {
            m.goal = null;
            moru.setPhase('confused');
            say('막혔어요…');
          }
          m.step += delta;
          if (m.step > 0.42) {
            m.step = 0;
            waves.emit(tmp.set(m.at.x, GROUND + 0.05, m.at.z), 0.55, 0.5, 'moru', false);
            sound('step', 0.35, moru.root.position);
          }
          if (inPit(m.at.x, m.at.z, 0.92)) {
            falls++;
            m.fall = 0.01;
            sound('fall', 0.7, moru.root.position);
            down('으아앗!', 1.9);
          }
        }
      }
      if (Math.hypot(m.at.x - GATE.x, m.at.z - GATE.z) < 0.55) win();
    }
    placeMoru();
    moru.root.position.y += m.goal && m.wait <= 0 ? Math.abs(Math.sin(time * 9)) * 0.03 : 0;
    moru.root.rotation.y = m.yaw;
    lamp.position.set(m.at.x, GROUND + 0.9 - m.fall, m.at.z + 0.5);
    lamp.intensity = waves.glowAt(tmp.set(m.at.x, GROUND + 0.4, m.at.z)) * 2.2;
  };

  const stepEar = (delta: number, time: number) => {
    if (phase === 'playing') {
      // 소리 난 자리에 도착해 땅을 파헤치는 동안에는 정신이 팔려 다른 소리를 못 듣는다. 그때가 움직일 기회다.
      const busy = !e.goal && e.sniff > 0;
      const heard = listenFor(e, 0.7, EAR.hears);
      if (heard && !busy) {
        e.goal = new Vector3(heard.x, 0, heard.z);
        e.stuck = 0;
        e.stuckAt = 99;
        e.sniff = EAR.dig;
        e.alert = 1;
        sound('growl', 0.55, ear.position);
      }
      if (!e.goal && e.sniff <= 0) {
        e.stop = (e.stop + 1) % PATROL.length;
        e.goal = new Vector3(PATROL[e.stop].x, 0, PATROL[e.stop].z);
        e.stuck = 0;
        e.stuckAt = 99;
      }
      if (e.goal) {
        const dx = e.goal.x - e.at.x;
        const dz = e.goal.z - e.at.z;
        const n = Math.hypot(dx, dz);
        if (n < 0.25) e.goal = null;
        else {
          const speed = EAR.speed * (e.alert > 0.05 ? 1 : 0.5);
          e.yaw = turn(e.yaw, Math.atan2(dx, dz), 1 - Math.exp(-4 * delta));
          const x = e.at.x;
          const z = e.at.z;
          e.at.x += (dx / n) * speed * delta;
          e.at.z += (dz / n) * speed * delta;
          push(e.at, EAR.r, PILLARS);
          push(e.at, EAR.r * 0.5, PITS);
          // 구멍이나 기둥에 막히면 옆으로 미끄러지고, 그래도 안 되면 포기한다.
          if (Math.hypot(e.at.x - x, e.at.z - z) < speed * delta * 0.35) {
            e.at.x += (-dz / n) * speed * delta * 0.9;
            e.at.z += (dx / n) * speed * delta * 0.9;
            push(e.at, EAR.r, PILLARS);
            push(e.at, EAR.r * 0.5, PITS);
          }
          e.stuck += delta;
          if (n < e.stuckAt - 0.05) {
            e.stuckAt = n;
            e.stuck = 0;
          }
          if (e.stuck > 1.6) {
            e.goal = null;
            e.sniff = Math.min(e.sniff, 0.8);
          }
          e.step += delta * (speed / EAR.speed);
          if (e.step > 0.75) {
            e.step = 0;
            waves.emit(tmp.set(e.at.x, GROUND + 0.05, e.at.z), 0.85, 0.75, 'ear', false);
            sound('step', 0.7, ear.position);
          }
        }
      } else {
        e.sniff -= delta;
        e.alert = Math.max(0, e.alert - delta * 0.5);
        e.step += delta;
        if (e.step > 0.6) {
          e.step = 0;
          waves.emit(tmp.set(e.at.x, GROUND + 0.05, e.at.z), 0.7, 0.6, 'ear', false);
          sound('step', 0.4, ear.position);
        }
      }
      if (m.fall === 0 && Math.hypot(e.at.x - m.at.x, e.at.z - m.at.z) < EAR.reach) {
        caught++;
        sound('growl', 0.9, ear.position);
        waves.emit(tmp.set(e.at.x, GROUND + 0.5, e.at.z), 2.2, 0.9, 'ear', false);
        moru.setPhase('confused');
        down('잡혔다…!', 2.4);
      }
    }
    ear.position.set(e.at.x, GROUND + Math.sin(time * 2) * 0.01, e.at.z);
    const moving = !!e.goal;
    ear.rotation.set(moving || phase !== 'playing' ? 0 : 0.3 + Math.sin(time * 11) * 0.08, e.yaw, 0, 'YXZ');
    flaps.forEach((f, i) => { f.rotation.z = (i ? 1 : -1) * (0.45 + Math.sin(time * (moving ? 9 : 2.5) + i) * (moving ? 0.12 : 0.05)); });
    legs.forEach((l, i) => { l.rotation.x = moving ? Math.sin(time * 7 + (i % 3 ? Math.PI : 0)) * 0.45 : 0; });
  };

  // ------------------------------------------------------------ 손뼉과 목소리
  const hands = [new Vector3(), new Vector3()];
  let gap = 1;
  let closing = 0;
  let clapRest = 0;
  const head = new Vector3();
  const stepClap = (delta: number) => {
    clapRest -= delta;
    if (!world.session) return;
    world.player.gripSpaces.left.getWorldPosition(hands[0]);
    world.player.gripSpaces.right.getWorldPosition(hands[1]);
    const now = hands[0].distanceTo(hands[1]);
    closing = Math.max((gap - now) / delta, closing * Math.exp(-delta * 9));
    gap = now;
    if (now < 0.17 && closing > 0.9 && closing < 12 && clapRest <= 0 && !pebbles.some((p) => p.thing.held)) {
      clapRest = 0.6;
      const strength = Math.min(1, 0.35 + closing / 6);
      closing = 0;
      noise(tmp.addVectors(hands[0], hands[1]).multiplyScalar(0.5).clone(), strength, 'clap');
    }
  };
  let analyser: AnalyserNode | null = null;
  let samples = new Float32Array(0);
  let loud = 0;
  let voiceRest = 0;
  const stepVoice = (delta: number) => {
    voiceRest -= delta;
    if (!analyser || !world.session) return;
    analyser.getFloatTimeDomainData(samples as Float32Array<ArrayBuffer>);
    let sum = 0;
    for (const s of samples) sum += s * s;
    const level = Math.sqrt(sum / samples.length);
    loud = level > 0.09 ? loud + delta : 0;
    if (loud > 0.07 && voiceRest <= 0) {
      voiceRest = 1;
      noise(head.clone().add(tmp.set(0, -0.1, -0.1)), Math.min(1, level * 2.6), 'step');
    }
  };

  // ------------------------------------------------------------ 다시 시작 버튼
  const again = new Group();
  const cap = new Mesh(new CylinderGeometry(0.035, 0.04, 0.026, 28), new MeshBasicMaterial({ color: '#2f9e70' }));
  cap.position.y = 0.013;
  const rim = new Mesh(new CircleGeometry(0.055, 28), new MeshBasicMaterial({ color: '#16392c' }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.002;
  const label = createSheet(0.11, 0.042, 'again-label', 14);
  paintCentered(label, '다시', 34, '#16392c', '#bff3dc', 4);
  label.mesh.position.set(0, 0.01, 0.075);
  label.mesh.rotation.x = -0.9;
  again.add(cap, rim, label.mesh);
  const post = new Mesh(new CylinderGeometry(0.03, 0.06, 0.8, 16), ledgeMat);
  post.position.set(-0.4, 0.4, -0.34);
  const plate = new Mesh(new BoxGeometry(0.17, 0.02, 0.22), ledgeMat);
  plate.position.set(-0.4, 0.8, -0.32);
  add(post);
  add(plate);
  again.position.set(-0.4, 0.811, -0.34);
  add(again);
  pressable(world, again, { name: 'again', onPress: restart });

  // ------------------------------------------------------------ 매 프레임
  let bellTime = 1.5;
  let time = 0;
  world.registerSystem(EchoSystem);
  world.getSystem(EchoSystem)!.onFrame = (delta) => {
    if (delta <= 0) return;
    time += delta;
    waves.update(delta);
    world.camera.getWorldPosition(head);
    things.update(delta);
    for (const p of pebbles) stepPebble(p, delta);
    stepClap(delta);
    stepVoice(delta);
    stepMoru(delta, time);
    stepEar(delta, time);
    moru.update(delta, head);

    bellTime -= delta;
    bell.rotation.z = Math.sin(time * 5) * 0.25 * Math.max(0, bellTime - 3.5);
    if (bellTime <= 0) {
      bellTime = 5;
      waves.emit(tmp.set(GATE.x, GROUND + 1.3, GATE.z), 1.9, 0.7, 'bell', false);
      sound('bell', 0.3, gate.position);
    }
    if (phase === 'won') waves.dawn = Math.min(1, waves.dawn + delta / 2.5);

    bubbleTime -= delta;
    if (bubbleTime <= 0) bubble.mesh.visible = false;
    else {
      // 멀어도 읽히도록 거리에 맞춰 키운다.
      bubble.mesh.position.set(m.at.x, GROUND + 1.05 + (m.fall ? 0.2 : 0), m.at.z);
      bubble.mesh.lookAt(head);
      bubble.mesh.scale.setScalar(Math.max(0.5, bubble.mesh.position.distanceTo(head) * 0.2));
    }
  };
  restart();

  exposeDebug('echo', {
    /** 검사용: 골짜기의 한 점에서 소리를 낸다. */
    noiseAt: (x: number, z: number, strength: number) => noise(new Vector3(x, GROUND + 0.05, z), strength, 'pebble'),
    restart,
    state: () => ({
      phase, sounds, falls, caught, lastSound, dawn: waves.dawn, mic: !!analyser,
      moru: { at: [m.at.x, m.at.z].map((v) => +v.toFixed(2)), mood: moru.phase, goal: m.goal ? [+m.goal.x.toFixed(2), +m.goal.z.toFixed(2)] : null },
      ear: { at: [e.at.x, e.at.z].map((v) => +v.toFixed(2)), goal: e.goal ? [+e.goal.x.toFixed(2), +e.goal.z.toFixed(2)] : null, alert: +e.alert.toFixed(2), digging: !e.goal && e.sniff > 0 ? +e.sniff.toFixed(1) : 0 },
      pebbles: pebbles.map((p) => ({ state: p.state, hits: p.hits, at: p.thing.object.position.toArray().map((v) => +v.toFixed(2)) })),
    }),
  });

  return {
    useMic(stream) {
      const c = new AudioContext();
      analyser = c.createAnalyser();
      analyser.fftSize = 1024;
      samples = new Float32Array(analyser.fftSize);
      c.createMediaStreamSource(stream).connect(analyser);
      void c.resume();
    },
  };
}
