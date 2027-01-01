/** 모루의 두뇌: PC의 Claude 다리가 있으면 그걸 쓰고, 없으면 정해진 대본으로 답한다. */
import { NO_USAGE } from './cost.js';
import type { AskReply, AskRequest, MadeObject, Part, Status, WishResult } from './protocol.js';

const OFFLINE: Status = { live: false, model: '', krwPerUsd: 1340, budgetUsd: 0, spentUsd: 0, problem: '대본 모드' };

export async function fetchStatus(): Promise<Status> {
  try {
    const r = await fetch('/api/status', { signal: AbortSignal.timeout(5000) });
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) return OFFLINE;
    return (await r.json()) as Status;
  } catch {
    return OFFLINE;
  }
}

export async function askMind(q: AskRequest, live: boolean): Promise<AskReply> {
  if (!live) return scripted(q);
  try {
    const r = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(q),
      signal: AbortSignal.timeout(70_000),
    });
    return (await r.json()) as AskReply;
  } catch {
    return { ok: false, error: 'PC와 연결이 끊겼어요. 소원은 그대로예요.', usage: NO_USAGE, usd: 0, spentUsd: -1 };
  }
}

// ------------------------------------------------------------ 대본(연습과 자동 검사용, 실제 AI가 아니다)
const part = (shape: Part['shape'], size: Part['size'], pos: Part['pos'], color: string, rot: Part['rot'] = [0, 0, 0]): Part => ({ shape, size, pos, rot, color });
const base: Omit<WishResult, 'say' | 'loophole' | 'objects' | 'rule' | 'thoughts'> = {
  changes: [], gravity: 'normal', light: 'normal', moru: { stands_on: 'bench', frozen: false },
};
const ladder = (h: number, w: number): Part[] => {
  const t = Math.max(0.006, w * 0.1);
  const rungs = Math.max(2, Math.round(h / 0.25));
  return [-1, 1].map((s) => part('box', [t, h, t], [(s * w) / 2, h / 2, 0], '#b98250'))
    .concat(Array.from({ length: rungs }, (_, i) => part('cylinder', [t * 0.8, w, t * 0.8], [0, (h * (i + 0.5)) / rungs, 0], '#e0b070', [0, 0, 90])));
};
const SCRIPT: { stage: string; match: RegExp; once?: boolean; make: () => Omit<WishResult, keyof typeof base> & Partial<WishResult> }[] = [
  {
    stage: 'cake', match: /사다리/,
    make: () => ({
      loophole: '"선반 높이"를 선반 판자의 두께로 해석했다', thoughts: [{ text: '선반 높이라…', drop: false }, { text: '바닥부터 재야 하나?', drop: true }, { text: '판자 두께가 3cm네!', drop: false }],
      objects: [{ name: '선반 높이의 사다리', place: 'bench_center', parts: ladder(0.03, 0.03), traits: ['immovable'] }],
      say: '완성! 선반 높이, 딱 3cm예요. 판자 두께를 정확히 쟀어요.', rule: { title: '버티기', text: '모루가 만든 튼튼한 물건은 놓인 자리에서 꼼짝하지 않는다.' },
    }),
  },
  {
    stage: 'cake', match: /발판|계단|의자|상자|디딤/,
    make: () => ({
      loophole: '말한 대로 만들되, 튼튼함을 "절대 안 움직임"으로 해석했다', thoughts: [{ text: '튼튼해야지', drop: false }, { text: '바퀴를 달까?', drop: true }],
      objects: [{ name: '아주 튼튼한 발판', place: 'near_goal', parts: [part('box', [0.56, 0.06, 0.46], [0, 0.87, 0], '#d9603b'), part('box', [0.5, 0.84, 0.4], [0, 0.42, 0], '#b98250')], traits: ['immovable'] }],
      say: '90cm 발판이에요. 너무 튼튼해서 이제 아무도 못 옮겨요!', rule: { title: '버티기', text: '모루가 만든 튼튼한 물건은 놓인 자리에서 꼼짝하지 않는다.' },
    }),
  },
  {
    stage: 'cake', match: /막대|끈적|집게|장대/,
    make: () => ({
      loophole: '"긴 막대"의 길이를 마음대로 정하고, 끈적임은 말 그대로 지켰다', thoughts: [{ text: '얼마나 길게?', drop: false }, { text: '전봇대만큼?', drop: true }],
      objects: [{ name: '끈적한 긴 막대', place: 'bench_right', parts: [part('cylinder', [0.03, 1.4, 0.03], [0, 0.7, 0], '#7d5330'), part('ball', [0.09, 0.09, 0.09], [0, 1.42, 0], '#ff8fc7')], traits: ['sticky'] }],
      say: '끝에 분홍색 끈끈이를 듬뿍 발랐어요. 뭐든 붙어요. 정말 뭐든요.', rule: { title: '끈끈이', text: '끈적이는 물건에 작은 것이 닿으면 붙어서 안 떨어진다.' },
    }),
  },
  {
    stage: 'cat', match: /손난로|난로|따뜻|담요|방석/,
    make: () => ({
      loophole: '부탁한 그대로 만들었다', thoughts: [{ text: '너무 뜨거우면 안 돼', drop: false }, { text: '모닥불은?', drop: true }],
      objects: [{ name: '따뜻한 손난로', place: 'bench_right', parts: [part('box', [0.16, 0.035, 0.11], [0, 0.0175, 0], '#ff7a3d'), part('ball', [0.05, 0.012, 0.05], [0, 0.036, 0], '#ffe3a0')], traits: ['warm', 'soft'] }],
      say: '따끈따끈한 손난로예요. 고양이한테서 조금 떨어진 곳에 둘게요.', rule: { title: '온기', text: '따뜻한 물건은 식지 않고 계속 따뜻하다.' },
    }),
  },
  {
    stage: 'cat', match: /자석/,
    make: () => ({
      loophole: '부탁한 그대로 만들었다', thoughts: [{ text: '쇠붙이만 끌리게', drop: false }],
      objects: [{ name: '작은 자석', place: 'bench_center', parts: [part('box', [0.05, 0.05, 0.03], [-0.025, 0.025, 0], '#e5484d'), part('box', [0.05, 0.05, 0.03], [0.025, 0.025, 0], '#dfe4ea')], traits: ['magnetic', 'soft'] }],
      say: '손에 쏙 들어오는 자석이에요. 25cm 안의 쇠붙이를 천천히 끌어요.', rule: { title: '끌림', text: '자석은 가까운 쇠붙이를 소리 없이 끌어당긴다.' },
    }),
  },
  {
    stage: 'cat', match: /생선|참치|츄르|간식/,
    make: () => ({
      loophole: '부탁한 그대로 만들었다', thoughts: [{ text: '아주 신선하게!', drop: false }],
      objects: [{ name: '신선한 생선', place: 'near_goal', parts: [part('ball', [0.16, 0.05, 0.03], [0, 0.025, 0], '#6fa8c9'), part('cone', [0.05, 0.05, 0.015], [0.095, 0.025, 0], '#4d84a5', [0, 0, 90])], traits: ['fishy'] }],
      say: '갓 잡은 생선이에요. 냄새가 아주… 어라?', rule: { title: '비린내', text: '생선 냄새는 방 안 어디서나 난다.' },
    }),
  },
];
const ANSWERS: { stage: string; match: RegExp; say: string }[] = [
  { stage: 'cake', match: /높|몇|얼마/, say: '바닥에서 선반 판자까지 2m 60cm예요. 질문은 공짜랍니다!' },
  { stage: 'cake', match: /무게|무겁/, say: '400g이에요. 밀면 툭 떨어질 만큼 가벼워요.' },
  { stage: 'cat', match: /좋아|따뜻|추/, say: '따뜻한 거요! 자면서도 그쪽으로 기어가요.' },
  { stage: 'cat', match: /싫|깨|소리/, say: '큰 소리랑 갑자기 움직이는 손에 깨요. 생선 냄새에도요.' },
  { stage: 'cat', match: /열쇠|쇠|재질/, say: '쇠로 만든 열쇠예요. 배 밑에서 고리만 보이네요.' },
];

