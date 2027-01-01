/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { voiceSupported } from './agent/voice.js';
import { registerBlocks } from './blocks/index.js';
import { setupStudio } from './agent/studio.js';

World.create(
  document.getElementById('scene-container') as HTMLDivElement,
  projectOptions,
).then((world) => {
  registerBlocks(world);
  // 기본은 NPC 작업실. ?scene=lab 을 붙이면 여섯 가지 기능 테스트 방이 열린다.
  if (new URLSearchParams(location.search).get('scene') === 'lab') {
    void import('./game.js').then(({ setupGame }) => setupGame(world));
  } else {
    setupStudio(world);
    setupMicButton();
  }
  setupEnterButton(world);
}).catch((error: unknown) => {
  console.error(error);
  document.getElementById('enter')!.textContent = '3D 화면을 시작할 수 없습니다';
});

/** 브라우저가 VR 버튼을 따로 띄우지 않아도 들어갈 수 있도록 페이지에 시작 버튼을 둔다. */
async function setupEnterButton(world: World): Promise<void> {
  const button = document.getElementById('enter') as HTMLButtonElement;
  const ok = await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false);
  button.textContent = ok ? 'VR 시작' : 'Quest 브라우저에서 열어 주세요';
  button.disabled = !ok;
  button.addEventListener('click', () => world.launchXR());
  const mic = document.getElementById('mic') as HTMLButtonElement;
  const inXR = (on: boolean) => {
    button.hidden = on;
    mic.classList.toggle('in-xr', on);
  };
  world.renderer.xr.addEventListener('sessionstart', () => inXR(true));
  world.renderer.xr.addEventListener('sessionend', () => inXR(false));
}

/** VR 안에서는 권한 창이 번거로우므로, 들어가기 전에 마이크를 허용받는다. */
function setupMicButton(): void {
  const mic = document.getElementById('mic') as HTMLButtonElement;
  mic.hidden = false;
  if (!voiceSupported()) {
    mic.textContent = '음성 인식 미지원: 카드로 질문하세요';
    mic.disabled = true;
    return;
  }
  mic.addEventListener('click', async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      mic.textContent = '마이크 준비됨';
      mic.disabled = true;
    } catch {
      mic.textContent = '마이크가 거부됨: 주소창 옆 권한에서 허용';
    }
  });
}
