/** 메아리 골짜기의 상태. CLI(`iwsdk ecs`)로 읽을 수 있게 ECS에 둔다. */
import { Types, createComponent } from '@iwsdk/core';

export const EchoGame = createComponent('EchoGame', {
  phase: { type: Types.String, default: 'ready' },
  sounds: { type: Types.Int32, default: 0, help: '지금까지 낸 소리의 수' },
  falls: { type: Types.Int32, default: 0 },
  caught: { type: Types.Int32, default: 0 },
});
