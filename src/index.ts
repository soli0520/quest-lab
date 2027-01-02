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
import { setupWishGame } from './wish/game.js';

World.create(
  document.getElementById('scene-container') as HTMLDivElement,
  projectOptions,
).then((world) => {
  registerBlocks(world);
  // 기본은 소원 게임. ?scene=echo 는 메아리 골짜기, ?scene=studio 는 NPC 작업실, ?scene=lab 은 여섯 가지 기능 테스트 방.
  const scene = new URLSearchParams(location.search).get('scene');
  if (scene === 'lab') {
    void import('./game.js').then(({ setupGame }) => setupGame(world));
  } else if (scene === 'echo') {
    void import('./echo/game.js').then(({ setupEchoGame }) => setupEchoMic(setupEchoGame(world)));
  } else if (scene === 'studio') {
    void import('./agent/studio.js').then(({ setupStudio }) => setupStudio(world));
    setupMicButton();
  } else {
    setupWishForm(world);
    setupMicButton();
  }
  setupGameLinks(scene);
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
    document.getElementById('games')!.hidden = on;
  };
  world.renderer.xr.addEventListener('sessionstart', () => inXR(true));
  world.renderer.xr.addEventListener('sessionend', () => inXR(false));
}

/** 헤드셋 없이 PC 화면에서도 글자로 소원을 빌고 요금을 볼 수 있다. */
function setupWishForm(world: World): void {
  const form = document.getElementById('wish-form') as HTMLFormElement;
  const input = document.getElementById('wish-text') as HTMLInputElement;
  const cost = document.getElementById('cost')!;
  form.hidden = false;
  const game = setupWishGame(world, (line) => (cost.textContent = line));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const kind = (e.submitter as HTMLButtonElement | null)?.value === 'question' ? 'question' : 'wish';
    game.say(kind, input.value);
    input.value = '';
  });
  world.renderer.xr.addEventListener('sessionstart', () => (form.hidden = true));
  world.renderer.xr.addEventListener('sessionend', () => (form.hidden = false));
}

/** 첫 페이지에서 게임을 고른다. */
function setupGameLinks(scene: string | null): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('#games a')) {
    if (new URL(link.href).searchParams.get('scene') === scene) link.setAttribute('aria-current', 'page');
  }
}

/** 메아리 골짜기에서 목소리도 쓰고 싶을 때만 마이크를 켠다. 소리의 크기만 재고 저장하거나 보내지 않는다. */
function setupEchoMic(game: { useMic(stream: MediaStream): void }): void {
  const mic = document.getElementById('mic') as HTMLButtonElement;
  mic.hidden = false;
  mic.textContent = '목소리도 쓰기 (마이크, 선택)';
  mic.addEventListener('click', async () => {
    try {
      game.useMic(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } }));
      mic.textContent = '목소리 준비됨';
      mic.disabled = true;
    } catch {
      mic.textContent = '마이크가 거부됨: 돌과 손뼉으로 할 수 있어요';
    }
  });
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