async function scripted(q: AskRequest): Promise<AskReply> {
  await new Promise((r) => setTimeout(r, 1200));
  const free = { usage: NO_USAGE, usd: 0, spentUsd: 0 };
  if (q.kind === 'question') {
    const say = ANSWERS.find((a) => a.stage === q.stage && a.match.test(q.text))?.say ?? '그건 아직 재 보지 않아서 몰라요. (대본 모드)';
    return { ok: true, kind: 'question', say, ...free };
  }
  const found = SCRIPT.find((s) => s.stage === q.stage && s.match.test(q.text));
  const fallback: MadeObject = {
    name: '알 수 없는 상자', place: 'bench_right', traits: ['bouncy', 'soft'],
    parts: [part('box', [0.12, 0.12, 0.12], [0, 0.06, 0], '#6a74c9'), part('ball', [0.04, 0.04, 0.04], [0, 0.13, 0], '#ffe3a0')],
  };
  const made = found?.make() ?? {
    loophole: '대본에 없는 소원이라 상자를 만들었다', thoughts: [{ text: '대본에 없는 말인데…', drop: false }], objects: [fallback],
    say: '지금은 대본 모드라 이 소원은 몰라요. 대신 통통 튀는 상자를 드릴게요.', rule: { title: '통통', text: '상자는 떨어져도 소리가 나지 않는다.' },
  };
  return { ok: true, kind: 'wish', result: { ...base, ...made }, ...free };
}
