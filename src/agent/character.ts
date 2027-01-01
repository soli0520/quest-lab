/** 작업실의 NPC "모루". 손이 몸에서 떨어져 떠 있어서, 몸짓만으로 상태가 읽힌다. */
import {
  BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Group, LatheGeometry, MathUtils, Mesh,
  MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from '@iwsdk/core';
import type { Phase } from './state.js';

const HALO: Record<Phase, string> = {
  idle: '#9fb4c9', listening: '#3fa9ff', thinking: '#a77bff', reading: '#ffc23d',
  building: '#ff7a3d', presenting: '#3ddc97', speaking: '#3ddc97', confused: '#ff5d7a',
};
/** 망치질 한 번의 길이(초). */
export const HIT_SECONDS = 0.62;
/** 작업대 위에서 물건을 만드는 자리(NPC 기준). */
export const BUILD_AT = new Vector3(0, 0.8, 0.5);

const std = (color: string, roughness = 0.55, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const glow = (color: string, k = 1) => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k });

export class Character {
  readonly root = new Group();
  phase: Phase = 'idle';
  /** 얼어붙으면 모든 몸짓을 멈춘다. */
  frozen = false;
  /** 망치가 닿는 순간 불린다. */
  onHit: () => void = () => {};

  private readonly body = new Group();
  private readonly head = new Group();
  private readonly hands = [new Group(), new Group()]; // 0 왼손(-X), 1 오른손(+X)
  private readonly eyes: Mesh[] = [];
  private readonly brows: Mesh[] = [];
  private readonly mouth: Mesh;
  private readonly halo: Mesh<TorusGeometry, MeshStandardMaterial>;
  private readonly hammer = new Group();
  private readonly book = new Group();
  private readonly page = new Group();

  private readonly goal = [new Vector3(), new Vector3()];
  private readonly look = new Vector3();
  private readonly haloColor = new Color();
  private t = 0;
  private inPhase = 0;
  private blink = 2;
  private hitCount = 0;
  private toss = 0;

  constructor() {
    this.root.name = 'npc-moru';
    const shell = std('#f3e9d8', 0.45);
    const dark = std('#1c2430', 0.2);
    const apron = std('#d9603b', 0.8);

    // 몸통: 물방울 모양 + 앞치마
    const profile = [[0, 0.42], [0.15, 0.43], [0.23, 0.52], [0.25, 0.66], [0.22, 0.82], [0.15, 0.98], [0.08, 1.06], [0, 1.08]]
      .map(([x, y]) => new Vector2(x, y));
    this.body.add(new Mesh(new LatheGeometry(profile, 40), shell));
    const apronMesh = new Mesh(
      new LatheGeometry(profile.slice(2, 6).map((p) => new Vector2(p.x + 0.008, p.y)), 32, -1, 2), apron);
    const pocket = new Mesh(new BoxGeometry(0.15, 0.08, 0.02), std('#b94c2b', 0.8));
    pocket.position.set(0, 0.68, 0.256);
    this.body.add(apronMesh, pocket);

    // 머리
    this.head.position.y = 1.1;
    const skull = new Mesh(new SphereGeometry(0.215, 40, 28), shell);
    skull.position.y = 0.19;
    skull.scale.set(1.1, 0.92, 0.96);
    const face = new Mesh(new SphereGeometry(0.2175, 40, 24, Math.PI / 2 - 0.92, 1.84, 1.02, 1.0), dark);
    face.position.copy(skull.position);
    face.scale.copy(skull.scale);
    this.head.add(skull, face);
    const eyeMat = glow('#8ff5ff', 1.1);
    for (const s of [-1, 1]) {
      const eye = new Mesh(new CapsuleGeometry(0.019, 0.024, 6, 14), eyeMat);
      eye.position.set(s * 0.075, 0.2, 0.198);
      eye.scale.z = 0.4;
      const brow = new Mesh(new CapsuleGeometry(0.006, 0.042, 4, 8), eyeMat);
      brow.position.set(s * 0.078, 0.253, 0.196);
      const ear = new Mesh(new CylinderGeometry(0.055, 0.065, 0.04, 24), apron);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(s * 0.238, 0.19, 0);
      this.eyes.push(eye);
      this.brows.push(brow);
      this.head.add(eye, brow, ear);
    }
    this.mouth = new Mesh(new SphereGeometry(0.02, 16, 12), eyeMat);
    this.mouth.position.set(0, 0.142, 0.2);
    // 귀에 꽂은 연필
    const pencil = new Group();
    const wood = new Mesh(new CylinderGeometry(0.009, 0.009, 0.17, 6), std('#f2b632'));
    const nib = new Mesh(new ConeGeometry(0.009, 0.028, 6), std('#3a3030'));
    nib.position.y = 0.099;
    pencil.add(wood, nib);
    pencil.position.set(0.25, 0.27, 0.02);
    pencil.rotation.set(1.15, 0, 0.1);
    this.head.add(this.mouth, pencil);

    this.halo = new Mesh(new TorusGeometry(0.12, 0.011, 10, 40), glow('#9fb4c9', 1.2));
    this.halo.position.y = 0.47;
    this.halo.rotation.x = Math.PI / 2;
    this.head.add(this.halo);

    // 손
    const glove = std('#fff7ea', 0.6);
    this.hands.forEach((hand, i) => {
      const palm = new Mesh(new SphereGeometry(0.058, 24, 18), glove);
      palm.scale.set(0.95, 0.85, 1.1);
      const thumb = new Mesh(new CapsuleGeometry(0.018, 0.03, 4, 10), glove);
      thumb.position.set(i ? -0.045 : 0.045, 0.025, 0.02);
      thumb.rotation.z = i ? 0.8 : -0.8;
      const cuff = new Mesh(new TorusGeometry(0.036, 0.014, 8, 20), apron);
      cuff.position.z = -0.052;
      hand.add(palm, thumb, cuff);
      this.root.add(hand);
    });

    const grip = new Mesh(new CylinderGeometry(0.013, 0.015, 0.26, 12), std('#9a6a3c'));
    grip.rotation.x = Math.PI / 2;
    grip.position.z = 0.1;
    const iron = new Mesh(new BoxGeometry(0.06, 0.13, 0.06), std('#6d7885', 0.3, 0.7));
    iron.position.z = 0.22;
    this.hammer.add(grip, iron);
    this.hands[1].add(this.hammer);

    for (const s of [-1, 1]) {
      const cover = new Mesh(new BoxGeometry(0.17, 0.012, 0.23), std('#2f6f8f', 0.7));
      const pages = new Mesh(new BoxGeometry(0.155, 0.018, 0.21), std('#fbf6e9', 0.9));
      pages.position.y = 0.014;
      const half = new Group();
      half.add(cover, pages);
      half.position.x = s * 0.083;
      half.rotation.z = s * 0.14;
      this.book.add(half);
    }
    const leaf = new Mesh(new BoxGeometry(0.15, 0.002, 0.205), std('#fffdf5', 0.9));
    leaf.position.x = 0.076;
    this.page.add(leaf);
    this.page.position.y = 0.03;
    this.book.add(this.page);
    this.root.add(this.body, this.head, this.book);
    this.setPhase('idle');
    for (let i = 0; i < 2; i++) this.hands[i].position.copy(this.goal[i]);
  }

