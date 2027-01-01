/** 세상에 놓이는 물건: 물리, 잡기, 성질. */
import {
  BoxGeometry, ConeGeometry, CylinderGeometry, Group, Grabbed, MathUtils, Mesh, MeshStandardMaterial, OneHandGrabbable,
  PhysicsBody, PhysicsShape, PhysicsState, PhysicsSystem, Quaternion, SphereGeometry, TorusGeometry, Vector3, Box3,
  type Entity, type Object3D, type World,
} from '@iwsdk/core';
import type { MadeObject, Part, Trait } from './protocol.js';

export type Motion = 'dynamic' | 'static' | 'kinematic' | 'none';
export interface Thing {
  id: string;
  name: string;
  entity: Entity;
  object: Object3D;
  size: Vector3;
  traits: Set<Trait>;
  motion: Motion;
  held: boolean;
  /** 끈끈이에 붙은 상태면 붙어 있는 물건과 상대 위치. */
  stuck: { to: Thing; offset: Vector3; turn: Quaternion } | null;
  last: Vector3;
  speed: number;
}

const box = new Box3();
const IDENTITY = new Quaternion();

function partMesh(p: Part): Mesh {
  const [x, y, z] = p.size;
  const geometry =
    p.shape === 'ball' ? new SphereGeometry(0.5, 24, 16)
    : p.shape === 'cylinder' ? new CylinderGeometry(0.5, 0.5, 1, 24)
    : p.shape === 'cone' ? new ConeGeometry(0.5, 1, 24)
    : p.shape === 'ring' ? new TorusGeometry(0.4, 0.1, 10, 28)
    : new BoxGeometry(1, 1, 1);
  const m = new Mesh(geometry, new MeshStandardMaterial({ color: p.color, roughness: 0.6 }));
  m.scale.set(x, y, z);
  m.position.set(...p.pos);
  m.rotation.set(...(p.rot.map(MathUtils.degToRad) as [number, number, number]));
  return m;
}

/** AI가 적은 도형들을 물건으로 조립한다. 원점은 물건의 한가운데로 옮긴다. */
export function assemble(made: MadeObject, maxSize: number): { group: Group; size: Vector3 } {
  const inner = new Group();
  for (const p of made.parts) {
    const m = partMesh(p);
    if (made.traits.includes('glowing') || made.traits.includes('warm')) {
      const mat = m.material as MeshStandardMaterial;
      mat.emissive.copy(mat.color);
      mat.emissiveIntensity = made.traits.includes('glowing') ? 0.9 : 0.35;
    }
    inner.add(m);
  }
  box.setFromObject(inner);
  const size = box.getSize(new Vector3());
  const longest = Math.max(size.x, size.y, size.z);
  const k = longest > maxSize ? maxSize / longest : longest < 0.03 ? 0.03 / longest : 1;
  const centre = box.getCenter(new Vector3());
  inner.scale.setScalar(k);
  inner.position.copy(centre).multiplyScalar(-k);
  const group = new Group();
  group.add(inner);
  return { group, size: size.multiplyScalar(k).max(new Vector3(0.012, 0.012, 0.012)) };
}

export class Things {
  readonly all = new Map<string, Thing>();
  gravity = 1;
  constructor(private readonly world: World) {}

  add(id: string, name: string, object: Object3D, size: Vector3, motion: Motion, traits: Trait[] = [], grabbable = false): Thing {
    object.name = id;
    const entity = this.world.createTransformEntity(object);
    const thing: Thing = {
      id, name, entity, object, size: size.clone(), traits: new Set(traits), motion: 'none', held: false, stuck: null,
      last: object.position.clone(), speed: 0,
    };
    this.all.set(id, thing);
    this.setMotion(thing, motion);
    if (grabbable) entity.addComponent(OneHandGrabbable);
    return thing;
  }

  setGrabbable(t: Thing, on: boolean): void {
    if (on === t.entity.hasComponent(OneHandGrabbable)) return;
    if (on) t.entity.addComponent(OneHandGrabbable);
    else t.entity.removeComponent(OneHandGrabbable);
  }

  /** 물리 몸체를 새로 만든다(크기나 성질이 바뀐 뒤에도 부른다). */
  setMotion(t: Thing, motion: Motion): void {
    if (t.entity.hasComponent(PhysicsBody)) t.entity.removeComponent(PhysicsBody);
    if (t.entity.hasComponent(PhysicsShape)) t.entity.removeComponent(PhysicsShape);
    t.motion = motion;
    if (motion === 'none') return;
    t.entity.addComponent(PhysicsShape, {
      shape: 'Box', dimensions: [t.size.x, t.size.y, t.size.z], density: 1,
      friction: t.traits.has('slippery') ? 0.02 : 0.7, restitution: t.traits.has('bouncy') ? 0.85 : 0.05,
    });
    t.entity.addComponent(PhysicsBody, {
      state: motion === 'static' ? PhysicsState.Static : motion === 'kinematic' ? PhysicsState.Kinematic : PhysicsState.Dynamic,
      gravityFactor: this.pull(t), linearDamping: t.traits.has('floaty') ? 1.2 : 0.05, angularDamping: 0.6,
    });
  }

  private pull(t: Thing): number {
    return t.traits.has('floaty') ? -0.05 : this.gravity;
  }

  setGravity(g: number): void {
    this.gravity = g;
    for (const t of this.all.values()) if (t.motion === 'dynamic') t.entity.setValue(PhysicsBody, 'gravityFactor', this.pull(t));
  }

  moveTo(t: Thing, position: Vector3, turn: Quaternion = IDENTITY): void {
    t.object.position.copy(position);
    t.object.quaternion.copy(turn);
    t.last.copy(position);
    if (t.motion !== 'none') {
      this.world.getSystem(PhysicsSystem)?.setBodyTransform(t.entity, { position, quaternion: turn }, { resetVelocity: true });
    }
  }

  stick(t: Thing, to: Thing): void {
    this.setMotion(t, 'none');
    const inv = to.object.quaternion.clone().invert();
    t.stuck = {
      to, offset: t.object.position.clone().sub(to.object.position).applyQuaternion(inv), turn: inv.multiply(t.object.quaternion),
    };
  }

  remove(t: Thing): void {
    this.all.delete(t.id);
    t.entity.dispose();
  }

  /** 매 프레임: 잡힘, 속도, 붙어서 따라가기. */
  update(delta: number): void {
    for (const t of this.all.values()) {
      t.held = t.entity.hasComponent(Grabbed);
      if (t.stuck) {
        const { to, offset, turn } = t.stuck;
        t.object.position.copy(offset).applyQuaternion(to.object.quaternion).add(to.object.position);
        t.object.quaternion.copy(to.object.quaternion).multiply(turn);
      }
      if (delta > 0) t.speed = t.last.distanceTo(t.object.position) / delta;
      t.last.copy(t.object.position);
    }
  }

  /** 두 물건의 겉면 사이 거리(축에 나란한 상자로 어림). */
  gap(a: Thing, b: Thing): number {
    boxA.setFromObject(a.object);
    boxB.setFromObject(b.object);
    const dx = Math.max(0, boxA.min.x - boxB.max.x, boxB.min.x - boxA.max.x);
    const dy = Math.max(0, boxA.min.y - boxB.max.y, boxB.min.y - boxA.max.y);
    const dz = Math.max(0, boxA.min.z - boxB.max.z, boxB.min.z - boxA.max.z);
    return Math.hypot(dx, dy, dz);
  }
}
const boxA = new Box3();
const boxB = new Box3();
