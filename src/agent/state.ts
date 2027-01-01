/** NPC의 현재 상태. ECS에 두어 CLI(`iwsdk ecs`)로도 읽을 수 있게 한다. */
import { Types, createComponent } from '@iwsdk/core';

export const Phases = {
  Idle: 'idle',
  Listening: 'listening',
  Thinking: 'thinking',
  Reading: 'reading',
  Building: 'building',
  Presenting: 'presenting',
  Speaking: 'speaking',
  Confused: 'confused',
} as const;
export type Phase = (typeof Phases)[keyof typeof Phases];

export const AgentState = createComponent('AgentState', {
  phase: { type: Types.Enum, enum: Phases, default: Phases.Idle },
  question: { type: Types.String, default: '' },
  progress: { type: Types.Float32, default: 0 },
  made: { type: Types.Int32, default: 0 },
});
