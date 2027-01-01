/**
 * 작업실: 질문하면 NPC가 듣고, 고민하고, 찾아보고, 만들어서 건네준다.
 * 플레이어는 작업대 앞 제자리에 있고, 시점을 움직이는 기능은 모두 끈다.
 */
import {
  BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, SlideSystem, SphereGeometry,
  TeleportSystem, TurnSystem, Vector3, createSystem, type Object3D, type World,
} from '@iwsdk/core';
import { fx } from '../blocks/fx/fx.js';
import { pressable } from '../blocks/held/held.js';
import { exposeDebug } from '../blocks/kit/debug.js';
import { HandTeleportSystem } from '../blocks/kit/hand-teleport.js';
import { bob, disposeObject, popIn, popOut, tween } from '../blocks/motion/motion.js';
import { sfx } from '../blocks/motion/music.js';
import { buildRoom } from '../blocks/room/room.js';
import { ScriptedBrain, type AgentEvent, type Brain, type Creation } from './brain.js';
import { BUILD_AT, Character } from './character.js';
import { makeLarge, makeSmall } from './creations.js';
import { AgentState, type Phase } from './state.js';
import { createSheet, font, paintCentered, wrap, type Sheet } from './text.js';
import { hush, listen, speak, voiceSupported } from './voice.js';

const BENCH = { w: 1.5, d: 0.9, top: 0.78 };
const HITS = 12; // 물건 하나를 만드는 망치질 수
const CARDS = ['나무 한 그루 심어줘', '꽃밭을 만들어줘', '달을 띄워줘', '사람은 왜 필요해?'];
const GREETING = '안녕하세요, 저는 모루예요. 말하거나 카드를 눌러서 부탁해 보세요.';
const WHERE: Partial<Record<Creation, [number, number, number]>> = {
  tree: [-2.1, 0, -2.7], flowers: [1.9, 0, -2.3], moon: [0.9, 2.15, -3.4],
};

class StudioSystem extends createSystem({ agents: { required: [AgentState] } }) {
  onFrame: (delta: number) => void = () => {};
  update(delta: number): void {
    this.onFrame(delta);
  }
}

const std = (color: string, roughness = 0.7) => new MeshStandardMaterial({ color, roughness });

