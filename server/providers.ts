/** 회사별 API 호출. 셋 다 "지시문 + 글 + JSON 형식"을 받아 같은 모양으로 돌려준다. */
import { NO_USAGE, type ProviderId, type Usage } from '../src/wish/cost.js';

export interface Call { key: string; model: string; effort: string; system: string; prompt: string; schema: object; maxOutput: number }
export interface Outcome {
  /** ok: 답을 받음, refused: 거절, cut: 길이 제한, error: 실패 */
  kind: 'ok' | 'refused' | 'cut' | 'error';
  text: string;
  usage: Usage;
  status: number;
  detail: string;
}
interface Adapter {
  ask(c: Call): Promise<Outcome>;
  /** 토큰을 쓰지 않고 키가 맞는지 확인한다. */
  check(key: string, model: string): Promise<{ status: number; detail: string }>;
}
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// 검사할 때 가짜 서버로 돌리기 위한 주소. 평소에는 비워 둔다.
const host = (name: string, real: string) => (process.env[name] || real).replace(/\/$/, '');
const n = (v: unknown): number => (typeof v === 'number' && v > 0 ? v : 0);

async function call(url: string, headers: Record<string, string>, body?: object): Promise<{ status: number; ok: boolean; data: Json }> {
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    signal: AbortSignal.timeout(body ? 60_000 : 15_000),
    headers: body ? { 'content-type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = ((await r.json().catch(() => null)) ?? {}) as Json;
  return { status: r.status, ok: r.ok, data };
}
const failed = (status: number, data: Json): Outcome => ({
  kind: 'error', text: '', usage: NO_USAGE, status, detail: String(data.error?.message ?? '').slice(0, 300),
});

const anthropic: Adapter = {
  async ask(c) {
    const base = host('WISH_ANTHROPIC_URL', 'https://api.anthropic.com');
    const r = await call(`${base}/v1/messages`, { 'x-api-key': c.key, 'anthropic-version': '2026-10-21' }, {
      model: c.model,
      max_tokens: c.maxOutput,
      system: [{ type: 'text', text: c.system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: c.prompt }],
      output_config: { effort: c.effort, format: { type: 'json_schema', schema: c.schema } },
    });
    if (!r.ok) return failed(r.status, r.data);
    const u = r.data.usage ?? {};
    const stop = r.data.stop_reason;
    return {
      kind: stop === 'refusal' ? 'refused' : stop === 'max_tokens' ? 'cut' : 'ok',
      text: (r.data.content ?? []).filter((b: Json) => b.type === 'text').at(-1)?.text ?? '',
      usage: { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) },
      status: r.status, detail: String(stop ?? ''),
    };
  },
  async check(key, model) {
    const r = await call(`${host('WISH_ANTHROPIC_URL', 'https://api.anthropic.com')}/v1/models/${model}`, { 'x-api-key': key, 'anthropic-version': '2026-10-21' });
    return { status: r.status, detail: failed(r.status, r.data).detail };
  },
};

const openai: Adapter = {
  async ask(c) {
    const r = await call(`${host('WISH_OPENAI_URL', 'https://api.openai.com')}/v1/responses`, { authorization: `Bearer ${c.key}` }, {
      model: c.model,
      instructions: c.system,
      input: c.prompt,
      max_output_tokens: c.maxOutput,
      reasoning: { effort: c.effort },
      text: { format: { type: 'json_schema', name: 'moru_reply', strict: true, schema: c.schema } },
      store: false,
    });
    if (!r.ok) return failed(r.status, r.data);
    const u = r.data.usage ?? {};
    const read = n(u.input_tokens_details?.cached_tokens);
    const write = n(u.input_tokens_details?.cache_write_tokens);
    const parts = (r.data.output ?? []).filter((o: Json) => o.type === 'message').flatMap((o: Json) => o.content ?? []) as Json[];
    return {
      kind: parts.some((p) => p.type === 'refusal') ? 'refused' : r.data.status === 'incomplete' ? 'cut' : 'ok',
      text: parts.find((p) => p.type === 'output_text')?.text ?? '',
      // OpenAI의 input_tokens에는 캐시 토큰이 들어 있으므로 빼서 따로 센다.
      usage: { input: Math.max(0, n(u.input_tokens) - read - write), cacheWrite: write, cacheRead: read, output: n(u.output_tokens) },
      status: r.status, detail: String(r.data.incomplete_details?.reason ?? r.data.status ?? ''),
    };
  },
  async check(key, model) {
    const r = await call(`${host('WISH_OPENAI_URL', 'https://api.openai.com')}/v1/models/${model}`, { authorization: `Bearer ${key}` });
    return { status: r.status, detail: failed(r.status, r.data).detail };
  },
};

const google: Adapter = {
  async ask(c) {
    const url = `${host('WISH_GOOGLE_URL', 'https://generativelanguage.googleapis.com')}/v1beta/models/${c.model}:generateContent`;
    const body = (format: object) => ({
      systemInstruction: { parts: [{ text: c.system }] },
      contents: [{ role: 'user', parts: [{ text: c.prompt }] }],
      generationConfig: { maxOutputTokens: c.maxOutput, thinkingConfig: { thinkingLevel: c.effort }, ...format },
    });
    const headers = { 'x-goog-api-key': c.key };
    let r = await call(url, headers, body({ responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: c.schema } } }));
    // 형식을 지정하는 칸의 이름이 모델과 시기에 따라 달라, 거절되면 이전 이름으로 한 번 더 보낸다.
    if (r.status === 400 && /responseFormat|response_format|unknown name/i.test(String(r.data.error?.message))) {
      r = await call(url, headers, body({ responseMimeType: 'application/json', responseJsonSchema: c.schema }));
    }
    if (!r.ok) return failed(r.status, r.data);
    const u = r.data.usageMetadata ?? {};
    const prompt = n(u.promptTokenCount);
    const read = n(u.cachedContentTokenCount);
    const first = r.data.candidates?.[0];
    const stop = String(first?.finishReason ?? r.data.promptFeedback?.blockReason ?? '');
    return {
      kind: stop === 'STOP' ? 'ok' : stop === 'MAX_TOKENS' ? 'cut' : 'refused',
      text: (first?.content?.parts ?? []).filter((p: Json) => !p.thought).map((p: Json) => p.text ?? '').join(''),
      // 생각 토큰 수가 빠져 올 때가 있어, 전체에서 입력을 뺀 값을 출력으로 본다.
      usage: { input: Math.max(0, prompt - read), cacheWrite: 0, cacheRead: read, output: Math.max(n(u.candidatesTokenCount) + n(u.thoughtsTokenCount), n(u.totalTokenCount) - prompt) },
      status: r.status, detail: stop,
    };
  },
  async check(key, model) {
    const r = await call(`${host('WISH_GOOGLE_URL', 'https://generativelanguage.googleapis.com')}/v1beta/models/${model}`, { 'x-goog-api-key': key });
    return { status: r.status, detail: failed(r.status, r.data).detail };
  },
};

export const ADAPTERS: Record<ProviderId, Adapter> = { anthropic, openai, google };
