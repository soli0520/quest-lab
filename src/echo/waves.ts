/**
 * 소리의 파동. 세상은 완전히 검고, 파동이 지나간 곳만 잠깐 보인다.
 * 화면(셰이더)과 게임 규칙(누가 들었는지, 무엇이 보이는지)이 같은 파동 목록을 쓴다.
 */
import { Color, DoubleSide, ShaderMaterial, Vector3, Vector4 } from '@iwsdk/core';

export const MAX_WAVES = 12;
export const SPEED = 4.2; // 파동이 퍼지는 속도(m/s). 눈으로 따라갈 수 있게 실제 소리보다 훨씬 느리다
export const MEMORY = 2.8; // 파동이 지난 뒤 모루가 그곳을 기억하는 시간(초). 멀리 걷게 하면 그 사이 잊는다
const MAX_PITS = 8;

export type Tint = 'player' | 'moru' | 'ear' | 'bell';
const TINTS: Record<Tint, string> = { player: '#8fd8ff', moru: '#7dffc8', ear: '#ff4f8b', bell: '#ffcf6b' };

export interface Wave {
  at: Vector3;
  born: number;
  radius: number;
  strength: number;
  /** 듣는 쪽이 반응하는 소리인지. 발소리나 종소리는 보이기만 한다. */
  heard: boolean;
}

export class Waves {
  readonly list: Wave[] = Array.from({ length: MAX_WAVES }, () => ({ at: new Vector3(), born: -99, radius: 0, strength: 0, heard: false }));
  time = 0;
  /** 1이면 세상 전체가 보인다(성공했을 때). */
  dawn = 0;
  private readonly uniforms = {
    uTime: { value: 0 },
    uDawn: { value: 0 },
    uWave: { value: Array.from({ length: MAX_WAVES }, () => new Vector4(0, 0, 0, -99)) },
    uInfo: { value: Array.from({ length: MAX_WAVES }, () => new Vector4()) }, // rgb = 색 x 세기, w = 반경
    uPits: { value: Array.from({ length: MAX_PITS }, () => new Vector3(0, 0, -1)) },
  };
  private readonly tint = new Color();

  setPits(pits: readonly { x: number; z: number; r: number }[]): void {
    this.uniforms.uPits.value.forEach((v, i) => (pits[i] ? v.set(pits[i].x, pits[i].z, pits[i].r) : v.set(0, 0, -1)));
  }

  emit(at: Vector3, radius: number, strength: number, tint: Tint, heard: boolean): Wave {
    // 가장 오래된 칸을 쓴다. 듣는 소리는 되도록 남긴다.
    let slot = 0;
    let best = Infinity;
    this.list.forEach((w, i) => {
      const score = w.born + (w.heard ? 2.5 : 0);
      if (score < best) { best = score; slot = i; }
    });
    const w = this.list[slot];
    w.at.copy(at);
    w.born = this.time;
    w.radius = radius;
    w.strength = strength;
    w.heard = heard;
    this.uniforms.uWave.value[slot].set(at.x, at.y, at.z, this.time);
    this.tint.set(TINTS[tint]).multiplyScalar(strength);
    this.uniforms.uInfo.value[slot].set(this.tint.r, this.tint.g, this.tint.b, radius);
    return w;
  }

  clear(): void {
    for (const w of this.list) { w.born = -99; w.heard = false; }
    for (const v of this.uniforms.uWave.value) v.w = -99;
  }

  update(delta: number): void {
    this.time += delta;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uDawn.value = this.dawn;
  }

  /** 이 자리가 지금 얼마나 밝은지(0~1). 모루나 괴물처럼 셰이더를 쓰지 않는 것을 비추는 데 쓴다. */
  glowAt(p: Vector3): number {
    let sum = this.dawn;
    for (const w of this.list) {
      const age = this.time - w.born;
      const d = w.at.distanceTo(p);
      if (d > w.radius || age < d / SPEED) continue;
      sum += w.strength * Math.exp(-(age - d / SPEED) / 1.5) * (1 - d / w.radius) ** 0.5;
    }
    return Math.min(1, sum);
  }

