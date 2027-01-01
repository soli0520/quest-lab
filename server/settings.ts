/** AI 설정과 키. 저장소 밖(사용자 홈 폴더)에 두어 실수로 GitHub에 올라가지 않게 한다. */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { PROVIDERS, type ProviderId } from '../src/wish/cost.js';

export const EFFORTS = ['low', 'medium', 'high'] as const;
export interface Settings {
  provider: ProviderId;
  model: string;
  effort: (typeof EFFORTS)[number];
  budgetUsd: number;
  krwPerUsd: number;
  keys: Partial<Record<ProviderId, string>>;
}
const FILE = process.env.WISH_SETTINGS_FILE || join(homedir(), '.quest-lab', 'ai-settings.json');
const DEFAULTS: Settings = { provider: 'anthropic', model: 'claude-sonnet-5-6', effort: 'low', budgetUsd: 0.5, krwPerUsd: 1340, keys: {} };

export function clean(raw: unknown, base: Settings = DEFAULTS): Settings {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Partial<Settings>;
  const provider = PROVIDERS.find((p) => p.id === r.provider) ?? PROVIDERS.find((p) => p.id === base.provider)!;
  const between = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);
  const keys: Settings['keys'] = {};
  for (const p of PROVIDERS) {
    const k = r.keys?.[p.id] ?? base.keys[p.id];
    if (typeof k === 'string' && /^[\x21-\x7e]{8,400}$/.test(k.trim())) keys[p.id] = k.trim();
  }
  return {
    provider: provider.id,
    model: provider.models.find((m) => m.id === r.model)?.id ?? provider.models[0].id,
    effort: EFFORTS.find((e) => e === r.effort) ?? base.effort,
    budgetUsd: between(r.budgetUsd, 0.05, 100, base.budgetUsd),
    krwPerUsd: between(r.krwPerUsd, 100, 10_000, base.krwPerUsd),
    keys,
  };
}
export function load(): Settings {
  try {
    return clean(JSON.parse(readFileSync(FILE, 'utf8')));
  } catch {
    return { ...DEFAULTS, keys: {} };
  }
}
export function save(s: Settings): void {
  mkdirSync(dirname(FILE), { recursive: true, mode: 0o700 });
  writeFileSync(FILE, JSON.stringify(s, null, 2), { mode: 0o600 });
  chmodSync(FILE, 0o600);
}
