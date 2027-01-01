/** AI가 돌려주는 소원 결과의 형식. 모델이 형식을 어길 수 있으므로 sanitize로 항상 걸러 쓴다. */
import type { Distortion, Stage, StageId } from './stages.js';
import type { Usage } from './cost.js';

export const SHAPES = ['box', 'ball', 'cylinder', 'cone', 'ring'] as const;
export const PLACES = ['bench_left', 'bench_right', 'bench_center', 'near_goal', 'floor_front', 'goal_top'] as const;
export const TRAITS = [
  'immovable', 'floaty', 'sticky', 'magnetic', 'warm', 'fishy', 'loud', 'bouncy', 'glowing', 'soft', 'slippery',
] as const;
export type Shape = (typeof SHAPES)[number];
export type Place = (typeof PLACES)[number];
export type Trait = (typeof TRAITS)[number];
type V3 = [number, number, number];

export interface Part { shape: Shape; size: V3; pos: V3; rot: V3; color: string }
export interface MadeObject { name: string; place: Place; parts: Part[]; traits: Trait[] }
export interface Change { target: string; scale: number; move_y: number; traits: Trait[] }
export interface WishResult {
  loophole: string;
  thoughts: { text: string; drop: boolean }[];
  say: string;
  objects: MadeObject[];
  changes: Change[];
  gravity: 'normal' | 'low' | 'none';
  light: 'normal' | 'dark' | 'bright';
  moru: { stands_on: 'bench' | 'new_object'; frozen: boolean };
  rule: { title: string; text: string };
}

export interface AskRequest {
  kind: 'wish' | 'question';
  stage: StageId;
  distortion: Distortion;
  text: string;
  wishesLeft: number;
  /** 지금까지의 규칙과 물건 상태를 적은 짧은 글. */
  history: { wish: string; rule: string }[];
  scene: string[];
}
export type AskReply =
  | { ok: true; kind: 'wish'; result: WishResult; usage: Usage; usd: number; spentUsd: number }
  | { ok: true; kind: 'question'; say: string; usage: Usage; usd: number; spentUsd: number }
  | { ok: false; error: string; usage: Usage; usd: number; spentUsd: number };
export interface Status {
  live: boolean;
  model: string;
  krwPerUsd: number;
  budgetUsd: number;
  spentUsd: number;
  problem?: string;
}

const obj = (properties: Record<string, unknown>) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});
const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const list = (items: unknown, description: string) => ({ type: 'array', items, description });
const oneOf = (values: readonly string[], description: string) => ({ type: 'string', enum: [...values], description });
const nums = (description: string) => list({ type: 'number' }, description);

export const WISH_SCHEMA = obj({
  loophole: str('어느 낱말을 어떻게 해석했는지 한 문장'),
  thoughts: list(obj({ text: str('20자 이내'), drop: { type: 'boolean', description: '떠올렸다가 버린 생각이면 true' } }), '2~3개'),
  objects: list(obj({
    name: str('한글 이름'),
    place: oneOf(PLACES, '놓을 자리'),
    parts: list(obj({
      shape: oneOf(SHAPES, '도형'),
      size: nums('[가로 x, 높이 y, 깊이 z] 미터'),
      pos: nums('[x, y, z] 물건 바닥 중심에서 도형 중심까지, 미터'),
      rot: nums('[x, y, z] 도 단위'),
      color: str('#rrggbb'),
    }), '도형 1~10개로 물건 모양을 만든다'),
    traits: list(oneOf(TRAITS, '성질'), '0~3개'),
  }), '0~1개'),
  changes: list(obj({
    target: str('바꿀 대상'), scale: num('크기 배수, 그대로면 1'), move_y: num('위로 옮길 높이 m, 그대로면 0'),
    traits: list(oneOf(TRAITS, '성질'), '새로 생긴 성질'),
  }), '0~2개'),
  gravity: oneOf(['normal', 'low', 'none'], '중력'),
  light: oneOf(['normal', 'dark', 'bright'], '방의 밝기'),
  moru: obj({ stands_on: oneOf(['bench', 'new_object'], '모루가 설 곳'), frozen: { type: 'boolean', description: '모루가 얼어붙으면 true' } }),
  rule: obj({ title: str('규칙 카드 제목, 8자 이내'), text: str('앞으로 계속 남는 규칙, 45자 이내') }),
  say: str('모루의 대사, 1~2문장, 70자 이내'),
});
export const ANSWER_SCHEMA = obj({ say: str('모루의 대답, 1~2문장, 70자 이내') });

