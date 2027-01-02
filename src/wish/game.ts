/**
 * "말 그대로 소원": 모루에게 소원을 빌어 목표를 이루는 퍼즐.
 * AI는 물건과 규칙을 정하고, 물리와 승패는 게임이 계산한다. 플레이어는 제자리에서 손으로 해결한다.
 */
import {
  BackSide, BoxGeometry, CylinderGeometry, Group, Light, LocomotionSystem, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PhysicsState, PhysicsBody, PhysicsShape, Quaternion, RingGeometry, SlideSystem, SphereGeometry,
  TeleportSystem, TurnSystem, Vector3, createSystem, type Object3D, type World,
} from '@iwsdk/core';
import { BUILD_AT, Character } from '../agent/character.js';
import type { Phase } from '../agent/state.js';
import { createSheet, font, paintCentered, wrap, type Sheet } from '../agent/text.js';
import { hush, listen, speak } from '../agent/voice.js';
import { fx } from '../blocks/fx/fx.js';
import { pressable } from '../blocks/held/held.js';
import { exposeDebug } from '../blocks/kit/debug.js';
import { HandTeleportSystem } from '../blocks/kit/hand-teleport.js';
import { popIn, popOut, tween } from '../blocks/motion/motion.js';
import { sfx } from '../blocks/motion/music.js';
import { buildRoom } from '../blocks/room/room.js';
import { NO_USAGE, addUsage, formatKrw, formatUsd, modelLabel, totalTokens, type Usage } from './cost.js';
import { askMind, fetchStatus } from './mind.js';
import { BOARD_SIZE, CAKE_SIZE, CAT_SIZE, KEY_SIZE, makeBoard, makeCake, makeCat, makeKey, type Cat } from './models.js';
import { bannedWord, type AskReply, type Place, type Status, type WishResult } from './protocol.js';
import { DISTORTIONS, STAGES, STAGE_ORDER, type Distortion, type StageId } from './stages.js';
import { WishGame } from './state.js';
import { Things, assemble, type Thing } from './things.js';

const BENCH = { w: 1.5, d: 0.9, top: 0.78, z: -0.95 };
const SHELF = { x: 1.22, y: 2.6, z: -1.5 };
const MORU = new Vector3(0, 0, -1.65);
const CAT_AT = new Vector3(0.1, BENCH.top + CAT_SIZE.y / 2, -0.92);
const HITS = 6;
const SAVE_KEY = 'wish-usage-v1';

class WishSystem extends createSystem({ games: { required: [WishGame] } }) {
  onFrame: (delta: number) => void = () => {};
  update(delta: number): void {
    this.onFrame(delta);
  }
}
const std = (color: string, roughness = 0.7) => new MeshStandardMaterial({ color, roughness });
const FLAT = new Quaternion();

export interface WishControls {
  say(kind: 'wish' | 'question', text: string): void;
}