  /** 모루가 이 자리를 아직 기억하는지. */
  remembers(p: Vector3): boolean {
    return this.dawn > 0.5 || this.list.some((w) => {
      if (w.radius < 1) return false; // 발소리만큼 작은 빛으로는 앞이 안 보인다
      const since = this.time - w.born - w.at.distanceTo(p) / SPEED;
      return since >= 0 && since < MEMORY && w.at.distanceTo(p) < w.radius;
    });
  }

  /** 파동이 비출 때만 보이는 재질. floor를 켜면 구멍 자리를 뚫는다. */
  material(color: string, opts: { floor?: boolean; base?: number; grid?: number } = {}): ShaderMaterial {
    return new ShaderMaterial({
      side: DoubleSide,
      uniforms: {
        ...this.uniforms,
        uColor: { value: new Color(color) },
        uBase: { value: opts.base ?? 0 },
        uGrid: { value: opts.grid ?? 4 },
        uFloor: { value: opts.floor ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec3 vNormalW;
        void main() {
          #include <begin_vertex>
          #include <project_vertex>
          vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uDawn, uBase, uGrid, uFloor;
        uniform vec3 uColor;
        uniform vec4 uWave[${MAX_WAVES}];
        uniform vec4 uInfo[${MAX_WAVES}];
        uniform vec3 uPits[${MAX_PITS}];
        varying vec3 vWorld;
        varying vec3 vNormalW;
        float lines(vec2 p) {
          vec2 g = abs(fract(p * uGrid) - 0.5);
          vec2 w = fwidth(p * uGrid) * 1.2;
          vec2 l = smoothstep(0.5 - w - 0.02, vec2(0.5), g);
          // 멀어서 격자가 뭉개지는 곳은 고른 밝기로 바꿔 깜빡임을 막는다.
          return mix(max(l.x, l.y), 0.3, clamp(max(w.x, w.y) * 2.0, 0.0, 1.0));
        }
        void main() {
          float edge = 0.0;
          if (uFloor > 0.5) {
            for (int i = 0; i < ${MAX_PITS}; i++) {
              if (uPits[i].z < 0.0) continue;
              float d = distance(vWorld.xz, uPits[i].xy) - uPits[i].z;
              if (d < 0.0) discard;
              edge = max(edge, exp(-d * 9.0));
            }
          }
          vec3 n = abs(vNormalW);
          vec2 p = n.y > 0.6 ? vWorld.xz : (n.x > n.z ? vWorld.zy : vWorld.xy);
          float tone = 0.2 + 0.8 * lines(p);
          tone *= 0.72 + 0.28 * vNormalW.y;
          vec3 light = vec3(uBase);
          for (int i = 0; i < ${MAX_WAVES}; i++) {
            float age = uTime - uWave[i].w;
            if (age > 9.0) continue;
            float d = distance(vWorld, uWave[i].xyz);
            float R = uInfo[i].w;
            if (d > R) continue;
            float since = age - d / ${SPEED.toFixed(2)};
            float fade = 1.0 - smoothstep(R * 0.5, R, d);
            float ring = exp(-pow(since * 7.0, 2.0));
            float after = since > 0.0 ? exp(-since / 1.5) * 0.8 : 0.0;
            light += uInfo[i].rgb * fade * (ring * 0.9 + after);
          }
          vec3 surface = mix(uColor, vec3(1.0, 0.25, 0.12), edge);
          vec3 seen = surface * tone * (1.0 + edge * 1.5) * (light * 1.5);
          seen += surface * (0.35 + 0.65 * tone) * uDawn * 0.95;
          gl_FragColor = vec4(min(seen, vec3(1.0)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }
}