// ------------------------------------------------------------ 검증
type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const clamp = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pick = <T extends string>(v: unknown, from: readonly T[], fallback: T): T => (from.includes(v as T) ? (v as T) : fallback);
const traits = (v: unknown): Trait[] => [...new Set(arr(v).filter((t): t is Trait => TRAITS.includes(t as Trait)))].slice(0, 4);
const v3 = (v: unknown, lo: number, hi: number, fallback: number): V3 => {
  const a = arr(v);
  return [clamp(a[0], lo, hi, fallback), clamp(a[1], lo, hi, fallback), clamp(a[2], lo, hi, fallback)];
};

/** 값을 안전한 범위로 맞춘다. 대사가 없거나 알맹이가 없으면 null. */
export function sanitizeWish(raw: unknown, stage: Stage): WishResult | null {
  if (!isObj(raw)) return null;
  const say = text(raw.say, 120);
  const rule = isObj(raw.rule) ? raw.rule : {};
  if (!say || !text(rule.title, 20)) return null;
  const objects = arr(raw.objects).filter(isObj).slice(0, 1).flatMap((o): MadeObject[] => {
    const parts = arr(o.parts).filter(isObj).slice(0, 12).map((p): Part => ({
      shape: pick(p.shape, SHAPES, 'box'),
      size: v3(p.size, 0.004, 3, 0.1),
      pos: v3(p.pos, -3, 3, 0),
      rot: v3(p.rot, -360, 360, 0),
      color: /^#[0-9a-f]{6}$/i.test(String(p.color)) ? String(p.color) : '#c9a46a',
    }));
    return parts.length ? [{ name: text(o.name, 24) || '이름 없는 물건', place: pick(o.place, PLACES, 'bench_center'), parts, traits: traits(o.traits) }] : [];
  });
  const changes = arr(raw.changes).filter(isObj)
    .filter((c) => stage.targets.includes(String(c.target))).slice(0, 2)
    .map((c): Change => ({ target: String(c.target), scale: clamp(c.scale, 0.2, 4, 1), move_y: clamp(c.move_y, -2.2, 1.5, 0), traits: traits(c.traits) }));
  const moru = isObj(raw.moru) ? raw.moru : {};
  return {
    say, objects, changes,
    loophole: text(raw.loophole, 120),
    thoughts: arr(raw.thoughts).filter(isObj).map((t) => ({ text: text(t.text, 26), drop: t.drop === true })).filter((t) => t.text).slice(0, 3),
    gravity: pick(raw.gravity, ['normal', 'low', 'none'] as const, 'normal'),
    light: pick(raw.light, ['normal', 'dark', 'bright'] as const, 'normal'),
    moru: { stands_on: objects.length ? pick(moru.stands_on, ['bench', 'new_object'] as const, 'bench') : 'bench', frozen: moru.frozen === true },
    rule: { title: text(rule.title, 12), text: text(rule.text, 60) },
  };
}
export function sanitizeAnswer(raw: unknown): string | null {
  return isObj(raw) ? text(raw.say, 120) || null : null;
}
/** 금지어가 들어 있으면 그 낱말을 돌려준다. 띄어쓰기로 피하는 것도 막는다. */
export const bannedWord = (t: string, stage: Stage): string | undefined => {
  const flat = t.replace(/\s+/g, '');
  return stage.banned.find((w) => flat.includes(w));
};
