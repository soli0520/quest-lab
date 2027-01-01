/** 스테이지의 고정 소품: 케이크, 선반, 잠든 고양이, 열쇠. 모두 한가운데가 원점이다. */
import {
  BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry,
  TorusGeometry, Vector3, type BufferGeometry,
} from '@iwsdk/core';

const std = (color: string, roughness = 0.7, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const put = (g: Group, geo: BufferGeometry, mat: MeshStandardMaterial, x: number, y: number, z: number): Mesh => {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
};

export const CAKE_SIZE = new Vector3(0.16, 0.11, 0.16);
export function makeCake(): Group {
  const g = new Group();
  const cream = std('#fff3ea', 0.5);
  put(g, new CylinderGeometry(0.08, 0.08, 0.034, 36), std('#e7b06a'), 0, -0.038, 0);
  put(g, new CylinderGeometry(0.081, 0.081, 0.01, 36), cream, 0, -0.016, 0);
  put(g, new CylinderGeometry(0.08, 0.08, 0.03, 36), std('#e7b06a'), 0, 0.004, 0);
  put(g, new CylinderGeometry(0.083, 0.081, 0.014, 36), std('#ff9fb5', 0.4), 0, 0.025, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    put(g, new SphereGeometry(0.013, 12, 10), cream, Math.cos(a) * 0.063, 0.036, Math.sin(a) * 0.063);
  }
  put(g, new SphereGeometry(0.019, 18, 14), std('#e0263c', 0.25), 0, 0.045, 0);
  return g;
}

export const BOARD_SIZE = new Vector3(0.44, 0.03, 0.4);
/** 아래에서도 케이크가 보이도록 유리로 만든 선반. */
export function makeBoard(): Group {
  const g = new Group();
  const { x, y, z } = BOARD_SIZE;
  const glass = new MeshStandardMaterial({ color: '#bfe6f2', roughness: 0.1, transparent: true, opacity: 0.28, depthWrite: false });
  put(g, new BoxGeometry(x - 0.03, y * 0.6, z - 0.03), glass, 0, 0, 0);
  const rim = std('#8a5a34');
  for (const s of [-1, 1]) {
    put(g, new BoxGeometry(x, y, 0.02), rim, 0, 0, (s * (z - 0.02)) / 2);
    put(g, new BoxGeometry(0.02, y, z), rim, (s * (x - 0.02)) / 2, 0, 0);
  }
  return g;
}

export const KEY_SIZE = new Vector3(0.05, 0.014, 0.15);
/** 고리가 +Z(플레이어 쪽)를 향해 누워 있는 열쇠. */
export function makeKey(): Group {
  const g = new Group();
  const gold = new MeshStandardMaterial({ color: '#f2c14e', emissive: '#8a5a00', emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.7 });
  const ring = put(g, new TorusGeometry(0.023, 0.0065, 10, 28), gold, 0, 0, 0.05);
  ring.rotation.x = Math.PI / 2;
  const shaft = put(g, new CylinderGeometry(0.006, 0.006, 0.1, 12), gold, 0, 0, -0.022);
  shaft.rotation.x = Math.PI / 2;
  put(g, new BoxGeometry(0.022, 0.008, 0.01), gold, 0.013, 0, -0.064);
  put(g, new BoxGeometry(0.016, 0.008, 0.01), gold, 0.01, 0, -0.045);
  return g;
}

export const CAT_SIZE = new Vector3(0.34, 0.17, 0.27);
export interface Cat {
  root: Group;
  /** 숨쉬기, 귀 움직임, 깨어남. alert: 0 깊은 잠, 1 깸. */
  pose(time: number, alert: number, crawling: boolean): void;
}
export function makeCat(): Cat {
  const root = new Group();
  const fur = std('#e79a4f', 0.95);
  const dark = std('#c26f2b', 0.95);
  const white = std('#fff4e6', 0.95);
  const ink = std('#3a2418', 0.6);
  const body = new Group();
  const torso = put(body, new SphereGeometry(0.5, 32, 22), fur, 0.01, 0, 0);
  torso.scale.set(0.31, 0.165, 0.24);
  for (const [x, w] of [[-0.045, 0.2], [0.02, 0.215], [0.085, 0.185]]) {
    const stripe = put(body, new TorusGeometry(0.5, 0.045, 8, 32, Math.PI), dark, x, 0.004, 0);
    stripe.rotation.y = Math.PI / 2;
    stripe.scale.set(w * 1.07, 0.158, 0.16);
  }
  root.add(body);
  const head = new Group();
  const skull = put(head, new SphereGeometry(0.062, 28, 20), fur, 0, 0, 0);
  skull.scale.set(1.1, 0.88, 0.95);
  const muzzle = put(head, new SphereGeometry(0.026, 18, 14), white, 0, -0.016, 0.046);
  muzzle.scale.set(1.25, 0.8, 0.8);
  put(head, new SphereGeometry(0.006, 10, 8), std('#e8798b'), 0, -0.004, 0.067);
  const ears = [-1, 1].map((s) => {
    const ear = put(head, new ConeGeometry(0.023, 0.045, 4), dark, s * 0.04, 0.055, 0);
    ear.rotation.z = -s * 0.25;
    return ear;
  });
  const lids = [-1, 1].map((s) => {
    const lid = put(head, new CapsuleGeometry(0.0028, 0.018, 4, 8), ink, s * 0.027, 0.008, 0.055);
    lid.rotation.z = Math.PI / 2 + s * 0.25;
    return lid;
  });
  const eyes = [-1, 1].map((s) => {
    const eye = put(head, new SphereGeometry(0.0125, 16, 12), new MeshStandardMaterial({ color: '#b9f06a', emissive: '#7fb52d', emissiveIntensity: 0.6 }), s * 0.027, 0.01, 0.05);
    const pupil = put(head, new SphereGeometry(0.006, 10, 8), ink, s * 0.027, 0.01, 0.06);
    eye.visible = pupil.visible = false;
    return [eye, pupil];
  }).flat();
  head.position.set(-0.115, -0.022, 0.085);
  head.rotation.set(0.15, -0.25, 0.22);
  root.add(head);
  const tail = put(root, new TorusGeometry(0.13, 0.019, 10, 32, 2.7), dark, 0.02, -0.062, 0.01);
  tail.rotation.set(Math.PI / 2, 0, -0.75);
  for (const x of [-0.06, -0.01]) {
    const paw = put(root, new CapsuleGeometry(0.017, 0.035, 6, 12), white, x, -0.066, 0.115);
    paw.rotation.set(Math.PI / 2, 0, 0.5);
  }
  return {
    root,
    pose(time, alert, crawling) {
      const awake = alert >= 1;
      const breath = Math.sin(time * (awake ? 7 : 1.7));
      body.scale.set(1 + breath * 0.008, 1 + breath * 0.035, 1);
      body.position.x = crawling ? Math.sin(time * 6) * 0.006 : 0;
      tail.rotation.z = -0.75 + Math.sin(time * (1 + alert * 7)) * (0.03 + alert * 0.16);
      ears.forEach((e, i) => { e.rotation.x = alert > 0.15 ? Math.sin(time * 19 + i * 2) * 0.3 * alert : 0; });
      head.position.y = -0.022 + (awake ? 0.075 : alert * 0.02);
      for (const l of lids) l.visible = !awake;
      for (const e of eyes) e.visible = awake;
    },
  };
}
