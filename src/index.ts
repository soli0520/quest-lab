/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { registerBlocks } from './blocks/index.js';
import { setupGame } from './game.js';

World.create(
  document.getElementById('scene-container') as HTMLDivElement,
  projectOptions,
).then((world) => {
  registerBlocks(world);
  setupGame(world);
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
  world.renderer.xr.addEventListener('sessionstart', () => (button.hidden = true));
  world.renderer.xr.addEventListener('sessionend', () => (button.hidden = false));
}
