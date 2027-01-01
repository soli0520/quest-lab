/** NPC가 만드는 물건: 작업대 위의 작은 것과, 방에 놓이는 큰 것. */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PointLight, SphereGeometry, TorusGeometry, Vector3 } from '@iwsdk/core';
import { makeProp } from '../blocks/props/props.js';
import type { Creation } from './brain.js';

const FLOWERS = ['rose', 'tulip', 'daisy', 'sunflower', 'lavender', 'lily'];

function moon(radius: number, lit: boolean): Group {
  const g = new Group();
  const skin = new MeshStandardMaterial({ color: '#fff1c4', emissive: '#ffdf8a', emissiveIntensity: lit ? 0.75 : 0.35, roughness: 0.9 });
  const pit = new MeshStandardMaterial({ color: '#d9c48c', emissive: '#c9a95a', emissiveIntensity: 0.3, roughness: 1 });
  const ball = new Mesh(new SphereGeometry(radius, 40, 28), skin);
  ball.position.y = radius;
  g.add(ball);
  const n = new Vector3();
  for (const [x, y, s] of [[-0.35, 0.4, 0.3], [0.35, 0.15, 0.2], [0, -0.35, 0.26], [0.25, 0.6, 0.14], [-0.55, -0.15, 0.16], [0.5, -0.4, 0.15]]) {
    n.set(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))).normalize();
    const crater = new Mesh(new SphereGeometry(radius * s, 20, 10), pit);
    crater.scale.z = 0.12;
    crater.position.copy(n).multiplyScalar(radius * 0.985);
    crater.position.y += radius;
    crater.lookAt(n.x * 9, n.y * 9 + radius, n.z * 9);
    g.add(crater);
  }
  return g;
}

function flowers(count: number, spread: number, scale: number): Group {
  const g = new Group();
  for (let i = 0; i < count; i++) {
    const f = makeProp('flower', { variant: FLOWERS[i % FLOWERS.length], seed: i, scale });
    const r = spread * Math.sqrt((i + 0.4) / count);
    f.position.set(Math.cos(i * 2.4) * r, 0, Math.sin(i * 2.4) * r);
    f.rotation.y = i * 1.7;
    g.add(f);
  }
  return g;
}

function mirror(): Group {
  const g = new Group();
  const frame = new Mesh(new TorusGeometry(0.1, 0.014, 12, 40), new MeshStandardMaterial({ color: '#c98b3c', metalness: 0.5, roughness: 0.35 }));
  const glass = new Mesh(new SphereGeometry(0.1, 32, 16), new MeshStandardMaterial({ color: '#d9ecf7', metalness: 1, roughness: 0.08 }));
  glass.scale.z = 0.05;
  const foot = new Mesh(new BoxGeometry(0.12, 0.02, 0.07), frame.material);
  const neck = new Mesh(new BoxGeometry(0.02, 0.05, 0.02), frame.material);
  foot.position.y = 0.01;
  neck.position.y = 0.04;
  frame.position.y = glass.position.y = 0.165;
  g.add(foot, neck, glass, frame);
  return g;
}

/** 작업대 위에 놓이는 크기(높이 30cm 안팎). */
export function makeSmall(kind: Creation): Group {
  if (kind === 'moon') return moon(0.11, false);
  if (kind === 'flowers') return flowers(6, 0.09, 0.45);
  if (kind === 'mirror') return mirror();
  const g = new Group();
  const tree = makeProp('tree', { variant: 'round' });
  tree.scale.multiplyScalar(0.34 / (tree.userData.size as Vector3).y);
  g.add(tree);
  return g;
}

/** 방 안에 놓이는 크기. 거울은 작업대 위에만 둔다. */
export function makeLarge(kind: Creation): Group | null {
  if (kind === 'tree') {
    const g = new Group();
    const tree = makeProp('tree', { variant: 'round' });
    tree.scale.multiplyScalar(2.3 / (tree.userData.size as Vector3).y);
    g.add(tree);
    return g;
  }
  if (kind === 'flowers') return flowers(26, 0.8, 1);
  if (kind === 'moon') {
    const g = moon(0.34, true);
    const light = new PointLight('#ffe3a0', 3, 6);
    light.position.set(0, 0.34, 0.6);
    g.add(light);
    return g;
  }
  return null;
}
