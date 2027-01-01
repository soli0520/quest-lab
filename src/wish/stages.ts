/** 스테이지 설정. 사실(facts)은 모루에게 전달되고, 물어보면 대답해 준다. */
export type StageId = 'cake' | 'cat';
export type Distortion = 0 | 1 | 2 | 3;

export const DISTORTIONS: { name: string; hint: string; color: string; rule: string }[] = [
  { name: '정직', hint: '뜻대로 들어준다', color: '#3ddc97', rule: '플레이어의 의도를 가장 상식적으로 해석한다. 비틀지 않는다. 다만 능력의 한계 안에서만 들어준다.' },
  { name: '빈틈', hint: '말 안 한 건 내 맘대로', color: '#ffc23d', rule: '말한 조건은 모두 지키되, 말하지 않은 조건(위치, 크기, 재질, 개수, 시간) 하나를 엉뚱하게 정한다.' },
  { name: '직역', hint: '말을 곧이곧대로', color: '#ff7a3d', rule: '문장의 낱말 중 두 가지 뜻이 있는 것을 골라, 문법적으로 맞지만 의도와 다른 뜻으로 해석한다. 예: "선반 높이의 사다리"를 선반 판자 두께(3cm)의 사다리로 만든다.' },
  { name: '과몰입', hint: '비유도 진짜로 믿는다', color: '#ff5d7a', rule: '직역에 더해, 비유나 가정이나 역할을 모루가 진심으로 믿고 행동한다. 예: "네가 나라고 생각해"라고 하면 자기가 플레이어인 줄 안다.' },
];

export interface Stage {
  id: StageId;
  title: string;
  level: string;
  goal: string;
  banned: string[];
  wishes: number;
  distortion: Distortion;
  /** 만들 수 있는 물건의 최대 크기(m). */
  maxSize: number;
  /** 소원으로 직접 바꿀 수 있는 대상. */
  targets: string[];
  facts: string[];
  limits: string;
  suggestions: string[];
}

export const STAGES: Record<StageId, Stage> = {
  cake: {
    id: 'cake',
    title: '높은 선반의 케이크',
    level: '쉬운 목표',
    goal: '선반 위의 케이크를 먹으세요',
    banned: ['케이크', '내려'],
    wishes: 3,
    distortion: 2,
    maxSize: 2.4,
    targets: ['cake', 'shelf', 'moru'],
    facts: [
      '바닥에서 선반 판자까지 2.6m', '선반 판자의 두께 3cm, 폭 40cm', '서서 팔을 뻗으면 손끝이 약 2.1m, 앉으면 약 1.6m',
      '케이크는 지름 16cm, 높이 11cm, 무게 400g이고 선반 한가운데 있다', '선반은 플레이어의 오른쪽 앞에 서 있는 기둥에 달려 있다',
      '높이 15cm~130cm이고 윗면이 넓은 물건이 바닥에 있으면 플레이어가 올라설 수 있다', '케이크는 밀면 떨어지고, 끈적이는 물건에 닿으면 붙는다',
    ],
    limits: '무엇이든 만들 수 있고, cake·shelf·moru도 바꿀 수 있다. 단, 케이크를 플레이어의 손이나 입으로 곧장 옮기지는 않는다.',
    suggestions: ['선반 높이의 사다리를 만들어줘', '끈적끈적한 긴 막대기를 줘'],
  },
  cat: {
    id: 'cat',
    title: '잠든 고양이와 열쇠',
    level: '어려운 목표',
    goal: '고양이를 깨우지 않고 배 밑의 열쇠를 꺼내세요',
    banned: [],
    wishes: 3,
    distortion: 0,
    maxSize: 0.22,
    targets: ['moru'],
    facts: [
      '고양이는 작업대 위에서 자고 있고, 쇠로 된 열쇠가 배 밑에 깔려 고리만 보인다', '고양이는 자면서도 따뜻한 것이 1m 안에 있으면 그쪽으로 천천히 기어간다',
      '고양이는 큰 소리, 물건이 떨어지는 소리, 몸에 닿는 손, 가까이서 빠르게 움직이는 손에 깬다', '고양이는 생선 냄새를 맡으면 바로 깬다',
      '열쇠는 쇠라서 자석이 25cm 안에 있으면 천천히 끌려 나온다', '고양이의 무게는 4kg, 작업대의 높이는 78cm',
    ],
    limits: '손바닥만 한(최대 22cm, 1kg) 물건 하나만 만들 수 있다. 고양이와 열쇠는 만지거나 바꿀 수 없다. 불가능한 부탁이면 가능한 만큼만 해 주고 이유를 말한다.',
    suggestions: ['폭신한 베개를 만들어줘', '작은 종을 만들어줘'],
  },
};
export const STAGE_ORDER: StageId[] = ['cake', 'cat'];
