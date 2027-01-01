/**
 * NPC의 두뇌. 화면은 이 이벤트만 보고 움직이므로, 나중에 PC에서 도는 Claude Agent SDK로
 * 바꿀 때는 같은 이벤트를 내보내는 Brain을 하나 더 만들면 된다.
 */
export type Creation = 'tree' | 'flowers' | 'moon' | 'mirror';

export type AgentEvent =
  | { type: 'think'; text: string; drop?: boolean } // drop: 떠올렸다가 버리는 생각
  | { type: 'read'; label: string }
  | { type: 'build'; label: string; creation: Creation }
  | { type: 'say'; text: string; confused?: boolean };

export interface Brain {
  ask(question: string, signal: AbortSignal): AsyncIterable<AgentEvent>;
}

const SCRIPTS: { match: RegExp; events: AgentEvent[] }[] = [
  {
    match: /왜|사람|인간|필요|의미/,
    events: [
      { type: 'think', text: '어려운 질문이네…' },
      { type: 'think', text: '일을 더 잘해서?', drop: true },
      { type: 'think', text: '더 똑똑해서?', drop: true },
      { type: 'read', label: '지금까지 받은 부탁 다시 읽기' },
      { type: 'think', text: '전부 누군가 바란 것들이야' },
      { type: 'build', label: '답 대신 거울 만들기', creation: 'mirror' },
      { type: 'say', text: '저는 만들 수 있지만, 무엇을 만들지 바란 건 당신이에요. 그래서 거울을 만들었어요.' },
    ],
  },
  {
    match: /나무|숲/,
    events: [
      { type: 'think', text: '어떤 나무가 좋을까?' },
      { type: 'think', text: '야자수?', drop: true },
      { type: 'think', text: '크리스마스는 지났고…', drop: true },
      { type: 'think', text: '그늘이 넓은 나무!' },
      { type: 'read', label: '나무 도감 찾아보기' },
      { type: 'build', label: '나무 깎고 잎 붙이기', creation: 'tree' },
      { type: 'say', text: '다 됐어요! 방 왼쪽에도 크게 심어 둘게요.' },
    ],
  },
  {
    match: /꽃|정원/,
    events: [
      { type: 'think', text: '무슨 색이 어울릴까?' },
      { type: 'think', text: '전부 빨간색?', drop: true },
      { type: 'think', text: '여러 색을 섞자!' },
      { type: 'read', label: '꽃 피는 순서 확인하기' },
      { type: 'build', label: '꽃잎 하나씩 달기', creation: 'flowers' },
      { type: 'say', text: '꽃밭이에요. 오른쪽 바닥을 보세요!' },
    ],
  },
  {
    match: /달|밤|우주/,
    events: [
      { type: 'think', text: '달을… 방 안에?' },
      { type: 'think', text: '진짜 크기는 안 되겠지', drop: true },
      { type: 'think', text: '작고 밝게 만들자' },
      { type: 'read', label: '달 표면 지도 살펴보기' },
      { type: 'build', label: '분화구 두드리기', creation: 'moon' },
      { type: 'say', text: '달을 띄웠어요. 제 뒤쪽 위를 보세요.' },
    ],
  },
];

/** 정해진 대본으로 움직이는 시험용 두뇌. 실제 AI가 아니다. */
export class ScriptedBrain implements Brain {
  async *ask(question: string, signal: AbortSignal): AsyncIterable<AgentEvent> {
    const script = SCRIPTS.find((s) => s.match.test(question))?.events ?? [
      { type: 'think', text: '음, 이건…' },
      { type: 'read', label: '아는 것 중에서 찾아보기' },
      { type: 'think', text: '아직 배우지 않은 일이야' },
      {
        type: 'say',
        text: '아직 진짜 두뇌가 연결되지 않아서 답할 수 없어요. 지금은 나무, 꽃, 달을 만들 수 있어요.',
        confused: true,
      },
    ] satisfies AgentEvent[];
    for (const event of script) {
      if (signal.aborted) return;
      yield event;
    }
  }
}