export function setupStudio(world: World, brain: Brain = new ScriptedBrain()): void {
  const room = buildRoom(world, { style: 'living', size: [9, 9] });
  const startZ = room.bounds.maxZ - 1.5;
  // stage의 원점 = 플레이어가 서는 자리의 바닥
  const stage = new Group();
  stage.name = 'stage';
  stage.position.set(0, 0, startZ);
  const stageEntity = world.createTransformEntity(stage);
  const add = <T extends Object3D>(o: T): T => {
    world.createTransformEntity(o, stageEntity);
    return o;
  };
  for (const S of [TeleportSystem, SlideSystem, TurnSystem, HandTeleportSystem]) world.getSystem(S as typeof TeleportSystem)?.stop();

  // ------------------------------------------------------------ 작업대
  const benchZ = -0.95;
  const bench = new Group();
  const slab = new Mesh(new BoxGeometry(BENCH.w, 0.05, BENCH.d), std('#b98250'));
  slab.position.y = BENCH.top - 0.025;
  bench.add(slab);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const leg = new Mesh(new BoxGeometry(0.07, BENCH.top - 0.05, 0.07), std('#7d5330'));
    leg.position.set(x * (BENCH.w / 2 - 0.07), (BENCH.top - 0.05) / 2, z * (BENCH.d / 2 - 0.07));
    bench.add(leg);
  }
  bench.position.z = benchZ;
  add(bench);

  // ------------------------------------------------------------ NPC
  const npc = new Character();
  npc.root.position.set(0, 0, -1.65);
  const npcEntity = world.createTransformEntity(npc.root, stageEntity);
  npcEntity.addComponent(AgentState);
  const plate = new Mesh(new CylinderGeometry(0.15, 0.16, 0.02, 36), std('#5b6575', 0.4));
  plate.position.set(BUILD_AT.x, BUILD_AT.y - 0.01, BUILD_AT.z + npc.root.position.z);
  add(plate);

  const setPhase = (phase: Phase) => {
    npc.setPhase(phase);
    npcEntity.setValue(AgentState, 'phase', phase);
  };

  // ------------------------------------------------------------ 말풍선과 작업 기록
  const bubble = createSheet(0.66, 0.3, 'bubble');
  bubble.mesh.position.set(-0.74, 1.5, -1.45);
  bubble.mesh.rotation.y = 0.42;
  add(bubble.mesh);
  const say = (text: string) => paintCentered(bubble, text, 60, '#fffaf0', '#2a2320');

  const log = createSheet(0.62, 0.66, 'work-log');
  log.mesh.position.set(0.76, 1.42, -1.45);
  log.mesh.rotation.y = -0.42;
  add(log.mesh);
  let question = '';
  let steps: { text: string; state: 'now' | 'done' | 'drop' }[] = [];
  const drawLog = () =>
    log.paint('#18202c', (ctx, w, h) => {
      ctx.fillStyle = '#8ea2bd';
      ctx.font = font(36);
      ctx.fillText('모루의 작업 기록', 44, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = font(44);
      const lines = wrap(ctx, question ? `“${question}”` : '아직 부탁이 없어요', w - 88).slice(0, 2);
      lines.forEach((l, i) => ctx.fillText(l, 44, 124 + i * 58));
      let y = 124 + lines.length * 58 + 34;
      ctx.font = font(38, 500);
      const room = Math.floor((h - y - 10) / 64);
      for (const s of steps.slice(-room)) {
        ctx.fillStyle = s.state === 'now' ? '#ffc23d' : s.state === 'done' ? '#7fe3c4' : '#6b7789';
        const mark = s.state === 'now' ? '▶' : s.state === 'done' ? '✓' : '×';
        ctx.fillText(mark, 44, y);
        const text = wrap(ctx, s.text, w - 150)[0];
        ctx.fillText(text, 96, y);
        if (s.state === 'drop') ctx.fillRect(96, y - 2, ctx.measureText(text).width, 4);
        y += 64;
      }
    });
  const addStep = (text: string) => {
    for (const s of steps) if (s.state === 'now') s.state = 'done';
    steps.push({ text, state: 'now' });
    drawLog();
  };
  const endStep = (state: 'done' | 'drop') => {
    const last = steps[steps.length - 1];
    if (last?.state === 'now') last.state = state;
    drawLog();
  };

  // ------------------------------------------------------------ 시간 기다리기(프레임 기준)
  const timers: { left: number; done: () => void }[] = [];
  const wait = (seconds: number) => new Promise<void>((done) => timers.push({ left: seconds, done }));

  // ------------------------------------------------------------ 머리 위 생각 풍선
  const thoughts: { sheet: Sheet; puffs: Object3D[] }[] = [];
  const SLOTS: [number, number][] = [[-0.3, 1.9], [0.32, 1.97], [0, 2.16]];
  let slot = 0;
  const clearThought = async (t: (typeof thoughts)[number]) => {
    const at = thoughts.indexOf(t);
    if (at < 0) return;
    thoughts.splice(at, 1);
    for (const p of t.puffs) void popOut(p, { duration: 0.2 }).then(() => p.removeFromParent());
    await popOut(t.sheet.mesh, { duration: 0.25 });
    t.sheet.mesh.removeFromParent();
    t.sheet.dispose();
  };
  const clearThoughts = () => [...thoughts].forEach((t) => void clearThought(t));
  const puffMat = new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.5 });
  const puffGeo = new SphereGeometry(1, 16, 12);
  const think = (text: string) => {
    if (thoughts.length > 1) void clearThought(thoughts[0]);
    const [x, y] = SLOTS[slot++ % SLOTS.length];
    const sheet = createSheet(0.5, 0.15, 'thought', 90);
    paintCentered(sheet, text, 46, '#ffffff', '#5a3fa0', 30);
    sheet.mesh.position.set(x, y, -1.55);
    stage.add(sheet.mesh);
    const puffs = [0.35, 0.7].map((k, i) => {
      const m = new Mesh(puffGeo, puffMat);
      m.position.set(x * k, 1.62 + (y - 0.09 - 1.62) * k, -1.56);
      stage.add(m);
      void popIn(m, { duration: 0.2, delay: i * 0.08, scale: 0.014 + i * 0.01 });
      return m;
    });
    void popIn(sheet.mesh, { duration: 0.35, delay: 0.14 });
    const t = { sheet, puffs };
    thoughts.push(t);
    return t;
  };
  const paperGeo = new IcosahedronGeometry(0.045, 1);
  const paperMat = new MeshStandardMaterial({ color: '#f4efe2', roughness: 1, flatShading: true });
  const papers: Object3D[] = [];
  /** 생각을 종이처럼 구겨 어깨 너머로 던진다. 바닥에 쌓여서 고민한 흔적이 남는다. */
  const discard = async (t: ReturnType<typeof think>) => {
    npc.throwAway();
    sfx('whoosh', 0.35);
    const from = t.sheet.mesh.position.clone();
    void clearThought(t);
    const ball = new Mesh(paperGeo, paperMat);
    ball.position.copy(from);
    stage.add(ball);
    papers.push(ball);
    if (papers.length > 14) papers.shift()!.removeFromParent();
    const n = papers.length;
    const x = -0.9 + ((n * 0.37) % 0.6);
    void tween(ball, { rotation: [5, 3, 2] }, { duration: 0.9 });
    await tween(ball, { position: new Vector3(x, 1.75, -2.0) }, { duration: 0.3, ease: 'easeOut' });
    await tween(ball, { position: new Vector3(x - 0.15, 0.045, -2.2 - ((n * 0.23) % 0.5)) }, { duration: 0.5, ease: 'bounce' });
  };

  // ------------------------------------------------------------ 만들기
  const worldPos = new Vector3();
  let work: { object: Group; parts: Mesh[]; hits: number; finished: () => void } | null = null;
  npc.onHit = () => {
    if (!work) return;
    work.hits++;
    const k = Math.min(1, work.hits / HITS);
    npcEntity.setValue(AgentState, 'progress', k);
    sfx('thud', 0.45);
    stage.localToWorld(worldPos.copy(plate.position).add(tmp.set(0.14, 0.03, 0)));
    fx.burst(worldPos, { color: '#ffb347', count: 14, speed: 1.1, size: 0.012 });
    const shown = Math.ceil(k * work.parts.length);
    work.parts.forEach((m, i) => {
      if (i < shown && !m.visible) m.visible = true;
    });
    void tween(work.object, { scale: 0.35 + 0.65 * k }, { duration: 0.22, ease: 'back' });
    if (k === 1) work.finished();
  };
  const tmp = new Vector3();
  const shelf: Object3D[] = [];
  const build = (kind: Creation) =>
    new Promise<Group>((done) => {
      const object = makeSmall(kind);
      const parts: Mesh[] = [];
      object.traverse((o) => {
        if ((o as Mesh).isMesh) {
          o.visible = false;
          parts.push(o as Mesh);
        }
      });
      object.name = `made-${kind}`;
      object.position.copy(plate.position).y += 0.01;
      object.scale.setScalar(0.35);
      stage.add(object);
      work = { object, parts, hits: 0, finished: () => { work = null; done(object); } };
    });

  /** 완성품을 플레이어 쪽으로 밀어 주고, 방에는 큰 것을 놓는다. */
  const present = async (object: Group, kind: Creation) => {
    sfx('cheer', 0.3);
    stage.localToWorld(worldPos.copy(object.position)).y += 0.3;
    fx.confetti(worldPos, { count: 40 });
    await tween(object, { position: new Vector3(0, BENCH.top, -0.86), rotation: [0, 0, 0] }, { duration: 0.7, ease: 'easeInOut' });
    const at = WHERE[kind];
    const large = at && !grown.has(kind) ? makeLarge(kind) : null;
    if (!at || !large) return;
    grown.set(kind, large);
    large.name = `world-${kind}`;
    large.position.set(...at);
    stage.add(large);
    sfx('whoosh', 0.5);
    await popIn(large, { duration: 1.4 });
    if (kind === 'moon') bob(large, { amplitude: 0.05, speed: 0.8 });
  };
  const grown = new Map<Creation, Group>();
  const putAway = () => {
    // 이전 완성품은 작업대 양옆에 줄 세운다.
    const last = stage.children.find((o) => o.name.startsWith('made-') && !shelf.includes(o));
    if (!last) return;
    const same = shelf.find((o) => o.name === last.name);
    if (same) {
      disposeObject(last, false);
      last.removeFromParent();
      return;
    }
    shelf.push(last);
    const i = shelf.length - 1;
    void tween(last, { position: new Vector3((i % 2 ? 1 : -1) * (i < 2 ? 0.42 : 0.62), BENCH.top, -1.12), scale: 0.62 }, { duration: 0.5 });
  };

  // ------------------------------------------------------------ 부탁 처리
  let run: AbortController | null = null;
  let stopListening: (() => void) | null = null;

  const perform = async (e: AgentEvent, signal: AbortSignal) => {
    if (e.type === 'think') {
      if (npc.phase !== 'thinking') setPhase('thinking');
      addStep(e.text);
      const t = think(e.text);
      sfx('bubble', 0.3);
      await wait(e.drop ? 1.5 : 2.1);
      if (signal.aborted) return;
      endStep(e.drop ? 'drop' : 'done');
      if (e.drop) {
        void discard(t);
        await wait(0.6);
      }
    } else if (e.type === 'read') {
      clearThoughts();
      setPhase('reading');
      addStep(e.label);
      await wait(3.4);
      if (!signal.aborted) endStep('done');
    } else if (e.type === 'build') {
      clearThoughts();
      setPhase('building');
      npcEntity.setValue(AgentState, 'progress', 0);
      addStep(e.label);
      const object = await Promise.race([build(e.creation), aborted(signal)]);
      if (!object) return;
      endStep('done');
      setPhase('presenting');
      npcEntity.setValue(AgentState, 'made', (npcEntity.getValue(AgentState, 'made') ?? 0) + 1);
      await present(object, e.creation);
    } else {
      clearThoughts();
      setPhase(e.confused ? 'confused' : 'speaking');
      say(e.text);
      if (!speak(e.text)) sfx('pop', 0.4);
      await wait(1.5 + e.text.length * 0.09);
    }
  };
  const aborted = (signal: AbortSignal) =>
    new Promise<null>((r) => signal.addEventListener('abort', () => r(null), { once: true }));

  const ask = async (text: string) => {
    cancel();
    const mine = (run = new AbortController());
    putAway();
    question = text;
    steps = [];
    npcEntity.setValue(AgentState, 'question', text);
    drawLog();
    say('네, 잠깐만요!');
    drawButton();
    try {
      for await (const event of brain.ask(text, mine.signal)) {
        await perform(event, mine.signal);
        if (mine.signal.aborted) return;
      }
    } catch (error) {
      console.error('[agent]', error);
      if (!mine.signal.aborted) say('문제가 생겨서 멈췄어요. 다시 부탁해 주세요.');
    }
    if (run !== mine) return;
    run = null;
    setPhase('idle');
    drawButton();
  };

  /** 하던 일을 멈춘다. */
  const cancel = () => {
    stopListening?.();
    stopListening = null;
    hush();
    clearThoughts();
    run?.abort();
    run = null;
    if (work) {
      work.object.removeFromParent();
      work = null;
    }
  };

  const startListening = () => {
    hush();
    setPhase('listening');
    say('듣고 있어요…');
    const fail = (message: string) => {
      stopListening = null;
      setPhase('confused');
      say(message);
      drawButton();
      void wait(2.6).then(() => {
        if (!run && !stopListening) setPhase('idle');
      });
    };
    stopListening = listen({
      onText: (t) => say(`“${t}”`),
      onDone: (t) => {
        stopListening = null;
        void ask(t);
      },
      onFail: fail,
    });
    // listen이 바로 실패하면 fail이 먼저 불리므로 상태를 다시 확인한다.
    if (npc.phase !== 'listening') stopListening = null;
    drawButton();
  };

  // ------------------------------------------------------------ 말하기 버튼과 질문 카드
  const button = new Group();
  const base = new Mesh(new CylinderGeometry(0.075, 0.085, 0.025, 36), std('#3a2b20'));
  const capMat = new MeshStandardMaterial({ color: '#ff6b4a', emissive: '#ff6b4a', emissiveIntensity: 0.25, roughness: 0.35 });
  const cap = new Mesh(new SphereGeometry(0.06, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
  base.position.y = 0.0125;
  cap.position.y = 0.022;
  cap.scale.y = 0.6;
  button.add(base, cap);
  button.position.set(0, BENCH.top, -0.6);
  add(button);
  const buttonLabel = createSheet(0.17, 0.055, 'button-label', 20);
  buttonLabel.mesh.position.set(0, BENCH.top + 0.012, -0.505);
  buttonLabel.mesh.rotation.x = -1.1;
  add(buttonLabel.mesh);
  const drawButton = () => {
    const mode = run ? '그만하기' : stopListening ? '듣는 중' : '말하기';
    capMat.color.set(run ? '#8b96a5' : stopListening ? '#3fa9ff' : '#ff6b4a');
    capMat.emissive.copy(capMat.color);
    paintCentered(buttonLabel, mode, 42, '#3a2b20', '#ffffff', 8);
  };
  pressable(world, button, {
    name: 'talk',
    onPress: () => {
      if (run || stopListening) {
        cancel();
        setPhase('idle');
        say('멈췄어요. 다시 부탁해 주세요.');
        drawButton();
      } else startListening();
    },
  });

  CARDS.forEach((text, i) => {
    const card = new Group();
    const back = new Mesh(new BoxGeometry(0.2, 0.12, 0.012), std(['#4f9d69', '#d9698a', '#6a74c9', '#c98b3c'][i]));
    const face = createSheet(0.186, 0.106, `card-face-${i + 1}`, 16);
    paintCentered(face, text, 36, '#fffaf0', '#2a2320', 14);
    face.mesh.position.z = 0.0075;
    card.add(back, face.mesh);
    const x = [-0.56, -0.3, 0.3, 0.56][i];
    card.position.set(x, BENCH.top + 0.055, -0.64 - Math.abs(x) * 0.08);
    card.rotation.set(-0.5, -x * 0.5, 0, 'YXZ');
    add(card);
    pressable(world, card, { name: `card-${i + 1}`, onPress: () => void ask(text) });
  });

  // ------------------------------------------------------------ 매 프레임
  world.registerSystem(StudioSystem);
  const head = new Vector3();
  world.getSystem(StudioSystem)!.onFrame = (delta) => {
    world.camera.getWorldPosition(head);
    npc.update(delta, head);
    for (let i = timers.length - 1; i >= 0; i--) {
      timers[i].left -= delta;
      if (timers[i].left <= 0) timers.splice(i, 1)[0].done();
    }
  };

  say(GREETING);
  drawLog();
  drawButton();
  setPhase('idle');

  exposeDebug('agent', {
    ask,
    world,
    stage,
    state: () => ({
      phase: npc.phase,
      question,
      steps: steps.map((s) => ({ ...s })),
      progress: npcEntity.getValue(AgentState, 'progress'),
      made: npcEntity.getValue(AgentState, 'made'),
      world: [...grown.keys()],
      shelf: shelf.map((o) => o.name),
      papers: papers.length,
      voice: voiceSupported(),
      busy: !!run,
    }),
  });
}