  setPhase(phase: Phase): void {
    this.phase = phase;
    this.inPhase = 0;
    this.hitCount = 0;
    this.hammer.visible = phase === 'building';
    this.book.visible = phase === 'reading';
    this.haloColor.set(HALO[phase]);
    this.setGoals();
  }

  /** 생각을 구겨 던지는 몸짓. */
  throwAway(): void {
    this.toss = 0.55;
  }

  private hand(i: number, x: number, y: number, z: number): void {
    this.goal[i].set(i ? x : -x, y, z);
  }

  private setGoals(): void {
    const t = this.inPhase;
    switch (this.phase) {
      case 'listening':
        this.hand(0, 0.24, 0.87, 0.36);
        this.hand(1, 0.33, 1.33, 0.07);
        break;
      case 'thinking':
        this.hand(0, 0.02, 0.95, 0.31);
        // 턱을 괴다가 가끔 머리를 긁는다.
        if (t % 5 > 3.4) this.hand(1, 0.2 + Math.sin(t * 17) * 0.025, 1.52, 0.06);
        else this.hand(1, 0.07, 1.11 + Math.sin(t * 2.2) * 0.008, 0.25);
        break;
      case 'reading':
        this.hand(0, 0.19, 1.02, 0.4);
        this.hand(1, 0.19, 1.02, 0.4);
        break;
      case 'building': {
        this.hand(0, 0.2, 0.88, 0.47);
        if (this.hitCount % 7 === 6) this.hand(1, 0.1, 1.42, 0.2); // 이마의 땀 닦기
        else this.hand(1, 0.17, 0.94 + this.swing() * 0.24, 0.24);
        break;
      }
      case 'presenting':
        this.hand(0, 0.25, 0.9, 0.62);
        this.hand(1, 0.25, 0.9, 0.62);
        break;
      case 'speaking':
        this.hand(0, 0.3, 0.98 + Math.sin(t * 3.1) * 0.06, 0.34);
        this.hand(1, 0.3, 1.0 + Math.sin(t * 3.1 + 1.9) * 0.08, 0.34);
        break;
      case 'confused':
        this.hand(0, 0.43, 1.06, 0.2);
        this.hand(1, 0.43, 1.06, 0.2);
        break;
      default:
        this.hand(0, 0.24, 0.87, 0.36);
        this.hand(1, 0.24, 0.87, 0.36);
    }
    if (this.toss > 0) this.hand(1, this.toss > 0.3 ? 0.3 : 0.5, this.toss > 0.3 ? 1.5 : 1.75, this.toss > 0.3 ? 0.25 : -0.12);
  }

  /** 1 = 망치를 든 상태, 0 = 내려친 상태. */
  private swing(): number {
    const u = (this.inPhase % HIT_SECONDS) / HIT_SECONDS;
    return u < 0.68 ? MathUtils.smoothstep(u, 0, 0.6) : 1 - MathUtils.smoothstep(u, 0.68, 0.86);
  }