export function setupWishGame(world: World, onCost: (line: string) => void): WishControls {
  const room = buildRoom(world, { style: 'living', size: [9, 9], height: 3.6, centre: [0, -3], playerStart: [0, 0] });
  for (const S of [TeleportSystem, SlideSystem, TurnSystem, HandTeleportSystem, LocomotionSystem]) {
    world.getSystem(S as typeof TeleportSystem)?.stop();
  }
  const add = <T extends Object3D>(o: T): T => {
    world.createTransformEntity(o);
    return o;
  };
  const solid = (size: [number, number, number], at: [number, number, number], mesh: Object3D = new Group()) => {
    mesh.position.set(...at);
    const e = world.createTransformEntity(mesh);
    e.addComponent(PhysicsShape, { shape: 'Box', dimensions: size, friction: 0.7 });
    e.addComponent(PhysicsBody, { state: PhysicsState.Static });
    return mesh;
  };
  solid([12, 0.2, 12], [0, -0.1, -3]); // 바닥
  solid([12, 0.2, 12], [0, 3.6, -3]); // 천장
  const slab = new Mesh(new BoxGeometry(BENCH.w, 0.05, BENCH.d), std('#b98250'));
  solid([BENCH.w, 0.05, BENCH.d], [0, BENCH.top - 0.025, BENCH.z], slab);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const leg = new Mesh(new BoxGeometry(0.07, BENCH.top - 0.05, 0.07), std('#7d5330'));
    leg.position.set(x * (BENCH.w / 2 - 0.07), (BENCH.top - 0.05) / 2, BENCH.z + z * (BENCH.d / 2 - 0.07));
    add(leg);
  }

  // ------------------------------------------------------------ 상태
  const things = new Things(world);
  const npc = new Character();
  npc.root.position.copy(MORU);
  const gameEntity = world.createTransformEntity(npc.root);
  gameEntity.addComponent(WishGame);
  let status: Status = { live: false, model: '', krwPerUsd: 1340, budgetUsd: 0, spentUsd: 0 };
  let stageId: StageId = 'cake';
  let distortion: Distortion = STAGES.cake.distortion;
  let wishesLeft = 3;
  let phase: 'ready' | 'listening' | 'confirm' | 'busy' | 'won' | 'lost' = 'ready';
  let pending: { kind: 'wish' | 'question'; text: string } | null = null;
  let history: { wish: string; rule: string; title: string }[] = [];
  let light: WishResult['light'] = 'normal';
  let made = 0;
  let generation = 0; // 스테이지를 다시 시작하면 늘어나, 진행 중이던 연출을 멈춘다
  const stage = () => STAGES[stageId];

  let last: Usage = NO_USAGE;
  let lastUsd = 0;
  let session: Usage = NO_USAGE;
  let sessionUsd = 0;
  let calls = 0;
  const saved = (() => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '') as { tokens: number; usd: number };
      return { tokens: Number(s.tokens) || 0, usd: Number(s.usd) || 0 };
    } catch {
      return { tokens: 0, usd: 0 };
    }
  })();

  // ------------------------------------------------------------ 글자판
  const sheet = (w: number, h: number, name: string, at: [number, number, number], turn: [number, number]) => {
    const s = createSheet(w, h, name);
    s.mesh.position.set(...at);
    s.mesh.rotation.set(turn[0], turn[1], 0, 'YXZ');
    add(s.mesh);
    return s;
  };
  const bubble = sheet(0.66, 0.3, 'bubble', [-0.72, 1.66, -1.5], [0, 0.42]);
  const mission = sheet(0.58, 0.5, 'mission', [-0.86, 1.17, -1.34], [0, 0.6]);
  const receipt = sheet(0.4, 0.27, 'receipt', [0.52, BENCH.top + 0.13, -1.22], [-0.5, -0.38]);
  receipt.mesh.geometry.scale(1.22, 1.22, 1);
  receipt.mesh.position.y += 0.03;
  const say = (t: string) => paintCentered(bubble, t, 54, '#fffaf0', '#2a2320');

  const drawMission = () => {
    const s = stage();
    const d = DISTORTIONS[distortion];
    mission.paint('#18202c', (ctx, w, h) => {
      ctx.fillStyle = '#8ea2bd';
      ctx.font = font(34);
      ctx.fillText(`스테이지 ${STAGE_ORDER.indexOf(stageId) + 1}. ${s.title}`, 42, 52);
      ctx.fillStyle = '#ffffff';
      ctx.font = font(48);
      const lines = wrap(ctx, s.goal, w - 84);
      lines.forEach((l, i) => ctx.fillText(l, 42, 124 + i * 62));
      let y = 124 + lines.length * 62 + 22;
      ctx.font = font(38);
      if (s.banned.length) {
        ctx.fillStyle = '#ff9aa8';
        ctx.fillText(`금지어: ${s.banned.join(', ')}`, 42, y);
        y += 62;
      }
      ctx.fillStyle = d.color;
      ctx.fillText(`곡해도 ${distortion} ${d.name}`, 42, y);
      ctx.font = font(30, 500);
      ctx.fillText(d.hint, 42, y + 46);
      ctx.fillStyle = '#ffffff';
      ctx.font = font(38);
      ctx.fillText('남은 소원', 42, h - 54);
      for (let i = 0; i < s.wishes; i++) {
        ctx.beginPath();
        ctx.arc(270 + i * 62, h - 54, 21, 0, Math.PI * 2);
        ctx.fillStyle = i < wishesLeft ? '#ffc23d' : '#3a475a';
        ctx.fill();
      }
    });
  };
  const drawReceipt = () => {
    const live = status.live;
    receipt.paint('#fffdf6', (ctx, w, h) => {
      const row = (y: number, a: string, b: string, px: number, color: string) => {
        ctx.fillStyle = color;
        ctx.font = font(px);
        ctx.textAlign = 'left';
        ctx.fillText(a, 30, y);
        ctx.textAlign = 'right';
        ctx.fillText(b, w - 30, y);
      };
      row(44, '토큰 영수증', live ? modelLabel(status.model) : '대본 모드', 32, '#8a6a3a');
      if (!live) {
        row(118, 'AI를 쓰지 않아요', '0원', 36, '#2a2320');
        ctx.textAlign = 'left';
        ctx.font = font(26, 500);
        ctx.fillStyle = '#6b6258';
        ctx.fillText('PC에서 localhost:8081/setup 을 여세요', 30, 184);
      } else {
        row(104, '방금', `${totalTokens(last).toLocaleString()} 토큰`, 34, '#2a2320');
        row(146, `입력 ${(totalTokens(last) - last.output).toLocaleString()} · 출력 ${last.output.toLocaleString()}`, formatKrw(lastUsd, status.krwPerUsd), 27, '#6b6258');
        row(204, `이번 접속 (${calls}회)`, `${totalTokens(session).toLocaleString()} 토큰`, 34, '#2a2320');
        row(248, formatUsd(sessionUsd), formatKrw(sessionUsd, status.krwPerUsd), 36, '#c2411c');
        row(300, '이 기기 누적', `${formatUsd(saved.usd)} · ${formatKrw(saved.usd, status.krwPerUsd)}`, 25, '#6b6258');
        // 한도 막대
        const k = MathUtils.clamp(status.spentUsd / Math.max(status.budgetUsd, 1e-6), 0, 1);
        ctx.fillStyle = '#e9e0cf';
        ctx.fillRect(30, h - 40, w - 60, 14);
        ctx.fillStyle = k > 0.8 ? '#e5484d' : '#3dbb7e';
        ctx.fillRect(30, h - 40, (w - 60) * k, 14);
      }
    });
    onCost(live
      ? `${modelLabel(status.model)} · 이번 접속 ${totalTokens(session).toLocaleString()}토큰 · ${formatUsd(sessionUsd)} (${formatKrw(sessionUsd, status.krwPerUsd)}) · 한도 $${status.budgetUsd} 중 ${formatUsd(status.spentUsd)}`
      : '대본 모드 · 요금 없음. 진짜 AI를 쓰려면 PC에서 /setup 을 여세요');
  };
  const bill = (r: AskReply) => {
    if (!status.live) return;
    last = r.usage;
    lastUsd = r.usd;
    if (r.spentUsd >= 0) status.spentUsd = r.spentUsd;
    if (totalTokens(r.usage) > 0) {
      calls++;
      session = addUsage(session, r.usage);
      sessionUsd += r.usd;
      saved.tokens += totalTokens(r.usage);
      saved.usd += r.usd;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
      } catch { /* 저장이 막힌 브라우저에서는 이번 접속만 보여 준다 */ }
      sfx('coin', 0.35);
      void tween(receipt.mesh, { scale: 1.12 }, { duration: 0.12 }).then(() => tween(receipt.mesh, { scale: 1 }, { duration: 0.2 }));
    }
    drawReceipt();
    sync();
  };

  // 규칙 카드
  const ruleSheets: Sheet[] = [];
  const addRule = (title: string, text: string) => {
    const s = createSheet(0.36, 0.17, `rule-${ruleSheets.length + 1}`);
    s.paint('#4a3a86', (ctx, w) => {
      ctx.fillStyle = '#ffd98a';
      ctx.font = font(40);
      ctx.fillText(title, 28, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = font(29, 500);
      wrap(ctx, text, w - 56).slice(0, 4).forEach((l, i) => ctx.fillText(l, 28, 92 + i * 38));
    });
    s.mesh.position.set(0.63, 1.82 - ruleSheets.length * 0.19, -1.62);
    s.mesh.rotation.y = -0.34;
    world.scene.add(s.mesh);
    ruleSheets.push(s);
    void popIn(s.mesh, { duration: 0.4 });
  };

  // ------------------------------------------------------------ 시간
  const timers: { left: number; done: () => void }[] = [];
  const wait = (seconds: number) => new Promise<void>((done) => timers.push({ left: seconds, done }));
  const setMood = (p: Phase) => npc.setPhase(p);
  const sync = () => {
    gameEntity.setValue(WishGame, 'stage', stageId);
    gameEntity.setValue(WishGame, 'phase', phase);
    gameEntity.setValue(WishGame, 'distortion', distortion);
    gameEntity.setValue(WishGame, 'wishesLeft', wishesLeft);
    gameEntity.setValue(WishGame, 'tokens', totalTokens(session));
    gameEntity.setValue(WishGame, 'usd', sessionUsd);
  };
  const setPhase = (p: typeof phase) => {
    phase = p;
    sync();
    drawButtons();
  };

  // ------------------------------------------------------------ 생각 풍선
  let thought: Sheet | null = null;
  const dropThought = () => {
    const t = thought;
    thought = null;
    if (t) void popOut(t.mesh, { duration: 0.2 }).then(() => { t.mesh.removeFromParent(); t.dispose(); });
  };
  const think = (text: string, crossed = false) => {
    dropThought();
    const s = createSheet(0.52, 0.15, 'thought', 90);
    paintCentered(s, text, 46, crossed ? '#e6e1ee' : '#ffffff', crossed ? '#9a90b0' : '#5a3fa0', 30);
    s.mesh.position.set(0, 1.93, -1.58);
    world.scene.add(s.mesh);
    void popIn(s.mesh, { duration: 0.25 });
    thought = s;
    sfx('bubble', 0.25);
  };

  // ------------------------------------------------------------ 스테이지 소품
  let goal!: Thing;
  let shelf: Thing | null = null;
  let pole: Mesh | null = null;
  let cat: { thing: Thing; model: Cat; alert: number; crawling: boolean } | null = null;
  const alertBar = createSheet(0.2, 0.05, 'cat-alert', 30);
  add(alertBar.mesh);
  let drawnAlert = -1;
  const drawAlert = (v: number) => {
    const step = Math.round(v * 20);
    if (step === drawnAlert) return;
    drawnAlert = step;
    alertBar.paint('#18202c', (ctx, w, h) => {
      ctx.fillStyle = v > 0.66 ? '#ff5d7a' : v > 0.33 ? '#ffc23d' : '#3ddc97';
      ctx.fillRect(84, h / 2 - 8, (w - 104) * v, 16);
      ctx.font = font(30);
      ctx.fillText(v >= 1 ? '!!' : 'zZ', 24, h / 2);
    });
  };
  const standard = { shelfY: SHELF.y };
  const stretchPole = () => {
    if (!pole || !shelf) return;
    const h = shelf.object.position.y;
    pole.scale.y = h;
    pole.position.y = h / 2;
  };

  const clearStage = () => {
    for (const t of [...things.all.values()]) things.remove(t);
    shelf = null;
    cat = null;
    pole?.removeFromParent();
    pole = null;
    for (const s of ruleSheets.splice(0)) { s.mesh.removeFromParent(); s.dispose(); }
    dropThought();
    climbPad.visible = false;
    climbing = null;
    alertBar.mesh.visible = false;
  };

  let onStage: () => void = () => {};
  const startStage = (id: StageId, keepDistortion = false) => {
    generation++;
    onStage();
    stopListening?.();
    stopListening = null;
    hush();
    timers.length = 0;
    stageId = id;
    if (!keepDistortion) distortion = STAGES[id].distortion;
    setPlayer(0, 0, 0);
    clearStage();
    wishesLeft = stage().wishes;
    history = [];
    made = 0;
    pending = null;
    npc.frozen = false;
    npc.root.position.copy(MORU);
    npc.root.rotation.set(0, 0, 0);
    setMood('idle');
    things.gravity = 1;
    setLight('normal');
    if (id === 'cake') {
      standard.shelfY = SHELF.y;
      shelf = things.add('shelf', '선반', makeBoard().translateX(SHELF.x).translateY(SHELF.y).translateZ(SHELF.z), BOARD_SIZE, 'kinematic');
      pole = new Mesh(new BoxGeometry(0.06, 1, 0.06), std('#5f3d22'));
      pole.position.set(SHELF.x, SHELF.y / 2, SHELF.z - BOARD_SIZE.z / 2);
      world.scene.add(pole);
      stretchPole();
      const cake = makeCake();
      cake.position.set(SHELF.x, SHELF.y + BOARD_SIZE.y / 2 + CAKE_SIZE.y / 2 + 0.002, SHELF.z);
      goal = things.add('cake', '케이크', cake, CAKE_SIZE, 'dynamic', [], true);
    } else {
      const model = makeCat();
      model.root.position.copy(CAT_AT);
      cat = { thing: things.add('cat', '고양이', model.root, CAT_SIZE, 'kinematic'), model, alert: 0, crawling: false };
      const key = makeKey();
      key.position.set(CAT_AT.x + 0.03, BENCH.top + KEY_SIZE.y / 2, CAT_AT.z + 0.1);
      goal = things.add('key', '열쇠', key, KEY_SIZE, 'kinematic');
      alertBar.mesh.visible = true;
      drawnAlert = -1;
      drawAlert(0);
    }
    say(id === 'cake' ? '무엇이든 들어드릴게요. 말한 그대로요!' : '쉿… 제가 만들 수 있는 건 손바닥만 한 물건뿐이에요.');
    drawMission();
    drawCards();
    setPhase('ready');
  };

  const lamps: { lamp: Light; base: number }[] = [];
  world.scene.traverse((o) => { if (o instanceof Light) lamps.push({ lamp: o, base: o.intensity }); });
  const setLight = (v: WishResult['light']) => {
    light = v;
    const k = v === 'dark' ? 0.22 : v === 'bright' ? 1.7 : 1;
    for (const l of lamps) l.lamp.intensity = l.base * k;
  };

  // ------------------------------------------------------------ 올라서기(눈을 깜빡이듯 순간 전환)
  const blinkMat = new MeshBasicMaterial({ color: '#000000', side: BackSide, transparent: true, opacity: 0, depthTest: false });
  const blinder = new Mesh(new SphereGeometry(0.25, 16, 12), blinkMat);
  blinder.renderOrder = 999;
  blinder.visible = false;
  world.camera.add(blinder);
  let blink = 0; // 1에서 0으로
  let blinkMove: (() => void) | null = null;
  const setPlayer = (x: number, y: number, z: number) => world.player.position.set(x, y, z);
  const climbPad = new Group();
  const padRing = new Mesh(new RingGeometry(0.1, 0.15, 36), new MeshStandardMaterial({ color: '#3ddc97', emissive: '#3ddc97', emissiveIntensity: 0.8 }));
  padRing.rotation.x = -Math.PI / 2;
  const padLabel = createSheet(0.24, 0.07, 'climb-label', 24);
  padLabel.mesh.position.set(0, 0.1, 0);
  // 고리 가운데를 가리켜도 눌리도록 안쪽을 반투명한 원판으로 채운다.
  const padDisc = new Mesh(new CylinderGeometry(0.1, 0.1, 0.008, 32), new MeshStandardMaterial({ color: '#3ddc97', transparent: true, opacity: 0.35 }));
  climbPad.add(padDisc, padRing, padLabel.mesh);
  climbPad.visible = false;
  add(climbPad);
  let climbing: Thing | null = null;
  let climbable: Thing | null = null;
  const go = (move: () => void) => {
    if (blinkMove) return;
    blink = 1;
    blinkMove = move;
  };
  const climb = () => {
    if (!climbPad.visible || phase === 'busy') return;
    if (climbing) {
      go(() => { climbing = null; setPlayer(0, 0, 0); });
      return;
    }
    const t = climbable;
    if (!t) return;
    if (moruOn === t) {
      say('여긴 제 자리인데요? 비켜드릴 이유가 없어요.');
      return;
    }
    go(() => {
      climbing = t;
      setPlayer(t.object.position.x, t.object.position.y + t.size.y / 2, t.object.position.z);
    });
  };
  pressable(world, climbPad, { name: 'climb', rayReach: 5, onPress: climb });
  let padText = '';

  // ------------------------------------------------------------ 모루가 물건 위에 서기
  let moruOn: Thing | null = null;
  const moruTo = (t: Thing | null) => {
    moruOn = t;
    if (!t) return tween(npc.root, { position: MORU.clone(), rotation: [0, 0, 0] }, { duration: 0.5 });
    const at = t.object.position.clone();
    at.y += t.size.y / 2 - 0.42;
    return tween(npc.root, { position: at }, { duration: 0.6, ease: 'easeInOut' });
  };
  pressable(world, npc.root, {
    name: 'moru', rayReach: 4,
    onPress: () => {
      if (phase !== 'ready' || !moruOn) return;
      if (npc.frozen) {
        void moruTo(null);
        say('…');
      } else say('싫어요. 저도 여기가 좋은걸요.');
    },
  });

  // ------------------------------------------------------------ 소원 실행
  const spot = (place: Place, size: Vector3): Vector3 => {
    const onBench = (x: number, z: number) => new Vector3(x, BENCH.top + size.y / 2 + 0.004, z);
    const free = made % 2 ? 0.1 : 0;
    if (stageId === 'cake') {
      if (place === 'near_goal') return new Vector3(SHELF.x, size.y / 2 + 0.004, SHELF.z + 0.58);
      if (place === 'goal_top') return new Vector3(SHELF.x, goal.object.position.y + 0.12 + size.y / 2, SHELF.z);
    } else {
      if (place === 'near_goal' || place === 'goal_top') return onBench(CAT_AT.x + 0.24 + size.x / 2, CAT_AT.z + 0.1);
      if (place === 'bench_center') return onBench(-0.12, -0.74);
    }
    if (place === 'floor_front') return new Vector3(-1.1 + free, size.y / 2 + 0.004, -0.4);
    if (place === 'bench_left') return onBench(-0.5, -0.98 + free);
    if (place === 'bench_right') return onBench(0.45, -0.9 + free);
    return onBench(0.02, -0.86 + free);
  };

  const makeObject = async (r: WishResult, mine: number): Promise<Thing | null> => {
    const m = r.objects[0];
    if (!m) return null;
    const { group, size } = assemble(m, stage().maxSize);
    const at = spot(m.place, size);
    const plate = new Vector3(BUILD_AT.x, BENCH.top + 0.02, MORU.z + BUILD_AT.z);
    // 작업대에서 작은 크기로 두드려 만든 뒤, 놓일 자리로 옮긴다.
    const small = Math.min(1, 0.3 / Math.max(size.x, size.y, size.z));
    group.position.copy(plate);
    group.scale.setScalar(small * 0.3);
    world.scene.add(group);
    setMood('building');
    await new Promise<void>((done) => {
      let hits = 0;
      npc.onHit = () => {
        if (mine !== generation) return done();
        hits++;
        sfx('thud', 0.4);
        fx.burst({ x: plate.x + 0.14, y: plate.y, z: plate.z }, { color: '#ffb347', count: 12, speed: 1, size: 0.012 });
        const k = small * (0.3 + 0.7 * (hits / HITS));
        void tween(group, { scale: k, position: new Vector3(plate.x, plate.y + (size.y * k) / 2, plate.z) }, { duration: 0.2, ease: 'back' });
        if (hits >= HITS) done();
      };
    });
    npc.onHit = () => {};
    if (mine !== generation) {
      group.removeFromParent();
      return null;
    }
    setMood('presenting');
    sfx('whoosh', 0.4);
    await tween(group, { position: at, scale: 1 }, { duration: 0.7, ease: 'easeInOut' });
    group.removeFromParent();
    if (mine !== generation) return null;
    made++;
    const fixed = m.traits.includes('immovable');
    const t = things.add(`made-${made}`, m.name, group, size, fixed ? 'static' : 'dynamic', m.traits, !fixed && Math.max(size.x, size.y, size.z) <= 1.6);
    t.last.copy(at);
    if (m.traits.includes('loud')) noise(1, '쾅!');
    if (m.traits.includes('fishy') && cat) noise(1, '킁킁… 생선?');
    return t;
  };

  const applyChanges = async (r: WishResult) => {
    for (const c of r.changes) {
      if (c.target === 'shelf' && shelf) {
        // 크기를 바꾸면 선반의 키가 바뀐 것으로 본다.
        const y = MathUtils.clamp(shelf.object.position.y * c.scale + c.move_y, 0.5, 3.2);
        await tween(shelf.object, { position: new Vector3(SHELF.x, y, SHELF.z) }, { duration: 1.8, ease: 'easeInOut' });
        if (c.traits.includes('slippery') || c.traits.includes('sticky')) for (const t of c.traits) shelf.traits.add(t);
      } else if (c.target === 'cake' && stageId === 'cake') {
        const inner = goal.object.children;
        if (c.scale !== 1) {
          for (const child of inner) { child.scale.multiplyScalar(c.scale); child.position.multiplyScalar(c.scale); }
          goal.size.multiplyScalar(c.scale);
        }
        for (const t of c.traits) goal.traits.add(t);
        const y = MathUtils.clamp(goal.object.position.y + c.move_y + (goal.size.y * (1 - 1 / c.scale)) / 2, 0.1, 3.3);
        const at = goal.object.position.clone().setY(y);
        things.setMotion(goal, goal.traits.has('immovable') ? 'static' : 'dynamic');
        things.moveTo(goal, at);
        if (goal.traits.has('immovable')) things.setGrabbable(goal, false);
      } else if (c.target === 'moru') {
        void tween(npc.root, { scale: MathUtils.clamp(npc.root.scale.x * c.scale, 0.4, 1.6) }, { duration: 0.5 });
      }
    }
  };

  const grant = async (text: string, r: WishResult) => {
    const mine = generation;
    const alive = () => mine === generation;
    for (const t of r.thoughts) {
      think(t.text, t.drop);
      await wait(t.drop ? 0.9 : 1.2);
      if (!alive()) return;
      if (t.drop) npc.throwAway();
    }
    dropThought();
    const t = await makeObject(r, mine);
    if (!alive() || lost()) return;
    await applyChanges(r);
    things.setGravity(r.gravity === 'none' ? 0 : r.gravity === 'low' ? 0.15 : 1);
    setLight(r.light);
    if (moruOn && !(r.moru.stands_on === 'new_object')) { if (!r.moru.frozen) void moruTo(null); }
    if (t && r.moru.stands_on === 'new_object') await moruTo(t);
    if (!alive() || lost()) return;
    setMood('speaking');
    say(r.say);
    if (!speak(r.say)) sfx('pop', 0.4);
    history.push({ wish: text, rule: `${r.rule.title}: ${r.rule.text}`, title: r.rule.title });
    addRule(r.rule.title, r.rule.text);
    await wait(1.2 + r.say.length * 0.07);
    if (!alive() || lost() || phase === 'won') return;
    setMood('idle');
    npc.frozen = r.moru.frozen;
    setPhase('ready');
  };
  const lost = () => phase === 'lost';

  /** 지금 장면을 AI에게 알려 줄 짧은 문장들. */
  const describe = (): string[] => {
    const lines: string[] = [];
    const num = (v: number) => v.toFixed(2);
    for (const t of things.all.values()) {
      const p = t.object.position;
      lines.push(`${t.name}(${t.id}): 바닥에서 ${num(p.y - t.size.y / 2)}m 높이, 크기 ${num(t.size.x)}x${num(t.size.y)}x${num(t.size.z)}m${t.traits.size ? `, 성질 ${[...t.traits].join('·')}` : ''}${t.stuck ? `, ${t.stuck.to.name}에 붙어 있음` : ''}`);
    }
    lines.push(`모루: ${moruOn ? `${moruOn.name} 위에 서 있음` : '작업대 뒤에 있음'}${npc.frozen ? ', 얼어붙음' : ''}`);
    lines.push(`중력 ${things.gravity === 1 ? 'normal' : things.gravity === 0 ? 'none' : 'low'}, 밝기 ${light}`);
    if (climbing) lines.push(`플레이어는 ${climbing.name} 위에 올라서 있음`);
    return lines;
  };

  const submit = async () => {
    if (!pending) return;
    const { kind, text } = pending;
    pending = null;
    const word = kind === 'wish' ? bannedWord(text, stage()) : undefined;
    if (word) {
      setMood('confused');
      say(`"${word}"는 금지어예요! 소원은 그대로 둘게요.`);
      setPhase('ready');
      return;
    }
    const mine = generation;
    setPhase('busy');
    npc.frozen = false;
    setMood('thinking');
    say(`“${text}”`);
    let waiting = true;
    const murmurs = ['음…', '말한 그대로라면…', '이런 뜻일까?', '흐음, 재미있네'];
    void (async () => {
      for (let i = 0; waiting && mine === generation; i++) {
        think(murmurs[i % murmurs.length]);
        await wait(1.6);
      }
    })();
    const reply = await askMind({
      kind, text, stage: stageId, distortion, wishesLeft, history: history.map(({ wish, rule }) => ({ wish, rule })), scene: describe(),
    }, status.live);
    waiting = false;
    bill(reply);
    if (mine !== generation) return;
    dropThought();
    if (!reply.ok) {
      setMood('confused');
      say(reply.error);
      setPhase('ready');
      return;
    }
    if (reply.kind === 'question') {
      setMood('speaking');
      say(reply.say);
      if (!speak(reply.say)) sfx('pop', 0.4);
      setPhase('ready');
      void wait(1 + reply.say.length * 0.07).then(() => { if (mine === generation && phase === 'ready' && npc.phase === 'speaking') setMood('idle'); });
      return;
    }
    wishesLeft--;
    drawMission();
    sync();
    try {
      await grant(text, reply.result);
    } catch (error) {
      console.error('[wish]', error);
      if (mine === generation) { say('앗, 만들다가 망가졌어요. 소원을 돌려드릴게요.'); wishesLeft++; drawMission(); setMood('confused'); setPhase('ready'); }
    }
  };

  // ------------------------------------------------------------ 듣기와 확인
  let stopListening: (() => void) | null = null;
  const propose = (kind: 'wish' | 'question', text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!clean || phase === 'busy' || phase === 'won' || phase === 'lost') return;
    if (kind === 'wish' && wishesLeft < 1) {
      say('소원을 다 썼어요. 지금 있는 물건으로 해 보거나 다시 시작해 주세요.');
      return;
    }
    pending = { kind, text: clean };
    setMood('listening');
    say(`“${clean}” ${kind === 'wish' ? '이대로 빌까요?' : '이렇게 물어볼까요?'}`);
    setPhase('confirm');
  };
  const hear = (kind: 'wish' | 'question') => {
    if (kind === 'wish' && wishesLeft < 1) return propose(kind, '-');
    hush();
    npc.frozen = false;
    setMood('listening');
    say(kind === 'wish' ? '소원을 말씀하세요…' : '무엇이 궁금하세요…?');
    setPhase('listening');
    const stop = listen({
      onText: (t) => say(`“${t}”`),
      onDone: (t) => { stopListening = null; phase = 'ready'; propose(kind, t); },
      onFail: (m) => { stopListening = null; setMood('confused'); say(m); setPhase('ready'); },
    });
    if (phase === 'listening') stopListening = stop;
  };
  const press = (kind: 'wish' | 'question') => {
    if (phase === 'busy') return;
    if (phase === 'listening') {
      stopListening?.();
      stopListening = null;
      setMood('idle');
      say('네, 기다릴게요.');
      return setPhase('ready');
    }
    if (phase === 'confirm') {
      if (kind === 'wish') return void submit();
      pending = null;
      setMood('idle');
      say('다시 말씀해 주세요.');
      return setPhase('ready');
    }
    if (phase === 'ready') hear(kind);
  };

  // ------------------------------------------------------------ 버튼
  interface Knob { paint(text: string, color: string): void }
  const knob = (name: string, x: number, z: number, r: number, onPress: () => void): Knob => {
    const g = new Group();
    const base = new Mesh(new CylinderGeometry(r * 1.2, r * 1.35, 0.022, 32), std('#3a2b20'));
    const mat = new MeshStandardMaterial({ color: '#ffffff', emissiveIntensity: 0.25, roughness: 0.35 });
    const cap = new Mesh(new SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    base.position.y = 0.011;
    cap.position.y = 0.02;
    cap.scale.y = 0.6;
    g.add(base, cap);
    g.position.set(x, BENCH.top, z);
    add(g);
    const label = createSheet(r * 3.4, 0.046, `${name}-label`, 18);
    label.mesh.position.set(x, BENCH.top + 0.012, z + r * 1.35 + 0.03);
    label.mesh.rotation.x = -1.05;
    add(label.mesh);
    pressable(world, g, { name, onPress });
    let drawn = '';
    return {
      paint(text, color) {
        mat.color.set(color);
        mat.emissive.set(color);
        if (drawn === text) return;
        drawn = text;
        paintCentered(label, text, 31, '#3a2b20', '#ffffff', 4);
      },
    };
  };
  const wishKnob = knob('wish', -0.13, -0.6, 0.055, () => press('wish'));
  const askKnob = knob('ask', 0.1, -0.6, 0.055, () => press('question'));
  const stageKnob = knob('stage', 0.34, -0.58, 0.036, () => {
    if (phase !== 'busy') startStage(STAGE_ORDER[(STAGE_ORDER.indexOf(stageId) + 1) % STAGE_ORDER.length]);
  });
  const twistKnob = knob('distortion', 0.49, -0.58, 0.036, () => {
    if (phase === 'busy') return;
    distortion = ((distortion + 1) % 4) as Distortion;
    say(`곡해도 ${distortion} ${DISTORTIONS[distortion].name}: ${DISTORTIONS[distortion].hint}`);
    drawMission();
    drawButtons();
    sync();
  });
  const againKnob = knob('restart', 0.64, -0.58, 0.036, () => startStage(stageId, true));
  const drawButtons = () => {
    wishKnob.paint(phase === 'confirm' ? '이대로 좋아' : phase === 'listening' ? '그만 듣기' : phase === 'busy' ? '고민 중' : '소원 빌기', phase === 'busy' ? '#8b96a5' : phase === 'confirm' ? '#3ddc97' : '#ff6b4a');
    askKnob.paint(phase === 'confirm' ? '다시 말하기' : phase === 'listening' ? '그만 듣기' : phase === 'busy' ? '고민 중' : '물어보기', phase === 'busy' ? '#8b96a5' : '#3fa9ff');
    stageKnob.paint('다음 판', '#c98b3c');
    twistKnob.paint(`곡해도 ${distortion}`, DISTORTIONS[distortion].color);
    againKnob.paint('다시', '#dfe4ea');
  };
  const cards = [0, 1].map((i) => {
    const g = new Group();
    const back = new Mesh(new BoxGeometry(0.2, 0.12, 0.012), std(['#4f9d69', '#6a74c9'][i]));
    const face = createSheet(0.186, 0.106, `card-face-${i + 1}`, 16);
    face.mesh.position.z = 0.0075;
    g.add(back, face.mesh);
    g.position.set(-0.63 + i * 0.22, BENCH.top + 0.055, -0.66 + i * 0.02);
    g.rotation.set(-0.5, 0.3 - i * 0.12, 0, 'YXZ');
    add(g);
    pressable(world, g, { name: `card-${i + 1}`, onPress: () => propose('wish', stage().suggestions[i]) });
    return face;
  });
  const drawCards = () => cards.forEach((c, i) => paintCentered(c, stage().suggestions[i], 33, '#fffaf0', '#2a2320', 12));

  // ------------------------------------------------------------ 승패
  const head = new Vector3();
  const win = async (line: string) => {
    if (phase === 'won' || phase === 'lost') return;
    const mine = generation;
    setPhase('won');
    npc.frozen = false;
    dropThought();
    setMood('presenting');
    fx.celebrate({ x: head.x, y: head.y - 0.1, z: head.z - 1 }, 'CLEAR!');
    say(line);
    speak(line);
    await wait(4.5);
    if (mine === generation) say(`소원 ${stage().wishes - wishesLeft}번으로 성공! "다음 판"을 눌러 보세요.`);
  };
  const lose = (line: string) => {
    if (phase === 'won' || phase === 'lost') return;
    setPhase('lost');
    dropThought();
    setMood('confused');
    sfx('buzz', 0.4);
    say(line);
    speak(line);
  };
  const noise = (amount: number, why = '') => {
    if (!cat || phase === 'won' || phase === 'lost') return;
    cat.alert = Math.min(1, cat.alert + amount);
    if (cat.alert >= 1) lose(`${why ? `${why} ` : ''}고양이가 깼어요! "다시"를 눌러 도전하세요.`);
  };

  // ------------------------------------------------------------ 매 프레임
  world.registerSystem(WishSystem);
  const hands = [0, 1].map(() => ({ at: new Vector3(), last: new Vector3(), speed: 0 }));
  const tmp = new Vector3();
  const falls = new Map<string, number>();
  let floorTime = 0;
  let time = 0;

  const stepCat = (delta: number) => {
    if (!cat) return;
    const at = cat.thing.object.position;
    if (cat.alert < 1) {
      // 따뜻한 물건이 가까우면 자면서 기어간다.
      let best: Thing | null = null;
      let near = 1.0;
      for (const t of things.all.values()) {
        if (!t.traits.has('warm') || t.held || Math.abs(t.object.position.y - t.size.y / 2 - BENCH.top) > 0.12) continue;
        const d = Math.hypot(t.object.position.x - at.x, t.object.position.z - at.z);
        if (d < near) { near = d; best = t; }
      }
      // 따뜻한 것 위로 올라가 품고 잔다. 밀려 떨어지지 않게 품은 물건은 그 자리에 고정한다.
      cat.crawling = !!best && near > 0.04;
      if (best) {
        if (near < 0.34 && best.motion === 'dynamic') {
          things.setMotion(best, 'static');
          things.setGrabbable(best, false);
        }
        if (cat.crawling) {
          tmp.subVectors(best.object.position, at).setY(0).normalize().multiplyScalar(0.04 * delta);
          at.add(tmp);
          at.x = MathUtils.clamp(at.x, -0.55, 0.56);
          at.z = MathUtils.clamp(at.z, -1.25, -0.72);
        }
        const rise = near < 0.2 ? Math.min(0.05, best.size.y) : 0;
        at.y += (CAT_AT.y + rise - at.y) * Math.min(1, delta * 1.5);
      }
      // 손: 몸에 닿거나 가까이서 빠르게 움직이면 잠이 얕아진다.
      if (world.session && phase !== 'won') {
        for (const h of hands) {
          const d = Math.hypot(Math.max(0, Math.abs(h.at.x - at.x) - 0.16), Math.max(0, Math.abs(h.at.y - at.y) - 0.08), Math.max(0, Math.abs(h.at.z - at.z) - 0.12));
          if (d < 0.02) noise(0.55 * delta);
          else if (d < 0.22 && h.speed > 0.9) noise(1.1 * delta);
        }
      }
      if (cat.alert < 1) cat.alert = Math.max(0, cat.alert - 0.07 * delta);
      // 열쇠가 드러났는지
      const k = goal.object.position;
      const covered = Math.abs(k.x - at.x) < 0.17 && Math.abs(k.z - at.z) < 0.17;
      if (goal.motion === 'kinematic' && !goal.stuck) {
        for (const t of things.all.values()) {
          if (!t.traits.has('magnetic')) continue;
          const d = t.object.position.distanceTo(k);
          if (d < 0.25 + t.size.x / 2 && d > 0.07) {
            tmp.subVectors(t.object.position, k).setY(0);
            if (tmp.length() > 0.05) k.add(tmp.normalize().multiplyScalar(0.05 * delta));
          }
        }
        if (!covered) {
          things.setMotion(goal, 'dynamic');
          things.setGrabbable(goal, true);
          fx.glow(goal.object, true, { color: '#ffd23f', intensity: 0.5 });
          sfx('coin', 0.15);
        }
      }
    }
    cat.model.pose(time, cat.alert, cat.crawling);
    alertBar.mesh.position.set(at.x, at.y + 0.16, at.z);
    alertBar.mesh.lookAt(head);
    drawAlert(cat.alert);
    gameEntity.setValue(WishGame, 'alert', cat.alert);
  };

  world.getSystem(WishSystem)!.onFrame = (delta) => {
    time += delta;
    world.camera.getWorldPosition(head);
    npc.update(delta, head);
    for (let i = timers.length - 1; i >= 0; i--) {
      timers[i].left -= delta;
      if (timers[i].left <= 0) timers.splice(i, 1)[0].done();
    }
    if (blinkMove || blink > 0) {
      // 0.12초 동안 어두워지고, 옮긴 뒤 0.2초 동안 밝아진다.
      if (blinkMove) {
        blinkMat.opacity = Math.min(1, blinkMat.opacity + delta / 0.12);
        if (blinkMat.opacity >= 1) { blinkMove(); blinkMove = null; }
      } else {
        blinkMat.opacity = Math.max(0, blinkMat.opacity - delta / 0.2);
        blink = blinkMat.opacity;
      }
      blinder.visible = blinkMat.opacity > 0;
    }
    [world.player.gripSpaces.left, world.player.gripSpaces.right].forEach((space, i) => {
      const h = hands[i];
      space.getWorldPosition(h.at);
      const v = delta > 0 ? h.last.distanceTo(h.at) / delta : 0;
      h.speed += ((v > 8 ? 0 : v) - h.speed) * Math.min(1, delta * 12); // 추적이 튀는 순간은 무시
      h.last.copy(h.at);
    });
    things.update(delta);
    stretchPole();

    // 떨어지는 소리
    for (const t of things.all.values()) {
      if (t.motion !== 'dynamic' || t.held) { falls.delete(t.id); continue; }
      const before = falls.get(t.id) ?? 0;
      if (before > 1.1 && t.speed < before * 0.45) {
        if (!t.traits.has('soft')) { sfx('thud', 0.35); noise(Math.min(1, before * 0.35), '쿵!'); }
      }
      falls.set(t.id, t.speed > 12 ? 0 : t.speed);
      if (t.object.position.y < -1) things.moveTo(t, new Vector3(0, BENCH.top + 0.2, -0.8));
    }

    // 끈끈이
    if (!goal.stuck && goal.motion === 'dynamic' && !goal.held) {
      for (const t of things.all.values()) {
        if (t === goal || !t.traits.has('sticky') || t.id === 'shelf') continue;
        if (things.gap(t, goal) < 0.012) {
          things.stick(goal, t);
          sfx('pop', 0.5);
          break;
        }
      }
    }

    // 올라설 수 있는 물건 찾기
    climbable = null;
    if (stageId === 'cake' && !climbing) {
      for (const t of things.all.values()) {
        const bottom = t.object.position.y - t.size.y / 2;
        if (!t.id.startsWith('made-') || t.held || bottom > 0.05 || t.speed > 0.05) continue;
        if (t.size.y >= 0.15 && t.size.y <= 1.3 && t.size.x >= 0.22 && t.size.z >= 0.18) climbable = t;
      }
    }
    const show = climbing ?? climbable;
    climbPad.visible = !!show;
    if (show) {
      if (climbing) climbPad.position.set(climbing.object.position.x - 0.45, climbing.object.position.y + climbing.size.y / 2 + 0.55, climbing.object.position.z - 0.45);
      else climbPad.position.set(show.object.position.x, show.object.position.y + show.size.y / 2 + 0.012, show.object.position.z);
      const label = climbing ? '바닥으로' : '올라서기';
      if (label !== padText) paintCentered(padLabel, (padText = label), 44, '#0f5a3c', '#ffffff', 8);
      padLabel.mesh.lookAt(head);
    }

    stepCat(delta);

    // 이겼는지
    if (phase !== 'won' && phase !== 'lost') {
      const near = goal.object.position.distanceTo(head);
      if (stageId === 'cake') {
        if (near < 0.3 + goal.size.x / 2 - 0.08 && (goal.held || goal.stuck)) {
          goal.object.visible = false;
          sfx('pop', 0.6);
          void win('냠! 맛있게 드셨네요. …한 입만 남겨 주시지.');
        } else if (goal.motion === 'dynamic' && !goal.held && goal.object.position.y < 0.3 && goal.speed < 0.05) {
          floorTime += delta;
          if (floorTime > 1.2 && phase === 'ready') {
            floorTime = 0;
            things.moveTo(goal, new Vector3(0.05, BENCH.top + 0.2, -0.75));
            say('3초 안 지났어요! 얼른 주워 드릴게요.');
          }
        } else floorTime = 0;
      } else if (cat && (goal.held || goal.stuck)) {
        const c = cat.thing.object.position;
        if (Math.hypot(goal.object.position.x - c.x, goal.object.position.z - c.z) > 0.27 || goal.object.position.y > c.y + 0.22) {
          void win('쉿… 성공이에요. 고양이는 아직도 꿈나라네요.');
        }
      }
    }
  };

  const refresh = () => void fetchStatus().then((s) => {
    status = s;
    drawReceipt();
  });
  startStage('cake');
  drawReceipt();
  refresh();
  world.renderer.xr.addEventListener('sessionstart', refresh);
  window.addEventListener('focus', refresh);
  onStage = refresh;

  exposeDebug('wish', {
    propose, submit, startStage,
    setDistortion: (d: Distortion) => { distortion = d; drawMission(); drawButtons(); sync(); },
    /** 물건의 한 점이 월드에서 어디인지(검사용). */
    point: (id: string, at: [number, number, number]) => things.all.get(id)?.object.localToWorld(new Vector3(...at)).toArray(),
    state: () => ({
      stage: stageId, phase, wishesLeft, distortion, live: status.live, pending: pending?.text ?? null,
      mood: npc.phase, frozen: npc.frozen, moruOn: moruOn?.id ?? null, rules: history.map((h) => h.title),
      climbing: climbing?.id ?? null, climbable: climbable?.id ?? null, alert: cat?.alert ?? null,
      player: world.player.position.toArray(), head: head.toArray(),
      tokens: totalTokens(session), usd: sessionUsd, calls, savedUsd: saved.usd, spentUsd: status.spentUsd,
      things: Object.fromEntries([...things.all.values()].map((t) => [t.id, {
        name: t.name, at: t.object.position.toArray().map((v) => Math.round(v * 1000) / 1000), size: t.size.toArray().map((v) => Math.round(v * 1000) / 1000),
        held: t.held, stuck: t.stuck?.to.id ?? null, motion: t.motion, traits: [...t.traits],
      }])),
    }),
  });

  return {
    say: (kind, text) => {
      if (phase === 'listening') return;
      if (phase === 'confirm') { pending = null; phase = 'ready'; }
      propose(kind, text);
      if (pending) void submit();
    },
  };
}
