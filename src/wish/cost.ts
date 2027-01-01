/** AI 회사와 모델, 토큰 사용량과 요금. 서버와 화면이 같은 계산을 쓴다. */
export interface Usage {
  input: number; // 캐시를 쓰지 않은 입력
  cacheWrite: number;
  cacheRead: number;
  output: number; // 모델이 생각한 토큰도 여기에 포함된다
}
export type ProviderId = 'anthropic' | 'openai' | 'google';
interface Rate { input: number; cacheWrite: number; cacheRead: number; output: number }
export interface Model {
  id: string;
  label: string;
  note: string;
  rate: Rate;
  /** 입력이 아주 길 때의 요금. 이 게임의 입력은 수천 토큰이라 보통 해당하지 않는다. */
  long?: { above: number; rate: Rate };
}
export interface Provider { id: ProviderId; label: string; keyPage: string; priceNote?: string; models: Model[] }

const rate = (input: number, cacheWrite: number, cacheRead: number, output: number): Rate => ({ input, cacheWrite, cacheRead, output });

/**
 * 100만 토큰당 달러, 표준 요금. 2027-01-02에 공식 가격표에서 확인.
 * Claude   https://platform.claude.com/docs/en/about-claude/pricing (5분 캐시)
 * OpenAI   https://developers.openai.com/api/docs/pricing (30분 캐시)
 * Gemini   https://aistudio.google.com/docs/pricing (유료 등급, 자동 캐시는 저장료 없음)
 */
export const PROVIDERS: Provider[] = [
  {
    id: 'anthropic', label: 'Claude', keyPage: 'https://platform.claude.com/settings/keys',
    models: [
      { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', note: '추천', rate: rate(2, 2.5, 0.1, 10) },
      { id: 'claude-haiku-5-5', label: 'Haiku 5.5', note: '저렴함', rate: rate(0.1, 0.125, 0.01, 0.5), long: { above: 100_000, rate: rate(0.5, 0.625, 0.05, 2.5) } },
      { id: 'claude-opus-5-6', label: 'Opus 5.6', note: '비쌈', rate: rate(4, 5, 0.2, 20) },
    ],
  },
  {
    id: 'openai', label: 'ChatGPT (OpenAI)', keyPage: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', note: '추천', rate: rate(2, 2.5, 0.1, 10), long: { above: 272_000, rate: rate(4, 5, 0.2, 15) } },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', note: '저렴함', rate: rate(0.1, 0.125, 0.01, 0.5), long: { above: 272_000, rate: rate(0.2, 0.25, 0.02, 0.75) } },
    ],
  },
  {
    id: 'google', label: 'Gemini', keyPage: 'https://aistudio.google.com/apikey',
    priceNote: '무료 등급 키라면 실제로는 청구되지 않고, 화면에는 유료 등급 기준 금액이 나옵니다. 무료 등급에서 보낸 내용은 Google의 제품 개선에 쓰일 수 있습니다.',
    models: [
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', note: '추천', rate: rate(1.5, 1.5, 0.15, 7.5) },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: '저렴함', rate: rate(0.3, 0.3, 0.03, 2.5) },
    ],
  },
];

export const NO_USAGE: Usage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
export const findModel = (id: string): Model | undefined => PROVIDERS.flatMap((p) => p.models).find((m) => m.id === id);
export const modelLabel = (id: string): string => findModel(id)?.label ?? id;
export const totalTokens = (u: Usage): number => u.input + u.cacheWrite + u.cacheRead + u.output;

/** 요금(달러). 가격표에 없는 모델이면 null. */
export function costUsd(model: string, u: Usage): number | null {
  const m = findModel(model);
  if (!m) return null;
  const r = m.long && u.input + u.cacheWrite + u.cacheRead > m.long.above ? m.long.rate : m.rate;
  return (u.input * r.input + u.cacheWrite * r.cacheWrite + u.cacheRead * r.cacheRead + u.output * r.output) / 1e6;
}

export const addUsage = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input, cacheWrite: a.cacheWrite + b.cacheWrite,
  cacheRead: a.cacheRead + b.cacheRead, output: a.output + b.output,
});

export const formatUsd = (usd: number): string => `$${usd < 1 ? usd.toFixed(4) : usd.toFixed(2)}`;
export const formatKrw = (usd: number, perUsd: number): string => {
  const won = usd * perUsd;
  return `약 ${won > 0 && won < 10 ? won.toFixed(1) : Math.round(won).toLocaleString('ko-KR')}원`;
};