  /** viewer: 플레이어 머리의 월드 위치. */
  update(delta: number, viewer: Vector3): void {
    if (this.frozen) return;
    const dt = Math.min(delta, 0.1);
    const before = this.inPhase;
    this.t += dt;
    this.inPhase += dt;
    this.toss = Math.max(0, this.toss - dt);
    const t = this.inPhase;
    const p = this.phase;

    if (p === 'building') {
      const strike = (s: number) => Math.floor(s / HIT_SECONDS + 1 - 0.86);
      if (strike(t) > strike(before)) {
        const wiping = this.hitCount % 7 === 6;
        this.hitCount++;
        if (!wiping) this.onHit();
      }
    }
    this.setGoals();
    const fast = p === 'building' || this.toss > 0 ? 26 : 9;
    for (let i = 0; i < 2; i++) this.hands[i].position.lerp(this.goal[i], 1 - Math.exp(-fast * dt));
    this.hammer.rotation.x = -this.swing() * 1.15 + 0.12;

    // 머리: 일할 때는 일을 보고, 대화할 때는 상대를 본다.
    let yaw = 0;
    let pitch = 0;
    let roll = 0;
    let lean = 0;
    if (p === 'thinking') {
      yaw = Math.sin(t * 0.8) * 0.42;
      pitch = -0.2 + Math.sin(t * 1.3) * 0.05;
      roll = Math.sin(t * 0.8) * 0.1;
    } else if (p === 'reading') {
      yaw = Math.sin(t * 2.4) * 0.13;
      pitch = 0.34;
    } else if (p === 'building') {
      pitch = this.hitCount % 7 === 6 ? -0.1 : 0.3 + (1 - this.swing()) * 0.08;
      lean = 0.1;
    } else {
      this.root.worldToLocal(this.look.copy(viewer));
      yaw = MathUtils.clamp(Math.atan2(this.look.x, this.look.z), -0.8, 0.8);
      pitch = MathUtils.clamp(-Math.atan2(this.look.y - 1.3, Math.hypot(this.look.x, this.look.z)), -0.4, 0.35);
      if (p === 'listening') { roll = -0.2; lean = 0.13; }
      if (p === 'confused') roll = 0.28;
      if (p === 'speaking') pitch += Math.sin(t * 5) * 0.03;
    }
    const k = 1 - Math.exp(-7 * dt);
    this.head.rotation.x += (pitch - this.head.rotation.x) * k;
    this.head.rotation.y += (yaw - this.head.rotation.y) * k;
    this.head.rotation.z += (roll - this.head.rotation.z) * k;
    this.body.rotation.x += (lean - this.body.rotation.x) * k;
    this.head.position.z += (lean * 1.05 - this.head.position.z) * k;
    this.head.position.y = 1.1 + Math.sin(this.t * 1.8) * 0.006;
    this.body.scale.y = 1 + Math.sin(this.t * 1.8) * 0.006;

    // 표정
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.8 + Math.random() * 3;
    const happy = p === 'presenting' || p === 'speaking';
    const open = this.blink < 0 ? 0.1 : happy ? 0.55 : p === 'listening' ? 1.25 : p === 'building' ? 0.7 : 1;
    const gaze = p === 'thinking' ? 0.016 : p === 'reading' || p === 'building' ? -0.014 : 0;
    this.eyes.forEach((eye, i) => {
      eye.scale.y += (open - eye.scale.y) * (1 - Math.exp(-28 * dt));
      eye.position.y = 0.2 + gaze;
      const s = i ? 1 : -1;
      const furrow = p === 'thinking' || p === 'building' ? 0.3 : p === 'confused' ? -0.4 : -0.06;
      this.brows[i].rotation.z = Math.PI / 2 + s * furrow;
      this.brows[i].position.y = p === 'listening' ? 0.264 : p === 'thinking' && i ? 0.262 : 0.25;
    });
    const talk = p === 'speaking' ? 0.5 + Math.abs(Math.sin(t * 11)) * 0.8 : p === 'listening' ? 0.6 : 0.22;
    this.mouth.scale.set(p === 'thinking' ? 0.6 : happy ? 1.3 : 0.95, talk, 0.35);

    // 상태 고리
    this.halo.material.color.lerp(this.haloColor, k);
    this.halo.material.emissive.copy(this.halo.material.color);
    this.halo.rotation.set(Math.PI / 2 + (p === 'thinking' ? Math.sin(t * 3) * 0.5 : 0), p === 'thinking' ? Math.cos(t * 3) * 0.5 : 0, 0);
    this.halo.scale.setScalar(p === 'listening' ? 1 + Math.sin(t * 6) * 0.1 : 1);

    // 책
    this.book.position.set(0, 1.03, 0.42);
    this.book.rotation.x = 0.75;
    const flip = (t % 1.3) / 1.3;
    this.page.rotation.z = MathUtils.smoothstep(flip, 0.55, 0.95) * Math.PI;
  }
}
