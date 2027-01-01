/** 게임 상태. CLI(`iwsdk ecs`)로 읽을 수 있게 ECS에 둔다. */
import { Types, createComponent } from '@iwsdk/core';

export const WishGame = createComponent('WishGame', {
  stage: { type: Types.String, default: 'cake' },
  phase: { type: Types.String, default: 'ready' },
  distortion: { type: Types.Int8, default: 2, min: 0, max: 3 },
  wishesLeft: { type: Types.Int8, default: 3 },
  alert: { type: Types.Float32, default: 0, min: 0, max: 1, help: '고양이가 깨는 정도' },
  tokens: { type: Types.Int32, default: 0, help: '이번 접속에서 쓴 토큰' },
  usd: { type: Types.Float32, default: 0 },
});
