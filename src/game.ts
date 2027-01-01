/**
 * Quest Lab: 여섯 가지 VR 기능을 한 방에서 시험하는 공간.
 * 1 잡기/던지기  2 컨트롤러/맨손  3 이동/회전  4 공간 UI  5 공간 음향  6 패스스루(MR)
 *
 * 세션은 immersive-ar 하나로 시작한다. 평소에는 불투명한 방이 현실을 가리고,
 * MR 모드에서는 방만 숨겨서 세션을 끊지 않고 패스스루로 바꾼다.
 */
import {
  AudioSource,
  AudioUtils,
  BoxGeometry,
  CylinderGeometry,
  DistanceModel,
  Group,
  Grabbed,
  HemisphereLight,
  LocomotionSystem,
  Mesh,
  MeshStandardMaterial,
  OneHandGrabbable,
  PhysicsBody,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  PhysicsSystem,
  Quaternion,
  RingGeometry,
  SlideSystem,
  SphereGeometry,
  TeleportSystem,
  TurnSystem,
  Vector3,
  createSystem,
  type Entity,
  type Object3D,
  type World,
} from '@iwsdk/core';
import { createBoard, createLabel, type CheckItem } from './board.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { HandTeleportSystem } from './blocks/kit/hand-teleport.js';
import { createPanel } from './blocks/panel/panel.js';
import { buildRoom } from './blocks/room/room.js';
import { fx } from './blocks/fx/fx.js';
import { pressable } from './blocks/held/held.js';

const ROOM: [number, number] = [10, 12];
const TABLE = { w: 1.2, h: 0.85, d: 0.5 };
const BIN = { r: 0.34, h: 0.5 };

interface Toy {
  entity: Entity;
  home: Vector3;
  scored: boolean;
}

/** 매 프레임 상태를 확인하는 시스템. 동작은 setupGame이 등록한다. */
class LabSystem extends createSystem({ grabbed: { required: [Grabbed] } }) {
  onFrame: (delta: number) => void = () => {};
  onGrab: () => void = () => {};
  init(): void {
    this.cleanupFuncs.push(this.queries.grabbed.subscribe('qualify', () => this.onGrab()));
  }
  update(delta: number): void {
    this.onFrame(delta);
  }
}

function mat(color: string, roughness = 0.6): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness });
}

function addStaticBox(world: World, object: Object3D, size: [number, number, number]): void {
  const e = world.createTransformEntity(object);
  e.addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: size, friction: 0.7 });
  e.addComponent(PhysicsBody, { state: PhysicsState.Static });
}

export async function setupGame(world: World): Promise<void> {
  const room = buildRoom(world, { style: 'space', size: ROOM });
  const start = new Vector3(0, 0, room.bounds.maxZ - 1.5);
  // 방을 숨기면 방 조명도 사라지므로, MR에서만 켜는 조명을 따로 둔다.
  const mrLight = new HemisphereLight('#ffffff', '#8a8f99', 2.2);
  mrLight.visible = false;
  world.scene.add(mrLight);

  // ------------------------------------------------------------ 체크리스트
  const checks: Record<'grab' | 'input' | 'move' | 'ui' | 'audio' | 'mr', CheckItem> = {
    grab: { title: '1. 잡기·던지기', how: '물건을 잡아 앞쪽 통에 넣기', done: false },
    input: { title: '2. 컨트롤러·맨손', how: '두 방식을 한 번씩 사용하기', done: false },
    move: { title: '3. 이동·회전', how: '초록 원으로 이동하고 몸 돌리기', done: false },
    ui: { title: '4. 패널 조작', how: '오른쪽 패널의 음량 바꾸기', done: false },
    audio: { title: '5. 공간 음향', how: '라디오를 켜고 가까이 가기', done: false },
    mr: { title: '6. 현실 보기(MR)', how: '파란 버튼으로 켰다가 끄기', done: false },
  };
  const board = createBoard(1.15, Object.values(checks));
  board.mesh.position.set(-1.5, 1.5, start.z - 1.35);
  board.mesh.lookAt(start.x, 1.5, start.z);
  world.createTransformEntity(board.mesh);
  const complete = (key: keyof typeof checks) => {
    if (checks[key].done) return;
    checks[key].done = true;
    board.redraw();
    fx.burst(board.mesh.position, { color: '#7fe3c4', count: 24 });
  };

  // ------------------------------------------------------------ 1. 잡기·던지기
  const tableZ = start.z - 0.75;
  const top = new Mesh(new BoxGeometry(TABLE.w, 0.05, TABLE.d), mat('#d9dee6'));
  top.position.set(0, TABLE.h - 0.025, tableZ);
  addStaticBox(world, top, [TABLE.w, 0.05, TABLE.d]);
  const legs = new Group();
  for (const x of [-1, 1]) {
    const leg = new Mesh(new BoxGeometry(0.06, TABLE.h - 0.05, TABLE.d - 0.1), mat('#5b6575'));
    leg.position.set(x * (TABLE.w / 2 - 0.08), (TABLE.h - 0.05) / 2, tableZ);
    legs.add(leg);
  }
  world.createTransformEntity(legs);

  const toys: Toy[] = [];
  const addToy = (name: string, mesh: Mesh, x: number, half: number, shape: string, dims: [number, number, number], bounce: number) => {
    mesh.name = name;
    const home = new Vector3(x, TABLE.h + half + 0.005, tableZ);
    mesh.position.copy(home);
    const entity = world.createTransformEntity(mesh);
    entity.addComponent(OneHandGrabbable);
    entity.addComponent(PhysicsShape, { shape: shape as 'Box', dimensions: dims, density: 1, friction: 0.7, restitution: bounce });
    entity.addComponent(PhysicsBody, { state: PhysicsState.Dynamic, angularDamping: 0.4 });
    toys.push({ entity, home, scored: false });
  };
  const box = new BoxGeometry(0.11, 0.11, 0.11);
  const ball = new SphereGeometry(0.06, 24, 16);
  addToy('cube-red', new Mesh(box, mat('#ef6a5b')), -0.44, 0.055, PhysicsShapeType.Box, [0.11, 0.11, 0.11], 0.1);
  addToy('ball-yellow', new Mesh(ball, mat('#f7c948', 0.35)), -0.22, 0.06, PhysicsShapeType.Sphere, [0.06, 0, 0], 0.6);
  addToy('cube-violet', new Mesh(box, mat('#9b7bea')), 0, 0.055, PhysicsShapeType.Box, [0.11, 0.11, 0.11], 0.1);
  addToy('ball-mint', new Mesh(ball, mat('#58d3ae', 0.35)), 0.22, 0.06, PhysicsShapeType.Sphere, [0.06, 0, 0], 0.6);

  const binAt = new Vector3(0, 0, start.z - 2.4);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const size: [number, number, number] = [2 * BIN.r * Math.tan(Math.PI / 10) + 0.02, BIN.h, 0.03];
    const wall = new Mesh(new BoxGeometry(...size), mat(i % 2 ? '#3f7fd6' : '#f2f5fa'));
    wall.position.set(binAt.x + Math.sin(a) * BIN.r, BIN.h / 2, binAt.z + Math.cos(a) * BIN.r);
    wall.rotation.y = a;
    addStaticBox(world, wall, size);
  }

  // ------------------------------------------------------------ 3. 이동 지점
  const vrOnly: Object3D[] = [room.root];
  const pads = [new Vector3(-1.5, 0, 0.6), new Vector3(2.6, 0, -2.8)].map((at, i) => {
    const pad = new Mesh(new RingGeometry(0.42, 0.55, 40), new MeshStandardMaterial({ color: '#2fd38a', emissive: '#2fd38a', emissiveIntensity: 0.8 }));
    pad.name = `pad-${i + 1}`;
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(at.x, 0.02, at.z);
    world.createTransformEntity(pad);
    vrOnly.push(pad);
    return at;
  });

  // ------------------------------------------------------------ 5. 공간 음향
  const radio = new Group();
  radio.name = 'radio';
  const body = new Mesh(new BoxGeometry(0.42, 0.26, 0.16), mat('#e07a3f'));
  const cone = new Mesh(new CylinderGeometry(0.085, 0.085, 0.02, 28), mat('#26303f'));
  cone.rotation.x = Math.PI / 2;
  cone.position.set(-0.09, 0, 0.085);
  const lamp = new Mesh(new SphereGeometry(0.025, 16, 12), new MeshStandardMaterial({ color: '#442222', emissive: '#000000' }));
  lamp.position.set(0.13, 0.06, 0.085);
  radio.add(body, cone, lamp);
  radio.position.set(2, 1.05, 0);
  radio.lookAt(start.x, 1.05, start.z);
  const stand = new Mesh(new CylinderGeometry(0.2, 0.24, 0.92, 24), mat('#5b6575'));
  stand.position.set(radio.position.x, 0.46, radio.position.z);
  world.createTransformEntity(stand);
  const radioEntity = world.createTransformEntity(radio);
  radioEntity.addComponent(AudioSource, {
    src: `${import.meta.env.BASE_URL}audio/radio.wav`,
    loop: true,
    volume: 0.6,
    positional: true,
    refDistance: 0.8,
    rolloffFactor: 1.6,
    maxDistance: 20,
    distanceModel: DistanceModel.Inverse,
  });
  let radioOn = false;
  const setRadio = (on: boolean) => {
    radioOn = on;
    if (on) AudioUtils.play(radioEntity, 0.1);
    else AudioUtils.pause(radioEntity, 0.1);
    lamp.material.emissive.set(on ? '#ff4b3a' : '#000000');
    ui.set('sound', on ? 'Radio off' : 'Radio on');
  };
  const radioLabel = createLabel('라디오: 눌러서 켜고 끄기');
  radioLabel.position.set(0, 0.22, 0);
  radio.add(radioLabel);

  // ------------------------------------------------------------ 4. 공간 UI
  const ui = await createPanel(world, {
    title: 'Quest Lab',
    at: [1.15, 1.3, start.z - 0.95],
    faceTowards: [start.x, 1.5, start.z],
    width: 0.62,
    place: 'exact',
    rows: [
      { stat: 'fps', label: 'FPS', value: '-' },
      { stat: 'low', label: 'Slowest frame', value: '-' },
      { stat: 'input', label: 'Input', value: '-' },
      { stat: 'hits', label: 'In the bin', value: '0' },
      { slider: 'volume', label: 'Radio volume', min: 0, max: 1, value: 0.6, steps: 5 },
      { buttons: [{ id: 'sound', label: 'Radio on' }, { id: 'mr', label: 'Passthrough' }, { id: 'reset', label: 'Reset objects', variant: 'secondary' }], columns: 1 },
    ],
  });
  ui.on('sound', () => setRadio(!radioOn));
  ui.onChange('volume', (v) => {
    AudioUtils.setVolume(radioEntity, v);
    complete('ui');
  });
  pressable(world, radio, { name: 'radio', rayReach: 6, onPress: () => setRadio(!radioOn) });

  // ------------------------------------------------------------ 물건 되돌리기
  const physics = () => world.getSystem(PhysicsSystem)!;
  const upright = new Quaternion();
  const sendHome = (toy: Toy) => {
    physics().setBodyTransform(toy.entity, { position: toy.home, quaternion: upright }, { resetVelocity: true });
    toy.scored = false;
  };
  const resetToys = () => {
    for (const t of toys) if (!t.entity.hasComponent(Grabbed)) sendHome(t);
  };
  ui.on('reset', resetToys);

  // ------------------------------------------------------------ 6. 패스스루(MR)
  let mr = false;
  const movers = [TeleportSystem, SlideSystem, TurnSystem, HandTeleportSystem];
  const setMR = (on: boolean) => {
    if (mr === on) return;
    mr = on;
    for (const o of vrOnly) o.visible = !on;
    mrLight.visible = on;
    // 현실이 보이는 동안 시점이 미끄러지면 멀미가 나므로 이동을 끄고 출발 위치로 돌린다.
    world.getSystem(LocomotionSystem)?.setPlayerPosition(start.clone());
    world.player.rotation.set(0, 0, 0);
    for (const S of movers) {
      const s = world.getSystem(S as typeof TeleportSystem);
      if (on) s?.stop();
      else s?.play();
    }
    ui.set('mr', on ? 'Back to VR' : 'Passthrough');
    if (!on) complete('mr');
  };
  ui.on('mr', () => setMR(!mr));
  const mrButton = new Group();
  const knob = new Mesh(new CylinderGeometry(0.045, 0.05, 0.035, 28), mat('#2f8cff', 0.35));
  knob.position.y = 0.0175;
  const mrLabel = createLabel('현실 보기', 0.045);
  mrLabel.position.set(0, 0.1, -0.03);
  mrButton.add(knob, mrLabel);
  mrButton.position.set(0.47, TABLE.h, tableZ);
  world.createTransformEntity(mrButton);
  pressable(world, mrButton, { name: 'mr-button', onPress: () => setMR(!mr) });

  // ------------------------------------------------------------ 매 프레임 확인
  world.registerSystem(LabSystem);
  const lab = world.getSystem(LabSystem)!;
  const seen = { controller: false, hand: false, grabbed: false, pad: false, turned: false };
  const p = new Vector3();
  const head = new Vector3();
  const yaw0 = world.player.rotation.y;
  let hits = 0;
  let frames = 0;
  let elapsed = 0;
  let slowest = 0;
  let inputName = '-';
  lab.onGrab = () => {
    seen.grabbed = true;
  };
  lab.onFrame = (delta) => {
    frames++;
    elapsed += delta;
    slowest = Math.max(slowest, delta);
    if (elapsed >= 1) {
      ui.set('fps', String(Math.round(frames / elapsed)));
      ui.set('low', `${Math.round(slowest * 1000)} ms`);
      frames = elapsed = slowest = 0;
    }

    if (world.session) {
      const xr = world.input.xr;
      const hand = xr.isPrimary('hand', 'right') || xr.isPrimary('hand', 'left');
      const pad = xr.isPrimary('controller', 'right') || xr.isPrimary('controller', 'left');
      const name = hand ? 'Hands' : pad ? 'Controllers' : 'None';
      if (name !== inputName) ui.set('input', (inputName = name));
      seen.hand ||= hand;
      seen.controller ||= pad;
      if (seen.hand && seen.controller) complete('input');
    }

    for (const t of toys) {
      const o = t.entity.object3D!;
      if (t.entity.hasComponent(Grabbed)) {
        t.scored = false;
        continue;
      }
      o.getWorldPosition(p);
      const inBin = Math.hypot(p.x - binAt.x, p.z - binAt.z) < BIN.r && p.y < BIN.h * 0.7;
      if (inBin && !t.scored) {
        t.scored = true;
        ui.set('hits', String(++hits));
        fx.celebrate({ x: binAt.x, y: BIN.h + 0.35, z: binAt.z }, '+1');
        if (seen.grabbed) complete('grab');
      }
      if (p.y < -2) sendHome(t);
    }

    world.camera.getWorldPosition(head);
    if (!mr) {
      if (pads.some((at) => Math.hypot(head.x - at.x, head.z - at.z) < 0.6)) seen.pad = true;
      if (Math.abs(world.player.rotation.y - yaw0) > 0.3) seen.turned = true;
      if (seen.pad && seen.turned) complete('move');
    }
    if (radioOn && head.distanceTo(radio.position) < 1.6) complete('audio');
  };

  exposeDebug('lab', {
    checks,
    seen,
    get hits() { return hits; },
    get mr() { return mr; },
    get radioOn() { return radioOn; },
    get input() { return inputName; },
    /** 자동 검사용 상태 요약. */
    state: () => ({
      done: Object.entries(checks).filter(([, c]) => c.done).map(([k]) => k),
      seen: { ...seen },
      hits,
      mr,
      radioOn,
      radioPlaying: AudioUtils.isPlaying(radioEntity),
      volume: AudioUtils.getVolume(radioEntity),
      input: inputName,
      room: room.root.visible,
      player: world.player.position.toArray(),
      yaw: world.player.rotation.y,
      head: world.camera.getWorldPosition(new Vector3()).toArray(),
      toys: Object.fromEntries(toys.map((t) => [t.entity.object3D!.name, {
        at: t.entity.object3D!.getWorldPosition(new Vector3()).toArray(),
        held: t.entity.hasComponent(Grabbed),
      }])),
    }),
  });
}
